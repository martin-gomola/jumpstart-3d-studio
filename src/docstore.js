// Designs saved in this browser. Whole designs live in IndexedDB: localStorage holds about 5 MB
// per site, and a design with imported meshes is 2 MB or more, so two or three of them filled it
// and every later save failed while the editor kept showing the older copy. A design still in
// localStorage is read from there and moved out on its next save, which frees that space.
// Without IndexedDB (some private windows) designs stay in localStorage as before.
const DB = "jumpstart3d-designs", STORE = "d";
export const LEGACY_PREFIX = "workplane.doc.v1.";

const ls = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};

let dbp = null;
function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      // ask the browser not to clear saved designs when the disk runs low
      try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}
      const rq = indexedDB.open(DB, 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore(STORE);
      rq.onsuccess = () => resolve(rq.result);
      rq.onerror = () => resolve(null);
      rq.onblocked = () => resolve(null);
      setTimeout(() => resolve(null), 3000);
    } catch (e) { resolve(null); }
  });
  return dbp;
}
function run(db, mode, fn) {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, mode), rq = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve({ ok: true, value: rq.result });
      tx.onerror = tx.onabort = () => resolve({ ok: false });
    } catch (e) { resolve({ ok: false }); }
  });
}

// The stored text of a design (exactly as saved), or null.
export async function getDocText(id) {
  const db = await open();
  if (db) {
    const r = await run(db, "readonly", (s) => s.get(id));
    if (r.ok && typeof r.value === "string") return r.value;
  }
  return ls.get(LEGACY_PREFIX + id);
}
export async function getDoc(id) {
  try { const t = await getDocText(id); return t ? JSON.parse(t) : null; } catch (e) { return null; }
}
// Stores a design's text; true only when the write is confirmed.
export async function putDocText(id, text) {
  const db = await open();
  if (db) {
    const r = await run(db, "readwrite", (s) => s.put(text, id));
    if (r.ok) { ls.del(LEGACY_PREFIX + id); return true; }
  }
  return ls.set(LEGACY_PREFIX + id, text);
}
// Moves every design still in localStorage to IndexedDB, freeing localStorage for the small
// design list; returns how many moved.
export async function migrateLegacy() {
  const db = await open();
  if (!db) return 0;
  let keys = [];
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(LEGACY_PREFIX)) keys.push(k); } } catch (e) {}
  let moved = 0;
  for (const k of keys) {
    const text = ls.get(k);
    if (text == null) continue;
    const id = k.slice(LEGACY_PREFIX.length);
    // a newer copy already in IndexedDB wins; the stale localStorage one just goes
    const have = await run(db, "readonly", (s) => s.get(id));
    const r = have.ok && typeof have.value === "string" ? have : await run(db, "readwrite", (s) => s.put(text, id));
    if (r.ok) { ls.del(k); moved++; }
  }
  return moved;
}
export async function delDoc(id) {
  const db = await open();
  if (db) await run(db, "readwrite", (s) => s.delete(id));
  ls.del(LEGACY_PREFIX + id);
}
