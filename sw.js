'use strict';
importScripts('lib.js');

const VERSION = 'app-1';
const SHELL = ['./', 'index.html', 'style.css', 'lib.js', 'app.js', 'manifest.webmanifest',
  'data/hermes.json', 'data/upcoming.json',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/badge-96.png',
  'fonts/golos-text-cyrillic-wght-normal.woff2', 'fonts/golos-text-latin-wght-normal.woff2',
  'fonts/unbounded-cyrillic-wght-normal.woff2', 'fonts/unbounded-latin-wght-normal.woff2'];
const PHOTOS = 'snimki';

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION)
    .then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('app-') && k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin === location.origin) {
    // Първо мрежата, за да идват новите версии; без интернет: запазеното.
    e.respondWith((async () => {
      const cache = await caches.open(VERSION);
      try {
        const res = await fetch(e.request);
        if (res.ok) cache.put(e.request, res.clone());
        return res;
      } catch (err) {
        const hit = await cache.match(e.request, { ignoreSearch: true })
          || (e.request.mode === 'navigate' && await cache.match('index.html'));
        if (hit) return hit;
        throw err;
      }
    })());
  } else if (url.hostname === 'cdn.shopify.com') {
    e.respondWith((async () => {
      const cache = await caches.open(PHOTOS);
      const hit = await cache.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) e.waitUntil(cache.put(e.request, res.clone()).then(() => trim(cache, 300)).catch(() => {}));
      return res;
    })());
  }
});

async function trim(cache, max) {
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map(k => cache.delete(k)));
}

// Android: Chrome буди приложението от време на време, за да провери за нови чанти.
self.addEventListener('periodicsync', e => {
  if (e.tag === 'novi-chanti') e.waitUntil(Promise.allSettled([
    loadHermes().then(d => notifyHermes(d, self.registration)),
    loadFresh().then(d => notifyNew(prepare(d), self.registration)),
  ]));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil((async () => {
    const [win] = await self.clients.matchAll({ type: 'window' });
    if (!win) return self.clients.openWindow(url);
    await win.focus();
    win.postMessage({ go: new URL(url).hash });
  })());
});
