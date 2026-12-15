/* Head-out alerts, added to the app's service worker: show the alert, and a tap opens Routes. */
self.addEventListener("push", event => {
  let data;
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: "Head out now" }; }
  event.waitUntil(self.registration.showNotification(data.title || "Head out now", {
    body: data.body || "",
    tag: data.tag,
    data: { url: data.url || "/routes" },
    icon: "/icons/farelookup-192.png",
  }));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/routes";
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(windows => {
    const open = windows.find(client => "focus" in client);
    if (open) return open.navigate(url).then(client => (client || open).focus());
    return self.clients.openWindow(url);
  }));
});
