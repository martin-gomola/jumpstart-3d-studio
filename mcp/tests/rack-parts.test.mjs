import test from "node:test";
import assert from "node:assert/strict";
import { rackPartFiles, rackPartPlan, rackPartRows } from "../browser/plans/rack-parts.js";
import { DEFAULT_STACK, planRack } from "../shared/minirack.js";

const fakeIds = row => Object.fromEntries(rackPartFiles(row).map((file, i) => [file, String(i).padStart(64, "f")]));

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
        assert.equal(plan.name, `${row.ref}-v1`);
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
    const listOnly = row => row.kind === "cover" || row.part.strip || row.part.frame || row.part.grommet;
    for (const row of rackPartRows(plan).filter(row => !listOnly(row))) assert.ok(picked.has(row.ref), `${row.ref} can be picked on the drawing`);
    assert.equal((drawing.flat("front").match(/class="picked"/g) || []).length, 1, "the picked part is outlined once");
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
