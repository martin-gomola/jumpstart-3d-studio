import test from "node:test";
import assert from "node:assert/strict";
import { attachRecipe, latestRecipe, MAX_RECIPES, normalizeRecipe, recipeStatus } from "../browser/plans/builder-recipes.js";

const doc = () => ({
  id: "d1",
  bodies: [
    { id: "tray", name: "Tray", m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], node: { t: "extrude", sketch: "s1", dist: 5 } },
    { id: "column", name: "Column", m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], node: { t: "prim", kind: "box", p: { w: 20, d: 20, h: 178 } } },
  ],
  sketches: [{ id: "s1", pts: [[0, 0], [10, 0], [10, 10]] }],
});
const rack = (extra = {}) => normalizeRecipe({ builder: "rack", recipe: { stack: [{ id: "rpi4b", devices: 2 }], fan: true }, ...extra }, "0.1.37");
const statuses = d => Object.fromEntries(recipeStatus(d)[0].parts.map(part => [part.bodyId, part.status]));

test("applied parts are owned and the recipe keeps the core version", () => {
  const d = attachRecipe(doc(), rack(), ["tray", "column"]);
  assert.deepEqual(statuses(d), { tray: "owned", column: "owned" });
  assert.equal(recipeStatus(d)[0].core, "0.1.37");
  assert.deepEqual(latestRecipe(d, "rack").recipe.stack, [{ id: "rpi4b", devices: 2 }]);
});

test("a shape edit detaches only that part, and undoing it gives the part back", () => {
  const d = attachRecipe(doc(), rack(), ["tray", "column"]);
  const before = structuredClone(d.bodies[1].node);
  d.bodies[1].node = { t: "fillet", r: 1, base: before };
  assert.deepEqual(statuses(d), { tray: "owned", column: "detached" });
  d.bodies[1].node = before;
  assert.equal(statuses(d).column, "owned");
});

test("editing a sketch the part uses detaches it", () => {
  const d = attachRecipe(doc(), rack(), ["tray"]);
  d.sketches[0].pts.push([0, 10]);
  assert.equal(statuses(d).tray, "detached");
});

test("renaming, moving, colouring or hiding a part keeps it owned", () => {
  const d = attachRecipe(doc(), rack(), ["tray"]);
  Object.assign(d.bodies[0], { name: "My tray", hidden: true, color: "#ff0000", role: "reference" });
  d.bodies[0].m[12] = 40;
  assert.equal(statuses(d).tray, "owned");
});

test("a deleted part is reported, and a copy of an owned body is not owned", () => {
  const d = attachRecipe(doc(), rack(), ["tray", "column"]);
  d.bodies.push({ ...structuredClone(d.bodies[0]), id: "tray-copy" });
  d.bodies = d.bodies.filter(body => body.id !== "column");
  assert.deepEqual(statuses(d), { tray: "owned", column: "deleted" });
});

test("a recipe with the same id replaces the old one; the count is capped", () => {
  let d = attachRecipe(doc(), rack({ id: "recipe-main" }), ["tray"]);
  d = attachRecipe(d, rack({ id: "recipe-main" }), ["column"]);
  assert.equal(d.builderRecipes.length, 1);
  assert.deepEqual(Object.keys(statuses(d)), ["column"]);
  for (let i = 1; i < MAX_RECIPES; i++) d = attachRecipe(d, rack(), ["tray"]);
  assert.throws(() => attachRecipe(d, rack(), ["tray"]), /At most/);
});

test("malformed recipes are refused", () => {
  assert.throws(() => normalizeRecipe({ builder: "lathe", recipe: {} }, "1"), /Unknown builder/);
  assert.throws(() => normalizeRecipe({ builder: "rack", recipe: [] }, "1"), /settings/);
  assert.throws(() => normalizeRecipe({ builder: "rack", recipe: {} }, ""), /core version/);
  assert.throws(() => normalizeRecipe({ builder: "rack", recipe: { note: "x".repeat(17000) } }, "1"), /16 KB/);
  assert.throws(() => normalizeRecipe({ builder: "rack", recipe: {}, id: "../etc" }, "1"), /Recipe ids/);
  assert.throws(() => attachRecipe(doc(), rack(), ["missing"]), /not in the document/);
});
