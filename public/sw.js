// Lightweight offline shell cache: static assets network-first with offline fallback, /api/* always network-only.
const CACHE = 'catch-atl-shell-v4';
const SHELL = [
  '/',
  '/index.html',
  '/styles.css',
  '/icon.svg',
  '/data/network.json',
  '/data/cq400.json',
  '/data/packs/walks.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return; // always live network

  event.respondWith(
    // Network first so updates reach riders right away; the cache is only the offline fallback.
    fetch(request).then((res) => {
      if (res.ok && res.type === 'basic') {
        const clone = res.clone();
        caches.open(CACHE).then((cache) => cache.put(request, clone));
      }
      return res;
    }).catch(() => caches.match(request)),
  );
});
