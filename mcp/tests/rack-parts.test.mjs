import test from "node:test";
import assert from "node:assert/strict";
import { rackPartFiles, rackPartGroups, rackPartPlan, rackPartRows } from "../browser/plans/rack-parts.js";
import { DEFAULT_STACK, LAN_MAX, SOCKETS, planRack, readRackRecipe } from "../shared/minirack.js";

const fakeIds = row => Object.fromEntries(rackPartFiles(row).map((file, i) => [file, String(i).padStart(64, "f")]));

test("the parts list separates trays from panels", () => {
  const groups = rackPartGroups(planRack({ stack: DEFAULT_STACK }));
  const trays = groups.find(group => group.title === "Trays");
  assert.ok(trays?.rows.some(row => row.kind === "tray"));
  assert.ok(trays?.rows.some(row => row.ref.startsWith("chamfer-Tray-")), "Pi trays are listed with trays");
  assert.ok(groups.some(group => group.title === "Panels" && group.rows.some(row => row.kind === "shell")));
  assert.ok(!groups.find(group => group.title === "Panels")?.rows.some(row => row.ref.startsWith("chamfer-Tray-")));
});

test("the C14 back panel changes only the LAN cutouts for each supported count", () => {
  let basePrimitives;
  for (let lan = 0; lan <= LAN_MAX; lan++) {
    const recipe = readRackRecipe({ stack: DEFAULT_STACK, back: { kind: "io", iec: "switched", lan } });
    assert.equal(recipe.back.lan, lan);
    const plan = planRack(recipe);
    const row = rackPartRows(plan).find(part => part.ref === "shell-back-0");
    assert.deepEqual(row?.part.io, { iec: "switched", lan });
    assert.equal(plan.hardware.find(part => part.id === "keystone")?.qty ?? 0, lan);
    const built = rackPartPlan(row, fakeIds(row), { clearance: 0.1, vents: "triangle" });
    const openings = built.primitives.filter(part => /^io-lan-\d+$/.test(part.id));
    assert.deepEqual(openings.map(part => [part.parameters.w, part.parameters.h]),
      Array.from({ length: lan }, () => SOCKETS.keystone));
    const fixed = built.primitives.filter(part => !part.id.startsWith("io-lan-"));
    if (!basePrimitives) basePrimitives = fixed;
    assert.deepEqual(fixed, basePrimitives);
    assert.ok(fixed.some(part => part.id === "io-iec"), "the C14 opening stays in place");
  }
});

test("a rack part id names the part that rack prints: a 6U rack's column is the 6U column", () => {
  const four = planRack({ stack: DEFAULT_STACK }), six = planRack({ stack: [...DEFAULT_STACK, { id: "macMiniM4", devices: 1 }] });
  assert.deepEqual([four.height, six.height], [4, 6]);
  const column = plan => rackPartRows(plan).find(row => row.ref === "corner-column");
  assert.match(column(four).part.file, /4U/);
  assert.match(column(six).part.file, /6U/);
  assert.ok(rackPartFiles(column(six)).some(file => /6U/.test(file)), "the 6U column imports the 6U STEP");
});

test("every part of a rack has one id, and every id builds a plan of its own", () => {
  for (const stack of [DEFAULT_STACK, [...DEFAULT_STACK, { id: "zboxCI325", devices: 1 }]]) {
    for (const shell of ["mono", "classic"]) {
      const rows = rackPartRows(planRack({ stack, shell, cables: 2 }));
      assert.equal(new Set(rows.map(row => row.ref)).size, rows.length, `unique ids (${shell})`);
      for (const row of rows) {
        const plan = rackPartPlan(row, fakeIds(row), { clearance: 0.1, vents: "triangle" });
        assert.ok((plan.operations?.length || plan.primitives?.length || plan.features?.length), `${row.ref} builds something`);
        assert.equal(plan.name, `${row.ref}-v${row.ref === "tray-lrs75" ? 10 : 1}`);
      }
    }
  }
});

test("the Mini rack drawing lets every printed part be picked, each on its own side", async () => {
  const { rackPartAt } = await import("../browser/plans/rack-parts.js");
  const { rackDrawing, shelvesOf } = await import("../browser/ui/rack-builder-draw.js");
  for (const stack of [DEFAULT_STACK, [...DEFAULT_STACK, { id: "zboxCI325", devices: 1 }]]) {
    const plan = planRack({ stack, cables: 2 });
    const drawing = rackDrawing({ height: plan.height, shelves: shelvesOf(plan, plan.height), placements: plan.placements,
      view: { sel: -1, solo: null, show: {}, vents: "triangle", fan: true, pick: region => rackPartAt(plan, region), picked: "corner-lid" } });
    const picked = new Set(["front", "left", "right", "back"].flatMap(kind => [...drawing.flat(kind).matchAll(/data-part="([^"]+)"/g)].map(m => m[1])));
    const refs = new Set(rackPartRows(plan).map(row => row.ref));
    for (const ref of picked) assert.ok(refs.has(ref), `${ref} is a part of this rack`);
    // Accessories, strips and clip-in covers have no face of their own in the drawing; they stay in the list.
    // The starting points are frames of no rack, so they are in the list only too.
    const listOnly = row => row.kind === "cover" || row.part.strip || row.part.frame || row.part.grommet || row.part.optional;
    for (const row of rackPartRows(plan).filter(row => !listOnly(row))) assert.ok(picked.has(row.ref), `${row.ref} can be picked on the drawing`);
    assert.equal((drawing.flat("front").match(/class="picked"/g) || []).length, 1, "the picked part is outlined once");
    // From above and below: the lid with its grille, the floor with its grille and feet, each one part.
    assert.deepEqual([...drawing.flat("top").matchAll(/data-part="([^"]+)"/g)].map(m => m[1]), ["corner-lid"]);
    assert.deepEqual([...drawing.flat("bottom").matchAll(/data-part="([^"]+)"/g)].map(m => m[1]), ["corner-floor"]);
    assert.match(drawing.flat("top"), /class="picked"/, "the picked lid is outlined from above");
    // The rack's bevelled vertical corners show on every side: the 45° face from 101.1 mm out.
    for (const kind of ["front", "left", "right", "back"]) assert.match(drawing.flat(kind), /<path d="M 101\.1 0 V/, `${kind} shows the bevel`);
  }
});

test("a part is on the plate when a body its own plan made is in the document", async () => {
  const { platedParts } = await import("../browser/plans/rack-parts.js");
  const plan = planRack({ stack: DEFAULT_STACK });
  const document = { bodies: [
    { id: "a", mcpSource: { plan: "corner-lid-v1", ref: "part" } }, { id: "b", mcpSource: { plan: "corner-lid-v1", ref: "inlay" } },
    { id: "c", mcpSource: { plan: "Microlab 2", ref: "edge-1-part" } }, { id: "d" },
  ] };
  assert.deepEqual([...platedParts(document, plan)], [["corner-lid", ["a", "b"]]]);
});

test("the side panels' finger notches are an option, and the drawing shows what prints", async () => {
  const { rackDrawing, shelvesOf } = await import("../browser/ui/rack-builder-draw.js");
  const { readRackRecipe } = await import("../shared/minirack.js");
  assert.equal(readRackRecipe({ stack: DEFAULT_STACK }).grip, true, "on unless a recipe says otherwise");
  for (const grip of [true, false]) {
    const plan = planRack({ stack: DEFAULT_STACK, grip });
    const left = rackPartRows(plan).find(row => row.ref === "shell-left-0");
    const built = rackPartPlan(left, fakeIds(left), { clearance: 0.1, vents: "triangle" });
    assert.equal(built.sketches.some(sketch => sketch.id.includes("grip-top")), grip, `grip ${grip}: the part's notch`);
    const drawing = rackDrawing({ height: plan.height, shelves: shelvesOf(plan, plan.height), placements: plan.placements, view: { sel: -1, solo: null, show: {}, vents: "triangle", fan: true, grip } });
    // Two notches per side panel, top and bottom edge, drawn as the cavity.
    assert.equal((drawing.flat("left").match(/<path d="M 9 [^"]*" fill="var\(--cavity\)"\/>/g) || []).length, grip ? 2 : 0, `grip ${grip}: the drawing's notches`);
  }
  // The front shell never has one.
  const front = rackPartRows(planRack({ stack: DEFAULT_STACK })).find(row => row.ref === "shell-front-3");
  assert.ok(!rackPartPlan(front, fakeIds(front), { clearance: 0.1, vents: "triangle" }).sketches.some(sketch => sketch.id.includes("grip")));
});

test("the drawing shows a Pi tray as it prints: USB windows closed, RJ45 open, plates with chamfered corners", async () => {
  const { rackDrawing, shelvesOf } = await import("../browser/ui/rack-builder-draw.js");
  const plan = planRack({ stack: [{ id: "rpi4b", devices: 2 }] });
  const front = rackDrawing({ height: plan.height, shelves: shelvesOf(plan, plan.height), placements: plan.placements, view: { sel: -1, solo: null, show: {}, vents: "triangle", fan: true } }).flat("front");
  assert.ok(!/x="-72\.65"/.test(front), "no open USB window");
  assert.ok(/x="-36\.6"/.test(front), "the RJ45 window is open");
  assert.ok(!/rx="\.6" stroke/.test(front), "no rounded plate corners");
});
