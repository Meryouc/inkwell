/* Inkwell PWA — minimal cache-first service worker. */
const CACHE = 'inkwell-pwa-v1';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './inkwell-icon.svg'];

self.addEventListener('install', e => {
	e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
});

self.addEventListener('activate', e => {
	e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))));
});

self.addEventListener('fetch', e => {
	e.respondWith(
		caches.match(e.request).then(r => r || fetch(e.request))
	);
});
