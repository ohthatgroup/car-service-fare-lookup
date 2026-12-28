import { supabase } from "../../lib/supabase";
// eslint-disable-next-line no-restricted-imports -- one list of alerts, shared with the ride-alerts function that sends them
import type { AlertKind } from "../../../supabase/functions/ride-alerts/kinds";

/** Head-out alerts need web push: on iPhone, the app added to the Home Screen (iOS 16.4 or later). */
export const alertsSupported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** The app's service worker, once it runs. It can take a moment on a first open; it never comes when its install failed. */
async function registration(): Promise<ServiceWorkerRegistration> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Close FareLookup and open it again")), 8000); });
  return Promise.race([navigator.serviceWorker.ready, late]).finally(() => clearTimeout(timer));
}

const bytes = (base64url: string) => {
  const raw = atob(base64url.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((base64url.length + 3) % 4));
  return Uint8Array.from(raw, char => char.charCodeAt(0));
};
const sameKey = (key: ArrayBuffer | null | undefined, wanted: Uint8Array) => {
  const kept = key ? new Uint8Array(key) : null;
  return !kept || (kept.length === wanted.length && kept.every((byte, index) => byte === wanted[index]));
};

let key: Promise<Uint8Array<ArrayBuffer>> | null = null;
/** The key phones sign up with, asked once. Asked ahead of the tap, so the phone is signed up while the tap still counts. */
function serverKey() {
  key ??= supabase.functions.invoke<{ key: string }>("ride-alerts", { body: { kind: "key" } }).then(({ data, error }) => {
    if (error || !data?.key) throw new Error("No signal. Try again");
    return bytes(data.key);
  }).catch((error: unknown) => {
    key = null;
    throw error;
  });
  return key;
}

/** What this device is, as its browser tells it; the name the driver gave it in iOS isn't there to read. */
export function thisModel(agent = navigator.userAgent, touch = navigator.maxTouchPoints): string {
  if (/iPhone|iPod/.test(agent)) return "iPhone";
  // An iPad's Safari calls itself a Mac; a Mac has no touch screen.
  if (/iPad/.test(agent) || (/Macintosh/.test(agent) && touch > 1)) return "iPad";
  if (/Android/.test(agent)) return "Android";
  if (/Macintosh/.test(agent)) return "Mac";
  return /Windows/.test(agent) ? "PC" : "Device";
}

/** This device's sign-up with its push service, while notifications are allowed. */
async function current(): Promise<PushSubscription | null> {
  if (!alertsSupported() || Notification.permission !== "granted") return null;
  return (await registration()).pushManager.getSubscription();
}

/** A device alerts can reach: a phone or tablet the driver turned alerts on for. */
export type Device = {
  endpoint: string; name: string | null; model: string | null; on: boolean; seenAt: string;
  /** The kinds the driver switched on this device; the rest keep their defaults. */
  picks: Partial<Record<AlertKind, boolean>>;
  /** It's the one in the driver's hand. */
  mine: boolean;
};
export type DeviceChange = Partial<Pick<Device, "name" | "on" | "picks">>;

const DEVICE = "endpoint, name, model, alerts_on, alerts, seen_at";

/** The driver's devices, this one first. */
export async function fetchDevices(): Promise<Device[]> {
  // Asked ahead of the tap that turns alerts on.
  if (alertsSupported()) serverKey().catch(() => undefined);
  const mine = await current().catch(() => null);
  const { data, error } = await supabase.from("fl2_push_subscriptions").select(DEVICE).order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return data.map(row => ({
    endpoint: row.endpoint, name: row.name ?? null, on: row.alerts_on ?? true, seenAt: row.seen_at,
    picks: (row.alerts ?? {}) as Device["picks"], mine: row.endpoint === mine?.endpoint, model: row.endpoint === mine?.endpoint ? thisModel() : row.model ?? null,
  })).sort((a, b) => Number(b.mine) - Number(a.mine));
}

export async function changeDevice(endpoint: string, change: DeviceChange): Promise<void> {
  const row = { ...("name" in change ? { name: change.name } : {}), ...(change.on === undefined ? {} : { alerts_on: change.on }), ...(change.picks ? { alerts: change.picks } : {}) };
  const { error } = await supabase.from("fl2_push_subscriptions").update(row).eq("endpoint", endpoint);
  if (error) throw new Error("Couldn’t save. Try again");
}

/** Takes a device off the list, so nothing is sent to it; no other device changes. */
export async function removeDevice(device: Device): Promise<void> {
  const { error } = await supabase.from("fl2_push_subscriptions").delete().eq("endpoint", device.endpoint);
  if (error) throw new Error("Couldn’t remove it. Try again");
  if (device.mine) await (await current())?.unsubscribe();
}

/** Has the alert sender send one device a test alert. */
export async function testDevice(endpoint: string): Promise<void> {
  const { data, error } = await supabase.functions.invoke<{ sent: number }>("ride-alerts", { body: { kind: "test", endpoint } });
  if (error || !data?.sent) throw new Error("The test alert didn’t send");
}

/** Notes that this device was used now. It never signs a device up: one removed from the list stays off it. */
export async function markSeen(): Promise<void> {
  const mine = await current();
  if (mine) await supabase.from("fl2_push_subscriptions").update({ seen_at: new Date().toISOString(), model: thisModel() }).eq("endpoint", mine.endpoint);
}

/** Keeps this phone for the alert sender, with its name and picks if it was there before; the row coming back says it was kept. */
async function save(subscription: PushSubscription) {
  const keys = subscription.toJSON().keys;
  if (!keys?.p256dh || !keys.auth) throw new Error("Couldn’t turn alerts on");
  const { data, error } = await supabase.from("fl2_push_subscriptions")
    .upsert({ endpoint: subscription.endpoint, p256dh: keys.p256dh, auth: keys.auth, model: thisModel(), alerts_on: true, seen_at: new Date().toISOString() }, { onConflict: "endpoint" }).select("endpoint");
  if (error || !data.length) throw new Error("Couldn’t save this phone. Try again");
}

/** Signs this phone up, dropping a sign-up left from before that no longer fits. */
async function subscribe(manager: PushManager, wanted: Uint8Array<ArrayBuffer>): Promise<PushSubscription> {
  const old = await manager.getSubscription();
  if (old && sameKey(old.options.applicationServerKey, wanted)) return old;
  await old?.unsubscribe();
  try {
    return await manager.subscribe({ userVisibleOnly: true, applicationServerKey: wanted });
  } catch (error) {
    const name = error instanceof DOMException ? error.name : "";
    // The phone wants a fresh tap when its question took a while to answer.
    if (name === "NotAllowedError") throw new Error("Tap the switch again", { cause: error });
    throw new Error("Couldn’t turn alerts on" + (name ? " (" + name + ")" : ""), { cause: error });
  }
}

/** Asks for permission (call it from the tap), signs this phone up, saves it for the alert sender and has it send one alert. `kept`: it was on the list, switched off. */
export async function turnAlertsOn(kept: boolean): Promise<void> {
  if ((await Notification.requestPermission()) !== "granted") throw new Error("Notifications are off for FareLookup in Settings");
  const wanted = await serverKey();
  const subscription = await subscribe((await registration()).pushManager, wanted);
  try {
    await save(subscription);
    const { data, error } = await supabase.functions.invoke<{ sent: number }>("ride-alerts", { body: { kind: "on", endpoint: subscription.endpoint } });
    if (error || !data?.sent) throw new Error("The first alert didn’t send. Try again");
  } catch (error) {
    // Half signed up reads as on while nothing arrives, so it's taken back.
    if (kept) await changeDevice(subscription.endpoint, { on: false }).catch(() => undefined);
    else {
      await supabase.from("fl2_push_subscriptions").delete().eq("endpoint", subscription.endpoint);
      await subscription.unsubscribe().catch(() => undefined);
    }
    throw error;
  }
}
