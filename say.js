// Dictado: entiende frases cortas en español y dice qué formulario abrir y con qué datos.
(function (root) {
  const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[¿?¡!]/g, " ").replace(/\s+/g, " ").trim();
  const CUR = [
    [/\b(cup|cups)\s*(de\s*)?(transferencia|transfer|transf)\b|\btransferencia(s)?\b|\btransfer\b/, "CUPT"],
    [/\busdt\b|\btether\b|\bteter\b|\bu s d t\b/, "USDT"],
    [/\busdc\b|\bu s d c\b/, "USDC"],
    [/\bclasica(s)?\b/, "CLA"],
    [/\beur(os?)?\b|\beuro(s)?\b/, "EUR"],
    [/\busd\b|\bdolar(es)?\b|\bfula(s)?\b|\bverdes?\b/, "USD"],
    [/\bcup\b|\bpesos?\b|\bmoneda nacional\b|\bmn\b/, "CUP"],
  ];
  const WORDN = { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50, cien: 100, ciento: 100, doscientos: 200, trescientos: 300, cuatrocientos: 400, quinientos: 500, seiscientos: 600, setecientos: 700, ochocientos: 800, novecientos: 900 };
  // Números en el orden en que aparecen, con su posición. Entiende "49 mil", "1,03", "1.000", "mil".
  function numbers(t) {
    const out = [], re = /(\d[\d.,]*)(\s*(mil|k)\b)?|\b(un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|veinte|treinta|cuarenta|cincuenta|cien|ciento|doscientos|trescientos|cuatrocientos|quinientos|seiscientos|setecientos|ochocientos|novecientos)?\s*\bmil\b|\b(cien|doscientos|trescientos|cuatrocientos|quinientos|seiscientos|setecientos|ochocientos|novecientos|cincuenta|veinte|treinta|cuarenta|diez)\b/g;
    let m;
    while ((m = re.exec(t))) {
      let v;
      if (m[1]) {
        let s = m[1].replace(/[.,]$/, "");
        if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, ""); else s = s.replace(",", ".");
        v = parseFloat(s); if (m[3]) v *= 1000;
      } else if (m[0].includes("mil")) v = (WORDN[m[4]] || 1) * 1000;
      else v = WORDN[m[5]];
      if (v > 0 && isFinite(v)) out.push({ v, i: m.index, end: m.index + m[0].length });
    }
    return out;
  }
  // Monedas en orden, con posición.
  function currencies(t) {
    const out = [];
    for (const [re, c] of CUR) { const g = new RegExp(re.source, "g"); let m; while ((m = g.exec(t))) { if (!out.some(o => m.index < o.end && m.index + m[0].length > o.i)) out.push({ c, i: m.index, end: m.index + m[0].length }); } }
    return out.sort((a, b) => a.i - b.i);
  }
  const STOP = new Set(["usd", "usdt", "usdc", "cup", "eur", "euro", "euros", "dolar", "dolares", "pesos", "clasica", "transferencia", "zelle", "de", "del", "la", "el", "le", "debo", "mil", "por", "a", "con", "al", "y", "hoy"]);
  function person(t) {
    const m = /\b(?:a|con|de|al)\s+([a-zñ][a-zñ]+(?:\s+[a-zñ][a-zñ]+)?)\s*$/.exec(t) || /\b(?:a|con|al|cliente|cambista)\s+([a-zñ][a-zñ]+)/.exec(t);
    if (!m) return "";
    const w = m[1].split(" ").filter(x => !STOP.has(x));
    return w.length ? w.map(x => x[0].toUpperCase() + x.slice(1)).join(" ") : "";
  }
  const nearCur = (curs, pos) => { let best = null; for (const c of curs) { const d = c.i >= pos ? c.i - pos : (pos - c.end) * 1.5; if (d < 25 && (!best || d < best.d)) best = { c: c.c, d }; } return best && best.c; };

  function parse(text, agents = []) {
    const t = norm(text);
    if (!t) return null;
    const nums = numbers(t), curs = currencies(t);
    const ag = agents.map(a => ({ a, n: norm(a.name) })).filter(x => x.n && new RegExp("\\b" + x.n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b").test(t)).sort((x, y) => y.n.length - x.n.length)[0]?.a || null;
    const n0 = nums[0]?.v;
    // Pago a un gestor
    if (/\b(pague|pagar|pago|pagarle|le pague|liquide)\b.*\b(gestor|a\s)/.test(t) && ag && !/\bcontacto\b/.test(t)) {
      return n0 ? { kind: "pagogestor", preset: { agent: ag.id, amt: n0, cur: curs[0]?.c && ["USD", "USDT", "USDC"].includes(curs[0].c) ? curs[0].c : undefined }, say: `Pago a ${ag.name}: ${n0}` } : null;
    }
    // Pago del contacto
    if (/\bcontacto\b|\bme pago\b|\bme pagaron\b|\bpago del\b|\bcobre\b|\bme mando\b|\bme envio\b/.test(t)) {
      if (!n0) return null;
      const cur = curs.find(c => c.c === "USDT" || c.c === "USDC")?.c || "USDT";
      return { kind: "pago", preset: { amt: n0, cur }, say: `Pago del contacto: ${n0} ${cur}` };
    }
    // Zelle
    if (/\bzelle?\b|\bzel\b|\bsele\b|\bcele\b|\bseles\b|\bceles\b/.test(t)) {
      if (!n0) return null;
      const later = /\ble debo\b|\bdebo\b|\bpendiente\b|\bdespues\b|\bsin pagar\b/.test(t);
      return { kind: "zelle", preset: { agent: ag?.id, amount: n0, later }, say: `Zelle ${n0} USD${ag ? " de " + ag.name : ""}${later ? " · le debo" : ""}` };
    }
    // Clásica
    if (/\bclasica\b/.test(t) && !/\b(vendi|cambie|cambio)\b/.test(t)) {
      if (!n0) return null;
      const pct = (/(\d+[.,]?\d*)\s*(%|por ciento)/.exec(t) || [])[1];
      return { kind: "clasica", preset: { amt: n0, pct: pct ? pct.replace(",", ".") : undefined, who: person(t) }, say: `Clásica ${n0}` };
    }
    // Entrada / salida
    if (/^(entrada|entro|meti|puse|aporte|saldo)\b|\bentrada\b/.test(t) || /^(salida|saque|retire)\b|\bsalida\b/.test(t)) {
      if (!n0) return null;
      const dir = /\b(salida|saque|retire)\b/.test(t) ? "out" : "in";
      return { kind: "aporte", preset: { dir, amt: n0, cur: curs[0]?.c || "USD" }, say: `${dir === "out" ? "Salida" : "Entrada"} ${n0} ${curs[0]?.c || "USD"}` };
    }
    // Cambios: vendí / compré / cambié
    const sell = /\b(vendi|venta|vender|vendo|di|entregue)\b/.test(t), buy = /\b(compre|compra|comprar|compro|recibi|me dieron)\b/.test(t), swap = /\b(cambie|cambio|cambiar)\b/.test(t) || / por /.test(t);
    if ((sell || buy || swap) && nums.length) {
      const who = person(t);
      const a = nums[0], b = nums[1];
      const ca = nearCur(curs, a.end) || curs[0]?.c, rest = curs.filter(c => c.c !== ca);
      // Segundo número: ¿es una tarifa ("a 1,03", "a 490") o una cantidad ("por 49000 cup")?
      const beforeB = b ? t.slice(Math.max(0, b.i - 8), b.i) : "";
      const isRate = b && /\b(a|al|tasa|tarifa|en)\s*$/.test(beforeB) && !/\bpor\s*$/.test(beforeB);
      const cb = (b && nearCur(curs.filter(c => c.c !== ca), b.end)) || rest[0]?.c || (STABLE(ca) ? "USD" : ca === "USD" ? "CUP" : "USD");
      if (!ca) return null;
      let preset;
      if (swap && !sell && !buy) {
        // "cambié 100 usd por 49000 cup": entrego lo primero, recibo lo segundo.
        preset = b && !isRate ? { giveCur: ca, giveAmt: a.v, getCur: cb, getAmt: b.v, edited: "manual" } : { giveCur: ca, giveAmt: a.v, getCur: cb, rate: b?.v, mode: "mul" };
      } else if (sell) {
        // "vendí 100 usdt a 1,03": entrego 100 USDT y recibo 103 USD.
        preset = b && !isRate ? { giveCur: ca, giveAmt: a.v, getCur: cb, getAmt: b.v, edited: "manual" } : { giveCur: ca, giveAmt: a.v, getCur: cb, rate: b?.v, mode: "mul" };
      } else {
        // "compré 200 usdt a 1,02": recibo 200 USDT y entrego 204 USD.
        preset = b && !isRate ? { getCur: ca, getAmt: a.v, giveCur: cb, giveAmt: b.v, edited: "manual" } : { getCur: ca, getAmt: a.v, giveCur: cb, rate: b?.v, mode: "div", edited: b ? "get" : undefined };
      }
      if (preset.giveCur === preset.getCur) return null;
      if (who) preset.who = who;
      preset.rateSet = !!preset.rate;
      const word = sell ? "Venta" : buy ? "Compra" : "Cambio";
      return { kind: "cambio", preset, say: `${word}: ${preset.giveAmt ?? "?"} ${preset.giveCur} → ${preset.getAmt ?? "?"} ${preset.getCur}${preset.rate ? " a " + preset.rate : ""}${who ? " · " + who : ""}` };
    }
    return null;
    function STABLE(c) { return c === "USDT" || c === "USDC"; }
  }
  const api = { parse, norm, numbers };
  if (typeof module !== "undefined") module.exports = api; else root.Say = api;
})(typeof window !== "undefined" ? window : globalThis);
