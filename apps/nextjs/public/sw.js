// Service worker: offline fallback for navigations, and push notices (to the
// barber, and the client's day-before reminder). No data caching.
const CACHE_NAME = "turnos-offline-v1";
const OFFLINE_URL = "/offline";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.add(OFFLINE_URL)),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// Only page navigations fall back to the offline page; everything else goes
// straight to the network.
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;

  event.respondWith(
    fetch(event.request).catch(() => caches.match(OFFLINE_URL)),
  );
});

// Push notices: to the barber (new or cancelled booking) or the client (the
// reminder, url = /reserva/{token}). The payload is
// { title, body, url }; url is where a tap takes them (the agenda on that day).
self.addEventListener("push", (event) => {
  let notice;
  try {
    notice = event.data && event.data.json();
  } catch {
    return;
  }
  if (!notice || !notice.title) return;

  event.waitUntil(
    self.registration.showNotification(notice.title, {
      body: notice.body,
      icon: "/icons/icon-192x192.png",
      badge: "/icons/icon-192x192.png",
      data: { url: notice.url || "/agenda" },
    }),
  );
});

// A tap opens the app at the notice's url, reusing an open window. Only paths
// of this app: a url pointing elsewhere falls back to the agenda.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const origin = self.location.origin;
  let target = new URL("/agenda", origin);
  try {
    const url = new URL(event.notification.data.url, origin);
    if (url.origin === origin) target = url;
  } catch {
    // Missing or malformed url: keep the agenda.
  }

  event.waitUntil(
    clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((windows) => {
        const open = windows.find((w) => new URL(w.url).origin === origin);
        if (!open) return clients.openWindow(target.href);
        // navigate() rejects for a page this worker does not control (loaded
        // before it registered, or hard-reloaded): open the day instead.
        return open
          .focus()
          .then((w) => w.navigate(target.href))
          .catch(() => clients.openWindow(target.href));
      }),
  );
});
