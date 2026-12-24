// Keeps the app itself available offline. Books and recordings live in IndexedDB, not here.
const CACHE = 'panna-1';
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/icon.svg', '/icon-512.png'])).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  const put = (res) => { if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request.mode === 'navigate' ? '/' : e.request, copy))); } return res; };
  if (e.request.mode === 'navigate') return e.respondWith(fetch(e.request).then(put).catch(() => caches.match('/')));
  // Built files carry a hash in their name, so a cached one is never out of date.
  if (/^\/(assets|pdfjs)\//.test(url.pathname)) return e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then(put)));
  e.respondWith(fetch(e.request).then(put).catch(() => caches.match(e.request).then((hit) => hit || Response.error())));
});
