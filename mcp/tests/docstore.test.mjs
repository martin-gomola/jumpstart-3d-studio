import test from "node:test";
import assert from "node:assert/strict";

// localStorage with a quota, like a browser's (~5 MB per site)
function fakeLocalStorage(quota) {
  const m = new Map();
  return {
    m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => {
      const used = [...m].reduce((n, [key, val]) => n + (key === k ? 0 : val.length), 0);
      if (used + v.length > quota) throw new Error("QuotaExceededError");
      m.set(k, String(v));
    },
    removeItem: (k) => m.delete(k),
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
  };
}
// just enough IndexedDB for docstore.js: one store, get/put/delete, transaction completion
function fakeIndexedDB() {
  const data = new Map();
  return {
    data,
    open() {
      const rq = {};
      setTimeout(() => {
        rq.result = {
          createObjectStore() {},
          transaction() {
            const tx = {};
            const done = (fn) => { const r = {}; setTimeout(() => { r.result = fn(); tx.oncomplete && tx.oncomplete(); }); return r; };
            tx.objectStore = () => ({ get: (k) => done(() => data.get(k)), put: (v, k) => done(() => { data.set(k, v); }), delete: (k) => done(() => { data.delete(k); }) });
            return tx;
          },
        };
        rq.onupgradeneeded && rq.onupgradeneeded();
        rq.onsuccess();
      });
      return rq;
    },
  };
}
let n = 0;
const load = () => import(`../../src/docstore.js?case=${n++}`);
const big = "x".repeat(3_000_000); // a design with imported meshes

test("a design kept in localStorage is read, then moved to IndexedDB on save", async () => {
  globalThis.localStorage = fakeLocalStorage(5_000_000);
  globalThis.indexedDB = fakeIndexedDB();
  const s = await load();
  localStorage.setItem(s.LEGACY_PREFIX + "d1", JSON.stringify({ id: "d1", a: 1 }));
  assert.deepEqual(await s.getDoc("d1"), { id: "d1", a: 1 });
  assert.equal(await s.putDocText("d1", JSON.stringify({ id: "d1", a: 2 })), true);
  assert.equal(localStorage.getItem(s.LEGACY_PREFIX + "d1"), null, "the old copy frees its localStorage space");
  assert.deepEqual(await s.getDoc("d1"), { id: "d1", a: 2 });
  await s.delDoc("d1");
  assert.equal(await s.getDoc("d1"), null);
});

test("designs larger than the localStorage quota still save", async () => {
  globalThis.localStorage = fakeLocalStorage(5_000_000);
  globalThis.indexedDB = fakeIndexedDB();
  const s = await load();
  for (const id of ["a", "b", "c"]) assert.equal(await s.putDocText(id, big), true);
  assert.equal((await s.getDocText("c")).length, big.length);
});

test("old designs filling localStorage move out, leaving room for the design list", async () => {
  globalThis.localStorage = fakeLocalStorage(5_000_000);
  globalThis.indexedDB = fakeIndexedDB();
  const s = await load();
  localStorage.setItem(s.LEGACY_PREFIX + "old1", big);
  assert.throws(() => localStorage.setItem("workplane.index.v1", "y".repeat(2_500_000)));
  assert.equal(await s.migrateLegacy(), 1);
  localStorage.setItem("workplane.index.v1", "y".repeat(2_500_000));
  assert.equal((await s.getDocText("old1")).length, big.length);
});

test("without IndexedDB, designs use localStorage and a full quota reports failure", async () => {
  globalThis.localStorage = fakeLocalStorage(5_000_000);
  delete globalThis.indexedDB;
  const s = await load();
  assert.equal(await s.putDocText("a", big), true);
  assert.equal(await s.putDocText("b", big), false);
  assert.equal((await s.getDocText("a")).length, big.length);
});
