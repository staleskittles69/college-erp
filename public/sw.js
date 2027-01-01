// Background script for phone notifications. It only shows pushes and opens them when tapped;
// nothing is cached, so the app never works offline with stale (or someone else's) data.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "New notification", {
      body: data.body || "",
      icon: "/icons/icon-192.png",
      // Android draws the badge from its outline only, so it must be the white logo on a clear background.
      badge: "/icons/badge-96.png",
      data: { link: data.link || "/" },
    })
  );
});

// Tapping a notification: reuse an open app window if there is one, otherwise open a new one.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.link || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
      if (open) return open.focus().then((client) => (client || open).navigate(target));
      return self.clients.openWindow(target);
    })
  );
});
