/* RitelAI Chart Vision — reliable Web Push receiver. */
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("push", event => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; }
  catch { payload = { body: event.data ? event.data.text() : "" }; }
  const title = String(payload.title || "RitelAI · Market Alert");
  const options = {
    body: String(payload.body || "Ada pembaruan penting di RitelAI Chart Vision."),
    icon: "./assets/ritelai-app-icon.png",
    badge: "./assets/ritelai-app-icon.png",
    tag: String(payload.tag || "ritelai-market-alert"),
    renotify: Boolean(payload.renotify),
    requireInteraction: payload.priority === "high",
    data: { url: String(payload.url || "./") },
    vibrate: payload.priority === "high" ? [350,120,350,120,600] : [180,100,180]
  };
  event.waitUntil((async () => {
    await self.registration.showNotification(title, options);
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      client.postMessage({ type: "RITELAI_PUSH_EVENT", payload: { title, body: options.body, url: options.data.url } });
    }
  })());
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "./", self.registration.scope).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin === self.location.origin && "focus" in client) {
        await client.navigate(target);
        return client.focus();
      }
    }
    return self.clients.openWindow(target);
  })());
});
