const CACHE = 'jarvis-8';
const FILES = ['./', 'style.css', 'app.js', 'cerebro.js', 'oido-worker.js', 'oido/ort.wasm.min.js', 'oido/ort-wasm-simd-threaded.mjs', 'oido/ort-wasm-simd-threaded.wasm', 'oido/melspectrogram.onnx', 'oido/embedding_model.onnx', 'oido/silero_vad.onnx', 'oido/jarvis.json', 'datos.js', 'videos.js', 'hud.js', 'fonts/orbitron-latin-600-normal.woff2', 'fonts/rajdhani-latin-500-normal.woff2', 'fonts/rajdhani-latin-600-normal.woff2', 'mic-worklet.js', 'manifest.webmanifest', 'icons/icon-192.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('jarvis-') && x !== CACHE).map(x => caches.delete(x)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return r;
  }).catch(async () => (await caches.match(e.request)) || Response.error()));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window' }).then(w => w[0] ? w[0].focus() : clients.openWindow('./')));
});
