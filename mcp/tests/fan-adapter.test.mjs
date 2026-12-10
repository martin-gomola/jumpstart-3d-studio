import assert from "node:assert/strict";
import test from "node:test";
import { buildModelPlan } from "../browser/plans/model-plan.js";
import { FAN_ADAPTER_PRESETS, planFanAdapter } from "../shared/fan-adapter.js";

test("fan and hose dimensions generate one editable model with a printable section", () => {
  for (const { size, pitch } of FAN_ADAPTER_PRESETS) {
    for (const diameter of [25, 100, 160]) {
      const { plan, flange, points, outside, inside, spigot, height, footprint } = planFanAdapter(size, diameter);
      assert.equal(points.length, 4);
      assert.equal(points[3][0] - points[0][0], pitch);
      assert.equal(points[3][1] - points[0][1], pitch);
      assert.ok(Math.abs(spigot * 2 - (diameter - 0.4)) < 1e-8);
      assert.ok(height / footprint < 8);
      const [root, taper, neck, lead, tip] = outside;
      assert.equal(root[1], flange);
      assert.equal(taper[1] - root[1], 1);
      assert.equal(Math.round((root[0] - taper[0]) * 10), 10);
      assert.ok(Math.abs(neck[0] - taper[0]) / (neck[1] - taper[1]) <= 0.8 + 1e-8);
      assert.ok(Math.abs(neck[0] - inside[3][0] - 2.4) < 1e-8);
      assert.ok(tip[0] - inside[4][0] >= 1.79 && tip[0] < lead[0]);
      assert.deepEqual(plan.sketches.slice(0, 3).map(sketch => [sketch.origin[2], sketch.profile.width]), [[0, size - 1], [0.5, size], [4, size]]);
      assert.equal(inside[0][0] - inside[1][0], 0.5);
      assert.equal(inside[1][1] - inside[0][1], 0.5);
      const opening = plan.sketches.find(sketch => sketch.id === "mount-0");
      const hole = plan.sketches.find(sketch => sketch.id === "mount-1");
      assert.deepEqual(hole.profile.center, points[0]);
      assert.equal(hole.profile.radius, 2.2);
      assert.ok(Math.abs(opening.profile.radius - hole.profile.radius - (hole.origin[2] - opening.origin[2])) < 1e-8);
      assert.ok((size - pitch) / 2 - 0.5 - (hole.profile.radius + 0.5) >= 0.8);
      let next = 0;
      const doc = { id: "doc", name: "Untitled", mode: "beginner", seq: 0, sketches: [], bodies: [], planes: [], joints: [] };
      const [body] = buildModelPlan(doc, plan, prefix => `${prefix}-${++next}`).document.bodies;
      assert.deepEqual(body.node.mods.map(mod => mod.op), ["join", "cut", "cut"]);
      assert.deepEqual(plan.features.at(-1).pattern, { axis: "Z", count: 4 });
    }
  }
});

test("unsupported fan sizes and hose diameters are rejected", () => {
  assert.throws(() => planFanAdapter(81, 100), /fan size/);
  for (const diameter of [24.9, 160.1, 25.05, NaN, "100"]) {
    assert.throws(() => planFanAdapter(120, diameter), /hose inside diameter/);
  }
});
