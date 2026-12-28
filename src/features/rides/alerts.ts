import { supabase } from "../../lib/supabase";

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

/** Keeps this phone for the alert sender; the row coming back says it was kept. */
async function save(subscription: PushSubscription) {
  const keys = subscription.toJSON().keys;
  if (!keys?.p256dh || !keys.auth) throw new Error("Couldn’t turn alerts on");
  const { data, error } = await supabase.from("fl2_push_subscriptions")
    .upsert({ endpoint: subscription.endpoint, p256dh: keys.p256dh, auth: keys.auth }, { onConflict: "endpoint" }).select("endpoint");
  if (error || !data.length) throw new Error("Couldn’t save this phone. Try again");
}

/** This phone's alerts are on: it's signed up, allowed, and the alert sender has it (saved again here if it was lost). */
export async function alertsOn(): Promise<boolean> {
  if (!alertsSupported()) return false;
  serverKey().catch(() => undefined);
  const subscription = await (await registration()).pushManager.getSubscription();
  if (!subscription || Notification.permission !== "granted") return false;
  await save(subscription);
  return true;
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

/** Asks for permission (call it from the tap), signs this phone up, saves it for the alert sender and has it send one alert. */
export async function turnAlertsOn(): Promise<void> {
  if ((await Notification.requestPermission()) !== "granted") throw new Error("Notifications are off for FareLookup in Settings");
  const wanted = await serverKey();
  const subscription = await subscribe((await registration()).pushManager, wanted);
  try {
    await save(subscription);
    const { data, error } = await supabase.functions.invoke<{ sent: number }>("ride-alerts", { body: { kind: "on", endpoint: subscription.endpoint } });
    if (error || !data?.sent) throw new Error("The first alert didn’t send. Try again");
  } catch (error) {
    // Half signed up reads as on while nothing arrives, so it's taken back.
    await turnAlertsOff().catch(() => undefined);
    throw error;
  }
}

export async function turnAlertsOff(): Promise<void> {
  const subscription = await (await registration()).pushManager.getSubscription();
  if (!subscription) return;
  await supabase.from("fl2_push_subscriptions").delete().eq("endpoint", subscription.endpoint);
  await subscription.unsubscribe();
}
