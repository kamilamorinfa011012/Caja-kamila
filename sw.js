// Guarda la app en el teléfono para que funcione sin internet.
const V = "caja-v38";
const FILES = ["./", "index.html", "app.js", "engine.js", "localdb.js", "ocr.js", "ocrparse.js", "say.js", "manifest.webmanifest", "icon2-192.png", "icon2-512.png",
  "tesseract.min.js", "worker.min.js", "tesseract-core-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js", "eng.traineddata.gz", "spa.traineddata.gz"];
self.addEventListener("install", e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== "caja-compartido").map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  // Capturas compartidas desde otra app (WhatsApp, Telegram, Galería): se guardan un momento y se abre la app.
  if (e.request.method === "POST" && new URL(e.request.url).searchParams.has("compartir")) {
    e.respondWith((async () => {
      try {
        const fd = await e.request.formData(), files = fd.getAll("files").filter(f => f && f.size);
        const c = await caches.open("caja-compartido");
        for (const k of await c.keys()) await c.delete(k);
        let i = 0;
        for (const f of files.slice(0, 20)) await c.put("./compartido/" + i++, new Response(f, { headers: { "content-type": f.type || "image/jpeg", "x-name": encodeURIComponent(f.name || "captura") } }));
        return Response.redirect("./?compartido=" + i, 303);
      } catch { return Response.redirect("./", 303); }
    })());
    return;
  }
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  // La página y el código: primero la red (para recibir mejoras), si no hay, lo guardado.
  const code = /\.(html|js|webmanifest)$|\/$/.test(new URL(e.request.url).pathname) && !/tesseract|worker\.min/.test(e.request.url);
  e.respondWith(code
    ? fetch(e.request).then(r => { const c = r.clone(); caches.open(V).then(k => k.put(e.request, c)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }))
    : caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
