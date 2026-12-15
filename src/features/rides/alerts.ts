import { supabase } from "../../lib/supabase";

/** Head-out alerts need web push: on iPhone, the app added to the Home Screen (iOS 16.4 or later). */
export const alertsSupported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

async function registration() {
  return navigator.serviceWorker.ready;
}

/** This phone's alerts are on: it has a push subscription. */
export async function alertsOn(): Promise<boolean> {
  if (!alertsSupported()) return false;
  return !!(await (await registration()).pushManager.getSubscription());
}

const bytes = (base64url: string) => {
  const raw = atob(base64url.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((base64url.length + 3) % 4));
  return Uint8Array.from(raw, char => char.charCodeAt(0));
};

/** Asks for permission (call it from the tap), subscribes this phone and saves it for the alert sender. */
export async function turnAlertsOn(): Promise<void> {
  if ((await Notification.requestPermission()) !== "granted") throw new Error("Notifications are off for FareLookup in Settings");
  const { data, error } = await supabase.functions.invoke<{ key: string }>("ride-alerts", { body: { kind: "key" } });
  if (error || !data?.key) throw new Error("Couldn’t turn alerts on");
  const subscription = await (await registration()).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(data.key) });
  const json = subscription.toJSON();
  const { error: saveError } = await supabase.from("fl2_push_subscriptions")
    .upsert({ endpoint: subscription.endpoint, p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" }, { onConflict: "endpoint" });
  if (saveError) throw new Error(saveError.message);
}

export async function turnAlertsOff(): Promise<void> {
  const subscription = await (await registration()).pushManager.getSubscription();
  if (!subscription) return;
  await supabase.from("fl2_push_subscriptions").delete().eq("endpoint", subscription.endpoint);
  await subscription.unsubscribe();
}
