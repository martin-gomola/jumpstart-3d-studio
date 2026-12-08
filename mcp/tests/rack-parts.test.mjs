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
