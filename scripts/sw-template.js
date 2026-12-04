// Generated at build time by vite.config.ts (offlineWorker). Do not edit dist/sw.js by hand.
const CACHE = __CACHE__;
const PREFIX = __PREFIX__;
const FILES = __FILES__;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new URL(f, self.registration.scope).href))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  e.respondWith(
    caches.open(CACHE).then(async (c) => {
      if (req.mode === 'navigate') {
        // App shell: always the cached index, fresh copy when online.
        try {
          const fresh = await fetch(req);
          if (fresh.ok) return fresh;
        } catch { /* offline */ }
        return (await c.match(new URL('./', self.registration.scope).href)) || Response.error();
      }
      const hit = await c.match(req, { ignoreSearch: true });
      if (hit) return hit;
      try {
        return await fetch(req);
      } catch {
        return Response.error();
      }
    }),
  );
});
