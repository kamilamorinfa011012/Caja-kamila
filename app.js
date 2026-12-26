{
const E = window.Engine;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (v, d = 2) => new Intl.NumberFormat("es", { maximumFractionDigits: d, minimumFractionDigits: 0 }).format(v);
const usd = v => (v < 0 ? "−" : "") + fmt(Math.abs(v), 2) + " USD";
// Los pesos (CUP y CUP por transferencia) se muestran sin decimales; las divisas con 2.
const isPeso = c => /^CUP/.test(String(c || ""));
const money = (v, c) => fmt(isPeso(c) ? Math.round(v) : v, isPeso(c) ? 0 : 2) + " " + c;
const fmtR = v => fmt(v, v >= 50 ? 0 : 4);
const fmtC = (v, c) => fmt(isPeso(c) ? Math.round(v) : v, isPeso(c) ? 0 : 2);
// Números como los escribes en Cuba: la coma es decimal ("97,439" = 97,439); el punto con 3 cifras es de miles ("111.080").
// Si hay punto y coma juntos, el último es el decimal ("111.080,46" o "111,080.46").
const parseNum = s => {
  s = String(s ?? "").trim().replace(/[\s\u00a0\u202f]/g, ""); if (!s) return NaN;
  const lc = s.lastIndexOf(","), ld = s.lastIndexOf(".");
  if (lc >= 0 && ld >= 0) { const dec = lc > ld ? "," : "."; s = s.split(dec === "," ? "." : ",").join(""); s = s.replace(dec, "."); }
  else if (lc >= 0) { s = (s.match(/,/g).length > 1) ? s.replace(/,/g, "") : s.replace(",", "."); }
  else if (ld >= 0) { const parts = s.split("."); if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3 && parts[0].length <= 3 && parts[0] !== "0")) s = parts.join(""); }
  return /^-?\d*\.?\d+$/.test(s) ? parseFloat(s) : NaN;
};
const pad = n => String(n).padStart(2, "0");
const localDay = (t = Date.now()) => E.dayOf(t);
const localInput = (t = Date.now()) => { const d = new Date(t); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes()); };
const dayLabel = day => { const [y, m, d] = day.split("-").map(Number); const t = localDay(), yd = localDay(Date.now() - 864e5); if (day === t) return "Hoy"; if (day === yd) return "Ayer"; return new Intl.DateTimeFormat("es", { weekday: "short", day: "numeric", month: "short" }).format(new Date(y, m - 1, d)); };
const timeLabel = t => new Intl.DateTimeFormat("es", { hour: "numeric", minute: "2-digit" }).format(new Date(t));
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const N = E.NAMES, SHORT = { CUP: "CUP", CUPT: "CUP transf.", USD: "USD", EUR: "EUR", USDT: "USDT", USDC: "USDC", CLA: "Clásica" };
const TYPES = { zelle: "Zelle", pago: "Pago del contacto", pagogestor: "Pago a gestor", cambio: "Cambio", cobrocli: "Cobro a cliente", pagocli: "Pago a cliente", gasto: "Gasto", aporte: "Entrada / salida" };
const ymd = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); return m ? [+m[1], +m[2], +m[3]] : null; };
const whenOf = (fecha, hora) => { const d = ymd(fecha); if (!d) return Date.now(); const [hh, mm] = /^\d{1,2}:\d{2}$/.test(hora || "") ? hora.split(":").map(Number) : [12, 0]; const tt = new Date(d[0], d[1] - 1, d[2], hh, mm).getTime(); return tt > Date.now() - 60 * 864e5 ? Math.min(tt, Date.now()) : Date.now(); };

const S = { q: "", db: null, user: null, sample: null, me: null, ops: [], rates: {}, cfg: null, names: {}, calc: null, view: "inicio", box: "USDT", f: { type: "all", range: "7", who: "all" }, loaded: { ops: false, cfg: false, rates: false }, canWrite: true };
const cfg = () => ({ agents: [], cpct: 3, ...(S.cfg || {}) });
// Contactos de Zelle. El primero tiene id "" para que las operaciones viejas (sin contacto) sean suyas.
const contacts = () => { const c = cfg(); return c.contacts?.length ? c.contacts : [{ id: "", name: "Contacto 1", pct: c.cpct }]; };
const ctOf = id => contacts().find(x => x.id === (id || "")) || contacts()[0];
const ctName = id => contacts().length > 1 ? ctOf(id).name : "tu contacto";
const owedOf = (id, calc = S.calc) => calc.owedBy?.[id || ""] || 0;
const zName = op => op.via === "paypal" ? "PayPal" : "Zelle";
const hasPP = x => (x.services || ["zelle"]).includes("paypal");
const ctList = via => via === "paypal" ? contacts().filter(hasPP) : contacts();
const ctSelect = (sel, withOwed, via) => ctList(via).length < 2 && !(via === "paypal" && ctList(via).length === 1) ? "" : `<label class="f"><span>Contacto</span><select id="fCt">${ctList(via).map(x => `<option value="${esc(x.id)}" ${x.id === (sel || "") ? "selected" : ""}>${esc(x.name)} · ${x.mode === "div" ? "÷" : "−"}${fmt(+x.pct || 0, 2)} %${withOwed ? " · debe " + fmt(owedOf(x.id), 2) : ""}</option>`).join("")}</select></label>`;

/* ---------- carga ---------- */
const APP_VER = 44;
async function boot() {
  foldSettings();
  fillIcons();
  try { $("appVer").textContent = "Business Manager · versión " + APP_VER; } catch {}
  if (pinGet() && Date.now() - pinSeen() > pinFor() * 60000) lockNow();
  takeShared();
  { const nv = new URLSearchParams(location.search).get("nuevo"); if (nv) { history.replaceState(null, "", location.pathname); const go = () => { if (!S.calc || !$("lock").hidden) return setTimeout(go, 250); if (nv === "dictar") { $("sayIn").focus(); startMic(); } else openSheet(nv); }; go(); } }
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
  person: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.6 3.6-5.6 7-5.6s6.2 2 7 5.6"/>',
  chart: '<path d="M4 20h16"/><path d="M7 16v-5M12 16V7M17 16v-8"/>',
  coinCheck: '<circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/>',
  swap: '<path d="M7 4 3 8l4 4M3 8h13M17 20l4-4-4-4M21 16H8"/>',
  plusMinus: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M12 6.5v5M9.5 9h5M9.5 16h5"/>',
  plus: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  minus: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
  home: '<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
  wallet: '<path d="M5 8V6.5A1.5 1.5 0 0 1 6.5 5H17v3"/><rect x="3.5" y="8" width="17" height="11.5" rx="2"/><circle cx="16" cy="13.75" r="1.2"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  zel: '<path d="M15 8.5c-.6-1.2-1.8-2-3.4-2-2 0-3.3 1-3.3 2.4 0 3.3 7.2 1.7 7.2 5.1 0 1.5-1.4 2.6-3.5 2.6-1.7 0-3.1-.8-3.7-2.1M11.8 4v2.5M11.8 17v3"/><path d="M19 15v5M16.8 17.8 19 20l2.2-2.2"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.7-3.6 3.3-5.5 6.5-5.5s5.8 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M16.5 14.6c2.5.2 4.4 1.9 5 4.9"/>',
  calc: '<rect x="5" y="2.5" width="14" height="19" rx="2.5"/><path d="M8.5 6.5h7M8.5 11h.01M12 11h.01M15.5 11h.01M8.5 14.5h.01M12 14.5h.01M15.5 14.5h.01M8.5 18h.01M12 18h3.5"/>',
  send: '<path d="M4 12h12M12 6l6 6-6 6"/><path d="M20 5v14"/>',
  scale: '<path d="M12 4v16M6 20h12M5 8h14"/><path d="M5 8 3 13a2.5 2.5 0 0 0 4 0zM19 8l-2 5a2.5 2.5 0 0 0 4 0z"/>',
  stack: '<ellipse cx="12" cy="6.5" rx="7" ry="3"/><path d="M5 6.5v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5M5 11.5v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/>',
};
const gName = n => (n || "Gestor").replace(/^Agente\b/, "Gestor");
const ico = n => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICP[n] || ""}</svg>`;
const CM = { CUP: ["cash", "amber"], CUPT: ["phone", "orange"], USD: ["cash", "green"], EUR: ["euro", "blue"], USDT: ["coinT", "teal"], USDC: ["coinC", "sky"], CLA: ["card", "rose"] };
const tile = (c, sm) => `<span class="tile ${sm ? "sm" : ""} tone-${CM[c][1]}">${ico(CM[c][0])}</span>`;
// Tarjetero: cada caja es una tarjeta o cuenta. Solo nombre y últimos 4 dígitos, nunca el número completo.
const CARD_DEF = { CUPT: { name: "Metropolitano", last4: "8601" }, USDT: { name: "SafePal" }, USDC: { name: "SafePal" }, CLA: { name: "Clásica" }, CUP: { name: "Efectivo" }, USD: { name: "Efectivo" }, EUR: { name: "Efectivo" } };
const cardOf = c => ({ ...(CARD_DEF[c] || { name: N[c] }), ...((cfg().cards || {})[c] || {}) });
const CARD_SKIN = { CUPT: ["#123a7a", "#1f5fbf"], USDT: ["#0b4f4a", "#14857a"], USDC: ["#163f73", "#2a6fc4"], CLA: ["#5b1739", "#9a2c5f"], CUP: ["#5a3b06", "#9a6a12"], USD: ["#0d4a2c", "#1b7d4b"], EUR: ["#1d2e6b", "#3a54b0"] };
const physOf = c => (S.calc.balances[c] || 0) + (S.calc.reserved?.[c] || 0);
// Movimientos de una caja, del más nuevo al más viejo, con el saldo que quedó después de cada uno.
function cardMoves(c) {
  let run = 0; const out = [];
  for (const op of S.calc.ops || []) { const f = S.calc.res[op.id]?.flow?.[c]; if (f == null || Math.abs(f) < 0.005) continue; run += f; out.push({ op, q: f, after: run }); }
  return out.reverse();
}
const GROUPS = [["Efectivo", ["CUP", "USD", "EUR"]], ["Transferencia y tarjeta", ["CUPT", "CLA"]], ["Cripto", ["USDT", "USDC"]]];
function toUSD(c, v) { const R = E.rateTable(S.rates)(today()); if (!R || !R.USD || !R[c]) return null; return v * R[c] / R.USD; }
// Ajustes: cada tarjeta se pliega para que la pantalla no sea tan larga.
function foldSettings() {
  for (const card of document.querySelectorAll("#v-ajustes > .card, #v-ajustes .card:not(.gwrap)")) {
    if (card.tagName === "DETAILS" || card.closest("details") || !card.querySelector(":scope > h3")) continue;
    const d = document.createElement("details"); d.className = card.className + " setc"; if (card.id) { d.id = card.id; card.removeAttribute("id"); }
    const s = document.createElement("summary"); s.appendChild(card.querySelector(":scope > h3")); d.appendChild(s);
    while (card.firstChild) d.appendChild(card.firstChild);
    card.replaceWith(d);
  }
  // Orden: lo que más se toca primero.
  const order = ["Gestores", "Contactos de Zelle y PayPal", "Clásica", "Tasas", "Avisos de caja", "Bloqueo con PIN", "Copia de seguridad", "Exportar a Excel"];
  const host = $("guide")?.parentElement; if (!host) return;
  const all = [...host.querySelectorAll(":scope > details.setc")], ver = $("appVer");
  for (const t of order) { const el = all.find(d => d.querySelector("summary h3")?.textContent.trim() === t); if (el) host.appendChild(el); }
  for (const el of all) if (!order.includes(el.querySelector("summary h3")?.textContent.trim())) host.appendChild(el);
  if (ver) host.appendChild(ver);
}
function fillIcons(root = document) { for (const el of root.querySelectorAll("i[data-ic]")) el.outerHTML = ico(el.dataset.ic); }

function renderHome() {
  const t = today(), td = sumRange(t), wk = sumRange(weekStart()), mo = sumRange(monthStart());
  $("hToday").textContent = usd(td.s); $("hWeek").textContent = usd(wk.s); $("hMonth").textContent = usd(mo.s);
  const todays = S.ops.filter(o => localDay(o.t) === t).sort((a, b) => b.t - a.t);
  $("hCount").textContent = todays.length;
  const al = [];
  if (S.loaded.ops && initMode()) al.push(`<div class="alert"><span>${S.ops.length ? "Falta tu conteo inicial" : "Empieza contando tu dinero"}<br><span class="muted">${S.ops.length ? "Cuando estés en casa, cuenta lo que tienes; la app calcula con cuánto empezaste" : "Pon lo que tienes en cada caja de una vez"}</span></span><button class="mini" data-new="conteo">Conteo inicial</button></div>`);
  if (S.ops.length && !S.rates[t]) al.push(`<div class="alert"><span>Faltan las tasas de hoy<br><span class="muted">Sin ellas la ganancia y los totales no están al día</span></span><button class="mini" data-new="tasas">Poner tasas</button></div>`);
  if (S.calc.cliRecv?.length) al.push(`<div class="alert"><span>Clientes que te deben<br><span class="muted">${[...new Set(S.calc.cliRecv.map(d => d.who))].slice(0, 3).map(esc).join(", ")}</span></span><button class="mini" data-new="clientes">Ver</button></div>`);
  if (S.calc.cliOwe?.length) al.push(`<div class="alert"><span>Le debes a clientes<br><span class="muted">${[...new Set(S.calc.cliOwe.map(d => d.who))].slice(0, 3).map(esc).join(", ")}</span></span><button class="mini" data-new="clientes">Ver</button></div>`);
  if (S.ops.some(o => localDay(o.t) === t && S.calc.res[o.id]?.missing && Object.keys(S.calc.res[o.id].profit || {}).includes("CUPT"))) al.push(`<div class="alert"><span>Falta la tasa de CUP por transferencia<br><span class="muted">Sin ella la ganancia en transferencia no se pasa a USD</span></span><button class="mini" data-new="tasas">Ponerla</button></div>`);
  const sa = soldAllPairs();
  if (sa.length) al.push(`<div class="alert"><span>${sa.length === 1 ? "1 compra y venta" : sa.length + " compras y ventas"} como “vendí todo”<br><span class="muted">¿Recuperaste lo mismo que pagaste y te quedaste la diferencia en ${esc(SHORT[sa[0][0].getCur])}?</span></span><span style="display:grid;gap:6px;justify-items:end"><button class="mini" data-fixall="1">Arreglar</button><button class="mini" data-fixall="0">Vendí todo</button></span></div>`);
  const pay = payTotals();
  if (pay.length) al.push(`<div class="alert"><span>Debes a tus gestores<br><span class="muted">${S.calc.payables.length} Zelle sin pagarles</span></span><span style="display:grid;justify-items:end;gap:4px"><b class="num">${pay.map(([c, v]) => money(v, SHORT[c])).join(" + ")}</b><button class="mini" data-go="cajas">Ver</button></span></div>`);
  const old = S.calc.recv.filter(z => !z.opening && Date.now() - z.t > 3 * 864e5);
  if (old.length) al.push(`<div class="alert"><span>${old.length} envíos sin cobrar hace más de 3 días<br><span class="muted">${money(old.reduce((s, z) => s + z.left, 0), "USDT")} · el más viejo del ${esc(dayLabel(localDay(Math.min(...old.map(z => z.t)))).toLowerCase())}</span></span><button class="mini" data-new="contacto">Ver</button></div>`);
  const mins = cfg().mins || {};
  for (const c of E.CURS) if (+mins[c] > 0 && S.calc.balances[c] >= -1e-6 && S.calc.balances[c] < +mins[c]) al.push(`<div class="alert"><span>${esc(N[c])} por debajo del mínimo<br><span class="muted">Tu mínimo es ${fmt(+mins[c], 2)}</span></span><b class="num bad">${money(S.calc.balances[c], SHORT[c])}</b></div>`);
  const lb = lastBackup();
  if (S.ops.length && (!lb || Date.now() - lb > 3 * 864e5)) al.push(`<div class="alert"><span>${lb ? "Hace " + Math.floor((Date.now() - lb) / 864e5) + " días sin copia" : "Todavía no tienes copia"}<br><span class="muted">Tus datos solo están en este teléfono</span></span><button class="mini" data-act="share">Enviar copia</button></div>`);
  const owing = contacts().filter(x => owedOf(x.id) > 0.004);
  if (owing.length > 1) al.push(`<div class="alert"><span>Te deben tus contactos<br><span class="muted">${owing.map(x => esc(x.name) + " " + fmt(owedOf(x.id), 2)).join(" · ")}</span></span><button class="mini" data-new="contacto">Ver</button></div>`);
  else for (const x of owing) { const o = owedOf(x.id); if (o > 0.004) al.push(`<div class="alert"><span>Te debe ${esc(ctName(x.id))}<br><span class="muted">${S.calc.recv.filter(z => z.contact === x.id).length} envíos sin cobrar</span></span><b class="num">${money(o, "USDT")}</b></div>`); }
  if (!initMode()) for (const c of E.CURS) if (S.calc.balances[c] < -1e-6) al.push(`<div class="alert"><span>Caja en negativo: ${esc(N[c])}<br><span class="muted">Anota la entrada que falta</span></span><b class="num bad">${money(S.calc.balances[c], SHORT[c])}</b></div>`);
  if (mo.missing) al.push(`<div class="alert"><span>${mo.missing} operación(es) sin tasa del día<br><span class="muted">Su ganancia se suma cuando haya tasa</span></span><button class="mini" data-new="tasas">Poner tasa</button></div>`);
  // El recordatorio de copia va al final: es útil pero no urgente.
  al.sort((x, y) => (x.includes("Enviar copia") ? 1 : 0) - (y.includes("Enviar copia") ? 1 : 0));
  $("alerts").innerHTML = al.join("");
  renderMyPrices(); renderFast();
  const bs = S.calc.balances, have = E.CURS.filter(c => Math.abs(bs[c]) > 0.005);
  $("saldos").innerHTML = have.length ? have.map(c => `<button class="sal ${bs[c] < 0 ? "neg" : ""}" data-card="${c}">${tile(c, true)}<span><b class="num">${fmtC(bs[c], c)}</b><em>${esc(SHORT[c])}</em></span></button>`).join("") : '<div class="empty">Todavía no hay saldos. Anota lo que tienes con “+ Entrada o salida”.</div>';
  $("todayList").innerHTML = todays.length ? rowsHTML(todays) : '<div class="empty">Nada anotado hoy.</div>';
}

function opTitle(op) {
  if (op.type === "zelle" && op.opening) return "Deuda de " + ctName(op.contact) + " al hacer el conteo " + money(+op.owed, "USDT");
  if (op.type === "deudagestor") return (+op.amt > 0 ? "Deuda con " + gName(op.agentName) + " al contar " : "Ajuste: le debes a " + gName(op.agentName) + " ") + money(Math.abs(+op.amt), SHORT[op.cur] || op.cur) + (+op.amt > 0 ? "" : " menos");
  if (op.type === "ajdeuda") return "Ajuste: " + ctName(op.contact) + " debe " + money(+op.amt, "USDT") + " menos";
  if (op.type === "zelle") return zName(op) + " " + money(+op.amount, "USD");
  if (op.type === "pago") return "Pago de " + ctName(op.contact) + " " + money(+op.amt, op.cur || "USDT");
  if (op.kind === "clasica") return "Clásica " + fmt(+op.getAmt, 2) + " · pagaste " + money(+op.giveAmt, "USD");
  if (op.type === "cambio") return money(+op.giveAmt, SHORT[op.giveCur]) + " → " + money(+op.getAmt, SHORT[op.getCur]);
  if (op.type === "aporte") return (op.adj ? "Ajuste de cuadre " + (op.dir === "out" ? "−" : "+") : op.dir === "out" ? "Salida " : "Entrada ") + money(+op.amt, SHORT[op.cur]);
  if (op.type === "gasto") return "Gasto " + money(+op.amt, SHORT[op.cur] || op.cur) + (op.cat ? " · " + op.cat : "");
  if (op.type === "cobrocli") return "Cobro a " + (op.who || "cliente") + " " + money(+op.amt, SHORT[op.cur] || op.cur);
  if (op.type === "pagocli") return "Pago a " + (op.who || "cliente") + " " + money(+op.amt, SHORT[op.cur] || op.cur);
  if (op.type === "pagogestor") return "Pago a " + gName(op.agentName) + " " + money(+op.amt, SHORT[op.cur] || op.cur);
  return "Operación";
}
function opMeta(op, r) {
  const bits = [timeLabel(op.t)];
  if (op.type === "zelle" && op.opening) { const z = S.calc.recv.find(x => x.opId === op.id); bits.push(z ? "falta cobrar " + money(z.left, "USDT") : "cobrado"); }
  else if (op.type === "zelle") { const i = r.info[0]; bits.push(esc(gName(op.agentName)) + " " + fmt(+op.pct) + " %"); if (i) bits.push((op.later ? (S.calc.payables.some(d => d.opId === op.id) ? "le debes " : "le pagaste después ") : "pagaste ") + money(i.paid, i.pays)); const z = S.calc.recv.find(x => x.opId === op.id); bits.push(z ? "falta cobrar " + money(z.left, "USDT") : "cobrado"); if (op.conf) bits.push("conf. " + esc(op.conf)); }
  if (op.type === "cambio") { const rate = +op.giveAmt / +op.getAmt >= 1 ? fmtR(+op.giveAmt / +op.getAmt) + " " + SHORT[op.giveCur] + " por " + SHORT[op.getCur] : fmtR(+op.getAmt / +op.giveAmt) + " " + SHORT[op.getCur] + " por " + SHORT[op.giveCur]; bits.push(rate); if (op.via) bits.push("vía " + esc(SHORT[op.via.mid] || "transf.") + " " + fmt(op.via.p1, 2) + "/" + fmt(op.via.p2, 2)); if (op.who) bits.push(esc(op.who)); if (op.pend === "get") { const d = (S.calc.cliRecv || []).find(x => x.opId === op.id); bits.push(d ? `<span class="bad">te debe ${money(d.left, SHORT[d.cur])}</span>` : "ya te pagó"); } if (op.pend === "give") { const d = (S.calc.cliOwe || []).find(x => x.opId === op.id); bits.push(d ? `<span class="bad">le debes ${money(d.left, SHORT[d.cur])}</span>` : "ya le pagaste"); } }
  if (op.type === "pago" || op.type === "pagogestor") bits.push(r.info.filter(i => i.zelle).length + " Zelle cubiertos");
  if (op.note) bits.push(esc(op.note));
  const by = op.by && S.names[op.by]; if (by && op.by !== S.me) bits.push("por " + esc(by));
  return bits.join(" · ");
}
function profitCell(op, r) {
  const parts = [];
  // Sin tasa para pasar a USD: se muestra la ganancia en su moneda si es una sola.
  const pk = Object.entries(r.profit || {}).filter(([, v]) => Math.abs(v) > 0.004);
  if (r.missing && pk.length === 1) parts.push(`<span class="${pk[0][1] >= 0 ? "good" : "bad"}">${pk[0][1] >= 0 ? "+" : ""}${money(pk[0][1], SHORT[pk[0][0]] || pk[0][0])}</span><br><span class="muted" style="font-size:12px">falta tasa para USD</span>`);
  else if (Math.abs(r.usd) > 0.004 || r.missing) parts.push(r.missing ? '<span class="muted">sin tasa</span>' : `<span class="${r.usd >= 0 ? "good" : "bad"}">${r.usd >= 0 ? "+" : ""}${usd(r.usd)}</span>`);
  if (Math.abs(r.genUSD) > 0.004) parts.push(`<span class="muted" style="font-size:13px;font-weight:600">dejó ${r.genUSD >= 0 ? "+" : ""}${usd(r.genUSD)}</span>`);
  else if (op.type === "zelle" || (op.type === "cambio" && Object.keys(r.profit).length === 0)) parts.push('<span class="muted" style="font-size:13px;font-weight:600">' + (op.type === "zelle" ? "ganancia al vender" : "") + "</span>");
  return parts.join("<br>");
}
// Una compra y venta guardada en un paso se muestra como una sola fila; al tocarla se ven las dos partes.
function rowsHTML(list) {
  const byId = new Map(list.map(o => [o.id, o])), done = new Set(), out = [];
  for (const op of list) {
    if (done.has(op.id)) continue;
    const mate = op.pair && byId.get(op.pair);
    if (mate) { done.add(op.id); done.add(mate.id); const sell = (op.pick || []).some(p => String(p).startsWith("op:")) ? op : mate, buy = sell === op ? mate : op; out.push(pairRow(buy, sell)); }
    else out.push(op.pair && !S.ops.some(o => o.id === op.pair) ? opRow(op).replace('<div class="m">', '<div class="m"><span class="bad">Su otra parte se borró · </span>') : opRow(op));
  }
  return out.join("");
}
// Compras y ventas anotadas como "vendí todo" pagando y cobrando en la misma moneda.
function soldAllPairs() {
  const out = [];
  for (const sell of S.ops) { if (sell.type !== "cambio" || !sell.pair || !(+sell.rate > 0) || sell.keepAll || !(sell.pick || []).includes("op:" + sell.pair)) continue; const buy = S.ops.find(o => o.id === sell.pair); if (!buy || buy.giveCur !== sell.getCur || Math.abs(+sell.giveAmt - +buy.getAmt) > 0.005 || +sell.getAmt - +buy.giveAmt <= 0.5) continue; out.push([buy, sell]); }
  return out;
}
const keepDoc = (buy, sell) => { const { id, ...rest } = sell, got = +buy.giveAmt; return { ...rest, giveAmt: Math.round(got / +sell.rate * 1e6) / 1e6, getAmt: got, edited: Date.now() }; };
function pairRow(buy, sell) {
  const rs = S.calc.res[sell.id] || { profit: {}, usd: 0, genUSD: 0, warn: [] }, A = SHORT[buy.getCur];
  const left = +buy.getAmt - +sell.giveAmt;
  const who = [buy.who, sell.who].filter(Boolean).map(esc).join(" → ");
  const meta = [`${fmtR(+buy.giveAmt / +buy.getAmt)} → ${fmtR(+sell.getAmt / +sell.giveAmt)} ${esc(SHORT[sell.getCur])}`, who, left > 0.004 ? `te quedan ${money(left, A)}` : ""].filter(Boolean).join(" · ");
  return `<div class="op" data-id="${esc(sell.id)}"><span class="tile sm tone-amber">${ico("swap")}</span><div><div class="t">Compra y venta · ${money(+buy.getAmt, A)}</div><div class="m">${timeLabel(buy.t)} · ${meta}</div></div><div class="p num">${profitCell(sell, { ...rs, genUSD: 0 })}</div>` +
    `<div class="pairDetail">${opRow(buy)}${opRow(sell)}</div>` +
    (S.canWrite ? `<div class="acts">${buy.giveCur === sell.getCur && Math.abs(+sell.getAmt - +buy.giveAmt) > 0.5 && +sell.rate > 0 && Math.abs(+sell.giveAmt - +buy.getAmt) < 0.005 ? `<button class="mini" data-keepfix="${esc(sell.id)}">Me quedé la diferencia en ${esc(A)}</button>` : ""}<button class="mini danger" data-delpair="${esc(buy.id)},${esc(sell.id)}">Borrar las dos</button><span class="muted" style="font-size:13px;align-self:center">Toca cada parte para editarla</span></div>` : "") + `</div>`;
}
function opRow(op) {
  const r = S.calc.res[op.id] || { info: [], warn: [], usd: 0, genUSD: 0, profit: {} };
  const ti = op.type === "gasto" ? ["receipt", "red"] : op.type === "cobrocli" || op.type === "pagocli" ? ["users", "sky"] : op.opening || op.type === "ajdeuda" || op.type === "deudagestor" ? ["coinCheck", "teal"] : op.type === "zelle" ? ["zel", "purple"] : op.type === "pago" ? ["coinCheck", "teal"] : op.type === "pagogestor" ? ["send", "blue"] : op.adj ? ["scale", "orange"] : op.kind === "clasica" ? ["card", "rose"] : op.type === "cambio" ? ["swap", "amber"] : op.dir === "out" ? ["minus", "red"] : ["plus", "green"];
  return `<div class="op" data-id="${esc(op.id)}"><span class="tile sm tone-${ti[1]}">${ico(ti[0])}</span><div><div class="t">${esc(opTitle(op))}</div><div class="m">${opMeta(op, r)}</div></div><div class="p num">${profitCell(op, r)}</div>${r.warn.filter(w => !(initMode() && /^No había|más de lo que debía/.test(w))).map(w => `<div class="w">${esc(w)}</div>`).join("")}${S.canWrite ? `<div class="acts">${op.opening || op.type === "ajdeuda" || op.type === "deudagestor" ? "" : `<button class="mini" data-rep="${esc(op.id)}">Repetir</button><button class="mini" data-edit="${esc(op.id)}">Editar</button>`}<button class="mini danger" data-del="${esc(op.id)}">Borrar</button></div>` : ""}</div>`;
}

function renderBoxes() {
  const b = S.calc.balances;
  let tot = 0, miss = 0;
  for (const c of E.CURS) { if (Math.abs(b[c]) < 0.005) continue; const u = toUSD(c, b[c]); if (u == null) miss++; else tot += u; }
  $("total").innerHTML = `<span class="tile">${ico("stack")}</span><div><div class="k">Todo lo que tienes</div><div class="v num">≈ ${usd(tot)}</div><small>${miss ? "Faltan tasas de hoy para " + miss + " caja(s)" : "Con las tasas de hoy"}</small></div>`;
  const box = c => { const u = c === "USD" ? null : toUSD(c, b[c]), z = Math.abs(b[c]) < 0.005; return `<button class="box tone-${CM[c][1]} ${S.box === c ? "sel" : ""} ${z ? "zero" : ""}" data-box="${c}">${tile(c)}<div><div class="n">${esc(N[c])}</div><div class="v num ${b[c] < 0 ? "bad" : ""}">${fmtC(b[c], c)}<small>${esc(c === "CUPT" ? "CUP" : c === "CLA" ? "" : c)}</small></div>${!z && u != null ? `<div class="eq num">≈ ${usd(u)}</div>` : ""}</div></button>`; };
  const t0 = today();
  const card = c => { const k = cardOf(c), sk = CARD_SKIN[c], ph = physOf(c), mv = cardMoves(c).filter(m => localDay(m.op.t) === t0), inn = mv.filter(m => m.q > 0).reduce((s, m) => s + m.q, 0), outt = mv.filter(m => m.q < 0).reduce((s, m) => s - m.q, 0);
    return `<button class="wcard ${Math.abs(ph) < 0.005 && !mv.length ? "zero" : ""}" data-card="${c}" style="background:linear-gradient(135deg,${sk[0]},${sk[1]})"><span class="wtop"><span class="wname">${esc(k.name)}</span><span class="wcur">${esc(SHORT[c])}</span></span><span class="wbal num">${fmtC(ph, c)}</span><span class="wbot"><span>${k.last4 ? "•••• " + esc(k.last4) : GROUPS.find(g => g[1].includes(c))[0]}</span><span class="num">${inn || outt ? "hoy +" + fmtC(inn, c) + " / −" + fmtC(outt, c) : ""}</span></span></button>`; };
  $("boxes").innerHTML = `<div class="wallet">${["CUPT", "USDT", "USDC", "CLA", "USD", "CUP", "EUR"].map(card).join("")}</div>`;
  const byG = {};
  for (const d of S.calc.payables) { const g = (byG[d.agentId || d.name] ||= { id: d.agentId, name: d.name, n: 0, tot: {} }); g.n++; g.tot[d.pays] = (g.tot[d.pays] || 0) + d.left; }
  const gs = Object.values(byG);
  $("payWrap").hidden = !gs.length;
  $("payList").innerHTML = gs.map(g => `<div class="lot"><div>${esc(gName(g.name))}<div class="m">${g.n} Zelle sin pagarle</div></div><div style="display:flex;align-items:center;gap:10px"><b class="num">${Object.entries(g.tot).map(([c, v]) => money(v, SHORT[c])).join(" + ")}</b><button class="mini" data-paygest="${esc(g.id)}">Pagar</button></div></div>`).join("");
  $("owedTot").textContent = money(S.calc.owedTotal, "USDT");
  $("owedH").textContent = contacts().length > 1 ? "Te deben tus contactos" : "Te debe tu contacto";
  $("owedList").innerHTML = S.calc.recv.length ? S.calc.recv.map(z => { const op = S.ops.find(o => o.id === z.opId) || {}; return `<div class="lot"><div>${z.opening ? "Deuda del conteo" : zName(op) + " " + money(z.amount, "USD")}<div class="m">${contacts().length > 1 ? esc(ctName(z.contact)) + " · " : ""}${esc(dayLabel(localDay(z.t)))}${z.opening ? "" : " · " + esc(gName(op.agentName))}</div></div><div class="num"><b>${money(z.left, "USDT")}</b>${z.left < z.owed - 1e-6 ? `<div class="m">de ${money(z.owed, "USDT")}</div>` : ""}</div></div>`; }).join("") : '<div class="empty">No te deben nada.</div>';
  $("lotsTitle").textContent = "Lotes de " + N[S.box];
  const lots = S.calc.lots[S.box] || [];
  $("lotsList").innerHTML = lots.length ? lots.map(l => `<div class="lot"><div>${money(l.qty, SHORT[S.box])}<div class="m">${esc(lotSrc(l))} · ${esc(dayLabel(localDay(l.t)))}</div></div><div class="num" style="text-align:end">${esc(costLabel(l))}</div></div>`).join("") : '<div class="empty">Sin lotes en esta caja.</div>';
}
function costLabel(l) { const ks = Object.keys(l.cost); if (ks.length === 1) { const c = ks[0], per = l.cost[c] / l.qty; if (c === E.key(l.cur)) return "propio"; return "costó " + money(l.cost[c], SHORT[c]) + `\n(${fmt(per, 4)} c/u)`; } return "costo mixto"; }
// De qué operación salió el lote (la que lo creó), con su hora, para poder encontrarla en el historial.
function lotSrc(l) {
  const byId = S.ops.find(o => o.id === String(l.id).split(":")[0]), op = byId || S.ops.find(o => o.id === l.origin);
  const when = op ? " · " + localDay(op.t).slice(8) + "/" + localDay(op.t).slice(5, 7) + " " + timeLabel(op.t) : "";
  if (op?.type === "zelle") return zName(op) + " " + money(+op.amount, "USD") + when;
  if (op?.type === "cambio") return "Cambio" + (op.who ? " con " + op.who : "") + " (" + money(+op.giveAmt, SHORT[op.giveCur]) + " → " + money(+op.getAmt, SHORT[op.getCur]) + ")" + when;
  if (op?.type === "aporte") return "Entrada" + (op.note ? " (" + op.note + ")" : "") + when;
  if (op?.type === "pago") return "Pago de " + ctName(op.contact) + when;
  if (op?.type === "cobrocli") return "Cobro a " + (op.who || "cliente") + when;
  return (l.src || "Lote") + when;
}

function renderHist() {
  const T = [["all", "Todo"], ["zelle", "Zelle"], ["pago", "Pagos"], ["pagogestor", "A gestores"], ["cambio", "Cambios"], ["aporte", "Entradas"]];
  const Rg = [["1", "Hoy"], ["7", "7 días"], ["30", "30 días"], ["all", "Todo"]];
  $("fType").innerHTML = T.map(([k, n]) => `<button class="chip ${S.f.type === k ? "on" : ""}" data-ft="${k}">${n}</button>`).join("");
  $("fRange").innerHTML = Rg.map(([k, n]) => `<button class="chip ${S.f.range === k ? "on" : ""}" data-fr="${k}">${n}</button>`).join("");
  const people = [...new Set(S.ops.map(o => o.by).filter(Boolean))];
  $("fPeople").innerHTML = people.length > 1 ? [["all", "Todos"], ...people.map(p => [p, S.names[p] || "Alguien"])].map(([k, n]) => `<button class="chip ${S.f.who === k ? "on" : ""}" data-fw="${esc(k)}">${esc(n)}</button>`).join("") : "";
  const from = S.f.range === "all" ? "0000" : localDay(Date.now() - (+S.f.range - 1) * 864e5);
  renderResumen(from);
  const nq = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const qq = nq(S.q).trim(), qn = parseNum(S.q);
  const hay = o => nq([opTitle(o), o.conf, o.who, o.note, o.agentName, o.amount, o.amt, o.giveAmt, o.getAmt].join(" ")).includes(qq) || (qn > 0 && [o.amount, o.amt, o.giveAmt, o.getAmt].some(v => Math.abs(+v - qn) < 0.005));
  const list = S.ops.filter(o => (S.f.type === "all" || o.type === S.f.type) && (S.f.who === "all" || o.by === S.f.who) && (qq ? hay(o) : localDay(o.t) >= from)).sort((a, b) => b.t - a.t);
  if (!list.length) { $("histList").innerHTML = `<div class="empty" style="margin-top:12px">${qq ? "No encontré nada con “" + esc(S.q) + "” en todo el historial." : "No hay operaciones en este filtro."}</div>`; return; }
  const groups = {};
  for (const o of list) (groups[localDay(o.t)] ||= []).push(o);
  $("histList").innerHTML = Object.keys(groups).sort().reverse().map(d => { const s = groups[d].reduce((a, o) => a + (S.calc.res[o.id]?.usd || 0), 0); return `<div class="day"><span>${esc(dayLabel(d))}</span><span class="num ${s >= 0 ? "good" : "bad"}">${s >= 0 ? "+" : ""}${usd(s)}</span></div><div class="list">${rowsHTML(groups[d])}</div>`; }).join("");
}

function renderSettings() {
  const c = cfg();
  const box = $("agents");
  if (document.activeElement && box.contains(document.activeElement)) return;
  box.innerHTML = c.agents.length ? c.agents.map((a, i) => `<div class="agent"><label class="f nm" style="margin:0"><span>Nombre</span><input data-ag="${i}" data-k="name" value="${esc(a.name)}"></label><label class="f" style="margin:0"><span>%</span><input data-ag="${i}" data-k="pct" inputmode="decimal" value="${esc(fmt(+a.pct || 0, 2))}"></label><label class="f" style="margin:0"><span>Le pagas en</span><select data-ag="${i}" data-k="pays"><option ${a.pays === "USD" ? "selected" : ""}>USD</option><option ${a.pays === "USDT" ? "selected" : ""}>USDT</option><option ${a.pays === "USDC" ? "selected" : ""}>USDC</option></select></label><button class="x" data-delag="${i}" aria-label="Quitar ${esc(a.name)}">×</button></div>`).join("") : '<p class="muted">Todavía no hay gestores.</p>';
  const lb = lastBackup();
  $("lastBk").textContent = lb ? "Última copia: " + dayLabel(localDay(lb)).toLowerCase() + ", " + timeLabel(lb) : "Todavía no has hecho ninguna copia.";
  if (!$("pinBox").contains(document.activeElement)) drawPinBox();
  if (!$("mins").contains(document.activeElement)) { const mn = c.mins || {}; $("mins").innerHTML = E.CURS.map(k => `<label class="f"><span>${esc(N[k])}</span><input data-min="${k}" inputmode="decimal" value="${mn[k] ? esc(fmt(+mn[k], 2)) : ""}" placeholder="sin aviso"></label>`).join(""); }
  const cb = $("contacts"); if (!(document.activeElement && cb.contains(document.activeElement))) cb.innerHTML = contacts().map((x, i) => `<div class="agent"><label class="f" style="margin:0;grid-column:1/3"><span>Nombre</span><input data-ct="${i}" data-k="name" value="${esc(x.name)}"></label>${i ? `<button class="x" data-delct="${i}" aria-label="Quitar ${esc(x.name)}">×</button>` : "<span></span>"}<label class="f" style="margin:0"><span>Su %</span><input data-ct="${i}" data-k="pct" inputmode="decimal" value="${esc(fmt(+x.pct || 0, 2))}"></label><label class="f" style="margin:0"><span>Te paga</span><select data-ct="${i}" data-k="mode"><option value="sub" ${x.mode !== "div" ? "selected" : ""}>Restando</option><option value="div" ${x.mode === "div" ? "selected" : ""}>Dividiendo</option></select></label><label style="grid-column:1/3;display:flex;gap:10px;align-items:center;font-size:15px;margin:2px 0 4px"><input type="checkbox" data-ct="${i}" data-k="pp" ${hasPP(x) ? "checked" : ""} style="width:22px;height:22px"> También confirma PayPal</label></div>`).join("");
  if (document.activeElement !== $("clapct")) $("clapct").value = fmt(c.claPct ?? 7, 2);
}
async function saveCfg(next) { if (!S.loaded.cfg) return; await S.db.doc("cfg/main").set(next); }

/* ---------- formularios ---------- */
let form = null;
function openSheet(kind, preset = {}) {
  if (!S.canWrite && kind !== "tasas") return;
  form = { kind, ...preset };
  if (kind === "zelle" && !form.editId) { let last = {}; try { last = JSON.parse(localStorage.getItem("caja.lastZelle") || "{}"); } catch {} if (form.agent == null && cfg().agents.some(a => a.id === last.agent)) form.agent = last.agent; if (form.contact == null && contacts().some(x => x.id === last.contact)) form.contact = last.contact; }
  if ((kind === "pago" || kind === "contacto") && form.contact == null) form.contact = [...contacts()].sort((x, y) => owedOf(y.id) - owedOf(x.id))[0].id;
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
    form.agent = ag.id; form.via ||= "zelle";
    const anyPP = contacts().some(hasPP), zn = form.via === "paypal" ? "PayPal" : "Zelle";
    if (form.via === "paypal" && !hasPP(ctOf(form.contact))) { const f0 = contacts().find(hasPP); if (f0) { form.contact = f0.id; form.cpct = null; } else form.via = "zelle"; }
    const ctNow = ctOf(form.contact);
    p.innerHTML = head(form.editId ? "Editar " + zn : "Nuevo " + zn) +
      (anyPP ? `<div class="seg"><button data-via="zelle" class="${form.via === "zelle" ? "on" : ""}">Zelle</button><button data-via="paypal" class="${form.via === "paypal" ? "on" : ""}">PayPal</button></div>` : "") +
      (form.editId ? "" : `<div class="cap"><b>Leer capturas</b><p class="muted" style="margin:4px 0 8px;font-size:14px">Elige una o varias capturas: leo el monto, la fecha y el número de confirmación. La imagen no se guarda.</p><input type="file" id="capIn" accept="image/*" multiple><div id="capOut"></div></div>`) +
      `<label class="f"><span>Gestor</span><select id="fAg">${c.agents.map(a => `<option value="${esc(a.id)}" ${a.id === ag.id ? "selected" : ""}>${esc(a.name)} · ${fmt(a.pct)} % en ${a.pays}</option>`).join("")}</select></label>` +
      `<div class="two"><label class="f manual"><span>Monto que llegó (USD)</span><input id="fAmt" inputmode="decimal" placeholder="104" value="${esc(form.amount ?? "")}"></label><label class="f"><span>% del gestor</span><input id="fPct" inputmode="decimal" value="${esc(form.pct ?? ag.pct)}"></label></div>` +
      `<div class="f"><span>¿Ya le pagaste al gestor?</span><div class="seg" style="margin:0"><button data-later="0" class="${form.later ? "" : "on"}">Sí, ya le pagué</button><button data-later="1" class="${form.later ? "on" : ""}">Le debo</button></div></div>` +
      ctSelect(form.contact, false, form.via) + `<div class="two"><label class="f"><span id="fCpL">% del contacto (${(form.cmode ?? ctNow.mode) === "div" ? "divide" : "resta"})</span><input id="fCp" inputmode="decimal" value="${esc(form.cpct ?? fmt(+ctNow.pct || 0, 2))}"></label><label class="f manual"><span>N.º de confirmación</span><input id="fConf" value="${esc(form.conf ?? "")}" placeholder="opcional"></label></div>` +
      `<div class="manual">` + when(form.tv) + `<div class="sum" id="fSum"></div></div><div class="err" id="fErr"></div><button class="save manual" id="fSave">Guardar ${zn}</button><div id="capEnd"></div>`;
  } else if (k === "clasica") {
    p.innerHTML = head(form.editId ? "Editar Clásica" : "Recoger Clásica") +
      `<p class="muted" style="margin:0 0 12px;font-size:14px">Recibes Clásica y pagas USD con el porcentaje dividiendo: 100 al 7 % → pagas 93,46. La ganancia aparece cuando cambies esa Clásica por USD (directo o pasando por USDT).</p>` +
      `<div class="two"><label class="f"><span>Clásica que recibes</span><input id="fAmt" inputmode="decimal" value="${esc(form.amt ?? "")}"></label><label class="f"><span>Porcentaje</span><input id="fPct" inputmode="decimal" value="${esc(form.pct ?? fmt(c.claPct ?? 7, 2))}"></label></div>` +
      `<label class="f"><span>Cliente</span><input id="fWho" list="whoList" value="${esc(form.who ?? "")}" placeholder="opcional"><datalist id="whoList">${[...new Set(S.ops.map(o => o.who).filter(Boolean))].map(w => `<option value="${esc(w)}">`).join("")}</datalist></label>` +
      when(form.tv) + `<div class="sum" id="fSum"></div><div class="err" id="fErr"></div><button class="save" id="fSave">Guardar</button>`;
  } else if (k === "pago") {
    p.innerHTML = head(form.editId ? "Editar pago del contacto" : "Pago del contacto") +
      ctSelect(form.contact, true) + `<div class="sum" id="fOwed">Te debe ahora<b class="num">${money(owedOf(form.contact), "USDT")}</b><span class="muted">El pago cubre primero los Zelle más antiguos de ${esc(ctName(form.contact))}.</span></div>` +
      `<div class="two"><label class="f"><span>Monto recibido</span><input id="fAmt" inputmode="decimal" value="${esc(form.amt ?? (owedOf(form.contact) ? fmt(owedOf(form.contact), 2) : ""))}"></label><label class="f"><span>Moneda</span><select id="fCur">${curOpts(form.cur || "USDT", ["USDT", "USDC"])}</select></label></div>` +
      when(form.tv) + `<div class="sum" id="fSum"></div><div class="err" id="fErr"></div><button class="save" id="fSave">Guardar pago</button>`;
  } else if (k === "cambio") {
    form.giveCur ||= "USDT"; form.getCur ||= "USD"; form.mode ||= "mul";
    p.innerHTML = head(form.editId ? "Editar cambio" : "Nuevo cambio") +
      (form.editId ? "" : `<div class="seg"><button class="on">Un cambio</button><button data-todoble="1">Compra y venta</button><button data-topuente="1">Vía transfer.</button></div>`) +
      (form.editId ? "" : `<div class="cap"><b>Leer captura de Transfermóvil</b><p class="muted" style="margin:4px 0 8px;font-size:14px">Rellena la cantidad en CUP por transferencia. Solo se guardan el monto, la fecha y el número de operación.</p><input type="file" id="tmIn" accept="image/*"><div id="tmOut" class="muted" style="font-size:14px;margin-top:6px"></div></div>`) +
      `<div class="two"><label class="f"><span>Entrego</span><select id="fGc">${curOpts(form.giveCur)}</select></label><label class="f"><span>Cantidad</span><input id="fGa" inputmode="decimal" value="${esc(form.giveAmt ?? "")}"></label></div>` +
      `<div class="two"><label class="f"><span>Tarifa</span><input id="fRate" inputmode="decimal" placeholder="1,03 o 420" value="${esc(form.rate ?? "")}"><small class="muted" id="rateHint" style="font-size:12px"></small></label><div class="f"><span>Se aplica</span><div class="seg" style="margin:0"><button data-mode="mul" class="${form.mode === "mul" ? "on" : ""}">× multiplica</button><button data-mode="div" class="${form.mode === "div" ? "on" : ""}">÷ divide</button></div></div></div>` +
      `<div class="two"><label class="f"><span>Recibo</span><select id="fWc">${curOpts(form.getCur)}</select></label><label class="f"><span>Cantidad</span><input id="fWa" inputmode="decimal" value="${esc(form.getAmt ?? "")}"></label></div>` +
      `<div class="f"><span>¿Quedó algo pendiente?</span><div class="seg" style="margin:0"><button data-pend="" class="${!form.pend ? "on" : ""}">Todo hecho</button><button data-pend="get" class="${form.pend === "get" ? "on" : ""}">Me debe</button><button data-pend="give" class="${form.pend === "give" ? "on" : ""}">Le debo</button></div></div>` +
      `<label class="f"><span>Sale del lote</span><select id="fLot"></select></label>` +
      `<label class="f"><span>Cliente o cambista</span><input id="fWho" list="whoList" value="${esc(form.who ?? "")}" placeholder="opcional"><datalist id="whoList">${[...new Set(S.ops.map(o => o.who).filter(Boolean))].map(w => `<option value="${esc(w)}">`).join("")}</datalist></label>` +
      when(form.tv) + `<div class="sum" id="fSum"></div><div class="err" id="fErr"></div><button class="save" id="fSave">Guardar cambio</button>`;
    fillLots();
    setTimeout(suggestRate, 0);
  } else if (k === "aporte") {
    form.dir ||= "in";
    p.innerHTML = head(form.editId ? (form.adj ? "Editar ajuste" : "Editar entrada o salida") : "Entrada o salida de caja") +
      `<div class="seg"><button data-dir="in" class="${form.dir === "in" ? "on" : ""}">Entrada</button><button data-dir="out" class="${form.dir === "out" ? "on" : ""}">Salida</button></div>` +
      `<p class="muted" style="margin:0 0 12px;font-size:14px">${form.dir === "in" ? "Dinero que pones en el negocio: el saldo inicial o un aporte. No cuenta como ganancia. El USDT y el USDC entran a costo 1 a 1 en USD." : "Dinero que sacas del negocio. No cuenta como pérdida."}</p>` +
      `<div class="two"><label class="f"><span>Moneda</span><select id="fCur">${curOpts(form.cur || "CUP")}</select></label><label class="f"><span>Monto</span><input id="fAmt" inputmode="decimal" value="${esc(form.amt ?? "")}"></label></div>` +
      `<label class="f"><span>Nota</span><input id="fNote" value="${esc(form.note ?? "")}" placeholder="opcional"></label>` + when(form.tv) +
      `<div class="err" id="fErr"></div><button class="save" id="fSave">Guardar</button>`;
  } else if (k === "tasas") {
    const d = today(), doc = S.rates[d] || {}, last = Object.keys(S.rates).sort().pop(), prev = last ? S.rates[last] : {};
    const fresh = !S.rates[d];
    const v = key => esc(form[key] ?? doc[key] ?? (fresh ? prev[key] : "") ?? "");
    p.innerHTML = head("Tasas de hoy") +
      `<p class="muted" style="margin:0 0 12px;font-size:14px">CUP por 1 unidad. ${doc.source ? "Fuente: " + esc(doc.via === "app" || doc.via === "tarea" ? "elTOQUE" : "manual") : last ? "Últimas guardadas: " + esc(dayLabel(last).toLowerCase()) : "Aún no hay tasas guardadas."}</p>` +
      (fresh && last ? `<p class="sum" style="font-size:14px">Te traje las del ${esc(dayLabel(last).toLowerCase())}. Cambia solo las que se movieron y guarda.</p>` : "") +
      `<p style="margin:0 0 12px;font-size:14px"><a href="https://eltoque.com/" target="_blank" rel="noopener">Ver las tasas en elTOQUE</a></p>` +
      `<div class="two"><label class="f"><span>USD efectivo</span><input id="rUSD" inputmode="decimal" value="${v("USD")}" placeholder="${esc(prev.USD ?? "")}"></label><label class="f"><span>EUR</span><input id="rEUR" inputmode="decimal" value="${v("EUR")}" placeholder="${esc(prev.EUR ?? "")}"></label></div>` +
      `<div class="two"><label class="f"><span>USDT</span><input id="rUSDT" inputmode="decimal" value="${v("USDT")}" placeholder="${esc(prev.USDT ?? "")}"></label><label class="f"><span>Zelle</span><input id="rZELLE" inputmode="decimal" value="${v("ZELLE")}" placeholder="${esc(prev.ZELLE ?? "")}"></label></div>` +
      `<label class="f"><span>Clásica</span><input id="rCLA" inputmode="decimal" value="${v("CLA")}" placeholder="${esc(prev.CLA ?? "")}"></label>` +
      `<p class="muted" style="font-size:14px;margin:0 0 8px">${ratesNow()?.cuptOwn ? "Hoy la tasa de transferencia sale de tus cambios: " + fmt(ratesNow().CUPT_USD, 2) + " por USD. La de abajo solo se usa los días sin cambios." : "La tasa de transferencia sale sola de tus cambios del día entre USD y CUP por transferencia. La de abajo solo se usa los días sin cambios."}</p>` +
      `<label class="f"><span>CUP por transferencia por 1 USD (de respaldo)</span><input id="rCUPT_USD" inputmode="decimal" value="${esc(form.CUPT_USD ?? doc.CUPT_USD ?? prev.CUPT_USD ?? "")}" placeholder="por ejemplo 900"></label>` +
      `<div class="err" id="fErr"></div>${S.canWrite ? '<button class="save" id="fSave">Guardar tasas de hoy</button>' : ""}`;
  } else if (k === "pagogestor") {
    const debtors = c.agents.filter(g => owedTo(g.id).amt > 0);
    const list = debtors.length ? debtors : c.agents;
    if (!form.agent) form.agent = (list[0] || {}).id || "";
    const d = owedTo(form.agent);
    const ag = c.agents.find(g => g.id === form.agent);
    p.innerHTML = head(form.editId ? "Editar pago a gestor" : "Pagar a un gestor") +
      `<label class="f"><span>Gestor</span><select id="fAg">${c.agents.map(g => { const o = owedTo(g.id); return `<option value="${esc(g.id)}" ${g.id === form.agent ? "selected" : ""}>${esc(g.name)}${o.amt ? " · le debes " + money(o.amt, SHORT[o.cur]) : ""}</option>`; }).join("")}</select></label>` +
      `<div class="two"><label class="f"><span>Le pagas</span><input id="fAmt" inputmode="decimal" value="${esc(form.amt ?? (d.amt ? fmt(d.amt, 2) : ""))}"></label><label class="f"><span>En</span><select id="fCur">${curOpts(form.cur || d.cur || ag?.pays || "USD", ["USD", "USDT", "USDC"])}</select></label></div>` +
      when(form.tv) + `<div class="sum" id="fSum"></div><div class="err" id="fErr"></div><button class="save" id="fSave">Guardar pago</button>`;
  } else if (k === "conteo") {
    const first = initMode(), b = physical(), late = first && S.ops.length > 0;
    form.vals ||= {};
    p.innerHTML = head(first ? "Conteo inicial" : "Cuadrar con el dinero real") +
      `<p class="muted" style="margin:0 0 12px;font-size:14px">${late ? "Cuenta lo que tienes ahora en cada caja. La app descuenta lo que anotaste antes y calcula con cuánto empezaste; ese saldo se pone antes de tu primera operación. Entra como dinero tuyo, no como ganancia." : first ? "Pon lo que tienes ahora en cada caja. Deja vacío lo que no tengas. Entra como dinero tuyo, no como ganancia." : "Cuenta el dinero real y escríbelo. Si no coincide con lo que dice la app, se anota un ajuste por la diferencia. Deja vacío lo que no contaste."}</p>` +
      `<div class="grp">${contacts().length > 1 ? "Te deben tus contactos" : "Te debe tu contacto"}</div>` + contacts().map(x => { const k2 = "OWED:" + x.id, net = owedOf(x.id) - (S.calc.creditBy?.[x.id] || 0); return `<label class="f"><span style="display:flex;justify-content:space-between;gap:8px"><span>${contacts().length > 1 ? esc(x.name) + ": USDT que te debe ahora" : "USDT que te debe ahora por Zelle"}</span>${first && !late ? "" : `<span class="num">${net < -0.004 ? "te pagó de más " + fmt(-net, 2) : "la app dice " + fmt(net, 2)}</span>`}</span><input data-cnt="${esc(k2)}" inputmode="decimal" value="${esc(form.vals[k2] ?? "")}" placeholder="${first ? "0" : esc(fmt(Math.max(net, 0), 2))}"></label>`; }).join("") +
      (c.agents.length ? `<div class="grp">Le debes a tus gestores</div>` + c.agents.map(g => { const k2 = "GEST:" + g.id, owed = gOwed(g.id); return `<label class="f"><span style="display:flex;justify-content:space-between;gap:8px"><span>${esc(g.name)}: ${esc(SHORT[g.pays || "USD"] || g.pays)} que le debes ahora</span>${first && !late ? "" : `<span class="num">la app dice ${fmt(owed, 2)}</span>`}</span><input data-cnt="${esc(k2)}" inputmode="decimal" value="${esc(form.vals[k2] ?? "")}" placeholder="${first ? "0" : esc(fmt(owed, 2))}"></label>`; }).join("") : "") +
      GROUPS.map(([g, cs]) => `<div class="grp">${g}</div>` + cs.map(cc => `<label class="f"><span style="display:flex;justify-content:space-between;gap:8px"><span>${esc(N[cc])}</span>${first && !late ? "" : `<span class="num">${late ? "anotado hoy" : "la app dice"} ${fmtC(b[cc], cc)}</span>`}</span><input data-cnt="${cc}" inputmode="decimal" value="${esc(form.vals[cc] ?? "")}" placeholder="${first ? "0" : esc(fmtC(b[cc], cc))}"></label>`).join("")).join("") +
      `<div class="sum" id="fSum"></div><div class="err" id="fErr"></div><button class="save" id="fSave">${first ? "Guardar conteo" : "Guardar cuadre"}</button>`;
  } else if (k === "doble") {
    form.a ||= "USDT"; form.b ||= "CUP"; form.c ||= "USD";
    if (form.br == null) { const pb = priceFor(form.b, form.a); if (pb) form.br = fmt(pb.rate, 6).replace(/\s/g, ""); }
    if (form.sr == null) { const ps = priceFor(form.a, form.c); if (ps) form.sr = fmt(ps.rate, 6).replace(/\s/g, ""); }
    p.innerHTML = head("Compra y venta") +
      `<div class="seg"><button data-tosimple="1">Un cambio</button><button class="on">Compra y venta</button><button data-topuente="1">Vía transfer.</button></div>` +
      `<p class="muted" style="margin:0 0 10px;font-size:14px">Compras algo y lo vendes enseguida. Se guarda en un paso y la ganancia sale al momento.</p>` +
      `<div class="cap"><b>Leer capturas de Transfermóvil</b><p class="muted" style="margin:4px 0 8px;font-size:14px">Elige la captura o las capturas de lo que pagaste (y, si quieres, de lo que te pagaron). Sumo los montos y aviso si una ya está anotada. Solo se guardan el monto y el número de operación.</p><input type="file" id="tmsIn" accept="image/*" multiple><div id="tmsOut" style="font-size:14px;margin-top:6px"></div></div>` +
      `<div class="grp">Compro</div><div class="two"><label class="f"><span>Qué</span><select id="dA">${curOpts(form.a)}</select></label><label class="f"><span>Cantidad</span><input id="dQ" inputmode="decimal" value="${esc(form.q ?? "")}"></label></div>` +
      `<div class="two"><label class="f"><span>Pago con</span><select id="dB">${curOpts(form.b)}</select></label><label class="f"><span>Precio por 1</span><input id="dBr" inputmode="decimal" value="${esc(form.br ?? "")}" placeholder="1140 o 1,01"></label></div>` +
      `<label class="f"><span>Pagué en total</span><input id="dPaid" inputmode="decimal" value="${esc(form.paid ?? "")}" placeholder="se calcula solo; cámbialo si fue otro"></label>` +
      `<label class="f"><span>Le compré a</span><input id="dWs" list="whoList2" value="${esc(form.ws ?? "")}" placeholder="opcional"></label>` +
      `<div class="grp">Vendo</div><div class="seg" id="dKeepSeg"><button data-keep="1">Me quedo la diferencia</button><button data-keep="0">Vendí todo</button></div><p class="muted" id="dKeepTip" style="font-size:13px;margin:-4px 0 10px"></p><label class="f"><span>Cuánto vendí</span><input id="dQs" inputmode="decimal" value="${esc(form.qs ?? "")}" placeholder="todo lo que compré"></label><div class="two"><label class="f"><span>Me pagan en</span><select id="dC">${curOpts(form.c)}</select></label><label class="f"><span>Precio por 1</span><input id="dSr" inputmode="decimal" value="${esc(form.sr ?? "")}" placeholder="1,03 o 1180"></label></div>` +
      `<label class="f"><span>Me pagaron en total</span><input id="dGot" inputmode="decimal" value="${esc(form.got ?? "")}" placeholder="se calcula solo; cámbialo si fue otro"></label>` +
      `<label class="f"><span>Le vendí a</span><input id="dWb" list="whoList2" value="${esc(form.wb ?? "")}" placeholder="opcional"><datalist id="whoList2">${[...new Set(S.ops.map(o => o.who).filter(Boolean))].map(w => `<option value="${esc(w)}">`).join("")}</datalist></label>` +
      when(form.tv) + `<div class="sum" id="fSum"></div><div class="err" id="fErr"></div><button class="save" id="fSave">Guardar compra y venta</button>`;
  } else if (k === "puente") {
    form.a ||= "USD"; form.mid ||= "CUPT"; form.b ||= "USDT";
    p.innerHTML = head("Vía transferencia") +
      `<div class="seg"><button data-tosimple="1">Un cambio</button><button data-todoble="1">Compra y venta</button><button class="on">Vía transfer.</button></div>` +
      `<p class="muted" style="margin:0 0 10px;font-size:14px">Compras algo, lo pagas con transferencia, y esa transferencia la pagas con cripto. Se anota como un solo cambio: lo que sale (cripto) y lo que entra.</p>` +
      `<div class="grp">Compro</div><div class="two"><label class="f"><span>Qué</span><select id="pA">${curOpts(form.a)}</select></label><label class="f"><span>Cantidad</span><input id="pQ" inputmode="decimal" value="${esc(form.q ?? "")}"></label></div>` +
      `<div class="two"><label class="f"><span>Lo pago en</span><select id="pM">${curOpts(form.mid, ["CUPT", "CUP"])}</select></label><label class="f"><span>Precio por 1</span><input id="pP1" inputmode="decimal" value="${esc(form.p1 ?? "")}" placeholder="1050"></label></div>` +
      `<label class="f"><span>Le compré a</span><input id="pW" list="whoList3" value="${esc(form.who ?? "")}" placeholder="opcional"><datalist id="whoList3">${[...new Set(S.ops.map(o => o.who).filter(Boolean))].map(w => `<option value="${esc(w)}">`).join("")}</datalist></label>` +
      `<div class="grp">Esa transferencia la pagué con</div><div class="two"><label class="f"><span>Cripto</span><select id="pB">${curOpts(form.b, ["USDT", "USDC", "USD", "CLA"])}</select></label><label class="f"><span>A cuánto (por 1)</span><input id="pP2" inputmode="decimal" value="${esc(form.p2 ?? "")}" placeholder="1150"></label></div>` +
      when(form.tv) + `<div class="sum" id="fSum"></div><div class="err" id="fErr"></div><button class="save" id="fSave">Guardar</button>`;
  } else if (k === "gasto") {
    form.cat ||= "Saldo y datos";
    p.innerHTML = head("Gasto del negocio") + `<p class="muted" style="margin:0 0 12px;font-size:14px">Sale de la caja y se resta de la ganancia, para que veas lo que ganas de verdad.</p>` +
      `<label class="f"><span>En qué</span><select id="fCat">${GASTOS.map(x => `<option ${x === form.cat ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></label>` +
      `<div class="two"><label class="f"><span>Moneda</span><select id="fCur">${curOpts(form.cur || "CUP")}</select></label><label class="f"><span>Monto</span><input id="fAmt" inputmode="decimal" value="${esc(form.amt ?? "")}"></label></div>` +
      `<label class="f"><span>Nota</span><input id="fNote" value="${esc(form.note ?? "")}" placeholder="opcional"></label>` + when(form.tv) +
      `<div class="err" id="fErr"></div><button class="save" id="fSave">Guardar gasto</button>`;
  } else if (k === "cobrocli" || k === "pagocli") {
    const isC = k === "cobrocli", list = isC ? S.calc.cliRecv : S.calc.cliOwe, whos = [...new Set(list.map(d => d.who))];
    form.who ??= whos[0] || ""; const mine = list.filter(d => d.who.toLowerCase() === (form.who || "").toLowerCase()), cur = form.cur || mine[0]?.cur || "USD", due = mine.filter(d => d.cur === cur).reduce((s, d) => s + d.left, 0);
    p.innerHTML = head(isC ? "Cobrar a un cliente" : "Pagar a un cliente") +
      `<label class="f"><span>Cliente</span><input id="fWho" list="cliList" value="${esc(form.who)}"><datalist id="cliList">${whos.map(w => `<option value="${esc(w)}">`).join("")}</datalist></label>` +
      `<div class="two"><label class="f"><span>Moneda</span><select id="fCur">${curOpts(cur)}</select></label><label class="f"><span>${isC ? "Te paga" : "Le pagas"}</span><input id="fAmt" inputmode="decimal" value="${esc(form.amt ?? (due ? fmt(due, 2) : ""))}"></label></div>` +
      (due ? `<p class="muted" style="font-size:14px;margin:0 0 8px">${isC ? "Te debe" : "Le debes"} ${money(due, SHORT[cur])}.</p>` : "") + when(form.tv) +
      `<div class="err" id="fErr"></div><button class="save" id="fSave">${isC ? "Guardar cobro" : "Guardar pago"}</button>`;
  } else if (k === "cuenta") {
    const ps = people(); form.who ||= ps[0] || ""; form.range ||= "close";
    const closes = cfg().closes || {}, lastClose = closes[normW(form.who)] || 0;
    const from = form.range === "close" ? lastClose : form.range === "todo" ? 0 : form.range === "mes" ? new Date(monthStart() + "T00:00").getTime() : Date.now() - 7 * 864e5;
    const d = form.who ? personData(form.who) : { ops: [], owe: {}, recv: {} }, sel = d.ops.filter(o => o.t >= from).reverse();
    const fm = o => Object.entries(o).filter(([, v]) => v > 0.004).map(([c, v]) => money(v, SHORT[c] || c)).join(" + ");
    p.innerHTML = head("Cuenta con una persona") +
      `<label class="f"><span>Persona</span><select id="cuWho">${ps.map(w => `<option ${normW(w) === normW(form.who) ? "selected" : ""}>${esc(w)}</option>`).join("")}</select></label>` +
      `<div class="two" style="margin-bottom:10px"><div class="sum" style="margin:0">Le debes<b class="num ${fm(d.owe) ? "bad" : ""}">${fm(d.owe) || "Nada"}</b></div><div class="sum" style="margin:0">Te debe<b class="num ${fm(d.recv) ? "good" : ""}">${fm(d.recv) || "Nada"}</b></div></div>` +
      `<div class="seg">${[["close", lastClose ? "Desde el cierre" : "Todo"], ["7", "7 días"], ["mes", "Mes"], ["todo", "Todo"]].filter((x, i, arr) => !(x[0] === "todo" && !lastClose)).map(([v2, t2]) => `<button data-curange="${v2}" class="${form.range === v2 ? "on" : ""}">${t2}</button>`).join("")}</div>` +
      (lastClose ? `<p class="muted" style="font-size:13px;margin:-4px 0 8px">Último cierre: ${esc(dayLabel(localDay(lastClose)))}, ${esc(timeLabel(lastClose))}</p>` : "") +
      `<div class="stmt">${sel.map(o => { const l = personLine(o); return `<div class="lot"><div>${esc(l.t)}<div class="m">${esc(dayLabel(localDay(o.t)))} · ${esc(timeLabel(o.t))}</div></div><div class="num" style="text-align:end;font-size:14px;max-width:11em;justify-self:end">${esc(l.d)}</div></div>`; }).join("") || '<div class="empty">Sin movimientos en este período.</div>'}</div>` +
      `<div class="two" style="margin-top:12px"><button class="chip" id="cuCopy">Copiar</button><button class="chip" id="cuShare">Mandar</button></div><p class="muted" id="cuMsg" style="font-size:14px"></p>` +
      (() => { const k0 = normW(form.who), ow = S.calc.cliOwe.find(x => normW(x.who) === k0), rc = S.calc.cliRecv.find(x => normW(x.who) === k0), pg = d.ag && S.calc.payables.some(x => x.agentId === d.ag.id && x.left > 0.004);
        const bs = [pg ? `<button class="chip" data-paygest="${esc(d.ag.id)}">Pagarle Zelle</button>` : "", ow ? `<button class="chip" data-pcli="pagocli" data-pwho="${esc(ow.who)}">Pagarle cambio</button>` : "", rc ? `<button class="chip" data-pcli="cobrocli" data-pwho="${esc(rc.who)}">Cobrarle</button>` : ""].filter(Boolean);
        return bs.length ? `<div class="two" style="grid-template-columns:repeat(${Math.min(bs.length, 3)},minmax(0,1fr))">${bs.join("")}</div>` : ""; })() +
      `<button class="save" id="cuClose" style="margin-top:12px">Cerrar cuenta hoy</button><p class="muted" style="font-size:13px;margin:6px 0 0">Marca hasta aquí la cuenta con ${esc(form.who)}. Lo que quede pendiente sigue pendiente; el próximo resumen empieza desde ahora.</p>`;
  } else if (k === "repcli") {
    form.range ||= "mes"; const from = repFrom(form.range), list = clientReport(from);
    const tot = list.reduce((s, p) => s + p.profit, 0), nOps = list.reduce((s, p) => s + p.n, 0);
    p.innerHTML = head("Reporte de clientes") +
      `<div class="seg">${[["hoy", "Hoy"], ["7", "7 días"], ["mes", "Mes"], ["todo", "Todo"]].map(([v2, t2]) => `<button data-rcrange="${v2}" class="${form.range === v2 ? "on" : ""}">${t2}</button>`).join("")}</div>` +
      `<div class="two" style="grid-template-columns:repeat(3,minmax(0,1fr));margin-bottom:10px"><div class="sum" style="margin:0">Clientes<b class="num">${list.length}</b></div><div class="sum" style="margin:0">Operaciones<b class="num">${nOps}</b></div><div class="sum" style="margin:0">Ganancia<b class="num ${tot < 0 ? "bad" : "good"}">${usd(tot)}</b></div></div>` +
      (list.length ? list.map(pp => { const top = Object.entries(pp.pairs).sort((x, y) => y[1] - x[1])[0];
        return `<details class="gd"><summary><span style="display:flex;justify-content:space-between;gap:10px"><span>${esc(pp.name)}<span class="muted" style="display:block;font-weight:500;font-size:13px">${pp.n} ${pp.n === 1 ? "operación" : "operaciones"}${pp.zN ? " · " + pp.zN + " Zelle" : ""}${pp.cN ? " · " + pp.cN + (pp.cN === 1 ? " cambio" : " cambios") : ""}</span></span><b class="num ${pp.profit < 0 ? "bad" : "good"}" style="white-space:nowrap">${usd(pp.profit)}</b></span></summary><ul>` +
          (pp.zN ? `<li>Zelle: <b>${pp.zN}</b> por <b>${esc(money(pp.zUSD, "USD"))}</b></li>` : "") +
          (pp.cN ? `<li>Te dio: <b>${esc(fmMap(pp.got))}</b></li><li>Le diste: <b>${esc(fmMap(pp.gave))}</b></li>` : "") +
          (top ? `<li>Lo que más cambian: ${esc(top[0])} (${top[1]} ${top[1] === 1 ? "vez" : "veces"})</li>` : "") +
          (fmMap(pp.owe) ? `<li class="bad">Le debes: ${esc(fmMap(pp.owe))}</li>` : "") + (fmMap(pp.recv) ? `<li class="bad">Te debe: ${esc(fmMap(pp.recv))}</li>` : "") +
          `<li>Primera: ${esc(dayLabel(localDay(pp.first)))} · última: ${esc(dayLabel(localDay(pp.last)))}</li></ul><button class="chip" data-cuenta="${esc(pp.name)}" style="width:100%;margin-bottom:12px">Ver su cuenta</button></details>`; }).join("")
        : '<div class="empty">No hay operaciones con nombre en este período. Pon el nombre en "Cliente o cambista" al anotar.</div>') +
      `<div class="two" style="margin-top:14px;grid-template-columns:repeat(3,minmax(0,1fr))"><button class="chip" id="rcCopy">Copiar</button><button class="chip" id="rcShare">Compartir</button><button class="chip" id="rcCsv">Excel</button></div><p class="muted" id="rcMsg" style="font-size:14px"></p>`;
  } else if (k === "clientes") {
    const map = {};
    const add = (d, k2) => { const m = (map[d.who.toLowerCase()] ||= { who: d.who, recv: {}, owe: {} }); m[k2][d.cur] = (m[k2][d.cur] || 0) + d.left; };
    S.calc.cliRecv.forEach(d => add(d, "recv")); S.calc.cliOwe.forEach(d => add(d, "owe"));
    const cs = Object.values(map), fmtM = o => Object.entries(o).map(([c2, v2]) => money(v2, SHORT[c2])).join(" + ");
    const freq = {}; for (const o of S.ops) if (o.who && o.type === "cambio") { const kk = o.who.trim(); (freq[kk] ||= { n: 0, last: o }).n++; if (o.t > freq[kk].last.t) freq[kk].last = o; }
    const top = Object.entries(freq).sort((x, y) => y[1].n - x[1].n).slice(0, 12);
    p.innerHTML = head("Clientes") +
      `<div class="two" style="margin-bottom:10px"><button class="chip" data-new="cobrocli">Cobrar a un cliente</button><button class="chip" data-new="pagocli">Pagar a un cliente</button></div>` +
      `<div class="two" style="margin-bottom:10px"><button class="chip" data-new="cuenta">Cuenta de una persona</button><button class="chip" data-new="repcli">Reporte de clientes</button></div>` + `<h3 style="font-size:15px;margin:6px 0">Cuentas pendientes</h3>` +
      (cs.length ? cs.map(m => `<div class="lot"><div>${esc(m.who)}${Object.keys(m.recv).length ? `<div class="m warnr">te debe ${fmtM(m.recv)}</div>` : ""}${Object.keys(m.owe).length ? `<div class="m warnr">le debes ${fmtM(m.owe)}</div>` : ""}</div><div style="display:flex;gap:6px">${Object.keys(m.recv).length ? `<button class="mini" data-cli="cobrocli" data-who="${esc(m.who)}">Cobrar</button>` : ""}${Object.keys(m.owe).length ? `<button class="mini" data-cli="pagocli" data-who="${esc(m.who)}">Pagar</button>` : ""}</div></div>`).join("") : '<div class="empty">Nadie te debe y no le debes a nadie.</div>') +
      `<h3 style="font-size:15px;margin:16px 0 6px">Con quién cambias más</h3>` +
      (top.length ? top.map(([w, f]) => { const o = f.last, ef = +o.getAmt / +o.giveAmt; return `<div class="lot"><div>${esc(w)}<div class="m">${f.n} cambios · último ${esc(dayLabel(localDay(o.t)).toLowerCase())}: ${SHORT[o.giveCur]} → ${SHORT[o.getCur]} a ${fmt(o.rate || ef, 4)}</div></div><button class="mini" data-rep="${esc(o.id)}">Repetir</button></div>`; }).join("") : '<div class="empty">Cuando anotes cambios con nombre, aparecen aquí.</div>');
  } else if (k === "precios") {
    const pr = myPrices(), rows = PRICE_ROWS.map(([cc, vs]) => ({ cc, vs, ...(pr.rows.find(x => x.cur === cc && x.vs === vs) || {}) }));
    p.innerHTML = head("Mis precios de hoy") + `<p class="muted" style="margin:0 0 12px;font-size:14px">A cuánto compras y vendes hoy. Cotizar, Cambio y el dictado los usan solos; con cada cliente manda su última tarifa. Deja vacío lo que no trabajes.${pr.day && pr.day !== today() ? " Te traje los del " + esc(dayLabel(pr.day).toLowerCase()) + "." : ""}</p>` +
      `<div class="prow"><span></span><span class="muted" style="font-size:13px;font-weight:700">Compro a</span><span class="muted" style="font-size:13px;font-weight:700">Vendo a</span></div>` +
      rows.map(x => `<div class="prow"><span class="n">${esc(SHORT[x.cc])} en ${esc(SHORT[x.vs])}</span><input data-pb="${x.cc}|${x.vs}" inputmode="decimal" value="${x.buy ? esc(fmt(x.buy, 6)) : ""}" placeholder="${x.vs === "USD" || x.vs === "USDT" ? "1,01" : "480"}"><input data-ps="${x.cc}|${x.vs}" inputmode="decimal" value="${x.sell ? esc(fmt(x.sell, 6)) : ""}" placeholder="${x.vs === "USD" || x.vs === "USDT" ? "1,03" : "495"}"></div>`).join("") +
      `<p class="muted" style="font-size:13px">Precio de 1 ${"unidad"} en la otra moneda. Ej.: USDT en USD, compro a 1,01 y vendo a 1,03.</p><div class="err" id="fErr"></div><button class="save" id="fSave">Guardar mis precios</button>`;
  } else if (k === "panel") {
    const mFrom = localDay(new Date(new Date().getFullYear(), new Date().getMonth(), 1, 12).getTime());
    const xs = S.calc.attr.filter(x => x.day >= mFrom && x.usd != null), byDay = {}, cat = {};
    let gross = 0, gastos = 0;
    for (const x of xs) { const kk = catOf(x.origin); cat[kk] = (cat[kk] || 0) + x.usd; byDay[x.day] = (byDay[x.day] || 0) + x.usd; if (kk === "Gastos") gastos += x.usd; else gross += x.usd; }
    const net = gross + gastos, goal = +cfg().goal || 0, best = Object.entries(byDay).sort((x, y) => y[1] - x[1])[0];
    const vals = E.CURS.map(cc => [cc, toUSD(cc, S.calc.balances[cc] + (S.calc.reserved?.[cc] || 0))]).filter(x => x[1] > 0.5), tot = vals.reduce((s, x) => s + x[1], 0);
    const L = (k2, v2, cls = "") => `<div><span class="muted">${k2}</span><b class="num ${cls}">${v2}</b></div>`;
    p.innerHTML = head("Panel del mes") +
      `<div class="hero" style="margin:0 0 12px"><div class="lbl">Ganancia neta del mes</div><div class="big num" style="font-size:38px">${usd(net)}</div>${goal ? `<div class="goalbar"><i style="width:${Math.max(0, Math.min(100, net / goal * 100)).toFixed(0)}%"></i></div><div style="font-size:14px">${Math.round(net / goal * 100)} % de tu meta de ${usd(goal)}</div>` : ""}</div>` +
      `<div class="rep"><div class="lines">${L("Ganancia de los negocios", usd(gross))}${L("Gastos", usd(gastos), gastos < 0 ? "bad" : "")}${best && best[1] > 0 ? L("Mejor día", esc(dayLabel(best[0])) + " · " + usd(best[1])) : ""}${L("Días con ganancia", Object.values(byDay).filter(v2 => v2 > 0).length)}</div></div>` +
      `<div class="rep"><h3>Por negocio</h3><div class="lines">${Object.entries(cat).sort((x, y) => y[1] - x[1]).map(([k2, v2]) => L(esc(k2), (v2 >= 0 ? "+" : "") + usd(v2), v2 < 0 ? "bad" : "")).join("") || '<span class="muted">Todavía no hay ganancia este mes.</span>'}</div></div>` +
      `<div class="rep"><h3>Dónde está tu dinero</h3>${vals.sort((x, y) => y[1] - x[1]).map(([cc, u]) => `<div class="rrow"><span>${esc(N[cc])}</span><b class="num">${usd(u)} · ${Math.round(u / tot * 100)} %</b><div class="rbar"><i style="width:${Math.round(u / tot * 100)}%"></i></div></div>`).join("") || '<span class="muted">Sin saldos o sin tasas de hoy.</span>'}</div>` +
      `<label class="f"><span>Meta de ganancia del mes (USD)</span><input id="goalIn" inputmode="decimal" value="${goal ? esc(fmt(goal, 2)) : ""}" placeholder="por ejemplo 1500"></label>`;
  } else if (k === "cotizar") {
    form.giveCur ||= "USDT"; form.getCur ||= "USD"; form.mode ||= "mul";
    p.innerHTML = head("Cotizar") + `<p class="muted" style="margin:0 0 12px;font-size:14px">Calcula cuánto das o recibes. No se anota nada hasta que tú quieras.</p>` +
      `<div class="two"><label class="f"><span>Me entregan</span><select id="qGc">${curOpts(form.giveCur)}</select></label><label class="f"><span>Cantidad</span><input id="qGa" inputmode="decimal" value="${esc(form.giveAmt ?? "")}"></label></div>` +
      `<div class="two"><label class="f"><span>Tarifa</span><input id="qRate" inputmode="decimal" value="${esc(form.rate ?? "")}" placeholder="1,03 o 420"></label><div class="f"><span>Se aplica</span><div class="seg" style="margin:0"><button data-qmode="mul" class="${form.mode === "mul" ? "on" : ""}">× multiplica</button><button data-qmode="div" class="${form.mode === "div" ? "on" : ""}">÷ divide</button></div></div></div>` +
      `<label class="f"><span>Les doy</span><select id="qWc">${curOpts(form.getCur)}</select></label>` +
      `<div class="sum" id="qOut"></div><button class="save" id="qToCambio">Anotar este cambio</button>`;
    setTimeout(calcQuote, 0);
  } else if (k === "tarjeta") {
    const c = form.cur, kd = cardOf(c), sk = CARD_SKIN[c]; form.range ||= "hoy";
    const from = form.range === "todo" ? "0000" : form.range === "mes" ? monthStart() : form.range === "7" ? localDay(Date.now() - 6 * 864e5) : today();
    const mv = cardMoves(c), sel = mv.filter(m => localDay(m.op.t) >= from), inn = sel.filter(m => m.q > 0).reduce((s, m) => s + m.q, 0), outt = sel.filter(m => m.q < 0).reduce((s, m) => s - m.q, 0);
    p.innerHTML = head(kd.name + " · " + SHORT[c]) +
      `<div class="wcard big" style="background:linear-gradient(135deg,${sk[0]},${sk[1]})"><span class="wtop"><span class="wname">${esc(kd.name)}</span><span class="wcur">${esc(SHORT[c])}</span></span><span class="wbal num">${fmtC(physOf(c), c)}</span><span class="wbot"><span>${kd.last4 ? "•••• " + esc(kd.last4) : ""}</span><span>${S.calc.reserved?.[c] > 0.005 ? "incluye " + fmtC(S.calc.reserved[c], c) + " apartado para clientes" : ""}</span></span></div>` +
      `<div class="seg" style="margin-top:14px">${[["hoy", "Hoy"], ["7", "7 días"], ["mes", "Mes"], ["todo", "Todo"]].map(([v2, t2]) => `<button data-crange="${v2}" class="${form.range === v2 ? "on" : ""}">${t2}</button>`).join("")}</div>` +
      `<div class="two" style="margin:4px 0 8px"><div class="sum" style="margin:0">Entró<b class="num good">+${fmtC(inn, c)}</b></div><div class="sum" style="margin:0">Salió<b class="num bad">−${fmtC(outt, c)}</b></div></div>` +
      `<div class="stmt">${sel.slice(0, 200).map(m => `<div class="lot"><div>${esc(opTitle(m.op))}<div class="m">${esc(dayLabel(localDay(m.op.t)))} · ${esc(timeLabel(m.op.t))}</div></div><div class="num" style="text-align:end"><b class="${m.q > 0 ? "good" : "bad"}">${m.q > 0 ? "+" : "−"}${fmtC(Math.abs(m.q), c)}</b><div class="m">queda ${fmtC(m.after, c)}</div></div></div>`).join("") || '<div class="empty">Sin movimientos en este período.</div>'}</div>` +
      `<div class="two" style="margin-top:12px"><button class="chip" data-new="conteo">Cuadrar</button><button class="chip" data-lots="${c}">Ver lotes</button></div>` +
      `<div class="grp" style="margin-top:16px">Datos de la tarjeta</div><div class="two"><label class="f"><span>Nombre</span><input id="cdName" value="${esc(kd.name)}"></label><label class="f"><span>Últimos 4 dígitos</span><input id="cdL4" inputmode="numeric" maxlength="4" value="${esc(kd.last4 || "")}" placeholder="opcional"></label></div><p class="muted" style="font-size:13px;margin:0">Nunca pongas el número completo, ni claves o PIN.</p>`;
  } else if (k === "contacto") {
    const zs = S.calc.recv.filter(z => z.contact === (form.contact || ""));
    p.innerHTML = head("Estado de cuenta" + (contacts().length > 1 ? "" : " del contacto")) + ctSelect(form.contact, true) +
      `<div class="sum">Te debe<b class="num">${money(owedOf(form.contact), "USDT")}</b><span class="muted">${zs.length} envíos sin cobrar</span></div>` +
      `<div class="stmt">${zs.map(z => { const op = S.ops.find(o => o.id === z.opId) || {}; const old = Date.now() - z.t > 3 * 864e5; return `<div class="lot"><div>${z.opening ? "Deuda del conteo" : money(z.amount, "USD")}${op.conf ? " · " + esc(op.conf) : ""}<div class="m ${old && !z.opening ? "warnr" : ""}">${esc(dayLabel(localDay(z.t)))}${z.opening ? "" : " · " + esc(gName(op.agentName))}</div></div><div class="num"><b>${money(z.left, "USDT")}</b>${z.left < z.owed - 1e-6 ? `<div class="m">de ${money(z.owed, "USDT")}</div>` : ""}</div></div>`; }).join("") || '<div class="empty">No te debe nada.</div>'}</div>` +
      (zs.length ? `<div class="two" style="margin-top:12px"><button class="chip" id="stCopy">Copiar</button><button class="chip" id="stShare">Mandar</button></div>` : "") + `<p class="muted" id="stMsg" style="font-size:14px"></p>` +
      (zs.length ? `<button class="save" data-new="pago" data-ct="${esc(form.contact || "")}" style="margin-top:8px">Anotar un pago</button>` : "");
  } else if (k === "gestor") {
    const ags = c.agents; form.agent ||= (ags[0] || {}).id || ""; form.range ||= "7";
    const from = form.range === "all" ? "0000" : localDay(Date.now() - (+form.range - 1) * 864e5), d = gestorData(form.agent, from);
    p.innerHTML = head("Cuentas con un gestor") +
      `<label class="f"><span>Gestor</span><select id="gSel">${ags.map(g => `<option value="${esc(g.id)}" ${g.id === form.agent ? "selected" : ""}>${esc(g.name)}</option>`).join("")}</select></label>` +
      `<div class="filters" style="padding-top:0">${[["1", "Hoy"], ["7", "7 días"], ["30", "30 días"], ["all", "Todo"]].map(([kk, n]) => `<button class="chip ${form.range === kk ? "on" : ""}" data-grange="${kk}">${n}</button>`).join("")}</div>` +
      `<div class="rep"><div class="lines"><div><span class="muted">Zelle</span><b class="num">${d.rows.length} · ${money(d.tot, "USD")}</b></div><div><span class="muted">Le toca</span><b class="num">${money(d.due, SHORT[d.cur])}</b></div>${d.paidLater ? `<div><span class="muted">Pagos aparte</span><b class="num">${money(d.paidLater, SHORT[d.cur])}</b></div>` : ""}<div><span class="muted">Le debes ahora</span><b class="num ${d.debt > 0.004 ? "bad" : ""}">${money(d.debt, SHORT[d.cur])}</b></div></div></div>` +
      `<div class="stmt">${d.rows.slice().reverse().map(r => `<div class="lot"><div>Zelle ${money(+r.o.amount, "USD")}${r.o.conf ? " · " + esc(r.o.conf) : ""}<div class="m">${esc(dayLabel(localDay(r.o.t)))} · ${esc(timeLabel(r.o.t))}</div></div><div class="num" style="text-align:end"><b>${money(r.paid, SHORT[r.cur])}</b>${r.debt > 0.004 ? '<div class="m warnr">pendiente</div>' : ""}</div></div>`).join("") || '<div class="empty">Sin Zelle en este período.</div>'}</div>` +
      `<div class="two" style="margin-top:12px"><button class="chip" id="gCopy">Copiar</button><button class="chip" id="gShare">Mandar al gestor</button></div><p class="muted" id="gMsg" style="font-size:14px"></p>` +
      `<button class="chip" data-cuenta="${esc((c.agents.find(g => g.id === form.agent) || {}).name || "")}" style="width:100%;margin-top:8px">Cuenta completa (Zelle y cambios)</button>` +
      (d.debt > 0.004 ? `<button class="save" data-paygest="${esc(form.agent)}" style="margin-top:8px">Pagarle ${money(d.debt, SHORT[d.cur])}</button>` : "");
  } else if (k === "cierre") {
    form.day ||= today();
    p.innerHTML = head("Cierre del día") +
      `<div class="filters" style="padding-top:0">${[[today(), "Hoy"], [localDay(Date.now() - 864e5), "Ayer"]].map(([dd, n]) => `<button class="chip ${form.day === dd ? "on" : ""}" data-cday="${dd}">${n}</button>`).join("")}<input type="date" id="cDate" value="${esc(form.day)}" style="width:auto;min-height:40px;border-radius:999px;padding:6px 12px"></div>` +
      `<div id="cBody">${cierreHTML(form.day)}</div>` +
      `<div class="two" style="margin-top:12px"><button class="chip" id="cCopy">Copiar resumen</button><button class="chip" id="cShare">Compartir</button></div><p class="muted" id="cMsg" style="font-size:14px"></p>`;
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
  const k = form.kind, c = cfg(), tv = v("fT"), t = tv && tv !== form.tv0 ? new Date(tv).getTime() : (form.editT || Date.now());
  form.tv = tv;
  if (k === "zelle") {
    const ag = c.agents.find(a => a.id === v("fAg")) || { name: "Gestor", pays: "USD" };
    if (form.agent !== ag.id) { form.agent = ag.id; $("fPct").value = fmt(ag.pct, 2); }
    if ($("fCt") && (form.contact || "") !== v("fCt")) { form.contact = v("fCt"); form.cmode = null; $("fCp").value = fmt(+ctOf(form.contact).pct || 0, 2); $("fCpL").textContent = "% del contacto (" + (ctOf(form.contact).mode === "div" ? "divide" : "resta") + ")"; }
    Object.assign(form, { amount: v("fAmt"), pct: v("fPct"), cpct: v("fCp"), conf: v("fConf") });
    const cmode = form.cmode ?? ctOf(form.contact).mode ?? "sub";
    return { type: "zelle", t, contact: form.contact || undefined, ...(form.via === "paypal" ? { via: "paypal" } : {}), ...(cmode === "div" ? { cmode: "div" } : {}), agentId: ag.id, agentName: ag.name, pays: ag.pays || "USD", amount: parseNum(form.amount), pct: parseNum(form.pct), cpct: parseNum(form.cpct), conf: (form.conf || "").trim(), later: form.later ? true : undefined };
  }
  if (k === "pago") {
    if ($("fCt") && (form.contact || "") !== v("fCt")) { form.contact = v("fCt"); $("fOwed").innerHTML = `Te debe ahora<b class="num">${money(owedOf(form.contact), "USDT")}</b><span class="muted">El pago cubre primero los Zelle más antiguos de ${esc(ctName(form.contact))}.</span>`; }
    Object.assign(form, { amt: v("fAmt"), cur: v("fCur") }); return { type: "pago", t, contact: form.contact || undefined, amt: parseNum(form.amt), cur: form.cur }; }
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
    if (form.edited === "get" && w0 > 0 && r > 0) { const gg = form.mode === "mul" ? w0 / r : w0 * r; $("fGa").value = fmtC(gg, giveCur); form.giveAmt = $("fGa").value; }
    else if (form.edited !== "manual" && g > 0 && r > 0) { const w = form.mode === "mul" ? g * r : g / r; $("fWa").value = fmtC(w, form.getCur); }
    form.getAmt = $("fWa").value;
    const gFinal = parseNum(form.giveAmt);
    return { type: "cambio", t: form.tmT && tv === form.tv0 ? form.tmT : t, giveCur, giveAmt: gFinal, conf: form.tmConf || "", getCur: form.getCur, getAmt: parseNum(form.getAmt), rate: r || null, mode: form.mode, pick: form.pick ? [form.pick] : [], who: (form.who || "").trim(), pend: form.pend || undefined };
  }
  if (k === "aporte") { Object.assign(form, { cur: v("fCur"), amt: v("fAmt"), note: v("fNote") }); return { type: "aporte", t, dir: form.dir, cur: form.cur, amt: parseNum(form.amt), note: (form.note || "").trim(), adj: form.adj ? true : undefined }; }
  if (k === "gasto") { Object.assign(form, { cur: v("fCur"), amt: v("fAmt"), note: v("fNote"), cat: v("fCat") }); return { type: "gasto", t, cur: form.cur, amt: parseNum(form.amt), cat: form.cat, note: (form.note || "").trim() }; }
  if (k === "cobrocli" || k === "pagocli") { Object.assign(form, { who: v("fWho"), cur: v("fCur"), amt: v("fAmt") }); return { type: k, t, who: (form.who || "").trim(), cur: form.cur, amt: parseNum(form.amt) }; }
  if (k === "pagogestor") {
    const ag = c.agents.find(a => a.id === v("fAg")) || { id: form.agent || "", name: form.agentName || "Gestor" };
    if (form.agent !== ag.id) { form.agent = ag.id; const d = owedTo(ag.id); if (d.amt) { $("fAmt").value = fmt(d.amt, 2); $("fCur").value = d.cur; } }
    Object.assign(form, { amt: v("fAmt"), cur: v("fCur") });
    return { type: "pagogestor", t, agentId: ag.id, agentName: ag.name, amt: parseNum(form.amt), cur: form.cur };
  }
  return null;
}
function validate(op) {
  if (!op) return "";
  if (op.type === "zelle") { if (!(op.amount > 0)) return "Pon el monto que llegó."; if (!(op.pct >= 0) || !(op.cpct >= 0)) return "Revisa los porcentajes."; if (op.conf && S.ops.some(o => o.id !== form.editId && o.type === "zelle" && o.conf && o.conf === op.conf)) return "Ya hay un Zelle con esa confirmación."; }
  if (op.type === "pagogestor" && !(op.amt > 0)) return "Pon cuánto le pagas.";
  if (op.type === "pago" && !(op.amt > 0)) return "Pon el monto recibido.";
  if (op.type === "cambio" && op.kind === "clasica" && !(op.getAmt > 0)) return "Pon la Clásica que recibes.";
  if (op.type === "cambio" && op.conf && usedConfs([form.editId]).has(op.conf)) return "Esa operación de Transfermóvil ya está anotada.";
  if (op.type === "cambio" && op.pend && !op.who) return "Escribe el nombre del cliente para saber quién debe.";
  if ((op.type === "gasto" || op.type === "cobrocli" || op.type === "pagocli") && !(op.amt > 0)) return "Pon el monto.";
  if ((op.type === "cobrocli" || op.type === "pagocli") && !op.who) return "Elige el cliente.";
  if (op.type === "cambio") { if (!(op.giveAmt > 0) || !(op.getAmt > 0)) return "Pon lo que entregas y lo que recibes."; if (op.giveCur === op.getCur) return "Elige dos monedas distintas."; }
  if (op.type === "aporte" && !(op.amt > 0)) return "Pon el monto.";
  return "";
}
function calcQuote() {
  if (!form || form.kind !== "cotizar") return;
  form.giveCur = $("qGc").value; form.getCur = $("qWc").value; form.giveAmt = $("qGa").value; form.rate = $("qRate").value;
  // En Cotizar, "me entregan" es lo que yo recibo: se buscan mis precios al revés.
  if (!form.rateTouched && (!form.rate || form.autoQ)) { const pp = priceFor(form.getCur, form.giveCur); if (pp) { $("qRate").value = form.rate = fmt(pp.rate, 6).replace(/\s/g, ""); form.mode = pp.mode === "mul" ? "div" : "mul"; form.autoQ = true; for (const b of document.querySelectorAll("[data-qmode]")) b.classList.toggle("on", b.dataset.qmode === form.mode); } }
  if (!form.rateTouched && !form.rate) { const l = pairOps(form.getCur, form.giveCur).find(o => o.rate > 0); if (l) { $("qRate").value = form.rate = fmt(+l.rate, 6).replace(/\s/g, ""); form.mode = (l.mode || "mul") === "mul" ? "div" : "mul"; for (const b of document.querySelectorAll("[data-qmode]")) b.classList.toggle("on", b.dataset.qmode === form.mode); } }
  const g = parseNum(form.giveAmt), r = parseNum(form.rate), out = $("qOut");
  if (!(g > 0) || !(r > 0)) { out.innerHTML = '<span class="muted">Pon la cantidad y la tarifa.</span>'; $("qToCambio").disabled = true; return; }
  const w = form.mode === "mul" ? g * r : g / r; form.getAmt = w;
  const have = S.calc.balances[form.getCur];
  out.innerHTML = `Les das<b class="num" style="font-size:30px">${money(w, SHORT[form.getCur])}</b><span class="muted">${money(g, SHORT[form.giveCur])} ${form.mode === "mul" ? "×" : "÷"} ${fmt(r, 6)}</span>` + (have < w - 0.004 && !initMode() ? `<span class="warnr">Solo tienes ${money(Math.max(0, have), SHORT[form.getCur])}: te faltan ${money(w - Math.max(0, have), SHORT[form.getCur])}.</span>` : "");
  $("qToCambio").disabled = false;
}
function readDoble() {
  const v = id => ($(id)?.value ?? "");
  Object.assign(form, { a: v("dA"), b: v("dB"), c: v("dC"), q: v("dQ"), br: v("dBr"), sr: v("dSr"), ws: v("dWs"), wb: v("dWb"), qs: v("dQs") });
  let q = parseNum(form.q); const br = parseNum(form.br), sr = parseNum(form.sr);
  // Si escribiste cuánto pagaste en total y no la cantidad, la cantidad sale del total ÷ precio.
  if (!(q > 0) && form.paidEd && parseNum(v("dPaid")) > 0 && br > 0) { q = Math.round(parseNum(v("dPaid")) / br * 100) / 100; form.qAuto = true; }
  if (form.qAuto && $("dQ") && q > 0) $("dQ").value = fmt(q, 2);
  // El total manda si lo escribiste tú (por el redondeo de la cantidad); si no, se calcula.
  // Se puede vender solo una parte: lo demás se queda en la caja.
  // Si no sabes cuánto vendiste pero sí cuánto te pagaron, la cantidad vendida sale del total ÷ precio.
  const qs0 = form.qsAuto ? NaN : parseNum(form.qs), gotIn = parseNum(v("dGot"));
  let qs = qs0 > 0 ? qs0 : q;
  if (!(qs0 > 0) && form.gotEd && gotIn > 0 && sr > 0) qs = Math.min(q, Math.round(gotIn / sr * 1e6) / 1e6);
  let paid = q * br, got = qs * sr;
  if (isPeso(form.b)) paid = Math.round(paid); if (isPeso(form.c)) got = Math.round(got);
  if (form.paidEd && parseNum(v("dPaid")) > 0) paid = parseNum(v("dPaid")); else if ($("dPaid") && paid > 0) $("dPaid").value = fmtC(paid, form.b);
  // "Me quedo la diferencia": te pagan lo mismo que pagaste y vendes menos; lo que sobra se queda en tu caja.
  const keep = form.keep ?? (form.b === form.c);
  if ($("dKeepSeg")) { for (const bt of $("dKeepSeg").children) bt.classList.toggle("on", (bt.dataset.keep === "1") === keep); $("dKeepTip").textContent = keep ? `Te pagan lo mismo que pagaste y vendes menos ${SHORT[form.a] || ""}: lo que sobra es tu ganancia y se queda en tu caja.` : `Vendes todo lo comprado; la ganancia entra en ${SHORT[form.c] || ""}.`; }
  if (keep && !(qs0 > 0) && !form.gotEd && paid > 0 && sr > 0 && form.b === form.c) {
    got = paid; qs = Math.min(q, Math.round(paid / sr * 1e6) / 1e6); form.qsAuto = true;
    if ($("dQs")) $("dQs").value = fmt(qs, 2);
  } else if (form.qsAuto && $("dQs")) { $("dQs").value = ""; form.qsAuto = false; qs = q; got = qs * sr; if (isPeso(form.c)) got = Math.round(got); }
  if (form.gotEd && parseNum(v("dGot")) > 0) got = parseNum(v("dGot")); else if ($("dGot") && got > 0) $("dGot").value = fmtC(got, form.c);
  form.paid = $("dPaid")?.value; form.got = $("dGot")?.value;
  return { q, qs, br: form.paidEd && q > 0 ? paid / q : br, sr: form.gotEd && qs > 0 ? got / qs : sr, paid, got };
}
function calcDoble() {
  const d = readDoble(), sum = $("fSum"), rev = (form.a === "CUP" || form.a === "CUPT") && form.b !== "CUP" && form.b !== "CUPT";
  if (rev) { $("fSave").disabled = true; sum.innerHTML = `<span class="warnr">Parece que está al revés: en “Qué” va lo que compraste (por ejemplo USDT) y en “Pago con” el CUP con que lo pagaste.</span><button class="chip" id="dSwap" style="margin-top:6px">Darle la vuelta</button>`; return; }
  const pBr = parseNum(form.br);
  const mismatch = form.paidEd && pBr > 0 && d.q > 0 && Math.abs(d.paid / d.q / pBr - 1) > 0.02;
  const err = mismatch ? `La cantidad no cuadra: ${money(d.q, SHORT[form.a])} a ${fmt(pBr, 2)} serían ${money(d.q * pBr, SHORT[form.b])}, no ${money(d.paid, SHORT[form.b])}. Revisa la cantidad (usa coma para los decimales) o borra la cantidad y deja que salga del total.` : d.qs > d.q + 0.004 ? "Vendiste más de lo que compraste en esta operación." : !(d.q > 0) ? "Pon cuánto compraste." : !(d.br > 0) ? "Pon a cuánto compraste." : !(d.sr > 0) ? "Pon a cuánto vendiste." : form.a === form.b || form.a === form.c ? "Elige monedas distintas a lo que compras." : "";
  $("fSave").disabled = !!err;
  if (err) { sum.innerHTML = `<span class="muted">${err}</span>`; return; }
  const R = E.rateTable(S.rates)(today()), uv = (cur, x) => (R && R.USD && R[cur] ? x * R[cur] / R.USD : null);
  const pu = form.b === "USD" ? d.paid : uv(form.b, d.paid), gu = form.c === "USD" ? d.got : uv(form.c, d.got);
  const prof = pu != null && gu != null ? gu - pu * d.qs / d.q : null;
  const left = d.q - d.qs, lu = left > 0.004 ? (form.b === "USD" ? d.paid * left / d.q : uv(form.b, d.paid * left / d.q)) : 0;
  const crazy = pu != null && gu != null && pu > 0 && Math.abs(gu / pu - 1) > 0.2;
  sum.innerHTML = (crazy ? `<span class="warnr">Ojo: lo que te pagaron es ${Math.round((gu / pu - 1) * 100)} % distinto de lo que pagaste. Casi seguro hay un número mal (revisa la cantidad: los decimales van con coma, 175,439).</span>` : "") + `Pagaste<b class="num" style="font-size:20px">${money(d.paid, SHORT[form.b])}</b>Te pagaron<b class="num" style="font-size:20px">${money(d.got, SHORT[form.c])}</b>` +
    (left > 0.004 ? `Te quedan<b class="num" style="font-size:20px">${money(left, SHORT[form.a])}</b><span class="muted">La ganancia de abajo es la de lo que vendiste. Esos ${money(left, SHORT[form.a])} quedan en tu caja con su costo; cuando los vendas, sale el resto de la ganancia.</span>` : "") +
    (form.b === form.c || (["CUP", "CUPT"].includes(form.b) && ["CUP", "CUPT"].includes(form.c)) ? (() => { const df = d.got - d.paid * d.qs / d.q; return `Diferencia<b class="num ${df < 0 ? "bad" : "good"}" style="font-size:20px">${df >= 0 ? "+" : ""}${money(df, SHORT[form.c])}</b>`; })() : "") +
    (prof != null ? `Ganancia<b class="num ${prof < 0 ? "bad" : "good"}">${prof >= 0 ? "+" : ""}${usd(prof)}</b>` : `<span class="muted">${["CUP", "CUPT"].includes(form.b) && form.b !== form.c ? "Para pasarla a USD falta la tasa de CUP por transferencia de hoy (en Tasas de hoy)." : "La ganancia en USD se calcula con las tasas de hoy; ponlas para verla."}</span>`) +
    (form.b === form.c ? "" : `<span class="muted">Si pagas y cobras en monedas distintas, la ganancia usa las tasas de hoy.</span>`);
}
async function saveDoble() {
  const d = readDoble(); if ($("fSave").disabled || form.saving) return;
  { const used = usedConfs(), rep = [...(form.tmSent || []), ...(form.tmRecv || [])].find(c => used.has(c)); if (rep) { $("fErr").textContent = "La transferencia op. " + rep + " ya está anotada."; return; } }
  form.saving = true;
  $("fSave").disabled = true;
  try {
    const tv = $("fT")?.value, t = tv && tv !== form.tv0 ? new Date(tv).getTime() : Date.now(), now = Date.now(), id1 = newId(), id2 = newId();
    const r2 = x => Math.round(x * 100) / 100;
    await S.db.collection("ops").doc(id1).set({ type: "cambio", t, giveCur: form.b, giveAmt: r2(d.paid), getCur: form.a, getAmt: d.q, rate: d.br, mode: "div", who: (form.ws || "").trim() || undefined, pair: id2, ...(form.tmSent?.length ? { confs: form.tmSent } : {}), by: S.me || null, created: now });
    const sell = { type: "cambio", t: t + 1, giveCur: form.a, giveAmt: Math.round(d.qs * 1e6) / 1e6, getCur: form.c, getAmt: r2(d.got), rate: d.sr, mode: "mul", pick: ["op:" + id1], who: (form.wb || "").trim() || undefined, pair: id1, confs: form.tmRecv?.length ? form.tmRecv : undefined, by: S.me || null, created: now + 1 };
    for (const k in sell) if (sell[k] === undefined) delete sell[k];
    await S.db.collection("ops").doc(id2).set(sell);
    closeSheet();
    snack("Compra y venta guardadas.", clientMsg(sell));
  } catch { if (form) form.saving = false; $("fSave").disabled = false; $("fErr").textContent = "No se pudo guardar. Inténtalo de nuevo."; }
}
function readPuente() {
  const v = id => ($(id)?.value ?? "");
  Object.assign(form, { a: v("pA"), q: v("pQ"), mid: v("pM"), p1: v("pP1"), b: v("pB"), p2: v("pP2"), who: v("pW") });
  const q = parseNum(form.q), p1 = parseNum(form.p1), p2 = parseNum(form.p2);
  const mid = q * p1, give = Math.round(mid / p2 * 100) / 100;
  const tv = $("fT")?.value, t = tv && tv !== form.tv0 ? new Date(tv).getTime() : Date.now();
  return { q, p1, p2, mid, op: { type: "cambio", t, giveCur: form.b, giveAmt: give, getCur: form.a, getAmt: q, rate: give > 0 ? Math.round(q / give * 1e6) / 1e6 : null, mode: "mul", who: (form.who || "").trim(), via: { mid: form.mid, p1, p2 } } };
}
function calcPuente() {
  const d = readPuente(), sum = $("fSum"), op = d.op;
  const err = !(d.q > 0) ? "Pon cuánto compraste." : !(d.p1 > 0) ? "Pon el precio en transferencia." : !(d.p2 > 0) ? "Pon a cuánto pagaste la transferencia." : op.giveCur === op.getCur ? "Lo que compras y la cripto con que pagas deben ser distintos." : "";
  $("fSave").disabled = !!err;
  if (err) { sum.innerHTML = `<span class="muted">${err}</span>`; return; }
  const calc = E.replay([...S.ops, { ...op, id: "~preview", created: Date.now() + 1e9 }], S.rates, cfg()), r = calc.res["~preview"];
  sum.innerHTML = `Transferencia<b class="num" style="font-size:20px">${money(d.mid, SHORT[form.mid])}</b>Entregas<b class="num" style="font-size:24px">${money(op.giveAmt, SHORT[op.giveCur])}</b>Recibes<b class="num" style="font-size:20px">${money(op.getAmt, SHORT[op.getCur])}</b><span class="muted">Te salió 1 ${esc(SHORT[op.giveCur])} = ${fmt(op.getAmt / op.giveAmt, 4)} ${esc(SHORT[op.getCur])}</span>` +
    `<span class="muted">Estos ${money(op.getAmt, SHORT[op.getCur])} se quedan en tu caja con el costo de los ${money(op.giveAmt, SHORT[op.giveCur])}. Se usan primero en tus próximos Zelle o cambios por ${esc(SHORT[op.giveCur])}, y ahí sale la ganancia de toda la cadena.</span>` +
    (S.calc.balances[op.giveCur] < op.giveAmt - 0.004 && !initMode() ? `<span class="warnr">Solo tienes ${money(Math.max(0, S.calc.balances[op.giveCur]), SHORT[op.giveCur])}.</span>` : "");
}
const HOME_SET = new Set(["CUP", "CUPT", "USD", "EUR"]);
async function savePuente() {
  const d = readPuente(); if ($("fSave").disabled) return;
  $("fSave").disabled = true;
  try { const doc = { ...d.op, by: S.me || null, created: Date.now() }; if (!doc.who) delete doc.who; await S.db.collection("ops").doc(newId()).set(doc); closeSheet(); snack("Guardado.", clientMsg(doc)); }
  catch { $("fSave").disabled = false; $("fErr").textContent = "No se pudo guardar. Inténtalo de nuevo."; }
}
function calcForm() {
  if (form && form.kind === "puente") return calcPuente();
  if (form && form.kind === "doble") return calcDoble();
  if (!form || ["repcli", "cuenta", "tarjeta", "tasas", "cierre", "cotizar", "contacto", "gestor", "precios", "clientes", "panel"].includes(form.kind)) return calcQuote();
  if (form.kind === "conteo") return calcConteo();
  const op = readForm(), err = validate(op), sum = $("fSum");
  $("fErr").textContent = "";
  $("fSave").disabled = !!err;
  if (!sum) return;
  if (err) { sum.innerHTML = `<span class="muted">${esc(err)}</span>`; return; }
  const base = S.ops.filter(o => o.id !== form.editId), test = { ...op, id: "~preview", created: form.editCreated || Date.now() + 1e9 }, calc = E.replay([...base, test], S.rates, cfg()), r = calc.res[test.id];
  let h = "";
  if (op.type === "pagogestor") { const left = calc.payables.filter(d => d.agentId === op.agentId).reduce((s, d) => s + d.left, 0); h = left > 0.004 ? `Le quedas debiendo<b class="num">${money(left, SHORT[op.cur])}</b>` : `<span class="good">Con esto quedas en paz con ${esc(gName(op.agentName))}.</span>`; }
  if (op.type === "zelle") { const i = r.info[0]; h = `${op.later ? "Le debes al gestor" : "Pagas al gestor"}<b class="num">${money(i.paid, i.pays)}</b>Tu contacto te debe<b class="num">${money(i.owed, "USDT")}</b><span class="muted">La ganancia aparece cuando vendas ese USDT.</span>`; }
  if (op.type === "pago") { h = `Cubre ${r.info.filter(i => i.zelle).length} Zelle · queda debiendo<b class="num">${money(owedOf(op.contact, calc), "USDT")}</b>`; }
  if (op.kind === "clasica") { sum.innerHTML = `Pagas<b class="num">${money(op.giveAmt, "USD")}</b><span class="muted">La ganancia aparece al cambiar esta Clásica por USD.</span>` + r.warn.map(w => `<span class="bad">${esc(w)}</span>`).join(""); return; }
  if (op.type === "cambio") {
    const ef = op.getAmt / op.giveAmt;
    h = `Tarifa efectiva<b class="num">${ef >= 1 ? "1 " + SHORT[op.giveCur] + " = " + fmt(ef, 4) + " " + SHORT[op.getCur] : "1 " + SHORT[op.getCur] + " = " + fmt(1 / ef, 4) + " " + SHORT[op.giveCur]}</b>`;
    const rw = rateWarn(op); if (rw) h += `<span class="warnr">${esc(rw)}</span>`;
    h += r.missing ? `<span class="muted">Ganancia: falta la tasa del día para calcularla.</span>` : Math.abs(r.usd) > 0.004 ? `Ganancia de este cambio<b class="num ${r.usd >= 0 ? "good" : "bad"}">${r.usd >= 0 ? "+" : ""}${usd(r.usd)}</b>` : `<span class="muted">Es una compra: la ganancia se verá cuando vendas.</span>`;
  }
  for (const w of r.warn) h += `<span class="bad">${esc(w)}</span>`;
  sum.innerHTML = h;
}
async function saveForm() {
  const btn = $("fSave"); if (btn.disabled) return;
  if (form.kind === "tasas") return saveRates();
  if (form.kind === "conteo") return saveConteo();
  if (form.kind === "precios") return savePrices();
  if (form.kind === "doble") return saveDoble();
  if (form.kind === "puente") return savePuente();
  const op = readForm(), err = validate(op);
  if (err) { $("fErr").textContent = err; return; }
  btn.disabled = true; btn.textContent = "Guardando…";
  try {
    const id = form.editId || newId();
    const doc = { ...op, by: form.editBy ?? S.me ?? null, created: form.editCreated || Date.now() };
    if (form.editId) doc.edited = Date.now();
    for (const k in doc) if (doc[k] === "" || doc[k] == null || (Array.isArray(doc[k]) && !doc[k].length)) delete doc[k];
    await S.db.collection("ops").doc(id).set(doc);
    if (doc.type === "zelle") try { localStorage.setItem("caja.lastZelle", JSON.stringify({ agent: doc.agentId, contact: doc.contact || "" })); } catch {}
    closeSheet();
    if (doc.type === "cambio" && !form?.editId) snack("Cambio guardado.", clientMsg(doc));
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



/* ---------- mis precios ---------- */
const PRICE_ROWS = [["USDT", "USD"], ["USDC", "USD"], ["USD", "CUP"], ["USD", "CUPT"], ["EUR", "CUP"], ["EUR", "USD"], ["CLA", "USDT"], ["CLA", "USD"]];
const myPrices = () => cfg().prices || { day: "", rows: [] };
function priceFor(give, get) {
  const rows = myPrices().rows || [];
  const s = rows.find(x => x.cur === give && x.vs === get && x.sell > 0); if (s) return { rate: s.sell, mode: "mul" };
  const b = rows.find(x => x.cur === get && x.vs === give && x.buy > 0); if (b) return { rate: b.buy, mode: "div" };
  return null;
}
async function savePrices() {
  const rows = [];
  for (const [cc, vs] of PRICE_ROWS) { const b = parseNum(document.querySelector(`[data-pb="${cc}|${vs}"]`).value), s = parseNum(document.querySelector(`[data-ps="${cc}|${vs}"]`).value); if (b > 0 || s > 0) rows.push({ cur: cc, vs, buy: b > 0 ? b : null, sell: s > 0 ? s : null }); }
  $("fSave").disabled = true;
  try { await saveCfg({ ...cfg(), prices: { day: today(), rows } }); closeSheet(); } catch { $("fSave").disabled = false; $("fErr").textContent = "No se pudo guardar."; }
}
function renderMyPrices() {
  const pr = myPrices(), rows = (pr.rows || []).filter(x => x.buy || x.sell), el = $("myPrices");
  if (!rows.length) { el.innerHTML = ""; return; }
  el.innerHTML = rows.map(x => `<button class="mypi" data-new="precios"><span>${esc(SHORT[x.cur])} en ${esc(SHORT[x.vs])}</span><b class="num">${x.buy ? fmt(x.buy, 4) : "—"} / ${x.sell ? fmt(x.sell, 4) : "—"}</b>${x.buy && x.sell ? `<span>margen ${fmt((x.sell / x.buy - 1) * 100, 2)} %</span>` : ""}</button>`).join("") + (pr.day !== today() ? `<button class="mypi" data-new="precios"><span>Son del ${esc(dayLabel(pr.day).toLowerCase())}</span><b>Actualizar</b></button>` : "");
}

/* ---------- atajos personales ---------- */
function renderFast() {
  const since = Date.now() - 30 * 864e5, groups = {};
  for (const o of S.ops) {
    if (o.t < since || o.opening || o.adj) continue;
    let k = null, label = "";
    if (o.type === "zelle") { k = "z|" + (o.agentId || ""); label = "Zelle · " + gName(o.agentName); }
    else if (o.type === "cambio" && o.kind === "clasica") { k = "cl|" + (o.who || ""); label = "Clásica" + (o.who ? " · " + o.who : ""); }
    else if (o.type === "cambio") { k = "c|" + o.giveCur + "|" + o.getCur + "|" + (o.who || "").toLowerCase(); label = SHORT[o.giveCur] + " → " + SHORT[o.getCur] + (o.who ? " · " + o.who : ""); }
    else if (o.type === "pago") { k = "p"; label = "Pago del contacto"; }
    else if (o.type === "gasto") { k = "g|" + (o.cat || ""); label = "Gasto · " + (o.cat || ""); }
    if (!k) continue;
    const g = (groups[k] ||= { n: 0, last: o, label }); g.n++; if (o.t > g.last.t) g.last = o;
  }
  const top = Object.values(groups).filter(g => g.n >= 2).sort((x, y) => y.n - x.n).slice(0, 6);
  $("fast").innerHTML = top.map(g => `<button class="fastb" data-rep="${esc(g.last.id)}">${esc(g.label)}</button>`).join("");
}

/* ---------- mensaje al cliente ---------- */
function clientMsg(o) {
  const rt = o.rate ? ` (a ${fmt(+o.rate, 4)})` : "";
  let t = `Recibí ${money(+o.getAmt, SHORT[o.getCur])}. Te entrego ${money(+o.giveAmt, SHORT[o.giveCur])}${rt}.`;
  if (o.pend === "get") t = `Te entregué ${money(+o.giveAmt, SHORT[o.giveCur])}${rt}. Quedas debiendo ${money(+o.getAmt, SHORT[o.getCur])}.`;
  if (o.pend === "give") t = `Recibí ${money(+o.getAmt, SHORT[o.getCur])}${rt}. Te quedo debiendo ${money(+o.giveAmt, SHORT[o.giveCur])}.`;
  return t + " Gracias.";
}
let snackT = 0;
function snack(text, msg) {
  const el = $("snack"); clearTimeout(snackT);
  el.innerHTML = `<span>${esc(text)}</span>${msg ? `<button id="snackMsg" data-msg="${esc(msg)}">Mensaje al cliente</button>` : ""}`;
  el.hidden = false; snackT = setTimeout(() => { el.hidden = true; }, 8000);
}
const GASTOS = ["Saldo y datos", "Transporte", "Mensajería", "Comisiones", "Comida", "Pago a ayudante", "Otro"];

/* ---------- gestores: deudas ---------- */
function payTotals() { const t = {}; for (const d of S.calc.payables) t[d.pays] = (t[d.pays] || 0) + d.left; return Object.entries(t); }
const gOwed = id => (S.calc?.payables || []).filter(d => d.agentId === id).reduce((s, d) => s + d.left, 0);
function owedTo(id) { const ds = (S.calc?.payables || []).filter(d => d.agentId === id); const cur = ds[0]?.pays || ""; return { amt: ds.filter(d => d.pays === cur).reduce((s, d) => s + d.left, 0), cur }; }

/* ---------- cuenta con una persona (gestor o cliente) ---------- */
const normW = s => String(s || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
function people() {
  const m = new Map();
  for (const g of cfg().agents) m.set(normW(g.name), g.name);
  for (const o of S.ops) { const w = o.who || ((o.type === "zelle" || o.type === "pagogestor" || o.type === "deudagestor") ? o.agentName : ""); if (w && !m.has(normW(w))) m.set(normW(w), w.trim()); }
  return [...m.values()].sort((x, y) => x.localeCompare(y, "es"));
}
function personData(name) {
  const k = normW(name), ag = cfg().agents.find(g => normW(g.name) === k);
  const mine = o => normW(o.who) === k || ((o.type === "zelle" || o.type === "pagogestor" || o.type === "deudagestor") && (ag ? o.agentId === ag.id : normW(o.agentName) === k));
  const ops = S.ops.filter(o => mine(o) && !o.opening).sort((x, y) => x.t - y.t);
  const owe = {}, recv = {}, add = (o2, c, v) => { o2[c] = (o2[c] || 0) + v; };
  for (const d of S.calc.payables) if (ag ? d.agentId === ag.id : normW(d.name) === k) add(owe, d.pays, d.left);
  for (const d of S.calc.cliOwe) if (normW(d.who) === k) add(owe, d.cur, d.left);
  for (const d of S.calc.cliRecv) if (normW(d.who) === k) add(recv, d.cur, d.left);
  return { ag, ops, owe, recv };
}
// Una línea en palabras, desde tu lado: qué te dio y qué le diste.
function personLine(o) {
  const r = S.calc.res[o.id] || { info: [] }, i = r.info?.[0] || {};
  if (o.type === "zelle") return { t: zName(o) + " " + money(+o.amount, "USD") + (o.conf ? " · " + o.conf : ""), d: (o.later ? "le toca " : "pagado al momento ") + money(i.paid || 0, SHORT[i.pays || o.pays || "USD"]) };
  if (o.type === "pagogestor") return { t: "Le pagaste", d: money(+o.amt, SHORT[o.cur] || o.cur) };
  if (o.type === "deudagestor") return { t: +o.amt > 0 ? "Deuda de antes" : "Ajuste de deuda", d: money(Math.abs(+o.amt), SHORT[o.cur] || o.cur) };
  if (o.type === "cobrocli") return { t: "Te pagó", d: money(+o.amt, SHORT[o.cur] || o.cur) };
  if (o.type === "pagocli") return { t: "Le pagaste", d: money(+o.amt, SHORT[o.cur] || o.cur) };
  if (o.type === "cambio") return { t: (o.kind === "clasica" ? "Clásica · " : "") + "Te dio " + money(+o.getAmt, SHORT[o.getCur]) + (o.pend === "get" ? " (te lo debe)" : ""), d: "le diste " + money(+o.giveAmt, SHORT[o.giveCur]) + (o.pend === "give" ? " (se lo debes)" : "") };
  return { t: opTitle(o), d: "" };
}
function personText(name, from) {
  const d = personData(name), sel = d.ops.filter(o => o.t >= from), fm = o => Object.entries(o).filter(([, v]) => v > 0.004).map(([c, v]) => money(v, SHORT[c] || c)).join(" + ");
  const L = [`Cuenta con ${name}`, from ? "Desde el " + new Date(from).toLocaleString("es", { day: "numeric", month: "numeric", hour: "numeric", minute: "2-digit" }) : "Todos los movimientos", ""];
  for (const o of sel) { const l = personLine(o); L.push(`${localDay(o.t).slice(8)}/${localDay(o.t).slice(5, 7)} ${timeLabel(o.t)} · ${l.t}${l.d ? " · " + l.d : ""}`); }
  L.push("", fm(d.owe) ? "Te debo: " + fm(d.owe) : "No te debo nada.", fm(d.recv) ? "Me debes: " + fm(d.recv) : "No me debes nada.");
  return L.join("\n");
}

/* ---------- editar ---------- */
function openEdit(id) {
  const op = S.ops.find(o => o.id === id); if (!op) return;
  const base = { editId: op.id, editT: op.t, editCreated: op.created || op.t, editBy: op.by ?? null, tv0: localInput(op.t) };
  const f2 = v => (v == null || v === "" ? "" : fmt(+v, 6).replace(/\s/g, ""));
  if (op.type === "zelle") return openSheet("zelle", { ...base, contact: op.contact || "", via: op.via || "zelle", cmode: op.cmode || "sub", agent: op.agentId, amount: f2(op.amount), pct: f2(op.pct), cpct: f2(op.cpct), conf: op.conf || "", later: !!op.later });
  if (op.type === "pago") return openSheet("pago", { ...base, contact: op.contact || "", amt: f2(op.amt), cur: op.cur || "USDT" });
  if (op.type === "pagogestor") return openSheet("pagogestor", { ...base, agent: op.agentId, agentName: op.agentName, amt: f2(op.amt), cur: op.cur || "USD" });
  if (op.kind === "clasica") return openSheet("clasica", { ...base, amt: f2(op.getAmt), pct: f2(op.rate ? (op.rate - 1) * 100 : (op.getAmt / op.giveAmt - 1) * 100), who: op.who || "" });
  if (op.type === "cambio") return openSheet("cambio", { ...base, giveCur: op.giveCur, giveAmt: f2(op.giveAmt), getCur: op.getCur, getAmt: f2(op.getAmt), rate: op.rate ? f2(op.rate) : "", mode: op.mode || "mul", pick: (op.pick || [])[0] || "", who: op.who || "", tmConf: op.conf || "", edited: "manual" });
  if (op.type === "aporte") return openSheet("aporte", { ...base, dir: op.dir || "in", cur: op.cur, amt: f2(op.amt), note: op.note || "", adj: !!op.adj });
}

function openRepeat(id) {
  const op = S.ops.find(o => o.id === id); if (!op) return;
  const f2 = v => (v == null || v === "" ? "" : fmt(+v, 6).replace(/\s/g, ""));
  if (op.type === "zelle") return openSheet("zelle", { contact: op.contact || "", via: op.via || "zelle", agent: op.agentId, pct: f2(op.pct), cpct: f2(op.cpct), later: !!op.later });
  if (op.type === "pago") return openSheet("pago", { contact: op.contact || "", cur: op.cur || "USDT" });
  if (op.type === "pagogestor") return openSheet("pagogestor", { agent: op.agentId, cur: op.cur || "USD" });
  if (op.kind === "clasica") return openSheet("clasica", { pct: f2(op.rate ? (op.rate - 1) * 100 : (op.getAmt / op.giveAmt - 1) * 100), who: op.who || "" });
  if (op.type === "cambio") return openSheet("cambio", { giveCur: op.giveCur, getCur: op.getCur, rate: op.rate ? f2(op.rate) : "", mode: op.mode || "mul", who: op.who || "", rateSet: true });
  if (op.type === "aporte") return openSheet("aporte", { dir: op.dir || "in", cur: op.cur, note: op.adj ? "" : op.note || "" });
}

/* ---------- 2. tarifa recordada ---------- */
const pairOps = (g, w) => S.ops.filter(o => o.type === "cambio" && !o.kind && o.giveCur === g && o.getCur === w && +o.giveAmt > 0 && +o.getAmt > 0).sort((x, y) => y.t - x.t);
function suggestRate() {
  if (!form || form.kind !== "cambio" || form.rateSet || form.editId) return;
  const g = $("fGc").value, w = $("fWc").value, who = ($("fWho").value || "").trim().toLowerCase();
  const list = pairOps(g, w).filter(o => o.rate > 0), hit = (who && list.find(o => (o.who || "").trim().toLowerCase() === who)) || null;
  const el = $("fRate"), hint = $("rateHint"), pp = priceFor(g, w);
  if (!hit && pp) {
    if (!el.value || form.autoRate) { el.value = fmt(pp.rate, 6).replace(/\s/g, ""); form.autoRate = true; form.mode = pp.mode; for (const b of document.querySelectorAll("[data-mode]")) b.classList.toggle("on", b.dataset.mode === form.mode); }
    if (hint) hint.textContent = "Tu precio de hoy (" + (pp.mode === "mul" ? "vendes" : "compras") + ")";
    return;
  }
  const last = hit || list[0];
  if (!last) { if (hint) hint.textContent = ""; return; }
  if (hit || !el.value || form.autoRate) { el.value = fmt(+last.rate, 6).replace(/\s/g, ""); form.autoRate = true; form.mode = last.mode || "mul"; for (const b of document.querySelectorAll("[data-mode]")) b.classList.toggle("on", b.dataset.mode === form.mode); }
  if (hint) hint.textContent = hit ? "Última tarifa con " + last.who + " (" + dayLabel(localDay(last.t)).toLowerCase() + ")" : "Tu última tarifa para estas monedas (" + dayLabel(localDay(last.t)).toLowerCase() + ")";
}
// 7c. Tarifa muy distinta a la habitual para ese par de monedas.
function rateWarn(op) {
  const xs = pairOps(op.giveCur, op.getCur).filter(o => o.id !== form.editId).slice(0, 10).map(o => +o.getAmt / +o.giveAmt).sort((p, q) => p - q);
  if (xs.length < 3) return "";
  const med = xs[Math.floor(xs.length / 2)], ef = op.getAmt / op.giveAmt, dev = Math.abs(ef / med - 1);
  return dev > 0.05 ? "Ojo: esta tarifa es " + Math.round(dev * 100) + " % distinta de la que sueles usar para estas monedas. Revisa los números." : "";
}

/* ---------- 4. estado de cuenta del contacto ---------- */
function contactoText() {
  const id = form?.contact || "", zs = S.calc.recv.filter(z => z.contact === id), lines = ["Zelle pendientes de pago (" + zs.length + ")", ""];
  for (const z of zs) { const op = S.ops.find(o => o.id === z.opId) || {}; lines.push(`${localDay(z.t)} · ${z.opening ? "deuda anterior" : money(z.amount, "USD")}${op.conf ? " · conf. " + op.conf : ""} · ${money(z.left, "USDT")}${z.left < z.owed - 1e-6 ? " (falta)" : ""}`); }
  lines.push("", "Total: " + money(owedOf(id), "USDT"));
  return lines.join("\n");
}
/* ---------- 5. cuentas con un gestor ---------- */
function gestorData(id, from) {
  const zs = S.ops.filter(o => o.type === "zelle" && o.agentId === id && localDay(o.t) >= from).sort((x, y) => x.t - y.t);
  const pays = S.ops.filter(o => o.type === "pagogestor" && o.agentId === id && localDay(o.t) >= from);
  const rows = zs.map(o => { const i = S.calc.res[o.id]?.info[0] || {}; return { o, paid: i.paid || 0, cur: i.pays || o.pays || "USD", debt: S.calc.payables.find(d => d.opId === o.id)?.left || 0 }; });
  const tot = rows.reduce((s, r) => s + +r.o.amount, 0), due = rows.reduce((s, r) => s + r.paid, 0);
  const paidLater = pays.reduce((s, o) => s + +o.amt, 0), debt = (S.calc.payables || []).filter(d => d.agentId === id).reduce((s, d) => s + d.left, 0);
  return { rows, tot, due, paidLater, debt, cur: rows[0]?.cur || "USD" };
}
function gestorText(id, from) {
  const g = cfg().agents.find(x => x.id === id) || { name: "Gestor" }, d = gestorData(id, from);
  const lines = [`Cuentas con ${g.name} desde ${from}`, ""];
  for (const r of d.rows) lines.push(`${localDay(r.o.t)} · Zelle ${money(+r.o.amount, "USD")}${r.o.conf ? " · conf. " + r.o.conf : ""} · te toca ${money(r.paid, r.cur)}${r.debt > 0.004 ? " (pendiente)" : ""}`);
  lines.push("", `Zelle: ${d.rows.length} · ${money(d.tot, "USD")}`, `Te toca: ${money(d.due, d.cur)}`);
  if (d.paidLater) lines.push(`Pagos aparte: ${money(d.paidLater, d.cur)}`);
  lines.push(`Te debo ahora: ${money(d.debt, d.cur)}`);
  return lines.join("\n");
}
async function shareText(text, msgEl) {
  try { if (navigator.share) { await navigator.share({ text }); return; } } catch (e) { if (e?.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(text); if (msgEl) msgEl.textContent = "Copiado. Pégalo en el chat."; } catch { if (msgEl) msgEl.textContent = "No se pudo compartir."; }
}

/* ---------- 9. exportar a Excel ---------- */
function exportCSV(which) {
  const d = new Date(), y = d.getFullYear(), m = d.getMonth() - (which === "1" ? 1 : 0);
  const from = which === "all" ? "0000" : localDay(new Date(y, m, 1, 12).getTime()), to = which === "all" ? "9999" : localDay(new Date(y, m + 1, 0, 12).getTime());
  const ops = S.ops.filter(o => { const k = localDay(o.t); return k >= from && k <= to; }).sort((p, q) => p.t - q.t);
  const num = v => (v === "" || v == null || isNaN(v) ? "" : String(Math.round(+v * 100) / 100).replace(".", ","));
  const q = v => '"' + String(v ?? "").replace(/"/g, '""') + '"';
  const head = ["Fecha", "Hora", "Tipo", "Detalle", "Entrega", "Monto entregado", "Recibe", "Monto recibido", "Gestor o cliente", "Confirmación", "Ganancia USD", "Nota"];
  const rows = ops.map(o => {
    let ec = "", ea = "", rc = "", ra = "";
    if (o.type === "cambio") { ec = SHORT[o.giveCur]; ea = o.giveAmt; rc = SHORT[o.getCur]; ra = o.getAmt; }
    if (o.type === "zelle") { const i = S.calc.res[o.id]?.info[0] || {}; rc = "Zelle USD"; ra = o.amount; ec = SHORT[i.pays] || "USD"; ea = i.paid; }
    if (o.type === "pago") { rc = o.cur || "USDT"; ra = o.amt; }
    if (o.type === "pagogestor") { ec = SHORT[o.cur] || o.cur; ea = o.amt; }
    if (o.type === "gasto" || o.type === "pagocli") { ec = SHORT[o.cur] || o.cur; ea = o.amt; }
    if (o.type === "cobrocli") { rc = SHORT[o.cur] || o.cur; ra = o.amt; }
    if (o.type === "aporte") { if (o.dir === "out") { ec = SHORT[o.cur]; ea = o.amt; } else { rc = SHORT[o.cur]; ra = o.amt; } }
    const dd = new Date(o.t);
    return [localDay(o.t), pad(dd.getHours()) + ":" + pad(dd.getMinutes()), TYPES[o.type] + (o.kind === "clasica" ? " (Clásica)" : o.adj ? " (ajuste)" : ""), opTitle(o), ec, num(ea), rc, num(ra), o.type === "zelle" || o.type === "pagogestor" ? gName(o.agentName) : o.who || "", o.conf || "", num(S.calc.res[o.id]?.usd || 0), o.note || ""];
  });
  const csv = "\ufeff" + [head, ...rows].map(r => r.map(q).join(";")).join("\r\n");
  const name = "business-manager-" + (which === "all" ? "todo" : from.slice(0, 7)) + ".csv";
  const f = new File([csv], name, { type: "text/csv" });
  const go = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = name; document.body.appendChild(a); a.click(); a.remove(); };
  if (navigator.canShare && navigator.canShare({ files: [f] })) navigator.share({ files: [f], title: name }).catch(e => { if (e?.name !== "AbortError") go(); }); else go();
  return ops.length;
}

/* ---------- 1. capturas compartidas desde otra app ---------- */
async function takeShared() {
  const n = +new URLSearchParams(location.search).get("compartido");
  if (!n) return;
  history.replaceState(null, "", location.pathname + location.hash);
  try {
    const c = await caches.open("caja-compartido"), files = [];
    for (let i = 0; i < n; i++) { const r = await c.match("./compartido/" + i); if (r) files.push(new File([await r.blob()], decodeURIComponent(r.headers.get("x-name") || "captura"), { type: r.headers.get("content-type") || "image/jpeg" })); }
    await caches.delete("caja-compartido");
    if (!files.length) return;
    const go = async () => {
      if (!$("lock").hidden) return setTimeout(go, 400);
      // Una sola captura: puede ser Transfermóvil (cambio) o Zelle; si son varias, son Zelle.
      if (files.length === 1 && window.OCR) {
        openSheet("zelle"); $("capOut").innerHTML = '<p class="muted">Leyendo la captura…</p>';
        try { const r = await OCR.read(files[0], m => { if ($("capOut")) $("capOut").innerHTML = `<p class="muted">${esc(m)}</p>`; }); if (r.kind === "transfer") { openSheet("cambio"); return applyTransfer(r); } } catch {}
      } else openSheet("zelle");
      readCaptures(files);
    };
    const wait = () => (S.calc ? go() : setTimeout(wait, 200)); wait();
  } catch {}
}

/* ---------- dictado ---------- */
const SAY_EX = ["zelle 104 Dario", "sele de 52 Ana fiado", "me llegaron 300 usdt", "vendí 100 usdt a 1,03 a Pedro", "vendí 200 usdt al 3 %", "compré 200 usdt a 1,02", "cambié 100 fulas por 49 mil pesos", "vendí 200 usd a 520 por transferencia", "cogí 500 clásica", "le di a Dario 100", "puse 1000 usd", "saqué 2 mil pesos", "gasté 500 pesos en saldo", "vendí 100 usdt a 1,03 a Pedro me queda debiendo", "Pedro me pagó 103 usd", "compré 100 usd a 1050 por transferencia pagada con usdt a 1150"];
function runSay(text) {
  const msg = $("sayMsg"), r = window.Say && Say.parse(text, cfg().agents, [...new Set(S.ops.map(o => (o.who || "").trim()).filter(Boolean))]);
  if (!String(text || "").trim()) return;
  if (!r) { msg.innerHTML = `No entendí “${esc(text)}”. <button class="lk" id="sayHelp">Ver ejemplos</button>`; return; }
  msg.textContent = "Entendí: " + r.say + ". Revisa y guarda.";
  $("sayIn").value = "";
  const p = { ...r.preset };
  for (const k of ["amount", "amt", "giveAmt", "getAmt", "rate"]) if (typeof p[k] === "number") p[k] = fmt(p[k], 6).replace(/\s/g, "");
  for (const k in p) if (p[k] === undefined || p[k] === "") delete p[k];
  openSheet(r.kind, p);
}
let rec = null;
function startMic() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition, btn = $("sayMic"), msg = $("sayMsg");
  const kb = () => { msg.textContent = "Toca el cuadro y usa el micrófono del teclado para dictar."; $("sayIn").focus(); };
  if (!SR) return kb();
  if (rec) { rec.stop(); return; }
  rec = new SR(); rec.lang = "es-US"; rec.interimResults = true; rec.maxAlternatives = 1;
  let final = "";
  rec.onresult = e => { let txt = ""; for (const res of e.results) { txt += res[0].transcript; if (res.isFinal) final = txt; } $("sayIn").value = txt; };
  rec.onerror = e => { if (e.error === "no-speech") msg.textContent = "No te escuché. Toca el micrófono e inténtalo otra vez."; else if (e.error === "not-allowed") msg.textContent = "Hace falta permitir el micrófono a la app."; else kb(); };
  rec.onend = () => { btn.classList.remove("on"); rec = null; const v = final || $("sayIn").value; if (v.trim()) runSay(v); };
  btn.classList.add("on"); msg.textContent = "Te escucho…";
  try { rec.start(); } catch { btn.classList.remove("on"); rec = null; kb(); }
}

/* ---------- conteo y cuadre ---------- */
// Conteo inicial: mientras no se haya hecho, aunque ya haya operaciones anotadas.
const initMode = () => !S.ops.some(o => o.init || (o.type === "aporte" && o.note === "Conteo inicial") || o.opening);
// Lo que hay físicamente: el saldo más lo apartado para clientes a los que les debes.
const physical = () => Object.fromEntries(E.CURS.map(c => [c, (S.calc.balances[c] || 0) + (S.calc.reserved?.[c] || 0)]));
function conteoDiffs() {
  const first = initMode(), late = first && S.ops.length > 0, b = physical(), out = [], neg = [];
  for (const c of [...E.CURS, ...contacts().map(x => "OWED:" + x.id), ...cfg().agents.map(g => "GEST:" + g.id)]) {
    const raw = form.vals[c]; if (raw == null || String(raw).trim() === "") continue;
    const n = parseNum(raw); if (!(n >= 0)) return { err: "Revisa el número de " + N[c] + "." };
    const d = first && !late ? n : Math.round((n - (c.startsWith("OWED:") ? owedOf(c.slice(5)) - (S.calc.creditBy?.[c.slice(5)] || 0) : c.startsWith("GEST:") ? gOwed(c.slice(5)) : b[c])) * 100) / 100;
    if (late && d < -0.004 && !c.startsWith("GEST:")) { neg.push([c, d]); continue; }
    if (Math.abs(d) >= 0.005) out.push([c, d]);
  }
  return { out, first, late, neg };
}
function calcConteo() {
  const r = conteoDiffs(), sum = $("fSum");
  $("fErr").textContent = r.err || "";
  if (r.err) { $("fSave").disabled = true; sum.innerHTML = ""; return; }
  $("fSave").disabled = !r.out.length;
  const negTxt = (r.neg || []).map(([c, d]) => `<span class="warnr">${esc(N[c] || (c.startsWith("GEST:") ? "Lo que le debías a " + gName((cfg().agents.find(x => x.id === c.slice(5)) || {}).name) : "Lo que te debía " + ctName(c.slice(5))))}: con lo anotado tendrías ${fmt(-d, 2)} más de lo que contaste. Revisa las operaciones de esa caja.</span>`).join("");
  if (r.late && r.out.length) { sum.innerHTML = `<span class="muted">Empezaste con:</span>` + r.out.map(([c, d]) => `<span>${esc(N[c] || (c.startsWith("GEST:") ? "Lo que le debías a " + gName((cfg().agents.find(x => x.id === c.slice(5)) || {}).name) : "Lo que te debía " + ctName(c.slice(5))))}: <b class="num" style="display:inline;font-size:15px">${fmt(d, 2)}</b></span>`).join("") + negTxt; return; }
  if (negTxt && !r.out.length) { sum.innerHTML = negTxt; return; }
  sum.innerHTML = !r.out.length ? `<span class="muted">${r.first ? "Escribe lo que tienes en al menos una caja." : "Todo coincide: no hay nada que ajustar."}</span>` :
    r.first ? r.out.map(([c, d]) => `<span>${esc(N[c] || (c.startsWith("GEST:") ? "Lo que le debías a " + gName((cfg().agents.find(x => x.id === c.slice(5)) || {}).name) : "Lo que te debía " + ctName(c.slice(5))))}: <b class="num" style="display:inline;font-size:15px">${fmt(d, 2)}</b></span>`).join("") :
    r.out.map(([c, d]) => `<span>${esc(N[c] || (c.startsWith("GEST:") ? "Lo que le debías a " + gName((cfg().agents.find(x => x.id === c.slice(5)) || {}).name) : "Lo que te debía " + ctName(c.slice(5))))}: <b class="num ${d < 0 ? "bad" : "good"}" style="display:inline;font-size:15px">${c.startsWith("OWED:") || c.startsWith("GEST:") ? (d > 0 ? fmt(d, 2) + " más" : fmt(-d, 2) + " menos") : (d > 0 ? "sobran " : "faltan ") + fmt(Math.abs(d), 2)}</b></span>`).join("") + `<span class="muted">Se anotan como ajuste, no como ganancia ni pérdida.</span>`;
}
async function saveConteo() {
  const r = conteoDiffs(); if (r.err || !r.out.length) return;
  $("fSave").disabled = true;
  try {
    const t = r.late ? Math.min(...S.ops.map(o => o.t)) - 60000 : Date.now();
    for (const [i, [c, d]] of r.out.entries()) {
      if (c.startsWith("GEST:")) { const g = cfg().agents.find(x => x.id === c.slice(5)) || {}; await S.db.collection("ops").doc(newId()).set({ type: "deudagestor", agentId: g.id, agentName: g.name, cur: g.pays || "USD", amt: d, t: d > 0 ? t : Date.now(), created: (d > 0 ? t : Date.now()) + i, init: r.first || undefined }); continue; }
      if (c.startsWith("OWED:")) { const contact = c.slice(5) || undefined; await S.db.collection("ops").doc(newId()).set(d > 0 ? { type: "zelle", opening: true, contact, owed: d, t, created: t + i, init: r.first || undefined } : { type: "ajdeuda", contact, amt: -d, t, created: t + i }); continue; }
      const doc = r.first ? { type: "aporte", dir: "in", cur: c, amt: d, note: "Conteo inicial", init: true, t, created: t + i } : { type: "aporte", dir: d > 0 ? "in" : "out", cur: c, amt: Math.abs(d), note: "Cuadre con el dinero real", adj: true, t, created: t + i };
      await S.db.collection("ops").doc(newId()).set(doc);
    }
    closeSheet();
  } catch { $("fSave").disabled = false; $("fErr").textContent = "No se pudo guardar. Inténtalo de nuevo."; }
}

/* ---------- cierre del día ---------- */
function cierreData(day) {
  const ops = S.ops.filter(o => localDay(o.t) === day);
  const prof = S.calc.attr.filter(x => x.day === day);
  const cat = {}; let tot = 0, miss = 0;
  for (const x of prof) { if (x.usd == null) { miss++; continue; } const k = catOf(x.origin); cat[k] = (cat[k] || 0) + x.usd; tot += x.usd; }
  const z = ops.filter(o => o.type === "zelle" && !o.opening), zTot = z.reduce((s, o) => s + +o.amount, 0);
  const paidG = {}; for (const o of z) { const i = S.calc.res[o.id]?.info[0]; if (i && !o.later) paidG[i.pays] = (paidG[i.pays] || 0) + i.paid; }
  for (const o of ops.filter(o => o.type === "pagogestor")) paidG[o.cur] = (paidG[o.cur] || 0) + +o.amt;
  const cob = ops.filter(o => o.type === "pago").reduce((s, o) => s + +o.amt, 0);
  return { ops, tot, miss, cat, zN: z.length, zTot, paidG, cob, cambios: ops.filter(o => o.type === "cambio").length };
}
const dayTitle = day => day === today() ? "Ganancia de hoy" : day === localDay(Date.now() - 864e5) ? "Ganancia de ayer" : "Ganancia del " + dayLabel(day).toLowerCase();
function cierreHTML(day) {
  const d = cierreData(day), isToday = day === today();
  const L = (k, v) => `<div><span class="muted">${k}</span><b class="num">${v}</b></div>`;
  return `<div class="hero" style="margin:0 0 12px"><div class="lbl">${esc(dayTitle(day))}</div><div class="big num" style="font-size:38px">${usd(d.tot)}</div>${d.miss ? `<div style="font-size:14px">${d.miss} parte(s) sin tasa: falta sumarlas</div>` : ""}</div>` +
    `<div class="rep"><div class="lines">${Object.keys(d.cat).length ? Object.entries(d.cat).map(([k, v]) => L(k, (v >= 0 ? "+" : "") + usd(v))).join("") : '<span class="muted">Sin ganancia cerrada este día.</span>'}</div></div>` +
    `<div class="rep"><div class="lines">${L("Operaciones", d.ops.length)}${L("Zelle recibidos", d.zN + (d.zN ? " · " + money(d.zTot, "USD") : ""))}${L("Pagado a gestores", Object.entries(d.paidG).map(([c, v]) => money(v, SHORT[c])).join(" + ") || "0")}${L("Cobrado al contacto", money(d.cob, "USDT"))}${L("Cambios", d.cambios)}</div></div>` +
    (isToday ? `<div class="rep"><h3>Saldos ahora</h3><div class="lines">${E.CURS.filter(c => Math.abs(S.calc.balances[c]) > 0.005).map(c => L(N[c], fmtC(S.calc.balances[c], c))).join("") || '<span class="muted">Sin saldos.</span>'}${contacts().filter(x => owedOf(x.id) > 0.004).map(x => L("Te debe " + ctName(x.id), money(owedOf(x.id), "USDT"))).join("")}${payTotals().length ? L("Debes a gestores", payTotals().map(([c, v]) => money(v, SHORT[c])).join(" + ")) : ""}</div></div>` : "");
}
function cierreText(day) {
  const d = cierreData(day), lines = [`Cierre: ${dayTitle(day).replace("Ganancia ", "")} (${day})`, `Ganancia: ${usd(d.tot)}${d.miss ? " (faltan tasas)" : ""}`];
  for (const [k, v] of Object.entries(d.cat)) lines.push(`  ${k}: ${usd(v)}`);
  lines.push(`Operaciones: ${d.ops.length}`, `Zelle: ${d.zN}${d.zN ? " · " + money(d.zTot, "USD") : ""}`, `Pagado a gestores: ${Object.entries(d.paidG).map(([c, v]) => money(v, SHORT[c])).join(" + ") || "0"}`, `Cobrado al contacto: ${money(d.cob, "USDT")}`);
  if (day === today()) { lines.push("Saldos:"); for (const c of E.CURS) if (Math.abs(S.calc.balances[c]) > 0.005) lines.push(`  ${N[c]}: ${fmtC(S.calc.balances[c], c)}`); for (const x of contacts()) if (owedOf(x.id) > 0.004) lines.push(`Te debe ${ctName(x.id)}: ${money(owedOf(x.id), "USDT")}`); if (payTotals().length) lines.push(`Debes a gestores: ${payTotals().map(([c, v]) => money(v, SHORT[c])).join(" + ")}`); }
  return lines.join("\n");
}

/* ---------- resumen por negocio, gestor y cliente ---------- */
function catOf(originId) { const o = S.ops.find(x => x.id === originId); if (!o) return "Compraventa"; if (o.type === "gasto") return "Gastos"; if (o.type === "zelle" || o.type === "pago" || o.type === "pagogestor") return "Zelle"; if (o.kind === "clasica") return "Clásica"; return "Compraventa"; }
function renderResumen(from) {
  const xs = S.calc.attr.filter(x => x.day >= from);
  const el = $("resumen");
  if (!xs.length) { el.innerHTML = ""; return; }
  const add = (m, k, v) => { if (!k) return; m[k] = (m[k] || 0) + v; };
  const cat = {}, gest = {}, cli = {}; let tot = 0, miss = 0;
  for (const x of xs) {
    if (x.usd == null) { miss++; continue; }
    tot += x.usd; add(cat, catOf(x.origin), x.usd);
    const o = S.ops.find(y => y.id === x.origin), at = S.ops.find(y => y.id === x.at);
    if (o?.type === "zelle") add(gest, gName(o.agentName), x.usd);
    add(cli, (at?.who || "").trim() || (o?.type === "cambio" ? (o.who || "").trim() : ""), x.usd);
  }
  const block = (title, m, n = 5) => { const es = Object.entries(m).sort((p, q) => q[1] - p[1]).slice(0, n); if (!es.length) return ""; const mx = Math.max(...es.map(e => Math.abs(e[1])), 0.01); return `<h3>${title}</h3>` + es.map(([k, v]) => `<div class="rrow"><span>${esc(k)}</span><b class="num ${v < 0 ? "bad" : ""}">${v >= 0 ? "+" : ""}${usd(v)}</b><div class="rbar ${v < 0 ? "neg" : ""}"><i style="width:${Math.round(Math.abs(v) / mx * 100)}%"></i></div></div>`).join(""); };
  el.innerHTML = `<div class="rep"><div class="rrow" style="font-size:17px"><span>Ganancia del período</span><b class="num ${tot < 0 ? "bad" : "good"}">${tot >= 0 ? "+" : ""}${usd(tot)}</b></div>${miss ? `<p class="muted" style="margin:2px 0 0;font-size:13px">${miss} parte(s) sin tasa todavía</p>` : ""}${block("Por negocio", cat)}${block("Por gestor", gest)}${block("Por cliente o cambista", cli)}</div>`;
}

/* ---------- reporte de clientes ---------- */
function clientReport(from) {
  const P = {}, k0 = w => normW(w);
  const get = name => (P[k0(name)] ||= { name: name.trim(), n: 0, zN: 0, zUSD: 0, cN: 0, gave: {}, got: {}, pairs: {}, profit: 0, first: Infinity, last: 0 });
  const addm = (m, c, v) => { m[c] = (m[c] || 0) + v; };
  for (const o of S.ops) {
    if (o.t < from || o.opening || o.type === "deudagestor") continue;
    const isZ = o.type === "zelle" || o.type === "pagogestor";
    const w = isZ ? o.agentName : o.who; if (!w || !String(w).trim()) continue;
    const p = get(w); p.n++; p.first = Math.min(p.first, o.t); p.last = Math.max(p.last, o.t);
    if (o.type === "zelle") { p.zN++; p.zUSD += +o.amount || 0; }
    else if (o.type === "cambio") { p.cN++; addm(p.got, o.getCur, +o.getAmt); addm(p.gave, o.giveCur, +o.giveAmt); const pk = SHORT[o.giveCur] + " → " + SHORT[o.getCur]; p.pairs[pk] = (p.pairs[pk] || 0) + 1; }
  }
  for (const x of S.calc.attr) {
    if (x.usd == null) continue; const at = S.ops.find(y => y.id === x.at), o = S.ops.find(y => y.id === x.origin);
    if (!at || at.t < from) continue;
    const w = o?.type === "zelle" ? o.agentName : (at.who || (o?.type === "cambio" ? o.who : "")); if (!w || !String(w).trim()) continue;
    get(w).profit += x.usd;
  }
  return Object.values(P).map(p => { const pd = personData(p.name); return { ...p, owe: pd.owe, recv: pd.recv }; }).sort((x, y) => y.profit - x.profit || y.n - x.n);
}
const fmMap = o => Object.entries(o).filter(([, v]) => Math.abs(v) > 0.004).map(([c, v]) => money(v, SHORT[c] || c)).join(" + ");
function repFrom(range) { return range === "todo" ? 0 : range === "mes" ? new Date(monthStart() + "T00:00").getTime() : range === "7" ? Date.now() - 7 * 864e5 : new Date(today() + "T00:00").getTime(); }
function clientReportText(range) {
  const L = ["Reporte de clientes · " + ({ hoy: "hoy", "7": "últimos 7 días", mes: "este mes", todo: "todo" })[range], ""];
  for (const p of clientReport(repFrom(range))) {
    L.push(`${p.name}: ${p.n} ${p.n === 1 ? "operación" : "operaciones"} · ganancia ${usd(p.profit)}`);
    if (p.zN) L.push(`  Zelle: ${p.zN} · ${money(p.zUSD, "USD")}`);
    if (p.cN) L.push(`  Cambios: ${p.cN} · te dio ${fmMap(p.got)} · le diste ${fmMap(p.gave)}`);
    if (fmMap(p.owe)) L.push(`  Le debes: ${fmMap(p.owe)}`); if (fmMap(p.recv)) L.push(`  Te debe: ${fmMap(p.recv)}`);
  }
  return L.join("\n");
}
function clientReportCSV(range) {
  const q = s => '"' + String(s ?? "").replace(/"/g, '""') + '"', n2 = v => String(Math.round(v * 100) / 100).replace(".", ",");
  const rows = [["Cliente", "Operaciones", "Zelle", "Zelle USD", "Cambios", "Te dio", "Le diste", "Ganancia USD", "Le debes", "Te debe", "Primera", "Última"].map(q).join(";")];
  for (const p of clientReport(repFrom(range))) rows.push([p.name, p.n, p.zN, n2(p.zUSD), p.cN, fmMap(p.got), fmMap(p.gave), n2(p.profit), fmMap(p.owe), fmMap(p.recv), localDay(p.first), localDay(p.last)].map(q).join(";"));
  return "\ufeff" + rows.join("\r\n");
}

/* ---------- copias ---------- */
const lastBackup = () => +(localStorage.getItem("caja.lastBackup") || 0);
const markBackup = () => { try { localStorage.setItem("caja.lastBackup", String(Date.now())); } catch {} };
function backupFile() { return new File([JSON.stringify({ app: "caja-del-negocio", v: 1, at: new Date().toISOString(), ...S.db.dump() })], "caja-copia-" + localDay() + ".json", { type: "application/json" }); }
function downloadBackup() { const f = backupFile(), a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); markBackup(); }
async function shareBackup() {
  const f = backupFile();
  if (navigator.canShare && navigator.canShare({ files: [f] })) {
    try { await navigator.share({ files: [f], title: "Copia de la Caja" }); markBackup(); return "Copia enviada. Guárdala en un chat tuyo de Telegram o en tu correo."; }
    catch (e) { if (e?.name === "AbortError") return ""; }
  }
  downloadBackup(); return "Copia descargada en el teléfono. Mándala también a Telegram o a tu correo.";
}

/* ---------- PIN ---------- */
const pinGet = () => { try { return JSON.parse(localStorage.getItem("caja.pin") || "null"); } catch { return null; } };
async function pinHash(pin, salt) { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(salt + ":" + pin)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join(""); }
async function pinSet(pin) { const salt = crypto.getRandomValues(new Uint32Array(2)).join("-"); localStorage.setItem("caja.pin", JSON.stringify({ salt, hash: await pinHash(pin, salt) })); }
async function pinOk(pin) { const p = pinGet(); return !p || (await pinHash(pin, p.salt)) === p.hash; }
let pinFails = 0, pinWait = 0, hiddenAt = 0;
// Cuánto tiempo puede estar cerrada la app sin volver a pedir el PIN (minutos).
const pinFor = () => { const v = +localStorage.getItem("caja.pinFor"); return Number.isFinite(v) && localStorage.getItem("caja.pinFor") != null ? v : 60; };
const pinSeen = () => +localStorage.getItem("caja.seen") || 0;
const markSeen = () => { if ($("lock").hidden) try { localStorage.setItem("caja.seen", String(Date.now())); } catch {} };
const PIN_FOR = [[0, "Siempre"], [5, "5 minutos"], [30, "30 minutos"], [60, "1 hora"], [240, "4 horas"], [720, "12 horas"], [1440, "1 día"]];
function lockNow() { const l = $("lock"); l.hidden = false; $("lockPin").value = ""; $("lockMsg").textContent = "Escribe tu PIN"; $("lockHelp").innerHTML = ""; setTimeout(() => $("lockPin").focus(), 50); }
async function tryUnlock() {
  if (Date.now() < pinWait) { $("lockMsg").textContent = "Espera unos segundos e inténtalo otra vez."; return; }
  if (await pinOk($("lockPin").value.trim())) { pinFails = 0; $("lock").hidden = true; $("lockPin").value = ""; markSeen(); return; }
  pinFails++; $("lockPin").value = "";
  if (pinFails >= 5) { pinWait = Date.now() + 30000; pinFails = 0; $("lockMsg").textContent = "Demasiados intentos. Espera 30 segundos."; }
  else $("lockMsg").textContent = "PIN incorrecto";
}
document.addEventListener("visibilitychange", () => { if (document.hidden) { markSeen(); hiddenAt = Date.now(); } else if (pinGet() && $("lock").hidden && Date.now() - Math.max(hiddenAt, pinSeen()) > pinFor() * 60000) lockNow(); });
addEventListener("pagehide", markSeen);
setInterval(() => { if (!document.hidden) markSeen(); }, 60000);
function drawPinBox(msg = "") {
  const on = !!pinGet(), box = $("pinBox");
  box.innerHTML = (on ? `<p style="margin:0 0 10px;font-size:15px"><b>El PIN está activo.</b></p><div class="two"><label class="f"><span>PIN actual</span><input id="pinOld" type="password" inputmode="numeric" maxlength="8" autocomplete="off"></label><label class="f"><span>PIN nuevo (vacío = quitar)</span><input id="pinNew" type="password" inputmode="numeric" maxlength="8" autocomplete="off"></label></div><button class="chip" id="pinChange">Cambiar o quitar PIN</button>`
    : `<div class="two"><label class="f"><span>PIN nuevo (4 a 8 números)</span><input id="pinNew" type="password" inputmode="numeric" maxlength="8" autocomplete="off"></label><label class="f"><span>Repítelo</span><input id="pinRep" type="password" inputmode="numeric" maxlength="8" autocomplete="off"></label></div><button class="chip" id="pinOn">Activar PIN</button>`) +
    (on ? `<label class="f" style="margin-top:12px"><span>Pedir el PIN si la app estuvo cerrada más de</span><select id="pinFor">${PIN_FOR.map(([m, t]) => `<option value="${m}" ${m === pinFor() ? "selected" : ""}>${t}</option>`).join("")}</select></label>` : "") +
    `<p class="muted" id="pinMsg" style="font-size:14px;margin:8px 0 0">${esc(msg)}</p>`;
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
// Números de operación de Transfermóvil ya anotados (para no anotar dos veces la misma transferencia).
const usedConfs = (skip = []) => { const s = new Set(); for (const o of S.ops) { if (skip.includes(o.id)) continue; if (o.type === "cambio" && o.conf) s.add(o.conf); for (const c of o.confs || []) s.add(c); } return s; };
async function readTmCaps(files) {
  form.tms ||= []; const out = $("tmsOut");
  for (const f of files) {
    try { const r = await OCR.read(f, m => { out.textContent = f.name + ": " + m; });
      if (r.kind !== "transfer" || !r.amount) form.tms.push({ err: "no parece una transferencia, o no leí el monto", name: f.name });
      else form.tms.push({ amount: r.amount, conf: r.conf || "", sent: r.sent !== false, t: ymd(r.date) ? whenOf(r.date, r.time) : null, name: f.name });
    } catch (e) { form.tms.push({ err: navigator.onLine ? "no se pudo leer" : "sin internet para descargar el lector", name: f.name }); }
  }
  applyTms();
}
function applyTms() {
  const tms = form.tms || [], used = usedConfs(), ok = tms.filter(x => !x.err);
  const dupe = x => x.conf && (used.has(x.conf) || tms.filter(y => y.conf === x.conf).length > 1);
  const sent = ok.filter(x => x.sent && !dupe(x)), recv = ok.filter(x => !x.sent && !dupe(x));
  $("tmsOut").innerHTML = tms.map((x, i) => `<div class="lot"><div>${x.err ? esc(x.name) + ": " + esc(x.err) : (x.sent ? "Pagaste " : "Te pagaron ") + esc(money(x.amount, "CUP transf."))}${x.conf ? `<div class="m">op. ${esc(x.conf)}${dupe(x) ? ' · <span class="bad">ya está anotada: no la sumo</span>' : ""}</div>` : (x.err ? "" : '<div class="m">sin número de operación</div>')}</div><button class="x" data-tmdel="${i}" aria-label="Quitar captura">×</button></div>`).join("");
  form.tmSent = sent.map(x => x.conf).filter(Boolean); form.tmRecv = recv.map(x => x.conf).filter(Boolean);
  if (sent.length || recv.length) { form.b = form.c = "CUPT"; if ($("dB")) $("dB").value = "CUPT"; if ($("dC")) $("dC").value = "CUPT"; }
  const sp = sent.reduce((s, x) => s + x.amount, 0), rv = recv.reduce((s, x) => s + x.amount, 0);
  if (sp > 0 && $("dPaid")) { $("dPaid").value = fmt(sp, 2); form.paidEd = true; form.q = ""; form.qAuto = false; if ($("dQ")) $("dQ").value = ""; }
  if (rv > 0 && $("dGot")) { $("dGot").value = fmt(rv, 2); form.gotEd = true; }
  const t0 = ok.map(x => x.t).filter(Boolean).sort()[0]; if (t0 && $("fT") && !form.tAuto) { const d0 = new Date(t0 - new Date(t0).getTimezoneOffset() * 60000).toISOString().slice(0, 16); $("fT").value = d0; form.tAuto = true; }
  calcForm();
}
async function readTransfer(f) {
  const out = $("tmOut");
  try { applyTransfer(await OCR.read(f, m => { out.textContent = m; })); } catch (e) { out.textContent = "No se pudo leer. Escribe el monto a mano."; }
}
function applyTransfer(r) {
  const out = $("tmOut");
  {
    if (r.kind !== "transfer" || !r.amount) { out.textContent = "No pude leer el monto. Escríbelo a mano."; return; }
    const amt = r.amount, conf = r.conf || "";
    form.tmT = ymd(r.date) ? whenOf(r.date, r.time) : null; form.tmConf = conf;
    if (r.sent !== false) { form.giveCur = "CUPT"; form.giveAmt = fmt(amt, 2); form.edited = "give"; } else { form.getCur = "CUPT"; form.getAmt = fmt(amt, 2); form.edited = "get"; }
    drawForm();
    const rep = conf && S.ops.some(o => o.conf === conf);
    $("tmOut").innerHTML = `${r.sent !== false ? "Enviaste" : "Recibiste"} ${esc(money(amt, "CUP"))} por transferencia${form.tmT ? " · " + esc(dayLabel(localDay(form.tmT))) : ""}${conf ? " · op. " + esc(conf) : ""}${rep ? ' · <span class="bad">esta operación ya está anotada</span>' : ""}. Revisa los datos antes de guardar.`;
  }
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
    try { localStorage.setItem("caja.lastZelle", JSON.stringify({ agent: base.agentId, contact: base.contact || "" })); } catch {}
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

// "175.439" puede ser ciento setenta y cinco mil o 175 coma 439: se avisa cómo se leyó y se ofrece el cambio.
function numHint(el) {
  let h = el.parentElement.querySelector(".numhint");
  const m = /^(\d{1,3})\.(\d{3})$/.exec(el.value.trim());
  if (!m) { if (h) h.remove(); return; }
  if (!h) { h = document.createElement("small"); h.className = "numhint"; el.after(h); }
  h.innerHTML = `Lo leí como <b>${fmt(parseNum(el.value), 0)}</b>. <button class="lk" data-fixdot="${esc(el.id)}">¿Era ${esc(m[1])},${esc(m[2])}?</button>`;
}

/* ---------- eventos ---------- */
document.addEventListener("click", async e => {
  const t = e.target.closest("button");
  if (!t) { const row = e.target.closest(".op"); if (row) { row.classList.toggle("open"); e.stopPropagation(); } return; }
  if (t.dataset.go) return go(t.dataset.go);
  if (t.dataset.new) return openSheet(t.dataset.new, t.dataset.ct != null && t.closest("#pane") ? { contact: t.dataset.ct } : {});
  if (t.hasAttribute("data-close")) return closeSheet();
  if (t.dataset.box) { S.box = t.dataset.box; if (t.dataset.jump) go("cajas"); return renderBoxes(); }
  if (t.dataset.ft) { S.f.type = t.dataset.ft; return renderHist(); }
  if (t.dataset.fr) { S.f.range = t.dataset.fr; return renderHist(); }
  if (t.dataset.fw) { S.f.who = t.dataset.fw; return renderHist(); }
  if (t.dataset.mode) { form.mode = t.dataset.mode; for (const b of t.parentElement.children) b.classList.toggle("on", b === t); return calcForm(); }
  if (t.dataset.dir) { form.dir = t.dataset.dir; readForm(); return drawForm(); }
  if (t.dataset.later !== undefined) { form.later = t.dataset.later === "1"; readForm(); return drawForm(); }
  if (t.dataset.edit) return openEdit(t.dataset.edit);
  if (t.dataset.todoble) { readForm(); const q = { a: form.getCur === "USD" ? form.giveCur : form.getCur, q: form.getAmt || undefined, ws: form.who || undefined }; return openSheet("doble", q); }
  if (t.dataset.fixdot) { const inp = $(t.dataset.fixdot); if (inp) { inp.value = inp.value.replace(".", ","); inp.dispatchEvent(new Event("input", { bubbles: true })); inp.parentElement.querySelector(".numhint")?.remove(); } return; }
  if (t.dataset.tosimple) return openSheet("cambio");
  if (t.dataset.topuente) return openSheet("puente");
  if (t.dataset.keep && form?.kind === "doble") { form.keep = t.dataset.keep === "1"; form.gotEd = false; if (form.qsAuto) { form.qs = ""; form.qsAuto = false; if ($("dQs")) $("dQs").value = ""; } return calcForm(); }
  if (t.id === "dSame") { const d0 = readDoble(); if (d0.paid > 0) { $("dGot").value = fmtC(d0.paid, form.c); $("dQs").value = ""; form.qs = ""; form.gotEd = true; } return calcForm(); }
  if (t.id === "dSwap") { readDoble(); const pb = parseNum(form.br), tot = parseNum(form.q); Object.assign(form, { a: form.b, b: form.a, q: pb > 0 && tot > 0 ? fmt(tot / pb, 2) : "", paid: tot > 0 ? fmt(tot, 2) : "", paidEd: tot > 0, qAuto: false }); if (form.c === form.a) form.c = form.b; return drawForm(); }
  if (t.dataset.pend !== undefined) { form.pend = t.dataset.pend || ""; readForm(); return drawForm(); }
  if (t.dataset.cli) return openSheet(t.dataset.cli, { who: t.dataset.who });
  if (t.id === "snackMsg") return shareText(t.dataset.msg, null).then(() => { $("snack").hidden = true; });
  if (t.id === "sayMic") return startMic();
  if (t.id === "sayHelp") { const ex = document.querySelector(".sayEx"); if (ex) { ex.remove(); return; } $("sayMsg").insertAdjacentHTML("afterend", `<div class="sayEx"><b>Puedes decir, por ejemplo:</b>${SAY_EX.map(x => `<button class="lk" data-sayex="${esc(x)}" style="text-align:start;text-decoration:none"><code>${esc(x)}</code></button>`).join("")}<span class="muted" style="font-size:13px">Siempre se abre el formulario para que revises antes de guardar.</span></div>`); return; }
  if (t.dataset.sayex) { $("sayIn").value = t.dataset.sayex; document.querySelector(".sayEx")?.remove(); return; }
  if (t.dataset.rep) return openRepeat(t.dataset.rep);
  if (t.dataset.qmode) { form.mode = t.dataset.qmode; form.rateTouched = true; for (const b of t.parentElement.children) b.classList.toggle("on", b === t); return calcQuote(); }
  if (t.id === "qToCambio") { const q = { giveCur: form.getCur, getCur: form.giveCur, giveAmt: fmt(form.getAmt, 2).replace(/\s/g, ""), getAmt: form.giveAmt, rate: form.rate, mode: form.mode === "mul" ? "div" : "mul", rateSet: true, edited: "manual" }; return openSheet("cambio", q); }
  if (t.dataset.grange) { form.range = t.dataset.grange; return drawForm(); }
  if (t.id === "stCopy") { try { await navigator.clipboard.writeText(contactoText()); $("stMsg").textContent = "Copiado."; } catch { $("stMsg").textContent = "No se pudo copiar."; } return; }
  if (t.id === "stShare") return shareText(contactoText(), $("stMsg"));
  if (t.id === "gCopy" || t.id === "gShare") { const from = form.range === "all" ? "0000" : localDay(Date.now() - (+form.range - 1) * 864e5), txt = gestorText(form.agent, from); if (t.id === "gShare") return shareText(txt, $("gMsg")); try { await navigator.clipboard.writeText(txt); $("gMsg").textContent = "Copiado."; } catch { $("gMsg").textContent = "No se pudo copiar."; } return; }
  if (t.dataset.export) { const n = exportCSV(t.dataset.export); $("expMsg").textContent = n ? n + " operaciones exportadas." : "No hay operaciones en ese período."; return; }
  if (t.dataset.paygest !== undefined) return openSheet("pagogestor", { agent: t.dataset.paygest });
  if (t.dataset.cday) { form.day = t.dataset.cday; return drawForm(); }
  if (t.id === "cCopy") { try { await navigator.clipboard.writeText(cierreText(form.day)); $("cMsg").textContent = "Resumen copiado."; } catch { $("cMsg").textContent = "No se pudo copiar."; } return; }
  if (t.id === "cShare") { try { if (navigator.share) await navigator.share({ text: cierreText(form.day) }); else { await navigator.clipboard.writeText(cierreText(form.day)); $("cMsg").textContent = "Resumen copiado."; } } catch {} return; }
  if (t.id === "shareBackup" || t.dataset.act === "share") { const m = await shareBackup(); if ($("copyMsg")) $("copyMsg").textContent = m; refresh(); return; }
  if (t.id === "lockGo") return tryUnlock();
  if (t.id === "lockForgot") {
    if (!t.dataset.sure) { t.dataset.sure = "1"; $("lockHelp").innerHTML = "Sin el PIN no se puede entrar. La única salida es borrar los datos de este teléfono y cargar tu última copia desde Ajustes. Si estás segura, toca otra vez “Olvidé el PIN”."; return; }
    localStorage.removeItem("caja.v1"); localStorage.removeItem("caja.pin"); location.reload(); return;
  }
  if (t.id === "pinOn") { const a1 = $("pinNew").value.trim(), a2 = $("pinRep").value.trim(); if (!/^\d{4,8}$/.test(a1)) return drawPinBox("El PIN debe tener de 4 a 8 números."); if (a1 !== a2) return drawPinBox("Los dos PIN no coinciden."); await pinSet(a1); return drawPinBox("PIN activado. Te lo pedirá al abrir la app."); }
  if (t.id === "pinChange") { const o = $("pinOld").value.trim(), n = $("pinNew").value.trim(); if (!(await pinOk(o))) return drawPinBox("El PIN actual no es correcto."); if (!n) { localStorage.removeItem("caja.pin"); return drawPinBox("PIN quitado."); } if (!/^\d{4,8}$/.test(n)) return drawPinBox("El PIN nuevo debe tener de 4 a 8 números."); await pinSet(n); return drawPinBox("PIN cambiado."); }
  if (t.id === "fSave") return saveForm();
  if (t.id === "capSave") return saveCaps();
  if (t.dataset.capdel) { form.caps.splice(+t.dataset.capdel, 1); return drawCaps(); }
  if (t.id === "fFetch") { t.disabled = true; t.textContent = "Buscando…"; try { const d = await fetchRates(); t.textContent = "Listo: tasas del " + dayLabel(d).toLowerCase(); drawForm(); } catch (er) { t.disabled = false; t.textContent = "Buscar las de elTOQUE ahora"; $("fErr").textContent = er?.code === "not_granted" ? "Hace falta permitir que la app consulte a Claude." : er?.message || "No se pudo buscar."; } return; }
  if (t.dataset.delpair) {
    if (!t.dataset.sure) { t.dataset.sure = 1; t.textContent = "¿Seguro? Toca otra vez"; return; }
    t.disabled = true; try { for (const id of t.dataset.delpair.split(",")) await S.db.collection("ops").doc(id).delete(); } catch { t.textContent = "No se pudo borrar"; } return;
  }
  if (t.dataset.del && !t.dataset.sure) { const o = S.ops.find(x => x.id === t.dataset.del); if (o?.pair && S.ops.some(x => x.id === o.pair)) { t.dataset.delpair = o.id + "," + o.pair; delete t.dataset.del; t.dataset.sure = 1; t.textContent = "Se borran las dos partes: toca otra vez"; return; } }
  if (t.dataset.del) {
    if (t.dataset.sure) { t.disabled = true; try { await S.db.collection("ops").doc(t.dataset.del).delete(); } catch { t.textContent = "No se pudo borrar"; } return; }
    t.dataset.sure = "1"; t.textContent = "¿Seguro? Toca otra vez para borrar"; setTimeout(() => { if (t.isConnected) { delete t.dataset.sure; t.textContent = "Borrar"; } }, 4000); return;
  }
  if (t.id === "helpBtn") { const nb = [...document.querySelectorAll("#nav button")].find(b => b.dataset.go === "ajustes") || document.querySelectorAll("#nav button")[3]; nb?.click(); $("guide").open = true; setTimeout(() => $("guide").scrollIntoView({ block: "start", behavior: "smooth" }), 60); return; }
  if (t.dataset.fixall) {
    const keep = t.dataset.fixall === "1", sa = soldAllPairs(); t.disabled = true;
    try { for (const [buy, sell] of sa) { const { id, ...rest } = sell; await S.db.collection("ops").doc(sell.id).set(keep ? keepDoc(buy, sell) : { ...rest, keepAll: true }); } snack(keep ? `Listo: ${sa.length} arregladas. La diferencia quedó en tu caja.` : "Entendido: se quedan como vendí todo."); } catch { t.disabled = false; t.textContent = "No se pudo"; }
    return;
  }
  if (t.dataset.keepfix) {
    const sell = S.ops.find(o => o.id === t.dataset.keepfix), buy = sell && S.ops.find(o => o.id === sell.pair); if (!sell || !buy) return;
    const got = +buy.giveAmt, qs = Math.round(got / +sell.rate * 1e6) / 1e6;
    if (!t.dataset.sure) { t.dataset.sure = 1; t.textContent = `Vendiste ${fmt(qs, 2)} y te quedan ${fmt(+buy.getAmt - qs, 2)}: toca otra vez`; return; }
    t.disabled = true; try { await S.db.collection("ops").doc(sell.id).set(keepDoc(buy, sell)); } catch { t.textContent = "No se pudo cambiar"; } return;
  }
  if (t.dataset.tmdel != null && form?.tms) { form.tms.splice(+t.dataset.tmdel, 1); if (!form.tms.some(x => !x.err && x.sent)) { form.paidEd = false; if ($("dPaid")) $("dPaid").value = ""; } if (!form.tms.some(x => !x.err && !x.sent)) { form.gotEd = false; if ($("dGot")) $("dGot").value = ""; } return applyTms(); }
  if (t.dataset.rcrange) { form.range = t.dataset.rcrange; return drawForm(); }
  if (t.id === "rcShare") return shareText(clientReportText(form.range), $("rcMsg"));
  if (t.id === "rcCopy") { try { await navigator.clipboard.writeText(clientReportText(form.range)); $("rcMsg").textContent = "Copiado."; } catch { $("rcMsg").textContent = "No se pudo copiar."; } return; }
  if (t.id === "rcCsv") { const b = new Blob([clientReportCSV(form.range)], { type: "text/csv" }), l = document.createElement("a"); l.href = URL.createObjectURL(b); l.download = "clientes-" + localDay() + ".csv"; document.body.appendChild(l); l.click(); l.remove(); $("rcMsg").textContent = "Descargado: ábrelo con Excel."; return; }
  if (t.dataset.via && form?.kind === "zelle") { form.via = t.dataset.via; form.cpct = null; form.cmode = null; return drawForm(); }
  if (t.dataset.pcli) return openSheet(t.dataset.pcli, { who: t.dataset.pwho });
  if (t.dataset.curange) { form.range = t.dataset.curange; return drawForm(); }
  if (t.id === "cuCopy" || t.id === "cuShare") { const lc = (cfg().closes || {})[normW(form.who)] || 0, fr = form.range === "close" ? lc : form.range === "todo" ? 0 : form.range === "mes" ? new Date(monthStart() + "T00:00").getTime() : Date.now() - 7 * 864e5, txt = personText(form.who, fr); if (t.id === "cuShare") return shareText(txt, $("cuMsg")); try { await navigator.clipboard.writeText(txt); $("cuMsg").textContent = "Copiado."; } catch { $("cuMsg").textContent = "No se pudo copiar."; } return; }
  if (t.id === "cuClose") { if (!t.dataset.sure) { t.dataset.sure = 1; t.textContent = "Toca otra vez para cerrar la cuenta"; return; } const c0 = cfg(); await saveCfg({ ...c0, closes: { ...(c0.closes || {}), [normW(form.who)]: Date.now() } }); form.range = "close"; snack("Cuenta con " + form.who + " cerrada."); setTimeout(() => form?.kind === "cuenta" && drawForm(), 250); return; }
  if (t.dataset.cuenta != null) return openSheet("cuenta", { who: t.dataset.cuenta });
  if (t.dataset.card) return openSheet("tarjeta", { cur: t.dataset.card });
  if (t.dataset.crange) { form.range = t.dataset.crange; return drawForm(); }
  if (t.dataset.lots) { S.box = t.dataset.lots; closeSheet(); go("cajas"); renderBoxes(); setTimeout(() => $("lotsTitle").scrollIntoView({ block: "start", behavior: "smooth" }), 80); return; }
  if (t.id === "addContact") { const list = contacts(); await saveCfg({ ...cfg(), contacts: [...list, { id: newId(), name: "Contacto " + (list.length + 1), pct: list[0].pct }] }); return; }
  if (t.dataset.delct) { const i = +t.dataset.delct, list = contacts(), x = list[i]; if (owedOf(x.id) > 0.004 || S.ops.some(o => (o.contact || "") === x.id)) { t.textContent = "!"; t.setAttribute("aria-label", "Tiene operaciones: no se puede quitar"); return; } if (!t.dataset.sure) { t.dataset.sure = 1; t.textContent = "?"; return; } await saveCfg({ ...cfg(), contacts: list.filter((_, j) => j !== i) }); return; }
  if (t.id === "addAgent") { const c = cfg(); await saveCfg({ ...c, agents: [...c.agents, { id: newId(), name: "Gestor " + (c.agents.length + 1), pct: 4, pays: "USD" }] }); return; }
  if (t.dataset.delag) { const c = cfg(), i = +t.dataset.delag; if (!t.dataset.sure) { t.dataset.sure = 1; t.textContent = "?"; t.setAttribute("aria-label", "Toca otra vez para quitar"); return; } await saveCfg({ ...c, agents: c.agents.filter((_, j) => j !== i) }); return; }
  if (t.id === "doImport" && pendingImport) { try { S.db.replace(pendingImport); $("copyMsg").textContent = "Copia cargada."; } catch (e) { $("copyMsg").textContent = e.message; } pendingImport = null; return; }
  if (t.id === "dlBackup") { downloadBackup(); $("copyMsg").textContent = "Copia descargada. Guárdala fuera del teléfono también."; refresh(); return; }
  if (t.id === "copyAll") { const rows = [["fecha", "tipo", "detalle", "ganancia USD"], ...[...S.ops].sort((a, b) => a.t - b.t).map(o => [new Date(o.t).toLocaleString("es"), TYPES[o.type] || o.type, opTitle(o), fmt(S.calc.res[o.id]?.usd || 0, 2)])]; try { await navigator.clipboard.writeText(rows.map(r => r.join("\t")).join("\n") + "\n\nDATOS\n" + JSON.stringify(S.ops)); $("copyMsg").textContent = "Copiado."; } catch { $("copyMsg").textContent = "No se pudo copiar."; } return; }
});
$("sheet").addEventListener("click", e => { if (e.target.id === "sheet") closeSheet(); });
document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id === "sayIn") { e.preventDefault(); runSay(e.target.value); } if (e.key === "Escape" && form) closeSheet(); if (e.key === "Enter" && e.target.id === "lockPin") tryUnlock(); });
document.addEventListener("input", e => {
  const el = e.target;
  if (el.id === "fWa") form.edited = parseNum($("fRate")?.value) > 0 ? "get" : "manual";
  if (el.id === "fGa") form.edited = "give";
  if (el.dataset.cap) { form.caps[+el.dataset.cap][el.dataset.k] = el.value; return; }
  if (el.dataset.cnt) { form.vals[el.dataset.cnt] = el.value; return calcConteo(); }
  if (el.id === "fSearch") { S.q = el.value; return renderHist(); }
  if (el.matches('#pane input[inputmode="decimal"]')) numHint(el);
  if (el.id === "qRate") form.rateTouched = true;
  if (el.id === "fRate") form.rateSet = true;
  if (el.id === "fWho") suggestRate();
  if (el.id === "dPaid") form.paidEd = !!el.value.trim();
  if (el.id === "dGot") form.gotEd = !!el.value.trim();
  if (el.id === "dQs") form.qsAuto = false;
  if (el.id === "dQ") { form.paidEd = false; form.qAuto = false; }
  if (el.id === "dBr" && !form.qAuto) form.paidEd = false;
  if (el.id === "dQ" || el.id === "dSr") form.gotEd = false;
  if (form && $("pane").contains(el)) calcForm();
});
document.addEventListener("change", async e => {
  if (e.target.id === "cuWho" && form?.kind === "cuenta") { form.who = e.target.value; form.range = "close"; return drawForm(); }
  if (e.target.id === "pinFor") { try { localStorage.setItem("caja.pinFor", e.target.value); } catch {} markSeen(); $("pinMsg").textContent = "Guardado."; return; }
  const el = e.target;
  if (el.id === "capIn" && el.files.length) return readCaptures([...el.files]);
  if (el.id === "upBackup" && el.files.length) return importBackup(el.files[0], el);
  if (el.id === "tmIn" && el.files.length) return readTransfer(el.files[0]);
  if (el.id === "tmsIn" && el.files.length) { const fs = [...el.files]; el.value = ""; return readTmCaps(fs); }
  if (el.id === "cDate" && el.value) { form.day = el.value; return drawForm(); }
  if (el.id === "gSel") { form.agent = el.value; return drawForm(); }
  if (el.id === "goalIn") { const n = parseNum(el.value), next = { ...cfg(), goal: n > 0 ? n : null }; S.cfg = next; await saveCfg(next); return drawForm(); }
  if (form && (form.kind === "cobrocli" || form.kind === "pagocli") && (el.id === "fWho" || el.id === "fCur")) { form.who = $("fWho").value; form.cur = $("fCur").value; form.amt = undefined; return drawForm(); }
  if (el.id === "fGc" || el.id === "fWc") { suggestRate(); }
  if (el.id === "dA" || el.id === "dB" || el.id === "dC") { readDoble();
    // Si "Pago con" o "Me pagan en" quedan igual que lo que compras, se cambian solos a CUP transferencia o USD.
    const alt = x => (x === "CUPT" ? "CUP" : form.a === "USD" ? "CUPT" : "CUPT");
    if (form.b === form.a) { form.b = alt(form.a); $("dB").value = form.b; }
    if (form.c === form.a) { form.c = alt(form.a); $("dC").value = form.c; } const pb = priceFor(form.b, form.a), ps = priceFor(form.a, form.c); if (pb && el.id !== "dC") $("dBr").value = form.br = fmt(pb.rate, 6).replace(/\s/g, ""); if (ps && el.id !== "dB") $("dSr").value = form.sr = fmt(ps.rate, 6).replace(/\s/g, ""); }
  if (el.dataset.min) { const cc = cfg(), n = parseNum(el.value), mins = { ...(cc.mins || {}) }; if (n > 0) mins[el.dataset.min] = n; else delete mins[el.dataset.min]; await saveCfg({ ...cc, mins }); }
  if (form && $("pane").contains(el) && el.tagName === "SELECT") calcForm();
  if (el.dataset.ag !== undefined) {
    const c = cfg(), i = +el.dataset.ag, a = { ...c.agents[i] }, k = el.dataset.k;
    a[k] = k === "pct" ? (parseNum(el.value) >= 0 ? parseNum(el.value) : a.pct) : el.value.trim() || a[k];
    const agents = c.agents.map((x, j) => (j === i ? a : x));
    await saveCfg({ ...c, agents });
  }
  if (el.id === "clapct") { const n = parseNum(el.value); if (n >= 0 && n < 50) await saveCfg({ ...cfg(), claPct: n }); }
  if ((el.id === "cdName" || el.id === "cdL4") && form?.kind === "tarjeta") {
    const c = form.cur, cards = { ...(cfg().cards || {}) }, cur = { ...cardOf(c) };
    if (el.id === "cdName") { if (!el.value.trim()) return; cur.name = el.value.trim().slice(0, 30); }
    else { const d = el.value.replace(/\D/g, "").slice(0, 4); if (d !== el.value) el.value = d; if (d && d.length < 4) return; cur.last4 = d || undefined; }
    cards[c] = cur; await saveCfg({ ...cfg(), cards }); return;
  }
  if (el.dataset.ct !== undefined && el.closest("#contacts")) {
    const i = +el.dataset.ct, k = el.dataset.k, list = contacts().map(x => ({ ...x }));
    if (k === "pct") { const n = parseNum(el.value); if (!(n >= 0 && n < 50)) return; list[i].pct = n; }
    else if (k === "mode") list[i].mode = el.value;
    else if (k === "pp") list[i].services = el.checked ? ["zelle", "paypal"] : ["zelle"];
    else { if (!el.value.trim()) return; list[i].name = el.value.trim(); }
    await saveCfg({ ...cfg(), contacts: list, cpct: list[0].pct });
  }
});

/* Mantener un formulario abierto si la app se actualiza mientras escribes. */


boot();
}
