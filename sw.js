// Guarda la app en el teléfono para que funcione sin internet.
const V = "caja-v6";
const FILES = ["./", "index.html", "app.js", "engine.js", "localdb.js", "ocr.js", "ocrparse.js", "manifest.webmanifest", "icon-192.png", "icon-512.png",
  "tesseract.min.js", "worker.min.js", "tesseract-core-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js", "eng.traineddata.gz", "spa.traineddata.gz"];
self.addEventListener("install", e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  // La página y el código: primero la red (para recibir mejoras), si no hay, lo guardado.
  const code = /\.(html|js|webmanifest)$|\/$/.test(new URL(e.request.url).pathname) && !/tesseract|worker\.min/.test(e.request.url);
  e.respondWith(code
    ? fetch(e.request).then(r => { const c = r.clone(); caches.open(V).then(k => k.put(e.request, c)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }))
    : caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
