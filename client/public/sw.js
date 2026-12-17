// Keeps the app shell on the device, so saved care cards open with no internet at all.
const CACHE = 'oriel-v1';
const keep = (u) => u.origin === location.origin && (/^\/assets\/.*\.(js|css|woff2)$/.test(u.pathname) || ['/icon.svg', '/manifest.webmanifest'].includes(u.pathname));
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.add('/'))); });
self.addEventListener('activate', (e) => e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('message', (e) => e.waitUntil(caches.open(CACHE).then((c) => Promise.all((e.data?.urls ?? []).filter((u) => keep(new URL(u))).map((u) => c.add(u).catch(() => {}))))));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then(async (r) => { if (r.ok) (await caches.open(CACHE)).put('/', r.clone()); return r; }).catch(() => caches.match('/')));
  } else if (keep(u)) {
    e.respondWith(caches.match(u.pathname).then((hit) => hit ?? fetch(e.request).then(async (r) => { if (r.ok) (await caches.open(CACHE)).put(u.pathname, r.clone()); return r; })));
  }
});
