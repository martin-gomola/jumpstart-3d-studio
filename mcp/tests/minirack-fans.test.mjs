import test from "node:test";
import assert from "node:assert/strict";
import { FANS, FAN_GRILLE, FAN_SINK, HEX, MICROLAB, bevelledPlan, fanGrilleReach, lidGrillePoints, planRack, readRackRecipe, DEFAULT_STACK } from "../shared/minirack.js";
import { rackPartPlan, rackPartRows } from "../browser/plans/rack-parts.js";

const ids = { "Top-Panel-Slots.step": "s".repeat(64), "Top-Panel-Fan-120.step": "f".repeat(64) };
const lidOf = fanSize => rackPartRows(planRack({ stack: DEFAULT_STACK, fan: true, fanSize })).find(row => row.ref === "corner-lid");
const LINE = 0.4;   // one extrusion line (0.4 mm nozzle), print-design: no sliver under two lines

test("a recipe keeps its lid fan size, and an unknown size falls back to the stock 120 mm", () => {
  assert.equal(readRackRecipe({ stack: DEFAULT_STACK }).fanSize, 120);
  assert.equal(readRackRecipe({ stack: DEFAULT_STACK, fanSize: 140 }).fanSize, 140);
  assert.equal(readRackRecipe({ stack: DEFAULT_STACK, fanSize: 100 }).fanSize, 120);
});

test("the 120 mm lid stays the stock fan lid; the other sizes cut the slotted top", () => {
  assert.equal(lidOf(120).part.file, "Top-Panel-Fan-120");
  assert.equal(lidOf(120).part.fan, undefined);
  for (const size of [80, 92, 140]) {
    assert.equal(lidOf(size).part.file, "Top-Panel-Slots", `${size} mm`);
    assert.equal(lidOf(size).part.fan, size);
  }
  assert.equal(rackPartRows(planRack({ stack: DEFAULT_STACK, fan: false, fanSize: 80 })).find(row => row.ref === "corner-lid").part.fan, undefined, "no fan, no grille");
});

test("each fan size is on the shopping list and in the 5 V budget at its own power", () => {
  for (const [size, spec] of Object.entries(FANS)) {
    const plan = planRack({ stack: DEFAULT_STACK, fan: true, fanSize: Number(size) }), none = planRack({ stack: DEFAULT_STACK, fan: false });
    assert.equal(plan.hardware.find(entry => entry.id === "fan").item, spec.name);
    assert.ok(Math.abs(plan.power.max - none.power.max - spec.max) < 1e-9, `${size} mm adds ${spec.max} W`);
    assert.ok(spec.size[0] < MICROLAB.opening, `${size} mm fits between the columns`);
  }
});

for (const size of [80, 92, 140]) test(`the ${size} mm fan lid: grille inside the frame, countersunk holes at its pitch, webs of two lines`, () => {
  const plan = rackPartPlan(lidOf(size), ids, { clearance: 0.1, vents: "triangle" });
  const grille = plan.operations.filter(op => op.type === "holePattern").flatMap(op => op.layout.points);
  assert.deepEqual(grille, lidGrillePoints(fanGrilleReach(size)));
  const reach = HEX.width / Math.sqrt(3);           // a hex's corner radius
  for (const [x, y] of grille) assert.ok(Math.hypot(x, y) + reach <= FANS[size].size[0] / 2 - FAN_GRILLE.rim + 1e-9, "every hex opens onto the fan");
  // Countersunk M4 holes at the frame's pitch, a 90° cone (height = mouth radius - tip radius).
  const hole = plan.primitives.find(p => p.id.endsWith("fan-sink-hole")), cone = plan.primitives.find(p => p.id.endsWith("fan-sink-cone"));
  assert.deepEqual(hole.position.slice(0, 2), [FANS[size].pitch / 2, FANS[size].pitch / 2]);
  assert.equal(hole.parameters.w, FAN_SINK.hole);
  assert.ok(Math.abs(cone.parameters.h - (cone.parameters.w / 2 - FAN_SINK.hole / 2)) < 1e-9, "the countersink is 90°, its overhang 45° top face down");
  // print-design: no sliver under two lines between a screw hole's countersink and the grille.
  const mouth = FAN_SINK.mouth / 2, at = FANS[size].pitch / 2;
  const web = Math.min(...grille.map(([x, y]) => Math.hypot(x - at, y - at))) - reach - mouth;
  assert.ok(web >= 2 * LINE, `${size} mm: ${web.toFixed(2)} mm web between grille and countersink`);
  assert.equal(plan.operations.filter(op => op.type === "pattern" && op.source.includes("fan-sink")).every(op => op.count === 4), true, "four holes");
});

test("the stock 120 mm lid plan is unchanged by the fan sizes", () => {
  const plan = bevelledPlan("Top-Panel-Fan-120", ids, { accent: true });
  assert.ok(!plan.primitives.some(p => p.id.includes("fan-sink")));
  assert.deepEqual(plan.operations.find(op => op.type === "holePattern").layout.points, lidGrillePoints());
});
