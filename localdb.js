// Base de datos local: guarda todo en este teléfono (localStorage), con la misma forma que usaba la app.
(function (root) {
  const KEY = "caja.v1";
  let store = { docs: {} };
  try { store = JSON.parse(localStorage.getItem(KEY)) || store; } catch {}
  const listeners = [];
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); return true; } catch { return false; } };
  const snapDoc = path => ({ id: path.split("/").pop(), exists: path in store.docs, data: () => store.docs[path], metadata: { fromCache: false, hasPendingWrites: false } });
  const notify = () => setTimeout(() => {
    for (const l of listeners) {
      if (l.kind === "doc") l.cb(snapDoc(l.path));
      else { const n = l.path.split("/").length + 1; const docs = Object.keys(store.docs).filter(p => p.startsWith(l.path + "/") && p.split("/").length === n).map(snapDoc); l.cb({ docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false } }); }
    }
  }, 0);
  const write = (path, data) => { const prev = store.docs[path]; if (data === undefined) delete store.docs[path]; else store.docs[path] = JSON.parse(JSON.stringify(data)); if (!save()) { if (prev === undefined) delete store.docs[path]; else store.docs[path] = prev; throw Object.assign(new Error("full"), { code: "quota_exceeded" }); } notify(); };
  const docRef = path => ({ id: path.split("/").pop(), path, get: async () => snapDoc(path), set: async d => write(path, d), delete: async () => write(path, undefined), onSnapshot: cb => { listeners.push({ kind: "doc", path, cb }); notify(); return () => {}; } });
  const colRef = path => ({ path, doc: id => docRef(path + "/" + id), onSnapshot: cb => { listeners.push({ kind: "col", path, cb }); notify(); return () => {}; } });
  // Primera vez: los gestores y porcentajes que me dijiste.
  if (!store.docs["cfg/main"]) { store.docs["cfg/main"] = { cpct: 3, claPct: 7, agents: [{ id: "ag1", name: "Gestor 1", pct: 4, pays: "USD" }, { id: "ag2", name: "Gestor 2", pct: 1.5, pays: "USD" }, { id: "ag3", name: "Gestor 3", pct: 4, pays: "USDT" }] }; save(); }
  // Antes se llamaban "Agente N": pasan a "Gestor N" (solo los nombres que no cambiaste).
  { const c = store.docs["cfg/main"]; if (c && Array.isArray(c.agents) && c.agents.some(a => /^Agente \d+$/.test(a.name || ""))) { c.agents = c.agents.map(a => ({ ...a, name: /^Agente \d+$/.test(a.name || "") ? a.name.replace("Agente", "Gestor") : a.name })); save(); } }
  root.LocalDB = {
    doc: docRef, collection: colRef,
    dump: () => JSON.parse(JSON.stringify(store)),
    replace: next => { const prev = store; store = { docs: { ...next.docs } }; if (!save()) { store = prev; throw new Error("No cabe en el teléfono."); } notify(); },
    bytes: () => (localStorage.getItem(KEY) || "").length,
  };
  try { navigator.storage?.persist?.(); } catch {}
})(window);
