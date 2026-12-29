// Stores the page, the engine and the model so the site works offline after the first visit.
const VERSION = 'v1';
const CACHE = `face-detector-${VERSION}`;
const FILES = [
  '/', '/index.html', '/style.css', '/app.js', '/icon.svg', '/manifest.webmanifest',
  '/lib/index.js', '/lib/geometry.js', '/lib/effects.js',
  '/vendor/vision_bundle.mjs',
  '/vendor/wasm/vision_wasm_internal.js', '/vendor/wasm/vision_wasm_internal.wasm',
  '/vendor/wasm/vision_wasm_nosimd_internal.js', '/vendor/wasm/vision_wasm_nosimd_internal.wasm',
  '/models/blaze_face_short_range.tflite',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Network first for the page itself so updates show up; cache first for everything else.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(res => {
      const copy = res.clone(); caches.open(CACHE).then(c => c.put('/', copy)); return res;
    }).catch(() => caches.match('/')));
    return;
  }
  e.respondWith(caches.match(req).then(hit => hit || fetch(req)));
});
