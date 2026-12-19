// Lector de capturas en el propio teléfono (Tesseract). Las imágenes no salen del teléfono.
(function (root) {
  let worker = null, busy = Promise.resolve();
  const base = new URL(".", location.href).href;
  async function getWorker(onStatus) {
    if (worker) return worker;
    onStatus?.("Preparando el lector (la primera vez tarda un poco)…");
    const say = m => { const p = m && typeof m.progress === "number" ? Math.round(m.progress * 100) : null; if (m && /load/i.test(m.status || "") && p != null && p < 100) onStatus?.("Descargando el lector… " + p + " % (solo la primera vez)"); };
    const opts = { workerPath: base + "worker.min.js", corePath: base, workerBlobURL: false, logger: say };
    try { worker = await Tesseract.createWorker(["eng", "spa"], 1, { ...opts, langPath: base.replace(/\/$/, ""), gzip: true }); }
    catch (e1) {
      // Si los idiomas comprimidos fallan, prueba con los sin comprimir.
      try { worker = await Tesseract.createWorker(["eng", "spa"], 1, { ...opts, langPath: base + "raw", gzip: false }); }
      catch (e2) { worker = null; throw new Error(String(e2?.message || e2 || e1?.message || e1).slice(0, 120)); }
    }
    return worker;
  }
  // Mejora la imagen: gris, más contraste, el texto claro más oscuro, y tamaño adecuado.
  async function enhance(file) {
    const bmp = await createImageBitmap(file);
    const s = Math.max(1, 1600 / bmp.width), w = Math.round(bmp.width * s), h = Math.round(bmp.height * s);
    const c = new OffscreenCanvas(w, h), x = c.getContext("2d");
    x.drawImage(bmp, 0, 0, w, h);
    const img = x.getImageData(0, 0, w, h), d = img.data, hist = new Uint32Array(256);
    for (let i = 0; i < d.length; i += 4) { const g = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0; d[i] = g; hist[g]++; }
    const n = d.length / 4; let lo = 0, hi = 255, acc = 0;
    while (lo < 255 && (acc += hist[lo]) < n * 0.01) lo++;
    acc = 0; while (hi > 0 && (acc += hist[hi]) < n * 0.01) hi--;
    const lut = new Uint8Array(256);
    for (let g = 0; g < 256; g++) { let v = hi > lo ? (g - lo) * 255 / (hi - lo) : g; v = Math.max(0, Math.min(255, v)); lut[g] = v > 235 ? 255 : Math.round(Math.pow(v / 235, 1.8) * 235); }
    for (let i = 0; i < d.length; i += 4) { const v = lut[d[i]]; d[i] = d[i + 1] = d[i + 2] = v; }
    x.putImageData(img, 0, 0);
    return c.convertToBlob({ type: "image/png" });
  }
  async function read(file, onStatus) {
    const run = async () => {
      const w = await getWorker(onStatus);
      const fill = (r, r2) => { for (const k in r2) if (r[k] == null && r2[k] != null) r[k] = r2[k]; };
      onStatus?.("Leyendo…");
      await w.setParameters({ tessedit_pageseg_mode: "6" });
      const r = OcrParse.parse((await w.recognize(file)).data.text);
      if (!r.amount || !r.date || !r.conf) { const e = await enhance(file); fill(r, OcrParse.parse((await w.recognize(e)).data.text)); }
      if (!r.amount) { await w.setParameters({ tessedit_pageseg_mode: "11" }); fill(r, OcrParse.parse((await w.recognize(file)).data.text)); }
      return r;
    };
    const safe = async () => { try { return await run(); } catch (e) { try { await worker?.terminate(); } catch {} worker = null; throw e; } };
    const p = busy.then(safe, safe); busy = p.catch(() => {}); return p;
  }
  root.OCR = { read };
})(window);
