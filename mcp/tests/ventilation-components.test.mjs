import assert from "node:assert/strict";
import test from "node:test";
import { normalizeModelPlan } from "../browser/plans/model-plan.js";
import { defaultVentilationValues, planVentilationComponent, VENTILATION_COMPONENTS } from "../shared/ventilation-components.js";

test("each ventilation catalog entry creates a structurally valid native plan", () => {
  assert.equal(new Set(VENTILATION_COMPONENTS.map(component => component.id)).size, VENTILATION_COMPONENTS.length);
  for (const component of VENTILATION_COMPONENTS) {
    const result = planVentilationComponent(component.id, Object.fromEntries(Object.entries(defaultVentilationValues(component.id)).map(([key, value]) => [key, Number(value)])));
    const normalized = normalizeModelPlan(result.plan);
    assert.ok(normalized.features.length + normalized.primitives.length + normalized.operations.length > 0, component.id);
  }
});

test("ventilation parameters reject missing, out-of-range and geometrically impossible values", () => {
  assert.throws(() => planVentilationComponent("reducer", { d1: 80 }), /valid/i);
  assert.throws(() => planVentilationComponent("wall-thimble", { id: 12, wall: 2, flangeOD: 85, length: 45 }), /valid/i);
  const reducer = defaultVentilationValues("reducer");
  assert.throws(() => planVentilationComponent("reducer", { ...reducer, d1: "20", d2: "15", wall: "8" }), /less than half/i);
  assert.throws(() => planVentilationComponent("unknown", {}), /Choose a ventilation component/i);
});

test("bellmouth revolve keeps the measured radial wall through its flare", () => {
  const raw = defaultVentilationValues("bellmouth");
  const { plan } = planVentilationComponent("bellmouth", Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, Number(value)])));
  const points = plan.sketches[0].profile.points;
  for (let i = 0; i < 9; i++) assert.ok(points[i][0] - points[17 - i][0] >= 3.09);
});

test("rain cap keeps a full radial shell at its apex and outlet", () => {
  const raw = defaultVentilationValues("rain-cap");
  const { plan } = planVentilationComponent("rain-cap", Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, Number(value)])));
  const points = plan.sketches.find(sketch => sketch.id === "profile").profile.points;
  assert.equal(points[0][0] - points[3][0], 2);
  assert.equal(points[1][0] - points[2][0], 2);
});
