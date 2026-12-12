/* Evently service worker.
 * - Static assets: cache first (they are content-hashed).
 * - Pages: network first, falling back to the offline page.
 * - Ticket detail pages are cached on this device after the
 *   holder opens them, so they can be shown at the door without signal. They
 *   are cleared on sign-out (message "clear-private") and never shared
 *   across users. Everything else marked no-store, APIs, checkout and portals
 *   are never cached.
 */
const VERSION = "v2";
const STATIC = `evently-static-${VERSION}`;
const PAGES = `evently-pages-${VERSION}`;
const TICKETS = "evently-tickets"; // private, per device
const OFFLINE = "/offline";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(STATIC).then((c) => c.addAll([OFFLINE, "/icons/icon-192.png"])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => ![STATIC, PAGES, TICKETS].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "clear-private") event.waitUntil(Promise.all([caches.delete(TICKETS), caches.delete(PAGES)]));
});

const neverCache = (url) => /^\/(api|checkout|booking|admin|organiser|auth|login|transfer)(\/|$)/.test(url.pathname);
// Only the ticket detail page is kept, for offline entry. It is requested by the
// signed-in holder and stored in this browser's private cache only.
const isTicket = (url) => /^\/my-tickets\/[^/]+$/.test(url.pathname);

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname.startsWith("/demo/")) {
    event.respondWith(caches.open(STATIC).then(async (c) => (await c.match(req)) || fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; })));
    return;
  }

  if (isTicket(url)) {
    // Network first; keep the last good copy for offline entry.
    event.respondWith(
      fetch(req).then((r) => {
        if (r.ok && !r.redirected) caches.open(TICKETS).then((c) => c.put(req, r.clone()));
        return r;
      }).catch(async () => (await caches.match(req, { cacheName: TICKETS })) || (await caches.match(OFFLINE))),
    );
    return;
  }

  if (neverCache(url)) return;

  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(async () => (await caches.match(OFFLINE)) || Response.error()));
  }
});

self.addEventListener("push", (event) => {
  let data = { title: "Evently", body: "", url: "/notifications" };
  try { data = { ...data, ...event.data.json() }; } catch {}
  event.waitUntil(self.registration.showNotification(data.title, { body: data.body, icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", data: { url: data.url } }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/notifications", self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => c.url.startsWith(self.location.origin));
      if (open) { open.navigate(target.href); return open.focus(); }
      return self.clients.openWindow(target.href);
    }),
  );
});
