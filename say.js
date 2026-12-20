// Dictado: entiende frases cortas en español y dice qué formulario abrir y con qué datos.
(function (root) {
  const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[¿?¡!]/g, " ").replace(/\s+/g, " ").trim();
  // Diccionario de monedas: nombres, siglas, jerga cubana y cómo suelen salir al dictar.
  const CUR = [
    [/\b(cup|cups|pesos?|baros?|varos?|moneda nacional)\s*(de\s*|por\s*|en\s*)?(transferencia|transfer|transf|tarjeta|banco)\b|\btransferencias?\b|\btransfer\b|\btransfermovil\b|\benzona\b|\bpor banco\b/, "CUPT"],
    [/\busdt\b|\busdts\b|\btether\b|\bteter\b|\btider\b|\bthether\b|\bu ?s ?d ?t\b|\bu ese de te\b|\bbep ?20\b|\bbinance\b|\bcripto\b|\bcriptos\b/, "USDT"],
    [/\busdc\b|\bu ?s ?d ?c\b|\bu ese de ce\b|\bpolygon\b|\bpoligon\b/, "USDC"],
    [/\bclasicas?\b|\bcla\b|\btarjeta clasica\b/, "CLA"],
    [/\beur\b|\beuros?\b|\beuritos?\b/, "EUR"],
    [/\busd\b|\bdolar(es)?\b|\bdolarito(s)?\b|\bdola\b|\bfulas?\b|\bverdes?\b|\bverdecitos?\b|\bdollars?\b/, "USD"],
    [/\bcup\b|\bpesos?( cubanos?)?\b|\bmoneda nacional\b|\bmn\b|\bbaros?\b|\bvaros?\b|\bcubanos\b/, "CUP"],
  ];
  // Palabras de cada operación, incluidas formas habladas y errores típicos del dictado.
  const W = {
    zelle: /\b(zelle|zeles|zelles|zel|zell|zeli|sele|seles|cele|celes|sel|zelly|selly|celly)\b/,
    contacto: /\b(contacto|el de alla|el de miami|el de eeuu|el de estados unidos|el yuma|el socio de alla)\b|\bme (pago|pagaron|mando|mandaron|envio|enviaron|llego|llegaron|cayo|cayeron|entro|entraron|transfirio|transfirieron)\b|\bpago del\b|\bcobre\b|\bcobro\b/,
    debo: /\b(le debo|debo|pendiente|despues|sin pagar|fiado|a deber|le quedo debiendo|queda debiendo)\b/,
    pagoGestor: /\b(pague|pagar|pagarle|le pague|liquide|le di|le entregue|le mande|le pase|cuadre con)\b/,
    clasica: /\b(recogi|recoger|recojo|cogi|coji|me pasaron|me dieron|agarre)\b/,
    entrada: /^(entrada|entro|meti|puse|aporte|aporto|saldo|deposite|agregue)\b|\bentrada\b|\bsaldo inicial\b/,
    salida: /^(salida|saque|retire|quite)\b|\bsalida\b|\bretiro\b/,
    gasto: /\b(gaste|gasto|gastos|gastamos|recarga|recargue|taxi|almendron|gasolina|combustible|pasaje|almuerzo|merienda|mensajero|mensajeria|comision bancaria)\b|\bpague (el |la |de |un |una )?(saldo|recarga|datos|taxi|mensajero|gasolina|almuerzo|comida|pasaje)\b/,
    meDebe: /\bme (queda|quedo) debiendo\b|\bme debe\b|\bdespues me (paga|da|pasa)\b|\bme lo (paga|da) despues\b/,
    leDebo: /\ble debo\b|\ble quedo debiendo\b|\ble quede debiendo\b|\bdespues le (doy|pago|paso)\b/,
    sell: /\b(vendi|venta|vender|vendo|vendimos|le vendi|solte|di|entregue|despache|sali de)\b/,
    buy: /\b(compre|compra|comprar|compro|compramos|le compre|me vendio|me vendieron|cogi|coji|agarre|recibi|me dieron|adquiri)\b/,
    swap: /\b(cambie|cambio|cambiar|cambiamos|intercambie|cambalache|a cambio de)\b/,
  };
  const UNITS = { cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiuno: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300, cuatrocientos: 400, quinientos: 500, quinientas: 500, seiscientos: 600, setecientos: 700, ochocientos: 800, novecientos: 900 };
  // "mil quinientos" → 1500, "dos mil trescientos cincuenta" → 2350, "ciento cuatro" → 104.
  function wordsToDigits(t) {
    const toks = t.split(" "), out = [];
    let i = 0;
    while (i < toks.length) {
      if (!(toks[i] in UNITS) && toks[i] !== "mil") { out.push(toks[i]); i++; continue; }
      let total = 0, cur = 0, used = 0, j = i;
      // "49 mil" o "1,5 mil": el número escrito antes se multiplica.
      if (toks[i] === "mil" && /^\d+([.,]\d+)?$/.test(out[out.length - 1] || "")) { total = parseFloat(out.pop().replace(",", ".")) * 1000; used = 1; j = i + 1; }
      while (j < toks.length) {
        const w = toks[j];
        if (w in UNITS) { cur += UNITS[w]; used++; j++; }
        else if (w === "mil") { total += (cur || 1) * 1000; cur = 0; used++; j++; }
        else if (w === "y" && j + 1 < toks.length && toks[j + 1] in UNITS && used) { j++; }
        else break;
      }
      out.push(String(total + cur)); i = j;
    }
    return out.join(" ");
  }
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

  const GCAT = [[/saldo|recarga|datos/, "Saldo y datos"], [/taxi|almendron|gasolina|combustible|pasaje|transporte/, "Transporte"], [/mensajer/, "Mensajería"], [/comision/, "Comisiones"], [/almuerzo|merienda|comida/, "Comida"], [/ayudante/, "Pago a ayudante"]];
  const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  function parse(text, agents = [], clients = []) {
    let t = norm(text);
    if (!t) return null;
    t = wordsToDigits(t).replace(/(\d)\s*(%|por ciento)/g, "$1%");
    const nums = numbers(t), curs = currencies(t);
    const esc2 = x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // El gestor se reconoce por su nombre completo o por el primer nombre.
    const ag = agents.map(a => ({ a, n: norm(a.name) })).filter(x => x.n).map(x => ({ ...x, hit: new RegExp("\\b" + esc2(x.n) + "\\b").test(t) ? 2 : new RegExp("\\b" + esc2(x.n.split(" ")[0]) + "\\b").test(t) ? 1 : 0 })).filter(x => x.hit).sort((x, y) => y.hit - x.hit || y.n.length - x.n.length)[0]?.a || null;
    const n0 = nums[0]?.v;
    const cli = clients.map(c => ({ c, n: norm(c) })).filter(x => x.n && new RegExp("\\b" + esc(x.n) + "\\b").test(t)).sort((x, y) => y.n.length - x.n.length)[0]?.c || "";
    // Gasto del negocio
    if (W.gasto.test(t) && !W.zelle.test(t)) {
      if (!n0) return null;
      const cat = (GCAT.find(([re]) => re.test(t)) || [0, "Otro"])[1], cur = curs[0]?.c || "CUP";
      return { kind: "gasto", preset: { amt: n0, cur, cat }, say: `Gasto ${n0} ${cur} · ${cat}` };
    }
    // Un cliente que te debía te paga, o tú le pagas a un cliente
    if (cli && !ag && n0 && !W.zelle.test(t)) {
      const cur = curs[0]?.c;
      if (/\bme (pago|pagaron|dio|dieron|mando|paso|devolvio|trajo)\b|\bcobre\b|\bcobro\b/.test(t)) return { kind: "cobrocli", preset: { who: cli, amt: n0, cur }, say: `Cobro a ${cli}: ${n0}${cur ? " " + cur : ""}` };
      if (W.pagoGestor.test(t) && !W.sell.test(t) && !W.buy.test(t)) return { kind: "pagocli", preset: { who: cli, amt: n0, cur }, say: `Pago a ${cli}: ${n0}${cur ? " " + cur : ""}` };
    }
    // Pago a un gestor
    if (ag && W.pagoGestor.test(t) && !W.zelle.test(t) && !/\bcontacto\b/.test(t)) {
      return n0 ? { kind: "pagogestor", preset: { agent: ag.id, amt: n0, cur: curs[0]?.c && ["USD", "USDT", "USDC"].includes(curs[0].c) ? curs[0].c : undefined }, say: `Pago a ${ag.name}: ${n0}` } : null;
    }
    // Pago del contacto
    if (W.contacto.test(t) && !W.zelle.test(t) && (/\bcontacto\b|\bel de\b|\byuma\b/.test(t) || curs.some(c => c.c === "USDT" || c.c === "USDC") || !curs.length)) {
      if (!n0) return null;
      const cur = curs.find(c => c.c === "USDT" || c.c === "USDC")?.c || "USDT";
      return { kind: "pago", preset: { amt: n0, cur }, say: `Pago del contacto: ${n0} ${cur}` };
    }
    // Zelle
    if (W.zelle.test(t)) {
      if (!n0) return null;
      const later = W.debo.test(t);
      return { kind: "zelle", preset: { agent: ag?.id, amount: n0, later }, say: `Zelle ${n0} USD${ag ? " de " + ag.name : ""}${later ? " · le debo" : ""}` };
    }
    // Clásica
    if (/\bclasicas?\b|\bcla\b/.test(t) && !W.sell.test(t) && !W.swap.test(t) && !(curs.length > 1)) {
      if (!n0) return null;
      const pct = (/(\d+[.,]?\d*)\s*(%|por ciento)/.exec(t) || [])[1];
      return { kind: "clasica", preset: { amt: n0, pct: pct ? pct.replace(",", ".") : undefined, who: person(t) }, say: `Clásica ${n0}` };
    }
    // Entrada / salida
    if (W.entrada.test(t) || W.salida.test(t)) {
      if (!n0) return null;
      const dir = W.salida.test(t) ? "out" : "in";
      return { kind: "aporte", preset: { dir, amt: n0, cur: curs[0]?.c || "USD" }, say: `${dir === "out" ? "Salida" : "Entrada"} ${n0} ${curs[0]?.c || "USD"}` };
    }
    // Vía transferencia: "compré 100 usd a 1050 por transferencia pagada con usdt a 1150"
    if (W.buy.test(t) && /\btransfer/.test(t) && /\b(pagad[ao]s?|pague|pagando|pagada|que pague|la pague|las pague)\b[^\d]*\b(con|en)\b/.test(t) && nums.length >= 3) {
      const cs = curs.filter(c => c.c !== "CUPT"), a = cs[0]?.c || "USD", b = cs.find(c => c.c !== a)?.c || "USDT";
      const preset = { a, q: nums[0].v, mid: "CUPT", p1: nums[1].v, b, p2: nums[2].v };
      const w = person(t.split(/\bpagad|\bpague/)[0]); if (w) preset.who = w;
      return { kind: "puente", preset, say: `Compra de ${preset.q} ${a} a ${preset.p1} en transferencia, pagada con ${b} a ${preset.p2}` };
    }
    // Compra y venta en una frase: "compré 97 usdt a 1140 y los vendí a 1,03 a Angel"
    const ym = /^(.*\b(?:compre|compro|cogi|agarre)\b.*?)\s+y\s+(?:lo |los |la |las )?(?:vendi|vendo|solte|le vendi)\b(.*)$/.exec(t);
    if (ym) {
      const p1 = ym[1], p2 = ym[2], n1 = numbers(p1), n2 = numbers(p2), c1 = currencies(p1), c2 = currencies(p2);
      if (n1.length && n2.length) {
        const a = nearCur(c1, n1[0].end) || c1[0]?.c || "USDT", b = c1.find(c => c.c !== a)?.c || (n1[1] && n1[1].v < 20 ? (a === "USD" ? "USDT" : "USD") : "CUP");
        const c = c2.find(x => x.c !== a)?.c || (n2[0].v < 20 ? (a === "USD" ? "USDT" : "USD") : "CUP");
        const preset = { a, q: n1[0].v, b, br: n1[1]?.v, c, sr: n2[0].v };
        const dl = x => ["USD", "USDT", "USDC", "CLA"].includes(x);
        if (dl(a) && dl(c) && preset.sr > 50 && preset.sr < 200) preset.sr /= 100;
        if (dl(a) && dl(b) && preset.br > 50 && preset.br < 200) preset.br /= 100;
        const ws = person(p1), wb = person(p2); if (ws) preset.ws = ws; if (wb) preset.wb = wb;
        return { kind: "doble", preset, say: `Compra de ${preset.q} ${a} a ${preset.br ?? "?"} ${b} y venta a ${preset.sr} ${c}${wb ? " · " + wb : ""}` };
      }
    }
    // Cambios: vendí / compré / cambié
    const sell = W.sell.test(t), buy = !sell && W.buy.test(t), swap = W.swap.test(t) || / por /.test(t);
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
      // Entre monedas que valen casi lo mismo (USD, USDT, USDC, Clásica): "al 3 %" es 1,03 y "a 103" también.
      const dl = c => ["USD", "USDT", "USDC", "CLA"].includes(c);
      if (preset.rate && dl(preset.giveCur) && dl(preset.getCur)) {
        const pm = /(\d+(?:\.\d+)?)%/.exec(t);
        if (pm && +pm[1] === preset.rate) preset.rate = Math.round((1 + (sell ? 1 : -1) * preset.rate / 100) * 1e6) / 1e6;
        else if (preset.rate > 50 && preset.rate < 200) preset.rate = preset.rate / 100;
      }
      if (who) preset.who = who;
      if (W.meDebe.test(t)) preset.pend = "get"; else if (W.leDebo.test(t)) preset.pend = "give";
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
