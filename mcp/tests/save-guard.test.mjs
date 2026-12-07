import test from "node:test";
import assert from "node:assert/strict";
import { createSaveGuard } from "../../src/save-guard.js";

test("a tab may save over its own copy, not over one another tab saved since", () => {
  const tabA = createSaveGuard(), tabB = createSaveGuard();
  tabA.adopt("d1", 100); tabB.adopt("d1", 100);          // both opened the copy saved at 100
  assert.equal(tabA.stale("d1", { _updated: 100 }), false);
  tabA.adopt("d1", 200);                                  // A saves
  assert.equal(tabB.stale("d1", { _updated: 200 }), true, "B would overwrite A's newer save");
  assert.equal(tabA.stale("d1", { _updated: 200 }), false, "A keeps saving its own copy");
  tabB.adopt("d1", 200);                                  // B reloads the newer copy
  assert.equal(tabB.stale("d1", { _updated: 200 }), false);
});

test("a new design, another design or nothing stored is never stale", () => {
  const tab = createSaveGuard();
  assert.equal(tab.stale("d1", { _updated: 50 }), false, "nothing adopted yet");
  tab.adopt("d1", 0);
  assert.equal(tab.stale("d1", null), false, "not stored yet");
  assert.equal(tab.stale("d2", { _updated: 999 }), false, "another design");
});
