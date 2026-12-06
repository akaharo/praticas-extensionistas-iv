const cacheName = 'conserta-bairro-static-__BUILD_VERSION__';
const assets = [
  './', './index.html', './app.js', './api.js', './config.js', './styles.css',
  './app.webmanifest', './icons/favicon.png', './icons/apple-touch.png',
  './icons/app-192.png', './icons/app-512.png', './icons/maskable-512.png', './images/oficina.webp',
];
const assetUrls = new Set(assets.map(path => new URL(path, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll(assets.map(path => new Request(path, { cache: 'reload' })))
  ));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith('conserta-bairro-static-') && key !== cacheName)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(cacheName);
      return (await cache.match('./')) ?? Response.error();
    }));
    return;
  }

  if (assetUrls.has(request.url)) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName);
      const cached = await cache.match(request);
      try {
        const response = await fetch(request);
        if (response.ok) return response;
        return cached ?? response;
      } catch (error) {
        if (cached) return cached;
        throw error;
      }
    })());
  }
});
