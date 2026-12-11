// Annotations live beside the CAD project in this browser, so a mark alone does not invalidate previews.
const DATABASE = "jumpstart3d-section-notes", STORE = "notes", MAX_NOTES = 256;

async function transaction(mode, start) {
  const db = await new Promise((resolve, reject) => {
    const open = indexedDB.open(DATABASE, 1);
    open.onupgradeneeded = () => {
      const store = open.result.createObjectStore(STORE, { keyPath: "sequence", autoIncrement: true });
      store.createIndex("document", ["documentId", "sequence"]);
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      let output;
      tx.oncomplete = () => resolve(output);
      tx.onabort = () => reject(tx.error || new Error("The browser could not save section notes."));
      start(tx.objectStore(STORE), value => { output = value; }, reject);
    });
  } finally { db.close(); }
}

const range = (documentId, after) => IDBKeyRange.bound([documentId, after], [documentId, Number.MAX_SAFE_INTEGER], true);

export async function saveSectionNote(note) {
  return transaction("readwrite", (store, done, reject) => {
    const count = store.index("document").count(range(note.documentId, 0));
    count.onsuccess = () => {
      if (count.result >= MAX_NOTES) return reject(new Error("This project has reached its section note limit."));
      const put = store.add(note);
      put.onsuccess = () => done({ ...note, sequence: put.result });
    };
  });
}

export async function listSectionNotes(documentId, { after = 0, limit = 20, sectionId, assetId, bodyId } = {}) {
  return transaction("readonly", (store, done) => {
    const notes = [];
    const cursor = store.index("document").openCursor(range(documentId, after));
    cursor.onsuccess = () => {
      const entry = cursor.result;
      if (!entry || notes.length > limit) {
        const hasMore = notes.length > limit;
        if (hasMore) notes.pop();
        return done({ notes, nextCursor: notes.at(-1)?.sequence ?? after, hasMore });
      }
      const note = entry.value;
      if ((!sectionId || note.section.id === sectionId) && (!assetId || note.part.assetId === assetId) &&
          (!bodyId || note.part.bodyId === bodyId)) notes.push(note);
      entry.continue();
    };
  });
}
