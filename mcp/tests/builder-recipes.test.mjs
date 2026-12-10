import test from "node:test";
import assert from "node:assert/strict";
import { attachRecipe, latestRecipe, MAX_RECIPES, mergeRebuild, normalizeRecipe, prepareRebuild, recipeStatus } from "../browser/plans/builder-recipes.js";
import { compileMcpModel } from "../browser/plans/models.js";
import { assemblyFiles, DEFAULT_STACK, planRack, rackAssemblyPlan, rackBodyColor, readRackRecipe } from "../shared/minirack.js";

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

// Rebuild, on a real rack assembly compiled the way the editor bridge compiles it.
const rackDocument = (stack, base) => {
  const plan = planRack({ stack, fan: true, shell: "mono", cables: 1 });
  const files = assemblyFiles(plan), ids = Object.fromEntries(files.map((file, i) => [file, String(i).padStart(64, "a")]));
  const assets = Object.fromEntries(Object.entries(ids).map(([file, id]) => [id, { kind: "step", name: file, data: "" }]));
  return { plan: rackAssemblyPlan(plan, ids), document: base ?? { id: "rack", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets } };
};
const STACK = [{ id: "lrs75", devices: 1 }, { id: "flexMini", devices: 1 }, { id: "rpi4b", devices: 2 }];
const applyRack = (stack, base, recipeId, reset) => {
  const { plan, document } = rackDocument(stack, base);
  const recipe = normalizeRecipe({ builder: "rack", recipe: { stack }, ...(recipeId ? { id: recipeId } : {}) }, "0.1.38");
  const prep = recipeId ? prepareRebuild(document, recipeId, reset) : null;
  const compiled = compileMcpModel(prep ? prep.document : document, plan);
  const kept = prep ? mergeRebuild(compiled, prep) : [];
  // The bridge builds these patterns on bodies after preview: every target must be in the document.
  for (const pattern of [...compiled.pendingHolePatterns, ...compiled.pendingFeaturePatterns])
    assert.ok(compiled.document.bodies.some(body => body.id === pattern.bodyId), `pattern target ${pattern.bodyId} exists`);
  return attachRecipe(compiled.document, recipe, compiled.createdBodyIds, kept, compiled.partKeys ?? null);
};
const byName = (d, name) => d.bodies.filter(body => body.name === name);

test("rebuilding an unchanged rack keeps every body id and what the user set on it", () => {
  const first = applyRack(STACK);
  const id = first.builderRecipes[0].id, lid = byName(first, "Top-Panel-Fan-120")[0];
  Object.assign(lid, { name: "My lid", color: "#ff8800" });
  const again = applyRack(STACK, first, id);
  assert.deepEqual(again.bodies.map(body => body.id).sort(), first.bodies.map(body => body.id).sort());
  assert.equal(again.bodies.find(body => body.id === lid.id).name, "My lid");
  assert.equal(again.builderRecipes.length, 1);
  assert.ok(recipeStatus(again)[0].parts.every(part => part.status === "owned"));
  assert.equal(again.sketches.length, first.sketches.length, "no orphan sketches");
});

test("a renamed, moved part stays owned and keeps its id over several updates", () => {
  let d = applyRack(STACK); const id = d.builderRecipes[0].id;
  const lid = byName(d, "Top-Panel-Fan-120")[0];
  Object.assign(lid, { name: "My lid", color: "#ff8800" }); lid.m[12] = 30;
  for (let update = 1; update <= 3; update++) {
    d = applyRack(STACK, d, id);
    const now = d.bodies.find(body => body.id === lid.id);
    assert.ok(now, `update ${update}: the lid keeps its body id`);
    assert.deepEqual([now.name, now.color, now.m[12]], ["My lid", "#ff8800", 30], `update ${update}: what the user set stays`);
    assert.equal(d.bodies.filter(body => body.name === "Top-Panel-Fan-120").length, 0, `update ${update}: no fresh copy beside it`);
  }
  assert.ok(recipeStatus(d)[0].parts.every(part => part.status === "owned"));
});

test("an edited part stays alone over several updates, with no fresh copy beside it", () => {
  let d = applyRack(STACK); const id = d.builderRecipes[0].id;
  const cap = byName(d, "Structure-Cap-v2")[0];
  cap.name = "My cap"; cap.node = { t: "fillet", r: 1, base: cap.node };
  for (let update = 1; update <= 3; update++) {
    d = applyRack(STACK, d, id);
    assert.equal(byName(d, "Structure-Cap-v2").length + byName(d, "My cap").length, 2, `update ${update}: two caps, the edited one and the other`);
    assert.equal(recipeStatus(d)[0].parts.find(part => part.bodyId === cap.id).status, "detached");
  }
});

test("a part edited in CAD survives a rebuild; reset replaces it", () => {
  const first = applyRack(STACK), id = first.builderRecipes[0].id;
  const cap = byName(first, "Structure-Cap-v2")[0];
  cap.node = { t: "fillet", r: 1, base: cap.node };
  const edited = structuredClone(cap.node);
  const kept = applyRack(STACK, first, id);
  assert.deepEqual(kept.bodies.find(body => body.id === cap.id).node, edited);
  assert.equal(byName(kept, "Structure-Cap-v2").length, 2, "no second copy of the kept cap");
  assert.equal(recipeStatus(kept)[0].parts.find(part => part.bodyId === cap.id).status, "detached");
  const reset = applyRack(STACK, kept, id, [cap.id]);
  assert.equal(recipeStatus(reset)[0].parts.find(part => part.bodyId === cap.id).status, "owned");
  assert.notDeepEqual(reset.bodies.find(body => body.id === cap.id).node, edited);
  assert.throws(() => applyRack(STACK, reset, id, [cap.id]), /edited in CAD/);
});

test("a changed stack adds and removes owned parts and flags an edited part it no longer makes", () => {
  const first = applyRack(STACK), id = first.builderRecipes[0].id;
  const tray = byName(first, "Tray-0.5U-RPi4x2")[0];
  tray.node = { t: "fillet", r: 1, base: tray.node };
  const other = first.bodies.find(body => body.name === "Top-Panel-Slots");
  const next = applyRack([{ id: "lrs75", devices: 1 }, { id: "flexMini", devices: 1 }], first, id);
  assert.ok(next.bodies.some(body => body.id === tray.id), "the edited tray stays");
  assert.ok(next.bodies.some(body => body.id === other.id), "an unchanged part keeps its id");
  const part = recipeStatus(next)[0].parts.find(entry => entry.bodyId === tray.id);
  assert.deepEqual([part.status, part.removed], ["detached", true]);
});

test("instances of an edited, kept definition point at the kept body", () => {
  const first = applyRack(STACK), id = first.builderRecipes[0].id;
  const column = first.bodies.find(body => body.name === "Structure-Col-4U" && body.node.t !== "instance");
  column.node = { t: "fillet", r: 1, base: column.node };
  const next = applyRack(STACK, first, id);
  const instances = next.bodies.filter(body => body.node.t === "instance");
  assert.ok(instances.length >= 3);
  assert.ok(instances.every(body => next.bodies.some(entry => entry.id === body.node.definitionBodyId)));
  assert.ok(instances.filter(body => body.name === "Structure-Col-4U").every(body => body.node.definitionBodyId === column.id));
});

test("rack settings from a page or document are validated before the planner sees them", () => {
  assert.deepEqual(readRackRecipe({ stack: DEFAULT_STACK }).stack, DEFAULT_STACK);
  assert.equal(readRackRecipe({ stack: [], columns: "6U" }).columns, "4U"); // the 6U column has no bed-sized joint yet
  const fixed = readRackRecipe({ stack: [{ id: "rpi4b", devices: 2, extra: "x" }], cables: 9, vents: "honeycomb", fan: false });
  assert.deepEqual(fixed, { stack: [{ id: "rpi4b", devices: 2 }], fan: false, fanSize: 120, grip: true, columns: "4U", vents: "triangle", magnet: "d4", walls: {}, back: { kind: "cables", cables: 1, iec: "switched", lan: 2 },
    clearance: 0.1, material: "petg", screws: "silver", colors: { body: "#8e959d", strip: "#8e959d", pattern: "#ff6a13" } });
  // Black screws reach the shopping list's spec; an unknown finish reads silver.
  assert.equal(readRackRecipe({ stack: [], screws: "gold" }).screws, "silver");
  const black = planRack({ stack: DEFAULT_STACK, screws: "black" }).hardware;
  assert.ok(["screw-panel", "screw-flange", "screw-lid", "screw-fan"].every(id => /black oxide/.test(black.find(entry => entry.id === id).item)));
  // An older recipe's passthrough count carries over; a wall list keeps only whole, known panels.
  assert.equal(readRackRecipe({ stack: [], cables: 3 }).back.cables, 3);
  // An older recipe's screws-only panel reads as both: the same plate, its pockets left empty.
  const walls = readRackRecipe({ stack: [{ id: "blank", units: 1, mount: "screws" }], walls: { left: [{ units: 2, mount: "magnets" }, { units: 2, mount: "screws" }], right: [{ units: 0.7, mount: "both" }], back: "x" } });
  assert.deepEqual(walls.walls, { left: [{ units: 2, mount: "magnets" }, { units: 2, mount: "both" }] });
  assert.equal(walls.stack[0].mount, "both");
  // The port panel carries the leads: it always takes screws, whatever a recipe asks.
  assert.deepEqual(readRackRecipe({ stack: [], back: { kind: "io", iec: "plain", lan: 5, mount: "magnets" } }).back, { kind: "io", cables: 1, iec: "plain", lan: 2 });
  assert.equal(planRack({ stack: DEFAULT_STACK, back: { kind: "io", iec: "plain", lan: 1, mount: "magnets" } }).placements.find(entry => entry.io).mount, "both");
  assert.deepEqual(readRackRecipe({ stack: [], mount: "magnets", colors: { body: "#1D1D1F", strip: "red" } }).colors, { body: "#1D1D1F", strip: "#8e959d", pattern: "#ff6a13" });
  for (const bad of [null, {}, { stack: "x" }, { stack: [{ id: "toaster", devices: 1 }] }, { stack: [{ id: "rpi4b", devices: 3 }] }, { stack: [{ id: "blank", units: 2 }] }])
    assert.equal(readRackRecipe(bad), null);
});

test("rack parts take the recipe's filament colours by role", () => {
  const colors = { body: "#111111", strip: "#222222", pattern: "#333333" };
  assert.equal(rackBodyColor("Corner strip, 0.10 mm fit 2", colors), "#222222");
  assert.equal(rackBodyColor("Lid inlay, accent colour", colors), "#333333");
  assert.equal(rackBodyColor("Cable grommet", colors), "#333333");
  assert.equal(rackBodyColor("Raspberry Pi 4 Model B (size dummy)", colors), null);
  assert.equal(rackBodyColor("Top-Panel-Fan-120", colors), "#111111");
});

test("with recipe colours, an update gives owned parts the recipe's colour, not the old one", () => {
  const first = applyRack(STACK), id = first.builderRecipes[0].id;
  const lid = byName(first, "Top-Panel-Fan-120")[0];
  Object.assign(lid, { name: "My lid", color: "#ff8800" });
  const { plan, document } = rackDocument(STACK, first);
  const prep = prepareRebuild(document, id);
  const compiled = compileMcpModel(prep.document, plan);
  for (const body of compiled.document.bodies) if (compiled.createdBodyIds.includes(body.id)) body.color = "#0a5bd8";
  mergeRebuild(compiled, prep, { keepColor: false });
  const now = compiled.document.bodies.find(body => body.id === lid.id);
  assert.deepEqual([now.name, now.color], ["My lid", "#0a5bd8"], "the name is the user's, the colour the recipe's");
});

test("the wall editor grows, shrinks and splits panels without crossing the port panel", async () => {
  const { editWall } = await import("../shared/minirack.js");
  const wall = [{ z: 0, units: 4, mount: "both" }];
  // Shrinking the only panel starts a half-U panel above it; growing it back removes that one.
  assert.deepEqual(editWall(wall, 0, "shrink"), [{ units: 3.5, mount: "both" }, { units: 0.5, mount: "both" }]);
  assert.deepEqual(editWall([{ z: 0, units: 3.5, mount: "both" }, { z: 3.5, units: 0.5, mount: "magnets" }], 0, "grow"), [{ units: 4, mount: "both" }]);
  // The top panel takes from the one below it.
  assert.deepEqual(editWall([{ z: 0, units: 2, mount: "both" }, { z: 2, units: 2, mount: "magnets" }], 1, "grow"), [{ units: 1.5, mount: "both" }, { units: 2.5, mount: "magnets" }]);
  // A panel alone in its span cannot grow, and nothing goes below half a U.
  assert.equal(editWall(wall, 0, "grow"), null);
  assert.equal(editWall([{ z: 1, units: 0.5, mount: "both" }, { z: 1.5, units: 2.5, mount: "both" }], 0, "shrink"), null);
  // The back's panels either side of the 1U port panel (z 1 to 2) never trade across it.
  assert.equal(editWall([{ z: 0, units: 1, mount: "both" }, { z: 2, units: 2, mount: "both" }], 0, "grow"), null);
  assert.deepEqual(editWall(wall, 0, "mount", "magnets"), [{ units: 4, mount: "magnets" }]);
});

test("the parts manager sets a printed panel's mount: magnets or both", async () => {
  const { setPanelMount, shellPlan } = await import("../shared/minirack.js");
  const settings = readRackRecipe({ stack: DEFAULT_STACK });
  const plan = planRack(settings);
  // A 1U blank keeps its mount on its own stack entry, so it moves with the shelf.
  const tall = readRackRecipe({ stack: [...DEFAULT_STACK.filter(e => e.id !== "blank"), { id: "blank", units: 1 }] });
  const cover = planRack(tall).shells.find(run => run.blank);
  assert.equal(cover.units, 1);
  const covered = setPanelMount(tall, planRack(tall), cover, "magnets");
  assert.equal(covered.stack[cover.at].mount, "magnets");
  assert.equal(planRack(covered).shells.find(run => run.id === cover.id).mount, "magnets");
  // A wall panel's goes into its wall's list; magnets alone drop the screw holes, both keeps
  // screws and pockets. There is no screws-only mount: it would be both with its pockets empty.
  const left = plan.shells.find(run => run.side === "left");
  const magnetic = setPanelMount(settings, plan, left, "magnets");
  assert.deepEqual(magnetic.walls.left, [{ units: 4, mount: "magnets" }]);
  const ops = mount => shellPlan(planRack(setPanelMount(settings, plan, left, mount)).shells.find(entry => entry.id === left.id), {}, { angle: -90 }).operations.map(op => op.id);
  assert.ok(!ops("magnets").includes("screw-holes") && ops("magnets").includes("magnet-pockets"));
  assert.ok(ops("both").includes("screw-holes") && ops("both").includes("magnet-pockets"));
  assert.equal(setPanelMount(settings, plan, left, "screws"), null);
  // A half-U panel has no U line inside for a magnet: it hangs on its screw row, with no choice.
  const half = planRack({ ...settings, stack: [{ id: "blank", units: 0.5, mount: "magnets" }], walls: { left: [{ units: 3.5, mount: "magnets" }, { units: 0.5, mount: "magnets" }] } });
  const halves = half.shells.filter(run => run.units === 0.5 && !run.io);
  assert.ok(halves.length >= 2 && halves.every(run => run.mount === "both" && setPanelMount(settings, half, run, "magnets") === null));
  assert.ok(halves.every(run => shellPlan(run, {}, { angle: run.side === "left" ? -90 : 0 }).operations.some(op => op.id === "screw-holes")));
  // The port panel has no mount of its own to set.
  const io = planRack({ ...settings, back: { kind: "io", iec: "switched", lan: 1 } });
  assert.equal(setPanelMount(settings, io, io.shells.find(entry => entry.io), "magnets"), null);
});
