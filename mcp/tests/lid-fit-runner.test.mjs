import test from "node:test";
import assert from "node:assert/strict";
import { measureLidFit, measureSideGaps } from "../benchmarks/lid-fit-runner.mjs";

const sample = (...intervals) => ({ intervals });
const rim = sample([-60, -57.5], [57.5, 60]);
const lip = sample([-57.2, -55], [55, 57.1]);

test("lid section reports each side and rejects incomplete geometry", () => {
  const gaps = measureSideGaps(rim, lip);
  assert.deepEqual(gaps.map(value => value.toFixed(2)), ["0.30", "0.40"]);
  assert.equal(measureSideGaps(rim, sample([-55, 55])), null);
  assert.equal(measureSideGaps(rim, { ...lip, ambiguous: true }), null);
});

test("seated fit requires contact, collision-free solids and clearance at every level", async () => {
  const doc = { revision: "same", bodies: [{ id: "case" }, { id: "lid" }] };
  const spec = { levelsZ: [-0.25, -1.75], seatZ: 0, minimumSideClearanceMm: 0.2 };
  const pair = { status: "measured", distanceMm: 0, witnessPoints: { a: [57.6, 0, 0], b: [57.6, 0, 0] },
    acceptance: { passed: true } };
  const run = (changedPair = pair, deepest = lip, lidRevision = "same") => measureLidFit((name, args) => {
    assert.equal(name, "jumpstart_inspect_geometry");
    assert.equal(args.expectedRevision, "same");
    assert.deepEqual(args.samples.map(({ axis, point }) => [axis, point[2]]),
      [["X", -0.25], ["Y", -0.25], ["X", -1.75], ["Y", -1.75]]);
    return args.bodyId === "case"
      ? { revision: "same", meshValidation: { valid: true }, pair: changedPair, samples: [rim, rim, rim, rim] }
      : { revision: lidRevision, meshValidation: { valid: true }, samples: [lip, lip, lip, deepest] };
  }, doc, "case", "lid", spec);
  assert.equal((await run()).pass, true);
  assert.equal((await run({ ...pair, distanceMm: 0.1 })).pass, false);
  assert.equal((await run({ ...pair, acceptance: { passed: false } })).pass, false);
  assert.equal((await run(pair, sample([-57.45, -55], [55, 57.1]))).pass, false);
  assert.equal((await run(pair, lip, "stale")).pass, false);
});
