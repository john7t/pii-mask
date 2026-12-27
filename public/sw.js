// Offline cache: app shell precached; OCR model + ORT wasm runtime-cached
// on first (online) use, then everything works offline. Images never leave
// the device; the only network fetches are static code/model files.
const CACHE = 'pii-mask-v1';
const SHELL = ['./', './index.html', './app.js', './manifest.webmanifest',
               './icon-180.png', './icon-512.png',
               './ort/ort-wasm-simd-threaded.mjs',
               './ort/ort-wasm-simd-threaded.wasm',
               './models/PP-OCRv5_mobile_det.tar',
               './models/PP-OCRv5_mobile_rec.tar'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(hit => {
      if (hit) return hit;
      return fetch(e.request).then(res => {
        // cache app files and cross-origin model files for offline use
        if (res.ok || res.type === 'opaque') {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
        }
        return res;
      });
    })
  );
});
