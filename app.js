{
const E = window.Engine;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (v, d = 2) => new Intl.NumberFormat("es", { maximumFractionDigits: d, minimumFractionDigits: 0 }).format(v);
const usd = v => (v < 0 ? "−" : "") + fmt(Math.abs(v), 2) + " USD";
const money = (v, c) => fmt(v, 2) + " " + c;
const parseNum = s => { s = String(s ?? "").trim().replace(/\s/g, ""); if (!s) return NaN; s = s.replace(/[.,](?=\d{3}(?:[.,]|$))/g, "").replace(",", "."); return /^-?\d*\.?\d+$/.test(s) ? parseFloat(s) : NaN; };
const pad = n => String(n).padStart(2, "0");
const localDay = (t = Date.now()) => E.dayOf(t);
const localInput = (t = Date.now()) => { const d = new Date(t); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes()); };
const dayLabel = day => { const [y, m, d] = day.split("-").map(Number); const t = localDay(), yd = localDay(Date.now() - 864e5); if (day === t) return "Hoy"; if (day === yd) return "Ayer"; return new Intl.DateTimeFormat("es", { weekday: "short", day: "numeric", month: "short" }).format(new Date(y, m - 1, d)); };
const timeLabel = t => new Intl.DateTimeFormat("es", { hour: "numeric", minute: "2-digit" }).format(new Date(t));
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const N = E.NAMES, SHORT = { CUP: "CUP", CUPT: "CUP transf.", USD: "USD", EUR: "EUR", USDT: "USDT", USDC: "USDC", CLA: "Clásica" };
const TYPES = { zelle: "Zelle", pago: "Pago del contacto", cambio: "Cambio", aporte: "Entrada / salida" };
const ymd = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); return m ? [+m[1], +m[2], +m[3]] : null; };
const whenOf = (fecha, hora) => { const d = ymd(fecha); if (!d) return Date.now(); const [hh, mm] = /^\d{1,2}:\d{2}$/.test(hora || "") ? hora.split(":").map(Number) : [12, 0]; const tt = new Date(d[0], d[1] - 1, d[2], hh, mm).getTime(); return tt > Date.now() - 60 * 864e5 ? Math.min(tt, Date.now()) : Date.now(); };

const S = { db: null, user: null, sample: null, me: null, ops: [], rates: {}, cfg: null, names: {}, calc: null, view: "inicio", box: "USDT", f: { type: "all", range: "7", who: "all" }, loaded: { ops: false, cfg: false, rates: false }, canWrite: true };
const cfg = () => ({ agents: [], cpct: 3, ...(S.cfg || {}) });

/* ---------- carga ---------- */
async function boot() {
  fillIcons();
  route();
  S.db = window.LocalDB; S.user = null; S.sample = null; S.me = null;
  const timer = setTimeout(() => { if (!S.loaded.ops) $("status").textContent = "Todavía no llegan los datos. Revisa tu conexión; se cargan solos."; }, 10000);
  S.db.collection("ops").onSnapshot(snap => { S.ops = snap.docs.map(d => ({ ...d.data(), id: d.id })); if (!snap.metadata.fromCache) { S.loaded.ops = true; clearTimeout(timer); } refresh(); }, e => fail(e));
  S.db.collection("rates").onSnapshot(snap => { const o = {}; for (const d of snap.docs) o[d.id] = { ...d.data(), _date: d.id }; S.rates = o; if (!snap.metadata.fromCache) S.loaded.rates = true; refresh(); autoRates(); }, e => fail(e));
  S.db.doc("cfg/main").onSnapshot(snap => { S.cfg = snap.exists ? { ...snap.data() } : null; if (!snap.metadata.fromCache) S.loaded.cfg = true; refresh(); }, e => fail(e));
}
function fail(e) { $("status").textContent = "Se perdió la conexión con los datos (" + (e?.code || "error") + "). Lo anotado ya está guardado."; }

let pending = false;
function refresh() { if (pending) return; pending = true; requestAnimationFrame(() => { pending = false; S.calc = E.replay(S.ops, S.rates, cfg()); renderAll(); }); }

/* ---------- tasas ---------- */
const today = () => localDay();
function ratesNow() { return S.calc?.rateOn?.(today()) || null; }
function renderRates() {
  const d = S.rates[today()], last = Object.keys(S.rates).sort().pop(), doc = d || (last && S.rates[last]);
  const el = $("rates");
  if (!doc) { el.innerHTML = '<button class="chip" data-new="tasas">Poner las tasas de hoy</button>'; return; }
  const items = [["USD", doc.USD], ["EUR", doc.EUR], ["USDT", doc.USDT], ["Zelle", doc.ZELLE], ["Clásica", doc.CLA], ["MLC", doc.MLC], ["USD transf.", ratesNow()?.CUPT_USD || doc.CUPT_USD]];
  el.innerHTML = items.filter(i => +i[1] > 0).map(([n, v]) => `<span class="rate"><span class="muted">${esc(n)}</span><b class="num">${fmt(+v, 2)}</b></span>`).join("") +
    `<button class="chip" data-new="tasas">${d ? "Tasas de hoy" : "Del " + esc(dayLabel(last).toLowerCase()) + " · poner las de hoy"}</button>`;
}
let autoTried = false;
async function autoRates() {
  // Si al abrir la app no hay tasas de hoy, se buscan una vez (la tarea de cada mañana suele dejarlas listas).
  if (autoTried || !S.loaded.rates || S.rates[today()] || !S.sample || !S.canWrite) return;
  autoTried = true;
  try { await fetchRates(); } catch {}
}
async function fetchRates() {
  if (!S.sample) throw new Error("Buscar tasas no está disponible aquí.");
  const lim = await S.sample.limits?.().catch(() => ({}));
  if (lim && lim.webSearch === false) throw new Error("La búsqueda web no está disponible en esta vista.");
  const d = today();
  const v = await S.sample.json(`Busca en la web la tasa representativa del mercado informal cubano (TRMI) que publica elTOQUE, la más reciente de hoy ${d} (si no hay de hoy, la última publicada). Valores en CUP por 1 unidad. Responde SOLO con JSON: {"fecha":"YYYY-MM-DD","USD":numero,"EUR":numero,"MLC":numero,"USDT":numero,"ZELLE":numero,"CLA":numero,"fuente":"url"}. CLA es la tarjeta Clásica. Usa null para lo que no encuentres. No inventes ni estimes números.`, { webSearch: true });
  const ok = x => typeof x === "number" && x > 20 && x < 20000 ? x : null;
  if (!v || !ok(v.USD)) throw new Error("No encontré las tasas de hoy. Puedes ponerlas a mano.");
  const day = /^\d{4}-\d{2}-\d{2}$/.test(v.fecha || "") && v.fecha <= d ? v.fecha : d;
  const prev = S.rates[day] || {};
  const doc = { USD: ok(v.USD), EUR: ok(v.EUR), MLC: ok(v.MLC), USDT: ok(v.USDT), ZELLE: ok(v.ZELLE), CLA: ok(v.CLA), source: typeof v.fuente === "string" && /^https:\/\//.test(v.fuente) ? v.fuente : "elTOQUE", via: "app", at: Date.now() };
  if (prev.CUPT_USD) doc.CUPT_USD = prev.CUPT_USD;
  else { const last = Object.keys(S.rates).sort().reverse().find(k => S.rates[k].CUPT_USD); if (last) doc.CUPT_USD = S.rates[last].CUPT_USD; }
  for (const k in doc) if (doc[k] == null) delete doc[k];
  await S.db.doc("rates/" + day).set(doc);
  return day;
}

/* ---------- vistas ---------- */
function route() { const h = location.hash.slice(1); go(["inicio", "cajas", "historial", "ajustes"].includes(h) ? h : "inicio", true); }
function go(v, quiet) {
  S.view = v;
  for (const s of document.querySelectorAll(".view")) s.classList.toggle("on", s.id === "v-" + v);
  for (const b of $("nav").children) b.classList.toggle("on", b.dataset.go === v);
  if (!quiet) { history.replaceState(null, "", "#" + v); scrollTo(0, 0); }
  renderAll();
}
addEventListener("hashchange", route);

function renderAll() {
  if (!S.calc) return;
  renderRates();
  const n = S.ops.length;
  $("status").textContent = !S.loaded.ops ? "Cargando operaciones…" : n ? "" : "Empieza anotando lo que tienes en caja con “+ Entrada o salida”.";
  names();
  if (S.view === "inicio") renderHome();
  if (S.view === "cajas") renderBoxes();
  if (S.view === "historial") renderHist();
  if (S.view === "ajustes") renderSettings();
}
async function names() {
  if (!S.user?.profiles) return;
  const ids = [...new Set(S.ops.map(o => o.by).filter(Boolean))].filter(i => !(i in S.names));
  if (ids.length) { try { const ps = await S.user.profiles(ids); for (const i of ids) S.names[i] = ps?.[i]?.name || ""; if (S.view === "historial") renderHist(); } catch {} }
  if (S.me && S.names[S.me] === undefined) { try { const ps = await S.user.profiles([S.me]); S.names[S.me] = ps?.[S.me]?.name || ""; } catch {} }
  $("who").textContent = S.me && S.names[S.me] ? S.names[S.me] : "";
}

function sumRange(from) {
  let s = 0, missing = 0;
  for (const op of S.ops) { const r = S.calc.res[op.id]; if (!r || r.day < from) continue; s += r.usd || 0; if (r.missing) missing++; }
  return { s, missing };
}
function weekStart() { const d = new Date(); d.setHours(12); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return localDay(d.getTime()); }
function monthStart() { const d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-01"; }


/* ---------- íconos ---------- */
const ICP = {
  cash: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9.5v5M18 9.5v5"/>',
  phone: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M9.5 10h5l-1.5-1.5M14.5 14h-5l1.5 1.5"/>',
  euro: '<path d="M17 6.5A6.5 6.5 0 1 0 17 17.5"/><path d="M4.5 10.5h8M4.5 13.5h8"/>',
  coinT: '<circle cx="12" cy="12" r="9"/><path d="M8.5 8.5h7M12 8.5V16"/>',
  coinC: '<circle cx="12" cy="12" r="9"/><path d="M14.8 9.2a4 4 0 1 0 0 5.6"/>',
  card: '<rect x="2.5" y="5.5" width="19" height="13" rx="2"/><path d="M2.5 10h19M6 14.5h4"/>',
  inbox: '<path d="M12 3v11M7.5 9.5 12 14l4.5-4.5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  coinCheck: '<circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/>',
  swap: '<path d="M7 4 3 8l4 4M3 8h13M17 20l4-4-4-4M21 16H8"/>',
  plusMinus: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M12 6.5v5M9.5 9h5M9.5 16h5"/>',
  plus: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  minus: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
  home: '<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
  wallet: '<path d="M5 8V6.5A1.5 1.5 0 0 1 6.5 5H17v3"/><rect x="3.5" y="8" width="17" height="11.5" rx="2"/><circle cx="16" cy="13.75" r="1.2"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  stack: '<ellipse cx="12" cy="6.5" rx="7" ry="3"/><path d="M5 6.5v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5M5 11.5v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/>',
};
const gName = n => (n || "Gestor").replace(/^Agente\b/, "Gestor");
const ico = n => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICP[n] || ""}</svg>`;
const CM = { CUP: ["cash", "amber"], CUPT: ["phone", "orange"], USD: ["cash", "green"], EUR: ["euro", "blue"], USDT: ["coinT", "teal"], USDC: ["coinC", "sky"], CLA: ["card", "violet"] };
const tile = (c, sm) => `<span class="tile ${sm ? "sm" : ""} tone-${CM[c][1]}">${ico(CM[c][0])}</span>`;
const GROUPS = [["Efectivo", ["CUP", "USD", "EUR"]], ["Transferencia y tarjeta", ["CUPT", "CLA"]], ["Cripto", ["USDT", "USDC"]]];
function toUSD(c, v) { const R = E.rateTable(S.rates)(today()); if (!R || !R.USD || !R[c]) return null; return v * R[c] / R.USD; }
function fillIcons(root = document) { for (const el of root.querySelectorAll("i[data-ic]")) el.outerHTML = ico(el.dataset.ic); }

function renderHome() {
  const t = today(), td = sumRange(t), wk = sumRange(weekStart()), mo = sumRange(monthStart());
  $("hToday").textContent = usd(td.s); $("hWeek").textContent = usd(wk.s); $("hMonth").textContent = usd(mo.s);
  const todays = S.ops.filter(o => localDay(o.t) === t).sort((a, b) => b.t - a.t);
  $("hCount").textContent = todays.length;
  const al = [];
  if (S.calc.owedTotal > 0) al.push(`<div class="alert"><span>Te debe tu contacto<br><span class="muted">${S.calc.recv.length} Zelle sin cobrar</span></span><b class="num">${money(S.calc.owedTotal, "USDT")}</b></div>`);
  for (const c of E.CURS) if (S.calc.balances[c] < -1e-6) al.push(`<div class="alert"><span>Caja en negativo: ${esc(N[c])}<br><span class="muted">Anota la entrada que falta</span></span><b class="num bad">${money(S.calc.balances[c], SHORT[c])}</b></div>`);
  if (mo.missing) al.push(`<div class="alert"><span>${mo.missing} operación(es) sin tasa del día<br><span class="muted">Su ganancia se suma cuando haya tasa</span></span><button class="mini" data-new="tasas">Poner tasa</button></div>`);
  $("alerts").innerHTML = al.join("");
  const bs = S.calc.balances, have = E.CURS.filter(c => Math.abs(bs[c]) > 0.005);
  $("saldos").innerHTML = have.length ? have.map(c => `<button class="sal ${bs[c] < 0 ? "neg" : ""}" data-box="${c}" data-jump="1">${tile(c, true)}<span><b class="num">${fmt(bs[c], 2)}</b><em>${esc(SHORT[c])}</em></span></button>`).join("") : '<div class="empty">Todavía no hay saldos. Anota lo que tienes con “+ Entrada o salida”.</div>';
  $("todayList").innerHTML = todays.length ? todays.map(opRow).join("") : '<div class="empty">Nada anotado hoy.</div>';
}

function opTitle(op) {
  if (op.type === "zelle") return "Zelle " + money(+op.amount, "USD");
  if (op.type === "pago") return "Pago del contacto " + money(+op.amt, op.cur || "USDT");
  if (op.kind === "clasica") return "Clásica " + fmt(+op.getAmt, 2) + " · pagaste " + money(+op.giveAmt, "USD");
  if (op.type === "cambio") return money(+op.giveAmt, SHORT[op.giveCur]) + " → " + money(+op.getAmt, SHORT[op.getCur]);
  if (op.type === "aporte") return (op.dir === "out" ? "Salida " : "Entrada ") + money(+op.amt, SHORT[op.cur]);
  return "Operación";
}
function opMeta(op, r) {
  const bits = [timeLabel(op.t)];
  if (op.type === "zelle") { const i = r.info[0]; bits.push(esc(gName(op.agentName)) + " " + fmt(+op.pct) + " %"); if (i) bits.push("pagaste " + money(i.paid, i.pays)); const z = S.calc.recv.find(x => x.opId === op.id); bits.push(z ? "falta cobrar " + money(z.left, "USDT") : "cobrado"); if (op.conf) bits.push("conf. " + esc(op.conf)); }
  if (op.type === "cambio") { const rate = +op.giveAmt / +op.getAmt >= 1 ? fmt(+op.giveAmt / +op.getAmt, 4) + " " + SHORT[op.giveCur] + " por " + SHORT[op.getCur] : fmt(+op.getAmt / +op.giveAmt, 4) + " " + SHORT[op.getCur] + " por " + SHORT[op.giveCur]; bits.push(rate); if (op.who) bits.push(esc(op.who)); }
  if (op.type === "pago") bits.push(r.info.filter(i => i.zelle).length + " Zelle cubiertos");
  if (op.note) bits.push(esc(op.note));
  const by = op.by && S.names[op.by]; if (by && op.by !== S.me) bits.push("por " + esc(by));
  return bits.join(" · ");
}
function profitCell(op, r) {
  const parts = [];
  if (Math.abs(r.usd) > 0.004 || r.missing) parts.push(r.missing ? '<span class="muted">sin tasa</span>' : `<span class="${r.usd >= 0 ? "good" : "bad"}">${r.usd >= 0 ? "+" : ""}${usd(r.usd)}</span>`);
  if (Math.abs(r.genUSD) > 0.004) parts.push(`<span class="muted" style="font-size:13px;font-weight:600">dejó ${r.genUSD >= 0 ? "+" : ""}${usd(r.genUSD)}</span>`);
  else if (op.type === "zelle" || (op.type === "cambio" && Object.keys(r.profit).length === 0)) parts.push('<span class="muted" style="font-size:13px;font-weight:600">' + (op.type === "zelle" ? "ganancia al vender" : "") + "</span>");
  return parts.join("<br>");
}
function opRow(op) {
  const r = S.calc.res[op.id] || { info: [], warn: [], usd: 0, genUSD: 0, profit: {} };
  const ti = op.type === "zelle" ? ["inbox", "violet"] : op.type === "pago" ? ["coinCheck", "teal"] : op.kind === "clasica" ? ["card", "violet"] : op.type === "cambio" ? ["swap", "amber"] : op.dir === "out" ? ["minus", "red"] : ["plus", "green"];
  return `<div class="op" data-id="${esc(op.id)}"><span class="tile sm tone-${ti[1]}">${ico(ti[0])}</span><div><div class="t">${esc(opTitle(op))}</div><div class="m">${opMeta(op, r)}</div></div><div class="p num">${profitCell(op, r)}</div>${r.warn.map(w => `<div class="w">${esc(w)}</div>`).join("")}${S.canWrite ? `<div class="acts"><button class="mini danger" data-del="${esc(op.id)}">Borrar</button></div>` : ""}</div>`;
}

function renderBoxes() {
  const b = S.calc.balances;
  let tot = 0, miss = 0;
  for (const c of E.CURS) { if (Math.abs(b[c]) < 0.005) continue; const u = toUSD(c, b[c]); if (u == null) miss++; else tot += u; }
  $("total").innerHTML = `<span class="tile">${ico("stack")}</span><div><div class="k">Todo lo que tienes</div><div class="v num">≈ ${usd(tot)}</div><small>${miss ? "Faltan tasas de hoy para " + miss + " caja(s)" : "Con las tasas de hoy"}</small></div>`;
  const box = c => { const u = c === "USD" ? null : toUSD(c, b[c]), z = Math.abs(b[c]) < 0.005; return `<button class="box tone-${CM[c][1]} ${S.box === c ? "sel" : ""} ${z ? "zero" : ""}" data-box="${c}">${tile(c)}<div><div class="n">${esc(N[c])}</div><div class="v num ${b[c] < 0 ? "bad" : ""}">${fmt(b[c], 2)}<small>${esc(c === "CUPT" ? "CUP" : c === "CLA" ? "" : c)}</small></div>${!z && u != null ? `<div class="eq num">≈ ${usd(u)}</div>` : ""}</div></button>`; };
  $("boxes").innerHTML = GROUPS.map(([g, cs]) => `<div class="grp">${g}</div><div class="boxes">${cs.map(box).join("")}</div>`).join("");
  $("owedTot").textContent = money(S.calc.owedTotal, "USDT");
  $("owedList").innerHTML = S.calc.recv.length ? S.calc.recv.map(z => { const op = S.ops.find(o => o.id === z.opId) || {}; return `<div class="lot"><div>Zelle ${money(z.amount, "USD")}<div class="m">${esc(dayLabel(localDay(z.t)))} · ${esc(gName(op.agentName))}</div></div><div class="num"><b>${money(z.left, "USDT")}</b>${z.left < z.owed - 1e-6 ? `<div class="m">de ${money(z.owed, "USDT")}</div>` : ""}</div></div>`; }).join("") : '<div class="empty">No te debe nada.</div>';
  $("lotsTitle").textContent = "Lotes de " + N[S.box];
  const lots = S.calc.lots[S.box] || [];
  $("lotsList").innerHTML = lots.length ? lots.map(l => `<div class="lot"><div>${money(l.qty, SHORT[S.box])}<div class="m">${esc(lotSrc(l))} · ${esc(dayLabel(localDay(l.t)))}</div></div><div class="num" style="text-align:end">${esc(costLabel(l))}</div></div>`).join("") : '<div class="empty">Sin lotes en esta caja.</div>';
}
function costLabel(l) { const ks = Object.keys(l.cost); if (ks.length === 1) { const c = ks[0], per = l.cost[c] / l.qty; if (c === E.key(l.cur)) return "propio"; return "costó " + money(l.cost[c], SHORT[c]) + `\n(${fmt(per, 4)} c/u)`; } return "costo mixto"; }
function lotSrc(l) { const op = S.ops.find(o => o.id === l.origin); if (op?.type === "zelle") return "Zelle " + money(+op.amount, "USD"); if (op?.type === "cambio") return "Cambio" + (op.who ? " con " + op.who : ""); if (op?.type === "aporte") return "Entrada"; return l.src || "Lote"; }

function renderHist() {
  const T = [["all", "Todo"], ["zelle", "Zelle"], ["pago", "Pagos"], ["cambio", "Cambios"], ["aporte", "Entradas"]];
  const Rg = [["1", "Hoy"], ["7", "7 días"], ["30", "30 días"], ["all", "Todo"]];
  $("fType").innerHTML = T.map(([k, n]) => `<button class="chip ${S.f.type === k ? "on" : ""}" data-ft="${k}">${n}</button>`).join("");
  $("fRange").innerHTML = Rg.map(([k, n]) => `<button class="chip ${S.f.range === k ? "on" : ""}" data-fr="${k}">${n}</button>`).join("");
  const people = [...new Set(S.ops.map(o => o.by).filter(Boolean))];
  $("fPeople").innerHTML = people.length > 1 ? [["all", "Todos"], ...people.map(p => [p, S.names[p] || "Alguien"])].map(([k, n]) => `<button class="chip ${S.f.who === k ? "on" : ""}" data-fw="${esc(k)}">${esc(n)}</button>`).join("") : "";
  const from = S.f.range === "all" ? "0000" : localDay(Date.now() - (+S.f.range - 1) * 864e5);
  const list = S.ops.filter(o => (S.f.type === "all" || o.type === S.f.type) && (S.f.who === "all" || o.by === S.f.who) && localDay(o.t) >= from).sort((a, b) => b.t - a.t);
  if (!list.length) { $("histList").innerHTML = '<div class="empty" style="margin-top:12px">No hay operaciones en este filtro.</div>'; return; }
  const groups = {};
  for (const o of list) (groups[localDay(o.t)] ||= []).push(o);
  $("histList").innerHTML = Object.keys(groups).sort().reverse().map(d => { const s = groups[d].reduce((a, o) => a + (S.calc.res[o.id]?.usd || 0), 0); return `<div class="day"><span>${esc(dayLabel(d))}</span><span class="num ${s >= 0 ? "good" : "bad"}">${s >= 0 ? "+" : ""}${usd(s)}</span></div><div class="list">${groups[d].map(opRow).join("")}</div>`; }).join("");
}

function renderSettings() {
  const c = cfg();
  const box = $("agents");
  if (document.activeElement && box.contains(document.activeElement)) return;
  box.innerHTML = c.agents.length ? c.agents.map((a, i) => `<div class="agent"><label class="f nm" style="margin:0"><span>Nombre</span><input data-ag="${i}" data-k="name" value="${esc(a.name)}"></label><label class="f" style="margin:0"><span>%</span><input data-ag="${i}" data-k="pct" inputmode="decimal" value="${esc(fmt(+a.pct || 0, 2))}"></label><label class="f" style="margin:0"><span>Le pagas en</span><select data-ag="${i}" data-k="pays"><option ${a.pays === "USD" ? "selected" : ""}>USD</option><option ${a.pays === "USDT" ? "selected" : ""}>USDT</option><option ${a.pays === "USDC" ? "selected" : ""}>USDC</option></select></label><button class="x" data-delag="${i}" aria-label="Quitar ${esc(a.name)}">×</button></div>`).join("") : '<p class="muted">Todavía no hay gestores.</p>';
  if (document.activeElement !== $("cpct")) $("cpct").value = fmt(c.cpct, 2);
  if (document.activeElement !== $("clapct")) $("clapct").value = fmt(c.claPct ?? 7, 2);
}
async function saveCfg(next) { if (!S.loaded.cfg) return; await S.db.doc("cfg/main").set(next); }

/* ---------- formularios ---------- */
let form = null;
function openSheet(kind, preset = {}) {
  if (!S.canWrite && kind !== "tasas") return;
  form = { kind, ...preset };
  clearTimeout(sheetTimer); $("sheet").classList.remove("out");
  $("sheet").classList.add("on");
  $("pane").classList.remove("hascaps");
  drawForm();
}
let sheetTimer = 0;
function closeSheet() {
  form = null;
  const s = $("sheet"); if (!s.classList.contains("on")) return;
  s.classList.add("out");
  clearTimeout(sheetTimer);
  sheetTimer = setTimeout(() => s.classList.remove("on", "out"), matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 200);
}
const head = t => `<h2>${t}<button class="x" data-close aria-label="Cerrar">×</button></h2>`;
const when = v => { if (!form.tv0) form.tv0 = localInput(); return `<label class="f"><span>Fecha y hora</span><input type="datetime-local" id="fT" value="${esc(v || form.tv0)}"></label>`; };
const curOpts = (sel, list = E.CURS) => list.map(c => `<option value="${c}" ${c === sel ? "selected" : ""}>${esc(N[c])}</option>`).join("");

function drawForm() {
  const p = $("pane"), k = form.kind, c = cfg();
  if (k === "zelle") {
    const ag = c.agents.find(a => a.id === form.agent) || c.agents[0] || { id: "", name: "Gestor", pct: 4, pays: "USD" };
    form.agent = ag.id;
    p.innerHTML = head("Nuevo Zelle") +
      `<div class="cap"><b>Leer capturas</b><p class="muted" style="margin:4px 0 8px;font-size:14px">Elige una o varias capturas: leo el monto, la fecha y el número de confirmación. La imagen no se guarda.</p><input type="file" id="capIn" accept="image/*" multiple><div id="capOut"></div></div>` +
      `<label class="f"><span>Gestor</span><select id="fAg">${c.agents.map(a => `<option value="${esc(a.id)}" ${a.id === ag.id ? "selected" : ""}>${esc(a.name)} · ${fmt(a.pct)} % en ${a.pays}</option>`).join("")}</select></label>` +
      `<div class="two"><label class="f manual"><span>Monto que llegó (USD)</span><input id="fAmt" inputmode="decimal" placeholder="104" value="${esc(form.amount ?? "")}"></label><label class="f"><span>% del gestor</span><input id="fPct" inputmode="decimal" value="${esc(form.pct ?? ag.pct)}"></label></div>` +
      `<div class="two"><label class="f"><span>% del contacto</span><input id="fCp" inputmode="decimal" value="${esc(form.cpct ?? c.cpct)}"></label><label class="f manual"><span>N.º de confirmación</span><input id="fConf" value="${esc(form.conf ?? "")}" placeholder="opcional"></label></div>` +
      `<div class="manual">` + when(form.tv) + `<div class="sum" id="fSum"></div></div><div class="err" id="fErr"></div><button class="save manual" id="fSave">Guardar Zelle</button><div id="capEnd"></div>`;
  } else if (k === "clasica") {
    p.innerHTML = head("Recoger Clásica") +
      `<p class="muted" style="margin:0 0 12px;font-size:14px">Recibes Clásica y pagas USD con el porcentaje dividiendo: 100 al 7 % → pagas 93,46. La ganancia aparece cuando cambies esa Clásica por USD (directo o pasando por USDT).</p>` +
      `<div class="two"><label class="f"><span>Clásica que recibes</span><input id="fAmt" inputmode="decimal" value="${esc(form.amt ?? "")}"></label><label class="f"><span>Porcentaje</span><input id="fPct" inputmode="decimal" value="${esc(form.pct ?? fmt(c.claPct ?? 7, 2))}"></label></div>` +
      `<label class="f"><span>Cliente</span><input id="fWho" list="whoList" value="${esc(form.who ?? "")}" placeholder="opcional"><datalist id="whoList">${[...new Set(S.ops.map(o => o.who).filter(Boolean))].map(w => `<option value="${esc(w)}">`).join("")}</datalist></label>` +
      when(form.tv) + `<div class="sum" id="fSum"></div><div class="err" id="fErr"></div><button class="save" id="fSave">Guardar</button>`;
  } else if (k === "pago") {
    p.innerHTML = head("Pago del contacto") +
      `<div class="sum">Te debe ahora<b class="num">${money(S.calc.owedTotal, "USDT")}</b><span class="muted">El pago cubre primero los Zelle más antiguos.</span></div>` +
      `<div class="two"><label class="f"><span>Monto recibido</span><input id="fAmt" inputmode="decimal" value="${esc(form.amt ?? (S.calc.owedTotal ? fmt(S.calc.owedTotal, 2) : ""))}"></label><label class="f"><span>Moneda</span><select id="fCur">${curOpts(form.cur || "USDT", ["USDT", "USDC"])}</select></label></div>` +
      when(form.tv) + `<div class="sum" id="fSum"></div><div class="err" id="fErr"></div><button class="save" id="fSave">Guardar pago</button>`;
  } else if (k === "cambio") {
    form.giveCur ||= "USDT"; form.getCur ||= "USD"; form.mode ||= "mul";
    p.innerHTML = head("Nuevo cambio") +
      `<div class="cap"><b>Leer captura de Transfermóvil</b><p class="muted" style="margin:4px 0 8px;font-size:14px">Rellena la cantidad en CUP por transferencia. Solo se guardan el monto, la fecha y el número de operación.</p><input type="file" id="tmIn" accept="image/*"><div id="tmOut" class="muted" style="font-size:14px;margin-top:6px"></div></div>` +
      `<div class="two"><label class="f"><span>Entrego</span><select id="fGc">${curOpts(form.giveCur)}</select></label><label class="f"><span>Cantidad</span><input id="fGa" inputmode="decimal" value="${esc(form.giveAmt ?? "")}"></label></div>` +
      `<div class="two"><label class="f"><span>Tarifa</span><input id="fRate" inputmode="decimal" placeholder="1,03 o 420" value="${esc(form.rate ?? "")}"></label><div class="f"><span>Se aplica</span><div class="seg" style="margin:0"><button data-mode="mul" class="${form.mode === "mul" ? "on" : ""}">× multiplica</button><button data-mode="div" class="${form.mode === "div" ? "on" : ""}">÷ divide</button></div></div></div>` +
      `<div class="two"><label class="f"><span>Recibo</span><select id="fWc">${curOpts(form.getCur)}</select></label><label class="f"><span>Cantidad</span><input id="fWa" inputmode="decimal" value="${esc(form.getAmt ?? "")}"></label></div>` +
      `<label class="f"><span>Sale del lote</span><select id="fLot"></select></label>` +
      `<label class="f"><span>Cliente o cambista</span><input id="fWho" list="whoList" value="${esc(form.who ?? "")}" placeholder="opcional"><datalist id="whoList">${[...new Set(S.ops.map(o => o.who).filter(Boolean))].map(w => `<option value="${esc(w)}">`).join("")}</datalist></label>` +
      when(form.tv) + `<div class="sum" id="fSum"></div><div class="err" id="fErr"></div><button class="save" id="fSave">Guardar cambio</button>`;
    fillLots();
  } else if (k === "aporte") {
    form.dir ||= "in";
    p.innerHTML = head("Entrada o salida de caja") +
      `<div class="seg"><button data-dir="in" class="${form.dir === "in" ? "on" : ""}">Entrada</button><button data-dir="out" class="${form.dir === "out" ? "on" : ""}">Salida</button></div>` +
      `<p class="muted" style="margin:0 0 12px;font-size:14px">${form.dir === "in" ? "Dinero que pones en el negocio: el saldo inicial o un aporte. No cuenta como ganancia. El USDT y el USDC entran a costo 1 a 1 en USD." : "Dinero que sacas del negocio. No cuenta como pérdida."}</p>` +
      `<div class="two"><label class="f"><span>Moneda</span><select id="fCur">${curOpts(form.cur || "CUP")}</select></label><label class="f"><span>Monto</span><input id="fAmt" inputmode="decimal" value="${esc(form.amt ?? "")}"></label></div>` +
      `<label class="f"><span>Nota</span><input id="fNote" value="${esc(form.note ?? "")}" placeholder="opcional"></label>` + when(form.tv) +
      `<div class="err" id="fErr"></div><button class="save" id="fSave">Guardar</button>`;
  } else if (k === "tasas") {
    const d = today(), doc = S.rates[d] || {}, last = Object.keys(S.rates).sort().pop(), prev = last ? S.rates[last] : {};
    const v = key => esc(form[key] ?? doc[key] ?? "");
    p.innerHTML = head("Tasas de hoy") +
      `<p class="muted" style="margin:0 0 12px;font-size:14px">CUP por 1 unidad. ${doc.source ? "Fuente: " + esc(doc.via === "app" || doc.via === "tarea" ? "elTOQUE" : "manual") : last ? "Últimas guardadas: " + esc(dayLabel(last).toLowerCase()) : "Aún no hay tasas guardadas."}</p>` +
      `<p style="margin:0 0 12px;font-size:14px"><a href="https://eltoque.com/" target="_blank" rel="noopener">Ver las tasas en elTOQUE</a></p>` +
      `<div class="two"><label class="f"><span>USD efectivo</span><input id="rUSD" inputmode="decimal" value="${v("USD")}" placeholder="${esc(prev.USD ?? "")}"></label><label class="f"><span>EUR</span><input id="rEUR" inputmode="decimal" value="${v("EUR")}" placeholder="${esc(prev.EUR ?? "")}"></label></div>` +
      `<div class="two"><label class="f"><span>USDT</span><input id="rUSDT" inputmode="decimal" value="${v("USDT")}" placeholder="${esc(prev.USDT ?? "")}"></label><label class="f"><span>Zelle</span><input id="rZELLE" inputmode="decimal" value="${v("ZELLE")}" placeholder="${esc(prev.ZELLE ?? "")}"></label></div>` +
      `<label class="f"><span>Clásica</span><input id="rCLA" inputmode="decimal" value="${v("CLA")}" placeholder="${esc(prev.CLA ?? "")}"></label>` +
      `<p class="muted" style="font-size:14px;margin:0 0 8px">${ratesNow()?.cuptOwn ? "Hoy la tasa de transferencia sale de tus cambios: " + fmt(ratesNow().CUPT_USD, 2) + " por USD. La de abajo solo se usa los días sin cambios." : "La tasa de transferencia sale sola de tus cambios del día entre USD y CUP por transferencia. La de abajo solo se usa los días sin cambios."}</p>` +
      `<label class="f"><span>CUP por transferencia por 1 USD (de respaldo)</span><input id="rCUPT_USD" inputmode="decimal" value="${esc(form.CUPT_USD ?? doc.CUPT_USD ?? prev.CUPT_USD ?? "")}" placeholder="por ejemplo 900"></label>` +
      `<div class="err" id="fErr"></div>${S.canWrite ? '<button class="save" id="fSave">Guardar tasas de hoy</button>' : ""}`;
  }
  calcForm();
}
function fillLots() {
  const sel = $("fLot"); if (!sel) return;
  const lots = S.calc.lots[form.giveCur] || [];
  sel.innerHTML = `<option value="">Automático: primero lo comprado, del más antiguo</option>` + lots.map(l => `<option value="${esc(l.id)}" ${form.pick === l.id ? "selected" : ""}>${esc(money(l.qty, SHORT[l.cur]) + " · " + lotSrc(l) + " · " + costLabel(l).replace("\n", " "))}</option>`).join("");
}
function readForm() {
  const v = id => $(id)?.value;
  const k = form.kind, c = cfg(), tv = v("fT"), t = tv && tv !== form.tv0 ? new Date(tv).getTime() : Date.now();
  form.tv = tv;
  if (k === "zelle") {
    const ag = c.agents.find(a => a.id === v("fAg")) || { name: "Gestor", pays: "USD" };
    if (form.agent !== ag.id) { form.agent = ag.id; $("fPct").value = fmt(ag.pct, 2); }
    Object.assign(form, { amount: v("fAmt"), pct: v("fPct"), cpct: v("fCp"), conf: v("fConf") });
    return { type: "zelle", t, agentId: ag.id, agentName: ag.name, pays: ag.pays || "USD", amount: parseNum(form.amount), pct: parseNum(form.pct), cpct: parseNum(form.cpct), conf: (form.conf || "").trim() };
  }
  if (k === "pago") { Object.assign(form, { amt: v("fAmt"), cur: v("fCur") }); return { type: "pago", t, amt: parseNum(form.amt), cur: form.cur }; }
  if (k === "clasica") {
    Object.assign(form, { amt: v("fAmt"), pct: v("fPct"), who: v("fWho") });
    const a = parseNum(form.amt), pc = parseNum(form.pct);
    return { type: "cambio", kind: "clasica", t, giveCur: "USD", giveAmt: a / (1 + pc / 100), getCur: "CLA", getAmt: a, rate: pc >= 0 ? 1 + pc / 100 : null, mode: "div", who: (form.who || "").trim() };
  }
  if (k === "cambio") {
    const giveCur = v("fGc"); if (giveCur !== form.giveCur) { form.giveCur = giveCur; form.pick = ""; fillLots(); }
    Object.assign(form, { getCur: v("fWc"), giveAmt: v("fGa"), rate: v("fRate"), pick: v("fLot"), who: v("fWho") });
    const g = parseNum(form.giveAmt), r = parseNum(form.rate);
    const w0 = parseNum($("fWa").value);
    // La cantidad que escribiste manda: si fue la que recibes, se calcula la que entregas, y al revés.
    if (form.edited === "get" && w0 > 0 && r > 0) { const gg = form.mode === "mul" ? w0 / r : w0 * r; $("fGa").value = fmt(gg, 2); form.giveAmt = $("fGa").value; }
    else if (form.edited !== "manual" && g > 0 && r > 0) { const w = form.mode === "mul" ? g * r : g / r; $("fWa").value = fmt(w, 2); }
    form.getAmt = $("fWa").value;
    const gFinal = parseNum(form.giveAmt);
    return { type: "cambio", t: form.tmT && tv === form.tv0 ? form.tmT : t, giveCur, giveAmt: gFinal, conf: form.tmConf || "", getCur: form.getCur, getAmt: parseNum(form.getAmt), rate: r || null, mode: form.mode, pick: form.pick ? [form.pick] : [], who: (form.who || "").trim() };
  }
  if (k === "aporte") { Object.assign(form, { cur: v("fCur"), amt: v("fAmt"), note: v("fNote") }); return { type: "aporte", t, dir: form.dir, cur: form.cur, amt: parseNum(form.amt), note: (form.note || "").trim() }; }
  return null;
}
function validate(op) {
  if (!op) return "";
  if (op.type === "zelle") { if (!(op.amount > 0)) return "Pon el monto que llegó."; if (!(op.pct >= 0) || !(op.cpct >= 0)) return "Revisa los porcentajes."; if (op.conf && S.ops.some(o => o.type === "zelle" && o.conf && o.conf === op.conf)) return "Ya hay un Zelle con esa confirmación."; }
  if (op.type === "pago" && !(op.amt > 0)) return "Pon el monto recibido.";
  if (op.type === "cambio" && op.kind === "clasica" && !(op.getAmt > 0)) return "Pon la Clásica que recibes.";
  if (op.type === "cambio" && op.conf && S.ops.some(o => o.conf === op.conf)) return "Esa operación de Transfermóvil ya está anotada.";
  if (op.type === "cambio") { if (!(op.giveAmt > 0) || !(op.getAmt > 0)) return "Pon lo que entregas y lo que recibes."; if (op.giveCur === op.getCur) return "Elige dos monedas distintas."; }
  if (op.type === "aporte" && !(op.amt > 0)) return "Pon el monto.";
  return "";
}
function calcForm() {
  if (!form || form.kind === "tasas") return;
  const op = readForm(), err = validate(op), sum = $("fSum");
  $("fErr").textContent = "";
  $("fSave").disabled = !!err;
  if (!sum) return;
  if (err) { sum.innerHTML = `<span class="muted">${esc(err)}</span>`; return; }
  const test = { ...op, id: "~preview", created: Date.now() + 1e9 }, calc = E.replay([...S.ops, test], S.rates, cfg()), r = calc.res[test.id];
  let h = "";
  if (op.type === "zelle") { const i = r.info[0]; h = `Pagas al gestor<b class="num">${money(i.paid, i.pays)}</b>Tu contacto te debe<b class="num">${money(i.owed, "USDT")}</b><span class="muted">La ganancia aparece cuando vendas ese USDT.</span>`; }
  if (op.type === "pago") { h = `Cubre ${r.info.filter(i => i.zelle).length} Zelle · queda debiendo<b class="num">${money(calc.owedTotal, "USDT")}</b>`; }
  if (op.kind === "clasica") { sum.innerHTML = `Pagas<b class="num">${money(op.giveAmt, "USD")}</b><span class="muted">La ganancia aparece al cambiar esta Clásica por USD.</span>` + r.warn.map(w => `<span class="bad">${esc(w)}</span>`).join(""); return; }
  if (op.type === "cambio") {
    const ef = op.getAmt / op.giveAmt;
    h = `Tarifa efectiva<b class="num">${ef >= 1 ? "1 " + SHORT[op.giveCur] + " = " + fmt(ef, 4) + " " + SHORT[op.getCur] : "1 " + SHORT[op.getCur] + " = " + fmt(1 / ef, 4) + " " + SHORT[op.giveCur]}</b>`;
    h += r.missing ? `<span class="muted">Ganancia: falta la tasa del día para calcularla.</span>` : Math.abs(r.usd) > 0.004 ? `Ganancia de este cambio<b class="num ${r.usd >= 0 ? "good" : "bad"}">${r.usd >= 0 ? "+" : ""}${usd(r.usd)}</b>` : `<span class="muted">Es una compra: la ganancia se verá cuando vendas.</span>`;
  }
  for (const w of r.warn) h += `<span class="bad">${esc(w)}</span>`;
  sum.innerHTML = h;
}
async function saveForm() {
  const btn = $("fSave"); if (btn.disabled) return;
  if (form.kind === "tasas") return saveRates();
  const op = readForm(), err = validate(op);
  if (err) { $("fErr").textContent = err; return; }
  btn.disabled = true; btn.textContent = "Guardando…";
  try {
    const id = newId();
    const doc = { ...op, by: S.me || null, created: Date.now() };
    for (const k in doc) if (doc[k] === "" || doc[k] == null || (Array.isArray(doc[k]) && !doc[k].length)) delete doc[k];
    await S.db.collection("ops").doc(id).set(doc);
    closeSheet();
  } catch (e) { btn.disabled = false; btn.textContent = "Guardar"; $("fErr").textContent = e?.code === "quota_exceeded" ? "El teléfono no tiene espacio para guardar más: descarga una copia." : "No se pudo guardar. Inténtalo de nuevo."; }
}
async function saveRates() {
  const d = today(), prev = S.rates[d] || {}, doc = { ...prev };
  delete doc._date;
  for (const k of ["USD", "EUR", "USDT", "ZELLE", "CLA", "CUPT_USD"]) { const n = parseNum($("r" + k).value); if (n > 0) doc[k] = n; else if ($("r" + k).value.trim() === "") delete doc[k]; }
  if (!(doc.USD > 0)) { $("fErr").textContent = "Pon al menos la tasa del USD."; return; }
  doc.via = prev.via === "app" || prev.via === "tarea" ? prev.via : "manual"; doc.at = Date.now();
  $("fSave").disabled = true;
  try { await S.db.doc("rates/" + d).set(doc); closeSheet(); } catch { $("fSave").disabled = false; $("fErr").textContent = "No se pudo guardar."; }
}

/* ---------- capturas ---------- */
async function readCaptures(files) {
  const out = $("capOut");
  form.caps = [];
  out.innerHTML = '<p class="muted">Leyendo la captura…</p>';
  if (!window.OCR || !window.Tesseract) { out.innerHTML = '<p class="bad">El lector no cargó. Abre la app con internet una vez y vuelve a intentarlo, o escribe el monto a mano.</p>'; return; }
  for (const f of files) {
    try {
      const r = await OCR.read(f, m => { out.innerHTML = `<p class="muted">${esc(m)} (${form.caps.length + 1} de ${files.length})</p>`; });
      const amount = r.kind === "zelle" ? r.amount : null;
      const t = whenOf(r.date, r.time);
      form.caps.push({ ok: amount != null, amount, conf: r.conf || "", t, dated: !!ymd(r.date), name: f.name });
    } catch (e) { form.caps.push({ ok: false, amount: null, conf: "", t: Date.now(), name: f.name, err: navigator.onLine ? "no se pudo leer (" + String(e?.message || e || "error").slice(0, 80) + ")" : "sin internet para descargar el lector" }); }
  }
  drawCaps();
}
async function readTransfer(f) {
  const out = $("tmOut");
  try {
    const r = await OCR.read(f, m => { out.textContent = m; });
    if (r.kind !== "transfer" || !r.amount) { out.textContent = "No pude leer el monto. Escríbelo a mano."; return; }
    const amt = r.amount, conf = r.conf || "";
    form.tmT = ymd(r.date) ? whenOf(r.date, r.time) : null; form.tmConf = conf;
    if (r.sent !== false) { form.giveCur = "CUPT"; form.giveAmt = fmt(amt, 2); form.edited = "give"; } else { form.getCur = "CUPT"; form.getAmt = fmt(amt, 2); form.edited = "get"; }
    drawForm();
    const rep = conf && S.ops.some(o => o.conf === conf);
    $("tmOut").innerHTML = `${r.sent !== false ? "Enviaste" : "Recibiste"} ${esc(money(amt, "CUP"))} por transferencia${form.tmT ? " · " + esc(dayLabel(localDay(form.tmT))) : ""}${conf ? " · op. " + esc(conf) : ""}${rep ? ' · <span class="bad">esta operación ya está anotada</span>' : ""}. Revisa los datos antes de guardar.`;
  } catch (e) { out.textContent = "No se pudo leer. Escribe el monto a mano."; }
}
function drawCaps() {
  const out = $("capOut"), caps = form.caps || [];
  const dup = c => c.conf && (S.ops.some(o => o.type === "zelle" && o.conf === c.conf) || caps.filter(x => x.conf === c.conf).length > 1);
  // Sin confirmación no se puede saber si ya se anotó: aviso si hay otro Zelle del mismo monto ese día.
  const maybe = c => !c.conf && (S.ops.some(o => o.type === "zelle" && +o.amount === parseNum(c.amount) && localDay(o.t) === localDay(c.t)) || caps.filter(x => x !== c && parseNum(x.amount) === parseNum(c.amount) && localDay(x.t) === localDay(c.t)).length > 0);
  out.innerHTML = caps.map((c, i) => `<div class="caprow"><label class="f" style="margin:0"><span>${esc(c.err ? c.name + ": " + c.err : c.ok ? "Monto" : "Revisa el monto")}</span><input data-cap="${i}" data-k="amount" inputmode="decimal" value="${c.amount ?? ""}"></label><label class="f" style="margin:0"><span>${dup(c) ? '<span class="bad">Confirmación repetida</span>' : maybe(c) ? '<span class="bad">¿Repetido? mismo monto y día</span>' : "Confirmación"}</span><input data-cap="${i}" data-k="conf" value="${esc(c.conf)}"></label><button class="x" data-capdel="${i}" aria-label="Quitar captura">×</button></div><p class="muted" style="font-size:13px;margin:2px 0 0">${esc(c.dated ? dayLabel(localDay(c.t)) : "Sin fecha en la captura: se pone hoy")}</p>`).join("") +
    (caps.length ? `<p class="muted" style="font-size:13px;margin:8px 0 0">Revisa el monto. Elige el gestor abajo y toca Guardar.</p>` : "");
  $("pane").classList.toggle("hascaps", caps.length > 0);
  $("capEnd").innerHTML = caps.length ? `<button class="save" id="capSave">Guardar ${caps.length === 1 ? "Zelle" : caps.length + " Zelle"}</button>` : "";
}
async function saveCaps() {
  const caps = form.caps || [], base = readForm();
  for (const c of caps) { if (!(parseNum(c.amount) > 0)) { $("fErr").textContent = "Falta el monto en una captura."; return; } }
  const confs = caps.map(c => c.conf).filter(Boolean);
  if (confs.some((c, i) => confs.indexOf(c) !== i || S.ops.some(o => o.type === "zelle" && o.conf === c))) { $("fErr").textContent = "Hay una confirmación repetida: quita esa captura."; return; }
  $("capSave").disabled = true;
  try {
    for (const c of caps) {
      const doc = { ...base, amount: parseNum(c.amount), conf: c.conf || undefined, t: c.t, by: S.me || null, created: Date.now() };
      for (const k in doc) if (doc[k] === "" || doc[k] == null) delete doc[k];
      await S.db.collection("ops").doc(newId()).set(doc);
    }
    closeSheet();
  } catch { $("capSave").disabled = false; $("fErr").textContent = "No se pudieron guardar todas. Revisa el historial antes de repetir."; }
}

/* ---------- copias ---------- */
let pendingImport = null;
async function importBackup(file, input) {
  const msg = $("copyMsg"), text = await file.text();
  input.value = "";
  let next = null;
  try { const j = JSON.parse(text); if (j && j.docs && typeof j.docs === "object") next = { docs: j.docs }; } catch {}
  if (!next) {
    // Texto copiado desde la versión de Claude ("Copiar operaciones"): trae las operaciones después de DATOS.
    const k = text.lastIndexOf("DATOS");
    try { const ops = JSON.parse(text.slice(k + 5).trim()); if (Array.isArray(ops)) { const docs = { ...S.db.dump().docs }; let n = 0; for (const o of ops) if (o && o.id && o.type && !docs["ops/" + o.id]) { const { id, by, ...rest } = o; docs["ops/" + id] = rest; n++; } next = { docs, merged: n }; } } catch {}
  }
  if (!next) { msg.textContent = "Ese archivo no es una copia de la Caja."; return; }
  const count = Object.keys(next.docs).filter(p => p.startsWith("ops/")).length;
  pendingImport = next;
  msg.innerHTML = next.merged != null ? `Se agregarán ${next.merged} operaciones nuevas. <button class="mini" id="doImport">Agregar</button>` : `Esto reemplaza lo que hay ahora (${S.ops.length} operaciones) por la copia (${count} operaciones). <button class="mini danger" id="doImport">Reemplazar</button>`;
}

/* ---------- eventos ---------- */
document.addEventListener("click", async e => {
  const t = e.target.closest("button");
  if (!t) { const row = e.target.closest(".op"); if (row) row.classList.toggle("open"); return; }
  if (t.dataset.go) return go(t.dataset.go);
  if (t.dataset.new) return openSheet(t.dataset.new);
  if (t.hasAttribute("data-close")) return closeSheet();
  if (t.dataset.box) { S.box = t.dataset.box; if (t.dataset.jump) go("cajas"); return renderBoxes(); }
  if (t.dataset.ft) { S.f.type = t.dataset.ft; return renderHist(); }
  if (t.dataset.fr) { S.f.range = t.dataset.fr; return renderHist(); }
  if (t.dataset.fw) { S.f.who = t.dataset.fw; return renderHist(); }
  if (t.dataset.mode) { form.mode = t.dataset.mode; for (const b of t.parentElement.children) b.classList.toggle("on", b === t); return calcForm(); }
  if (t.dataset.dir) { form.dir = t.dataset.dir; readForm(); return drawForm(); }
  if (t.id === "fSave") return saveForm();
  if (t.id === "capSave") return saveCaps();
  if (t.dataset.capdel) { form.caps.splice(+t.dataset.capdel, 1); return drawCaps(); }
  if (t.id === "fFetch") { t.disabled = true; t.textContent = "Buscando…"; try { const d = await fetchRates(); t.textContent = "Listo: tasas del " + dayLabel(d).toLowerCase(); drawForm(); } catch (er) { t.disabled = false; t.textContent = "Buscar las de elTOQUE ahora"; $("fErr").textContent = er?.code === "not_granted" ? "Hace falta permitir que la app consulte a Claude." : er?.message || "No se pudo buscar."; } return; }
  if (t.dataset.del) {
    if (t.dataset.sure) { t.disabled = true; try { await S.db.collection("ops").doc(t.dataset.del).delete(); } catch { t.textContent = "No se pudo borrar"; } return; }
    t.dataset.sure = "1"; t.textContent = "¿Seguro? Toca otra vez para borrar"; setTimeout(() => { if (t.isConnected) { delete t.dataset.sure; t.textContent = "Borrar"; } }, 4000); return;
  }
  if (t.id === "addAgent") { const c = cfg(); await saveCfg({ ...c, agents: [...c.agents, { id: newId(), name: "Gestor " + (c.agents.length + 1), pct: 4, pays: "USD" }] }); return; }
  if (t.dataset.delag) { const c = cfg(), i = +t.dataset.delag; if (!t.dataset.sure) { t.dataset.sure = 1; t.textContent = "?"; t.setAttribute("aria-label", "Toca otra vez para quitar"); return; } await saveCfg({ ...c, agents: c.agents.filter((_, j) => j !== i) }); return; }
  if (t.id === "doImport" && pendingImport) { try { S.db.replace(pendingImport); $("copyMsg").textContent = "Copia cargada."; } catch (e) { $("copyMsg").textContent = e.message; } pendingImport = null; return; }
  if (t.id === "dlBackup") { const blob = new Blob([JSON.stringify({ app: "caja-del-negocio", v: 1, at: new Date().toISOString(), ...S.db.dump() })], { type: "application/json" }); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "caja-copia-" + localDay() + ".json"; document.body.appendChild(a); a.click(); a.remove(); $("copyMsg").textContent = "Copia descargada. Guárdala fuera del teléfono también."; return; }
  if (t.id === "copyAll") { const rows = [["fecha", "tipo", "detalle", "ganancia USD"], ...[...S.ops].sort((a, b) => a.t - b.t).map(o => [new Date(o.t).toLocaleString("es"), TYPES[o.type] || o.type, opTitle(o), fmt(S.calc.res[o.id]?.usd || 0, 2)])]; try { await navigator.clipboard.writeText(rows.map(r => r.join("\t")).join("\n") + "\n\nDATOS\n" + JSON.stringify(S.ops)); $("copyMsg").textContent = "Copiado."; } catch { $("copyMsg").textContent = "No se pudo copiar."; } return; }
});
$("sheet").addEventListener("click", e => { if (e.target.id === "sheet") closeSheet(); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && form) closeSheet(); });
document.addEventListener("input", e => {
  const el = e.target;
  if (el.id === "fWa") form.edited = parseNum($("fRate")?.value) > 0 ? "get" : "manual";
  if (el.id === "fGa") form.edited = "give";
  if (el.dataset.cap) { form.caps[+el.dataset.cap][el.dataset.k] = el.value; return; }
  if (form && $("pane").contains(el)) calcForm();
});
document.addEventListener("change", async e => {
  const el = e.target;
  if (el.id === "capIn" && el.files.length) return readCaptures([...el.files]);
  if (el.id === "upBackup" && el.files.length) return importBackup(el.files[0], el);
  if (el.id === "tmIn" && el.files.length) return readTransfer(el.files[0]);
  if (form && $("pane").contains(el) && el.tagName === "SELECT") calcForm();
  if (el.dataset.ag !== undefined) {
    const c = cfg(), i = +el.dataset.ag, a = { ...c.agents[i] }, k = el.dataset.k;
    a[k] = k === "pct" ? (parseNum(el.value) >= 0 ? parseNum(el.value) : a.pct) : el.value.trim() || a[k];
    const agents = c.agents.map((x, j) => (j === i ? a : x));
    await saveCfg({ ...c, agents });
  }
  if (el.id === "clapct") { const n = parseNum(el.value); if (n >= 0 && n < 50) await saveCfg({ ...cfg(), claPct: n }); }
  if (el.id === "cpct") { const n = parseNum(el.value); if (n >= 0 && n < 50) await saveCfg({ ...cfg(), cpct: n }); }
});

/* Mantener un formulario abierto si la app se actualiza mientras escribes. */


boot();
}
