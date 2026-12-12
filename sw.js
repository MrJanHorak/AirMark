// Keeps AirMark usable with no signal, e.g. at a venue. Bump VERSION when any file changes.
const VERSION = 'airmark-5';
const FILES = [
  './', './index.html', './styles.css', './app.mjs', './model.mjs', './library.mjs',
  './pacing.mjs', './prompter.mjs', './appearance.mjs', './dom.mjs', './render.mjs',
  './stage.mjs', './print.mjs', './share.mjs', './import.mjs', './mark.svg', './manifest.webmanifest',
  './fonts/atkinson-hyperlegible-latin-400-normal.woff2',
  './fonts/atkinson-hyperlegible-latin-700-normal.woff2',
  './fonts/atkinson-hyperlegible-latin-ext-400-normal.woff2',
  './fonts/atkinson-hyperlegible-latin-ext-700-normal.woff2',
  './fonts/literata-latin-ext-wght-italic.woff2',
  './fonts/literata-latin-ext-wght-normal.woff2',
  './fonts/literata-latin-wght-italic.woff2',
  './fonts/literata-latin-wght-normal.woff2',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key !== VERSION).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});
// Network first, so an online visit always gets the latest version; the cache is the fallback.
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith(fetch(request).then(response => {
    if (response.ok) { const copy = response.clone(); caches.open(VERSION).then(cache => cache.put(request, copy)); }
    return response;
  }).catch(() => caches.match(request, { ignoreSearch: true }).then(hit => hit || caches.match('./index.html'))));
});
