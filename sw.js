const CACHE = 'price-list-v2';
const FILES = ['./', './index.html', './app.js', './data.json', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.delete('price-list-v1').then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  const file = FILES.find(path => new URL(path, self.registration.scope).href === url.origin + url.pathname);
  if (request.method !== 'GET' || !file) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request, {cache:'no-cache'});
      if (response.ok) await cache.put(file, response.clone()).catch(() => {});
      return response;
    } catch {
      return await cache.match(file) || Response.error();
    }
  })());
});
