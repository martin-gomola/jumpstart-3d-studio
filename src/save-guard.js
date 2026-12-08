// A design is saved in this browser under its id, and the last write wins: two tabs open on one
// design would overwrite each other's saves. Each tab remembers the stamp of the stored copy it
// loaded or last saved; a save over a newer stored copy (another tab saved since) is stale and is
// refused, so the newer work stays. This tab's unsaved changes stay in crash recovery.
export function createSaveGuard() {
  let id = null, stamp = 0;
  return {
    // This tab now holds the stored copy of `docId` saved at `at` (0 when nothing is stored yet).
    adopt(docId, at) { id = docId; stamp = at || 0; },
    // True when `stored` (the copy in storage now) is newer than the one this tab holds.
    stale(docId, stored) { return id === docId && !!stored && (stored._updated || 0) > stamp; },
  };
}
