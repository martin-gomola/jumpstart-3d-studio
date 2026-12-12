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
const identity = note => ({ ...note, noteId: note.noteId ?? note.sequence, change: note.change ?? "created" });

export async function saveSectionNote(note, { replaceSequence, deleteSequence } = {}, updateText) {
  return transaction("readwrite", (store, done, reject) => {
    const add = entry => {
      const put = store.add(entry);
      put.onsuccess = () => done(identity({ ...entry, sequence: put.result }));
    };
    const sequence = replaceSequence ?? deleteSequence;
    if (sequence !== undefined) {
      if (!Number.isSafeInteger(sequence) || sequence < 1 || (replaceSequence !== undefined && deleteSequence !== undefined)) {
        return reject(new Error("Choose one saved mark to change."));
      }
      const get = store.get(sequence);
      get.onsuccess = () => {
        const previous = get.result;
        const part = note.part;
        if (!previous || previous.change === "deleted" || previous.documentId !== note.documentId ||
            previous.section.id !== note.section.id || previous.section.offset !== note.section.offset ||
            previous.part.bodyScope !== part.bodyScope ||
            (part.bodyScope === "document"
              ? previous.part.bodyId !== part.bodyId || previous.part.shapeFingerprint !== part.shapeFingerprint
              : previous.part.id !== part.id || previous.part.assetId !== part.assetId)) {
          return reject(new Error("This mark changed or is on another drawing. Reopen Notes to refresh."));
        }
        if (updateText && !["arrow", "line", "highlight", "text"].includes(previous.kind)) return reject(new Error("Select a saved note to edit."));
        store.delete(sequence);
        const noteId = identity(previous).noteId;
        add(deleteSequence
          ? { noteId, change: "deleted", kind: previous.kind, documentId: note.documentId, revision: note.revision, section: note.section, part }
          : { ...(updateText ? updateText(previous) : note), noteId, change: "updated" });
      };
      return;
    }
    const count = store.index("document").count(range(note.documentId, 0));
    count.onsuccess = () => {
      if (count.result < MAX_NOTES) return add(note);
      const all = store.index("document").getAll(range(note.documentId, 0));
      all.onsuccess = () => all.result.filter(entry => entry.change !== "deleted").length < MAX_NOTES
        ? add(note) : reject(new Error("This project has reached its section note limit."));
    };
  });
}

export async function listSectionNotes(documentId, { after = 0, limit = 20, sectionId, assetId, bodyId, currentOnly } = {}) {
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
      if (!(currentOnly && note.change === "deleted") && (!sectionId || note.section.id === sectionId) && (!assetId || note.part.assetId === assetId) &&
          (!bodyId || note.part.bodyId === bodyId)) notes.push(identity(note));
      entry.continue();
    };
  });
}
