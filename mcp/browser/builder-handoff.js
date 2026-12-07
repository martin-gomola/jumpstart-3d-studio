// Hand-off between a builder page (/rack) and the editor (/): both pages are on one origin, so a
// recipe travels through this browser's IndexedDB and the address only carries its id. A record is
// read once and deleted. design/BUILDERS.md has the flow.

const DB = "jumpstart3d-builders", STORE = "handoffs";
const MAX_AGE = 24 * 60 * 60 * 1000; // a hand-off nobody opened within a day is dropped

function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function run(mode, work) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode), result = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(result.result ?? result);
      tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}

// Stores { builder, recipe, documentId?, recipeId?, base?, returnTo? } and returns its id. documentId and
// recipeId name the design and rack the settings belong to; base is that rack's recipe (JSON) when the
// builder was opened, so the editor can tell when the rack changed in between.
export async function putHandoff(record) {
  const id = crypto.randomUUID();
  await run("readwrite", store => {
    const index = store.openCursor();
    // Old, unopened hand-offs go first, so the store never grows.
    index.onsuccess = () => {
      const cursor = index.result;
      if (!cursor) return;
      if (Date.now() - cursor.value.at > MAX_AGE) cursor.delete();
      cursor.continue();
    };
    store.put({ ...structuredClone(record), id, at: Date.now() });
    return {};
  });
  return id;
}

// The record for id, or null when it is gone or too old. It stays stored until finishHandoff, so a
// page that reloads before it has taken the settings can read it again.
export async function readHandoff(id) {
  if (typeof id !== "string" || !id) return null;
  let found = null;
  await run("readonly", store => {
    const get = store.get(id);
    get.onsuccess = () => { found = get.result ?? null; };
    return {};
  });
  return found && Date.now() - found.at <= MAX_AGE ? found : null;
}
// The receiving page took the settings: drop the record and the id from the address.
export async function finishHandoff(id) {
  const address = new URL(location.href);
  if (address.searchParams.get("handoff") === id) {
    address.searchParams.delete("handoff"); address.searchParams.delete("builder");
    history.replaceState(history.state, "", address.pathname + address.search + address.hash);
  }
  await run("readwrite", store => { store.delete(id); return {}; });
}

// Inside the editor: the hand-off read at start-up, waiting for the builder's panel to take it.
let offered = null;
const listeners = new Set();
export function offerRecipe(handoff) { offered = handoff; for (const listener of listeners) listener(); }
export function takeOffered(builder) {
  if (offered?.builder !== builder) return null;
  const handoff = offered;
  offered = null;
  return handoff;
}
export function onOffer(listener) { listeners.add(listener); return () => listeners.delete(listener); }
