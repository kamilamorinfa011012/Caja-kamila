// Saca monto, fecha y número de confirmación del texto leído de una captura (Zelle o Transfermóvil).
// No guarda ni devuelve números de tarjeta, cuentas, teléfonos ni nombres.
(function (root) {
  const MONTHS = { ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7, ago: 8, aug: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12, dec: 12 };
  const iso = (y, m, d) => (m >= 1 && m <= 12 && d >= 1 && d <= 31 ? y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0") : null);
  const year = y => (y < 100 ? 2000 + y : y);

  function kind(text) {
    if (/Transferencia confirmada|Detalles de la transferencia|No\.?\s*Operaci|Transferm/i.test(text) || /-?\s?\d[\d.,]*\s*CUP\b/.test(text)) return "transfer";
    return "zelle";
  }
  // Zelle: montos en formato de EE.UU. ($1,290.00).
  function zelleAmount(text) {
    const lab = /(Cantidad|Amount)\s*\$\s?([\d,]+\.\d{2})/i.exec(text);
    const m = lab ? lab[2] : (/\$\s?([\d,]+\.\d{2})/.exec(text) || [])[1];
    if (!m) return null;
    const v = parseFloat(m.replace(/,/g, ""));
    return v > 0 && v < 100000 ? v : null;
  }
  function zelleDate(text) {
    let m = /\b(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic|jan|apr|aug|dec)[a-z]*\.?\s+(\d{1,2}),?\s*(\d{4})/i.exec(text);
    if (m) return iso(+m[3], MONTHS[m[1].toLowerCase()], +m[2]);
    m = /\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/.exec(text); // EE.UU.: mes/día/año
    if (m) return iso(year(+m[3]), +m[1], +m[2]);
    return null;
  }
  function zelleConf(text) {
    let m = /N[uú]mero\s+de\s+([A-Za-z0-9]{6,20})\s*\n?\s*confirmaci/i.exec(text);
    if (m && /\d/.test(m[1])) return m[1];
    m = /(?:N[uú]mero\s+de\s+confirmaci[oó]n|Confirmaci[oó]n|Confirmation(?:\s*number)?|Transaction\s+number)\s*#?\s*:?\s*([A-Za-z0-9]{6,20})\b/i.exec(text);
    return m && /\d/.test(m[1]) ? m[1] : null;
  }
  // Transfermóvil: "-30000.00 CUP" y "18/12/2026 9:20 AM" (día/mes/año).
  function transfer(text) {
    const a = /(-)?\s?(\d[\d.,]*)\s*CUP\b/.exec(text);
    let amount = null, sent = true;
    if (a) { let s = a[2]; s = /,\d{2}$/.test(s) ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, ""); amount = parseFloat(s); sent = !!a[1]; }
    const d = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})\s*([AP])\.?\s*M/i.exec(text) || /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/.exec(text);
    let date = null, time = null;
    if (d) { date = iso(+d[3], +d[2], +d[1]); if (d[4]) { let h = +d[4] % 12; if (/p/i.test(d[6])) h += 12; time = String(h).padStart(2, "0") + ":" + d[5]; } }
    const o = /No\.?\s*Operaci[oó]n\s+([A-Za-z0-9]{8,20})\b/i.exec(text);
    return { kind: "transfer", amount: amount > 0 ? amount : null, sent, date, time, conf: o ? o[1] : null };
  }
  function parse(text) {
    if (kind(text) === "transfer") return transfer(text);
    return { kind: "zelle", amount: zelleAmount(text), date: zelleDate(text), time: null, conf: zelleConf(text) };
  }
  const api = { parse, kind };
  if (typeof module !== "undefined") module.exports = api; else root.OcrParse = api;
})(typeof window !== "undefined" ? window : globalThis);
