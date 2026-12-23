// Zarfolio service worker: lets the app open instantly and without a connection. Pages and scripts are fetched fresh when online
// (so a new deploy shows up at once) and served from the saved copy when offline. Prices, history and sign-in always go to the network.
const CACHE = 'zarfolio-shell-v1';
self.addEventListener('install', e => { self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return; // cross-site (price server, Firebase, fonts) is never cached here
  if (/^\/(api|logos|__)/.test(u.pathname)) return;
  e.respondWith(fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then(ca => ca.put(r, c)); } return res; }).catch(() => caches.match(r).then(m => m || (r.mode === 'navigate' ? caches.match('/index.html') : undefined))));
});
