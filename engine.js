// Motor de cálculo: reproduce todas las operaciones en orden y calcula lotes, cajas,
// lo que debe el contacto y la ganancia real de cada negocio. Sin promedios.
(function (root) {
  const CURS = ["CUP", "CUPT", "USD", "EUR", "USDT", "USDC", "CLA"];
  const NAMES = { CUP: "CUP efectivo", CUPT: "CUP transferencia", USD: "USD efectivo", EUR: "EUR", USDT: "USDT (BEP20)", USDC: "USDC (Polygon)", CLA: "Clásica" };
  // Monedas "de efectivo": al recibirlas se cierra la ganancia. Al recibir USDT, USDC o Clásica el costo sigue con el lote.
  const HOME = new Set(["CUP", "CUPT", "USD", "EUR"]);
  const STABLE = new Set(["USDT", "USDC"]);
  const EPS = 1e-7;
  const r6 = v => Math.round(v * 1e6) / 1e6;
  // USDT y USDC valen lo mismo: comparten la clave de costo.
  const key = c => (STABLE.has(c) ? "USDT" : c);
  const dayOf = t => { const d = new Date(t); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const scale = (cost, f) => { const o = {}; for (const k in cost) o[k] = cost[k] * f; return o; };
  const addTo = (a, b) => { for (const k in b) a[k] = (a[k] || 0) + b[k]; return a; };
  const isSelf = (cost, cur, qty) => { const ks = Object.keys(cost); return ks.length === 1 && ks[0] === key(cur) && Math.abs(cost[ks[0]] - qty) < 1e-6 * Math.max(1, qty); };

  // Tasas: valor en CUP efectivo de 1 unidad. CUPT sale de la tasa manual de transferencia (CUP transf. por 1 USD).
  function rateTable(ratesByDate, cuptByDay = {}) {
    const days = Object.keys(ratesByDate || {}).sort();
    const cdays = Object.keys(cuptByDay).sort();
    return day => {
      let doc = null;
      for (const d of days) { if (d <= day) doc = ratesByDate[d]; else break; }
      if (!doc && days.length) doc = ratesByDate[days[0]];
      if (!doc) return null;
      // CUP por transferencia por 1 USD: primero lo que salió de tus propios cambios de ese día, si no la tasa manual, si no tus cambios anteriores.
      let own = cuptByDay[day] || null;
      if (!own && !+doc.CUPT_USD) { for (const d of cdays) { if (d <= day) own = cuptByDay[d]; else break; } }
      const usd = +doc.USD || null, usdt = +doc.USDT || usd, cupt = own || +doc.CUPT_USD || null;
      return { CUP: 1, USD: usd, EUR: +doc.EUR || null, USDT: usdt, USDC: usdt, CLA: +doc.CLA || null, CUPT: usd && cupt ? usd / cupt : null, CUPT_USD: cupt, cuptOwn: !!cuptByDay[day], date: doc._date };
    };
  }
  // Valor en CUP de un mapa de costo o de una cantidad; null si falta una tasa.
  function cupValue(map, R) {
    let s = 0;
    for (const k in map) { const r = R && R[k]; if (!r) return null; s += map[k] * r; }
    return s;
  }
  function toUSD(profit, R) {
    const ks = Object.keys(profit).filter(k => Math.abs(profit[k]) > EPS);
    if (!ks.length) return 0;
    if (ks.length === 1 && ks[0] === "USD") return profit.USD;
    const v = cupValue(profit, R);
    if (v == null || !R || !R.USD) return null;
    return v / R.USD;
  }

  function replay(opsIn, ratesByDate, cfg) {
    const ops = [...opsIn].sort((a, b) => (a.t - b.t) || ((a.created || 0) - (b.created || 0)) || (String(a.id) < String(b.id) ? -1 : 1));
    // Tasa de CUP por transferencia que sale de tus cambios entre USD y CUP por transferencia de cada día.
    const tally = {};
    for (const op of ops) if (op.type === "cambio" && ((op.giveCur === "USD" && op.getCur === "CUPT") || (op.giveCur === "CUPT" && op.getCur === "USD"))) {
      const d = dayOf(op.t), t = (tally[d] ||= { cupt: 0, usd: 0 });
      if (op.giveCur === "USD") { t.usd += +op.giveAmt; t.cupt += +op.getAmt; } else { t.cupt += +op.giveAmt; t.usd += +op.getAmt; }
    }
    const pairedBuys = new Set();
    for (const op of ops) for (const k of op.pick || []) if (String(k).startsWith("op:")) pairedBuys.add(k.slice(3));
    const cuptByDay = {};
    for (const d in tally) if (tally[d].usd > 0) cuptByDay[d] = tally[d].cupt / tally[d].usd;
    const rateOn = rateTable(ratesByDate, cuptByDay);
    const lots = Object.fromEntries(CURS.map(c => [c, []]));
    const deficit = Object.fromEntries(CURS.map(c => [c, 0]));
    const recv = []; let credit = 0; const creditBy = {}; const ck = op => op.contact || "";
    // Si el contacto te había pagado de más, ese saldo a favor cubre primero lo nuevo que te debe.
    const useCredit = z => { const c = creditBy[z.contact] || 0; if (c <= EPS) return; const part = Math.min(c, z.left); z.left = r6(z.left - part); creditBy[z.contact] = r6(c - part); credit = r6(credit - part); };
    const payables = [];
    const cliRecv = [], cliOwe = [];
    let sink = null;
    const sameWho = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
    const attr = [];
    const res = {};
    const R0 = { CUP: 1 };
    let seq = 0;

    // Lo que cada operación movió de verdad en cada caja (para el tarjetero).
    const flow = (id, cur, q) => { if (!id) return; const f = (result(id).flow ||= {}); f[cur] = r6((f[cur] || 0) + q); };
    const result = id => (res[id] ||= { profit: {}, usd: 0, missing: false, gen: {}, genUSD: 0, genMissing: false, warn: [], info: [] });
    // Ganancia realizada en la operación `at`, y atribuida también al negocio que la originó.
    function realize(at, origin, profit, R) {
      const a = result(at);
      addTo(a.profit, profit);
      attr.push({ at, origin: origin || at, profit });
      if (origin && origin !== at) { const o = result(origin); addTo(o.gen, profit); }
    }
    // Cerrar una porción: recibir `qty` de `cur` a cambio de algo que costó `cost`.
    function closeProfit(qty, cur, cost, R) {
      const ks = Object.keys(cost);
      if (ks.length === 1 && ks[0] === key(cur)) return { [cur]: qty - cost[ks[0]] };
      const a = cupValue({ [cur]: qty }, R), b = cupValue(cost, R);
      if (a == null || b == null) return null;
      return { CUP: a - b };
    }
    function addLot(cur, qty, cost, origin, src, t, opId, R) {
      if (qty <= EPS) return;
      // Lo que el cliente quedó debiendo no entra a la caja: se guarda aparte con su costo hasta que pague.
      if (sink && sink.cur === cur) { sink.items.push({ qty, cost, origin, src }); return; }
      flow(opId, cur, qty);
      // Lo comprado en una compra y venta es para su venta: no tapa faltantes de antes (si no, la venta toma otro costo).
      if (deficit[cur] > EPS && !pairedBuys.has(opId)) {
        const cover = Math.min(deficit[cur], qty), f = cover / qty;
        const part = scale(cost, f);
        if (!isSelf(part, cur, cover)) {
          const p = closeProfit(cover, cur, part, R);
          if (p) realize(opId, origin, p, R); else result(opId).missing = true;
        }
        deficit[cur] = r6(deficit[cur] - cover);
        cost = scale(cost, 1 - f); qty = r6(qty - cover);
        if (qty <= EPS) return;
      }
      lots[cur].push({ id: opId + ":" + (seq++), cur, qty, cost, origin, src, t });
    }
    function take(cur, qty, pick, opId) {
      flow(opId, cur, -qty);
      const pieces = [];
      let rem = qty;
      const order = [];
      for (const k of pick || []) {
        // "op:ID" = lo que entró con esa operación (compra y venta en un solo paso).
        if (String(k).startsWith("op:")) { const pre = k.slice(3) + ":"; for (const l of lots[cur]) if (l.id.startsWith(pre) && !order.includes(l)) order.push(l); continue; }
        const l = lots[cur].find(x => x.id === k); if (l && !order.includes(l)) order.push(l);
      }
      // Automático: primero lo comprado (lotes con costo), del más antiguo al más nuevo; el dinero propio al final.
      // El saldo que pusiste tú (aportes y conteo) también va al final, aunque tenga costo en otra moneda.
      for (const l of lots[cur]) if (!order.includes(l) && !isSelf(l.cost, cur, l.qty) && l.src !== "Aporte") order.push(l);
      for (const l of lots[cur]) if (!order.includes(l)) order.push(l);
      for (const l of order) {
        if (rem <= EPS) break;
        const q = Math.min(l.qty, rem), f = q / l.qty;
        pieces.push({ qty: q, cost: scale(l.cost, f), origin: l.origin, src: l.src, carry: !!l.carry });
        l.cost = scale(l.cost, 1 - f); l.qty = r6(l.qty - q); rem = r6(rem - q);
      }
      lots[cur] = lots[cur].filter(l => l.qty > EPS);
      if (rem > EPS) {
        deficit[cur] = r6(deficit[cur] + rem);
        pieces.push({ qty: rem, cost: { [key(cur)]: rem }, origin: null, src: "faltante" });
        result(opId).warn.push("No había " + NAMES[cur] + " suficiente en caja: faltaron " + fmt(rem) + ".");
      }
      return pieces;
    }

    for (const op of ops) {
      const R = rateOn(dayOf(op.t)) || R0;
      const r = result(op.id);
      r.day = dayOf(op.t);
      try {
        if (op.type === "aporte") {
          const amt = +op.amt;
          if (op.dir === "out") take(op.cur, amt, null, op.id);
          else {
            // Un saldo inicial de USDT/USDC se toma a costo 1 a 1 en USD, salvo que se indique otro costo.
            const cost = op.costAmt > 0 && op.costCur ? { [key(op.costCur)]: +op.costAmt } : STABLE.has(op.cur) ? { USD: amt } : { [key(op.cur)]: amt };
            addLot(op.cur, amt, cost, op.id, "Aporte", op.t, op.id, R);
          }
        } else if (op.type === "cambio") {
          const g = +op.giveAmt, w = +op.getAmt;
          if (!(g > 0) || !(w > 0)) throw new Error("montos");
          const pieces = take(op.giveCur, g, op.pick, op.id);
          const label = op.who ? op.who : "Cambio";
          if (op.pend === "get") sink = { cur: op.getCur, items: [] };
          for (const p of pieces) {
            const share = w * p.qty / g;
            const carry = (op.carry || op.via) && !isSelf(p.cost, op.giveCur, p.qty);
            if (carry && HOME.has(op.getCur)) {
              // Comprado vía transferencia con cripto: esos USD guardan el costo de la cripto y la ganancia
              // sale cuando se usen (en un Zelle o al cambiarlos por USDT), no al comprarlos.
              addLot(op.getCur, share, p.cost, p.origin || op.id, label, op.t, op.id, R);
              const nl = lots[op.getCur][lots[op.getCur].length - 1]; if (nl && nl.id.startsWith(op.id + ":")) nl.carry = true;
            } else if (isSelf(p.cost, op.giveCur, p.qty) || key(op.giveCur) === key(op.getCur) || !HOME.has(op.getCur)) {
              // Compra (o paso USDT↔USDC): el costo viaja con el nuevo lote.
              addLot(op.getCur, share, p.cost, isSelf(p.cost, op.giveCur, p.qty) ? op.id : (p.origin || op.id), label, op.t, op.id, R);
            } else {
              // Venta de algo que tenía costo: aquí se realiza la ganancia.
              const pr = closeProfit(share, op.getCur, p.cost, R);
              if (pr) realize(op.id, p.origin, pr, R); else { r.missing = true; if (p.origin) result(p.origin).genMissing = true; }
              addLot(op.getCur, share, { [key(op.getCur)]: share }, null, label, op.t, op.id, R);
            }
          }
          if (sink) { cliRecv.push({ opId: op.id, who: op.who || "", cur: op.getCur, amt: w, left: w, items: sink.items, t: op.t }); sink = null; }
          if (op.pend === "give") { cliOwe.push({ opId: op.id, who: op.who || "", cur: op.giveCur, amt: g, left: g, t: op.t }); flow(op.id, op.giveCur, g); }
        } else if (op.type === "cobrocli") {
          // El cliente paga lo que debía: entra a la caja con el costo que traía.
          const amt = +op.amt, cur = op.cur; let rem = amt;
          if (!(amt > 0)) throw new Error("monto");
          for (const d of cliRecv) {
            if (rem <= EPS) break;
            if (d.left <= EPS || d.cur !== cur || (op.who && !sameWho(d.who, op.who))) continue;
            const part = Math.min(rem, d.left), f = part / d.amt;
            for (const it of d.items) addLot(cur, it.qty * f, scale(it.cost, f), it.origin, it.src, op.t, op.id, R);
            d.left = r6(d.left - part); rem = r6(rem - part);
            r.info.push({ cambio: d.opId, part });
          }
          if (rem > EPS) { addLot(cur, rem, { [key(cur)]: rem }, op.id, "Cobro", op.t, op.id, R); r.warn.push("Cobraste " + fmt(rem) + " " + cur + " más de lo que debía."); }
        } else if (op.type === "pagocli") {
          // Le pagas al cliente lo que le quedaste debiendo: ya estaba apartado de la caja.
          const amt = +op.amt, cur = op.cur; let rem = amt;
          if (!(amt > 0)) throw new Error("monto");
          for (const d of cliOwe) {
            if (rem <= EPS) break;
            if (d.left <= EPS || d.cur !== cur || (op.who && !sameWho(d.who, op.who))) continue;
            const part = Math.min(rem, d.left); d.left = r6(d.left - part); rem = r6(rem - part);
            flow(op.id, cur, -part);
            r.info.push({ cambio: d.opId, part });
          }
          if (rem > EPS) { take(cur, rem, null, op.id); r.warn.push("Le pagaste " + fmt(rem) + " " + cur + " más de lo que le debías."); }
        } else if (op.type === "gasto") {
          // Gasto del negocio: sale de la caja y se resta de la ganancia.
          const amt = +op.amt, cur = op.cur || "USD";
          if (!(amt > 0)) throw new Error("monto");
          take(cur, amt, null, op.id);
          realize(op.id, op.id, { [key(cur)]: -amt }, R);
        } else if (op.type === "zelle" && op.opening) {
          // Lo que el contacto ya te debía el día del conteo: no sale dinero de ninguna caja; se toma a costo 1 a 1.
          const owed = +op.owed;
          if (!(owed > 0)) throw new Error("monto");
          r.info.push({ paid: 0, owed, pays: "USD", opening: true });
          recv.push({ opId: op.id, owed, left: owed, cost: { USD: owed }, t: op.t, amount: owed, opening: true, contact: ck(op) }); useCredit(recv[recv.length - 1]);
        } else if (op.type === "ajdeuda") {
          // Ajuste: el contacto debe menos de lo que decía la app. Baja la deuda sin mover cajas.
          let rem = +op.amt;
          for (const z of recv) { if (rem <= EPS) break; if (z.left <= EPS || z.contact !== ck(op)) continue; const part = Math.min(rem, z.left); z.left = r6(z.left - part); rem = r6(rem - part); }
        } else if (op.type === "zelle") {
          const amount = +op.amount, pct = +op.pct || 0, cpct = +op.cpct || 0, pays = op.pays || "USD";
          const paid = amount / (1 + pct / 100), owed = op.cmode === "div" ? amount / (1 + cpct / 100) : amount * (1 - cpct / 100);
          r.info.push({ paid, owed, pays, later: !!op.later });
          const cost = {};
          if (op.later) {
            // Al gestor se le paga después: queda la deuda y el costo es lo que se le debe.
            addTo(cost, { [key(pays)]: paid });
            payables.push({ opId: op.id, agentId: op.agentId || "", name: op.agentName || "", pays, owed: paid, left: paid, t: op.t, amount });
          } else for (const p of take(pays, paid, op.pick, op.id)) {
            if (isSelf(p.cost, pays, p.qty) || key(pays) === "USDT" || p.carry) addTo(cost, p.cost);
            else {
              const pr = closeProfit(p.qty, pays, p.cost, R);
              if (pr) realize(op.id, p.origin, pr, R); else r.missing = true;
              addTo(cost, { [key(pays)]: p.qty });
            }
          }
          recv.push({ opId: op.id, owed, left: owed, cost, t: op.t, amount, contact: ck(op) }); useCredit(recv[recv.length - 1]);
        } else if (op.type === "deudagestor") {
          // Lo que ya le debías a un gestor al contar (o un ajuste): no mueve ninguna caja.
          const amt = +op.amt, cur = op.cur || "USD";
          if (amt > 0) payables.push({ opId: op.id, agentId: op.agentId || "", name: op.agentName || "", pays: cur, owed: amt, left: amt, t: op.t, amount: 0, opening: true });
          else { let rem = -amt; for (const d of payables) { if (rem <= EPS) break; if (d.left <= EPS || d.agentId !== (op.agentId || "")) continue; const part = Math.min(rem, d.left); d.left = r6(d.left - part); rem = r6(rem - part); } }
        } else if (op.type === "pagogestor") {
          const amt = +op.amt, cur = op.cur || "USD";
          if (!(amt > 0)) throw new Error("monto");
          for (const p of take(cur, amt, op.pick, op.id)) {
            if (!isSelf(p.cost, cur, p.qty) && key(cur) !== "USDT") { const pr = closeProfit(p.qty, cur, p.cost, R); if (pr) realize(op.id, p.origin, pr, R); else r.missing = true; }
          }
          let rem = amt;
          for (const d of payables) {
            if (rem <= EPS) break;
            if (d.left <= EPS || (op.agentId && d.agentId !== op.agentId)) continue;
            const part = Math.min(rem, d.left);
            d.left = r6(d.left - part); rem = r6(rem - part);
            r.info.push({ zelle: d.opId, part });
          }
          if (rem > EPS) r.warn.push("Le pagaste " + fmt(rem) + " " + cur + " más de lo que se le debía.");
        } else if (op.type === "pago") {
          let rem = +op.amt;
          const cur = op.cur || "USDT";
          for (const z of recv) {
            if (rem <= EPS) break;
            if (z.left <= EPS || z.contact !== ck(op)) continue;
            const part = Math.min(rem, z.left);
            addLot(cur, part, scale(z.cost, part / z.owed), z.opId, "Zelle", op.t, op.id, R);
            z.left = r6(z.left - part); rem = r6(rem - part);
            r.info.push({ zelle: z.opId, part });
          }
          if (rem > EPS) {
            addLot(cur, rem, { USDT: rem }, null, "Pago de más", op.t, op.id, R); credit += rem; creditBy[ck(op)] = r6((creditBy[ck(op)] || 0) + rem);
            r.warn.push("El contacto pagó " + fmt(rem) + " " + cur + " más de lo que debía; se tomó a costo 1 a 1.");
          }
        }
      } catch (e) { r.warn.push("Operación con datos incompletos."); }
    }

    // Pasar ganancias a USD con la tasa del día de cada operación.
    for (const op of ops) {
      const r = res[op.id], R = rateOn(r.day);
      const u = toUSD(r.profit, R);
      if (u == null) { r.missing = true; r.usd = 0; } else r.usd = u;
      const g = toUSD(r.gen, R);
      if (g == null) { r.genMissing = true; r.genUSD = 0; } else r.genUSD = g;
    }
    for (const a of attr) { a.day = res[a.at]?.day; a.usd = toUSD(a.profit, rateOn(a.day)); }
    const owe = payables.filter(d => d.left > EPS);
    const reserved = {}; for (const d of cliOwe) if (d.left > EPS) reserved[d.cur] = r6((reserved[d.cur] || 0) + d.left);
    const balances = Object.fromEntries(CURS.map(c => [c, r6(lots[c].reduce((s, l) => s + l.qty, 0) - deficit[c])]));
    const owed = recv.filter(z => z.left > EPS);
    return { res, lots, deficit, balances, recv: owed, owedTotal: r6(owed.reduce((s, z) => s + z.left, 0)), credit: r6(credit), creditBy, owedBy: owed.reduce((m, z) => (m[z.contact] = r6((m[z.contact] || 0) + z.left), m), {}), payables: owe, attr, rateOn, ops, cliRecv: cliRecv.filter(d => d.left > EPS), cliOwe: cliOwe.filter(d => d.left > EPS), reserved };
  }
  function fmt(v, d = 2) { return new Intl.NumberFormat("es", { maximumFractionDigits: d }).format(v); }

  const api = { CURS, NAMES, STABLE, HOME, replay, rateTable, dayOf, fmt, key };
  if (typeof module !== "undefined") module.exports = api; else root.Engine = api;
})(typeof window !== "undefined" ? window : globalThis);
