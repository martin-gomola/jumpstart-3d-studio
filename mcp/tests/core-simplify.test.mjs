import test from "node:test";
import assert from "node:assert/strict";
import { commitPreview, summarizePreview, validateApply } from "../browser/agent-contracts.js";
import { normalize, build, resolvePendingModifier } from "../browser/plans/operations/modifier.js";
import { buildModelPlan } from "../browser/plans/model-plan.js";
import { compileMcpModel } from "../browser/plans/models.js";
import { selectGeometry } from "../shared/geometry.js";
import { validateRequirements } from "../browser/inspection/preview-requirements.js";
import { validateToolInput } from "../shared/schema.js";
import { requirementsSchema } from "../shared/requirements.js";

test("apply: true commits a passing preview and merges the applied state", () => {
  assert.throws(() => validateApply("yes"), /apply must be a boolean/);
  validateApply(undefined); validateApply(false);
  const calls = [];
  const result = commitPreview({ previewId: "p1", valid: true, revision: "r0", errors: [], changes: { added: [] } }, (id) => {
    calls.push(id);
    return { applied: true, revision: "r1", bodyIds: ["b"], featureBodyIds: { box: "b" }, meshValidation: { valid: true }, jointChanges: { added: ["j"] } };
  });
  assert.deepEqual(calls, ["p1"]);
  assert.equal(result.applied, true); assert.equal(result.revision, "r1");
  assert.deepEqual(result.bodyIds, ["b"]); assert.deepEqual(result.meshValidation, { valid: true });
  assert.deepEqual(result.jointChanges, { added: ["j"] }); assert.deepEqual(result.changes, { added: [] });
});

test("apply: true never applies a failed preview and propagates gate failures", () => {
  let called = false;
  assert.throws(() => commitPreview({ previewId: "p", valid: false, errors: [{ error: "acceptance failed" }] }, () => { called = true; }), /nothing was applied: acceptance failed/);
  assert.equal(called, false);
  assert.throws(() => commitPreview({ previewId: "p", valid: true, errors: [] }, () => { throw new Error("Preview mesh validation failed"); }), /mesh validation failed/);
});

const label = "plan.operations[0]";
const op = (modifier) => normalize({ id: "m", type: "modifier", target: "b", modifier }, label, { type: "modifier", id: "m" });

test("edgeQuery and faceQuery normalize and reject both, neither and unknown keys", () => {
  assert.deepEqual(op({ type: "fillet", radius: 1, edgeQuery: { axis: "Z", extreme: "max", type: "LINE" } }).modifier, { type: "fillet", radius: 1, edgeQuery: { type: "LINE", axis: "Z", extreme: "max" }, chain: true });
  assert.deepEqual(op({ type: "shell", thickness: 2, faceQuery: { normal: [0, 0, 1], unique: true } }).modifier, { type: "shell", thickness: 2, faceQuery: { unique: true, normal: [0, 0, 1] }, direction: "in" });
  assert.deepEqual(op({ type: "shell", thickness: 2, faces: [] }).modifier.faces, []);
  const edge = { m: [0, 0, 0], n: [0, 0, 0], t: "LINE" };
  assert.throws(() => op({ type: "fillet", radius: 1, edges: [edge], edgeQuery: { axis: "Z" } }), /exactly one of edges or edgeQuery/);
  assert.throws(() => op({ type: "chamfer", distance: 1 }), /exactly one of edges or edgeQuery/);
  assert.throws(() => op({ type: "offset", distance: 1 }), /exactly one of faces or faceQuery/);
  assert.throws(() => op({ type: "shell", thickness: 1, faces: [], faceQuery: { type: "PLANE" } }), /exactly one of faces or faceQuery/);
  assert.throws(() => op({ type: "fillet", radius: 1, edgeQuery: { kind: "edge" } }), /kind/);
  assert.throws(() => op({ type: "fillet", radius: 1, edgeQuery: {} }), /at least one predicate/);
  assert.throws(() => op({ type: "offset", distance: 1, faceQuery: { axis: "W" } }), /axis/);
  assert.throws(() => op({ type: "fillet", radius: 1, faceQuery: { axis: "Z" } }), /faceQuery/);
});

test("query modifiers defer into pendingModifiers with reserved ids", () => {
  const body = { id: "b1", node: { mods: [] } };
  let n = 0;
  const ctx = { doc: { seq: 4 }, idFactory: (prefix) => `${prefix}${++n}`, bodyList: () => [body], remember() {}, affectedBodyIds: new Set(), featureMods: new Map(), pendingModifiers: [] };
  build(op({ type: "fillet", radius: 1, edgeQuery: { axis: "Z" } }), ctx);
  assert.deepEqual(body.node.mods, []);
  assert.equal(ctx.pendingModifiers.length, 1);
  assert.deepEqual({ ...ctx.pendingModifiers[0], modifier: undefined }, { id: "m", bodyId: "b1", featureId: "f1", seq: 5, modifier: undefined });
  assert.deepEqual(ctx.featureMods.get("m"), [{ bodyId: "b1", featureId: "f1" }]);
  assert.ok(ctx.affectedBodyIds.has("b1"));
});

const selectors = {
  fingerprint: "fp", truncated: false,
  edges: [
    { index: 0, m: [0, 0, 10], n: [0.5, 0, 1], t: "LINE", a: [-5, 0, 10], b: [5, 0, 10] },
    { index: 1, m: [5, 0, 10], n: [1, 0.5, 1], t: "LINE" },
    { index: 2, m: [0, 0, 0], n: [0.5, 0, 0], t: "LINE" },
  ],
  faces: [
    { index: 0, c: [0, 0, 10], n: [0, 0, 1], t: "PLANE" },
    { index: 1, c: [0, 0, 0], n: [0, 0, -1], t: "PLANE" },
    { index: 2, c: [3, 0, 5], t: "BSPLINE" },
  ],
};
const pending = (modifier) => ({ id: "m", bodyId: "b", featureId: "f9", seq: 7, modifier });

test("bridge resolution formats matches like explicit inputs", () => {
  const fillet = resolvePendingModifier(pending({ type: "fillet", radius: 1, edgeQuery: { axis: "Z", extreme: "max" }, chain: true }), selectors, selectGeometry);
  assert.equal(fillet.count, 2);
  assert.deepEqual(fillet.mod, { id: "f9", seq: 7, t: "fillet", r: 1, chain: true, edges: [
    { m: [0, 0, 10], n: [0.5, 0, 1], t: "LINE", a: [-5, 0, 10], b: [5, 0, 10] }, { m: [5, 0, 10], n: [1, 0.5, 1], t: "LINE" }] });
  const offset = resolvePendingModifier(pending({ type: "offset", distance: 1, faceQuery: { normal: [0, 0, 1] } }), selectors, selectGeometry);
  assert.deepEqual(offset.mod.faces, [{ c: [0, 0, 10], t: "PLANE", n: [0, 0, 1] }]);
  const shell = resolvePendingModifier(pending({ type: "shell", thickness: 2, faceQuery: { axis: "Z", extreme: "max" }, direction: "out" }), selectors, selectGeometry);
  assert.deepEqual(shell.mod, { id: "f9", seq: 7, t: "shell", th: 2, faces: [{ c: [0, 0, 10] }], dir: "out" });
});

test("bridge resolution rejects ambiguity, no match, truncation and unsupported offset faces", () => {
  assert.throws(() => resolvePendingModifier(pending({ type: "chamfer", distance: 1, edgeQuery: { axis: "Z", extreme: "max", unique: true } }), selectors, selectGeometry), /Modifier m edgeQuery .* ambiguous: found 2 candidates/);
  assert.throws(() => resolvePendingModifier(pending({ type: "fillet", radius: 1, edgeQuery: { type: "CIRCLE" } }), selectors, selectGeometry), /Modifier m edgeQuery .*CIRCLE.* matched no edges/);
  assert.throws(() => resolvePendingModifier(pending({ type: "fillet", radius: 1, edgeQuery: { type: "LINE" } }), { ...selectors, truncated: true }, selectGeometry), /truncated/);
  assert.throws(() => resolvePendingModifier(pending({ type: "offset", distance: 1, faceQuery: { type: "BSPLINE" } }), selectors, selectGeometry), /matched no planar, cylindrical or spherical faces/);
  const mixed = { ...selectors, faces: [{ index: 0, c: [0, 0, 10], n: [0, 0, 1], t: "PLANE" }, { index: 1, c: [1, 0, 10], n: [0, 0, 1], t: "CONE" }] };
  assert.throws(() => resolvePendingModifier(pending({ type: "offset", distance: 1, faceQuery: { axis: "Z", extreme: "max", unique: true } }), mixed, selectGeometry), /ambiguous: found 2 candidates/);
});

test("summarizePreview preserves applied state after commitPreview", () => {
  const full = { previewId: "p2", valid: true, revision: "r0", errors: [], images: [{ view: "iso" }], bodies: [{ id: "b", geometrySelectors: selectors, featureTree: [] }] };
  commitPreview(full, () => ({ applied: true, revision: "r1", bodyIds: ["b"], featureBodyIds: { box: "b" }, meshValidation: { valid: true } }));
  const summary = summarizePreview(full);
  assert.equal(summary.applied, true);
  assert.equal(summary.revision, "r1");
  assert.deepEqual(summary.bodyIds, ["b"]);
  assert.deepEqual(summary.meshValidation, { valid: true });
  assert.equal(summary.images, undefined);
  assert.equal(summary.bodies[0].geometrySelectors, undefined);
  assert.equal(summary.bodies[0].featureTree, undefined);
});

const emptyDoc = (bodies = []) => ({ id: "doc1", name: "Test", mode: "advanced", seq: 10, bodies, sketches: [], planes: [], joints: [], mcpModels: [] });
const existingBox = (locked = false) => ({ id: "b_existing", name: "Existing", seq: 1, color: "#9fb1c4", hole: false, hidden: false, locked, m: [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1], node: { t: "prim", kind: "box", p: { w: 10, d: 10, h: 10 }, mods: [] } });

test("deferred query modifiers respect locked bodies, parameter ownership and bodyId remapping", () => {
  assert.throws(() => compileMcpModel(emptyDoc([existingBox(true)]), {
    name: "LockCheck",
    operations: [{ id: "f1", type: "modifier", target: "b_existing", modifier: { type: "fillet", radius: 1, edgeQuery: { axis: "Z", extreme: "max" } } }],
  }), /Unlock every affected body/);

  assert.throws(() => compileMcpModel(emptyDoc([existingBox(false)]), {
    name: "ExternalCheck",
    parameters: { r: { value: 1, unit: "mm", min: 0.5, max: 3 } },
    primitives: [{ id: "own", kind: "box", parameters: { w: 10, d: 10, h: 10 } }],
    operations: [{ id: "f1", type: "modifier", target: "b_existing", modifier: { type: "fillet", radius: { $expr: "r" }, edgeQuery: { axis: "Z", extreme: "max" } } }],
  }), /Named parameter models must own their bodies/);

  const first = compileMcpModel(emptyDoc(), {
    name: "ParamBox",
    parameters: { w: { value: 20, unit: "mm", min: 10, max: 50 } },
    primitives: [{ id: "box", kind: "box", parameters: { w: { $expr: "w" }, d: 10, h: 10 } }],
    operations: [{ id: "f1", type: "modifier", target: "box", modifier: { type: "fillet", radius: 1, edgeQuery: { axis: "Z", extreme: "max" } } }],
  });
  const firstId = first.featureBodyIds.box;
  assert.equal(first.pendingModifiers[0].bodyId, firstId);
  const regen = compileMcpModel(first.document, first.document.mcpModels[0].template, [], { previous: first.document.mcpModels[0], values: { w: 30 } });
  assert.equal(regen.featureBodyIds.box, firstId);
  assert.equal(regen.pendingModifiers[0].bodyId, firstId);
});

test("operations after an unresolved query modifier on the same body are rejected, while chained query modifiers work", () => {
  const planWith = (operations) => buildModelPlan(emptyDoc(), {
    name: "Order",
    mode: "advanced",
    primitives: [{ id: "box", kind: "box", parameters: { w: 20, d: 20, h: 10 } }],
    operations,
  });
  const queryFillet = { id: "qf", type: "modifier", target: "box", modifier: { type: "fillet", radius: 1, edgeQuery: { axis: "Z", extreme: "max" } } };
  const queryChamfer = { id: "qc", type: "modifier", target: "box", modifier: { type: "chamfer", distance: 0.5, edgeQuery: { axis: "Z", extreme: "min" } } };
  const scale = { id: "sc", type: "modifier", target: "box", modifier: { type: "scale", factors: [2, 2, 2] } };
  const pattern = { id: "pat", type: "pattern", source: "box", mode: "linear", axis: "X", count: 2, spacing: 30 };
  const mirror = { id: "mir", type: "mirror", source: "box", plane: { origin: [0, 0, 0], normal: [1, 0, 0] }, behavior: "join" };
  const holePat = { id: "hp", type: "holePattern", target: "box", face: "+z", layout: { type: "grid", cols: 2, rows: 1, pitch: 8 }, hole: { diameter: 3 } };

  assert.throws(() => planWith([queryFillet, scale]), /cannot follow an edgeQuery\/faceQuery modifier/);
  assert.throws(() => planWith([queryFillet, pattern]), /cannot follow an edgeQuery\/faceQuery modifier/);
  assert.throws(() => planWith([queryFillet, mirror]), /cannot follow an edgeQuery\/faceQuery modifier/);
  assert.throws(() => planWith([queryFillet, holePat]), /cannot follow an edgeQuery\/faceQuery modifier/);

  const okBefore = planWith([scale, holePat, queryFillet, queryChamfer]);
  assert.equal(okBefore.pendingModifiers.length, 2);
  assert.deepEqual(okBefore.pendingModifiers.map((entry) => entry.id), ["qf", "qc"]);
});

test("requirements.contract is rejected after designContract removal", () => {
  assert.throws(() => validateToolInput({ bodyCount: 1, contract: { mode: "clear" } }, requirementsSchema, "requirements"), /unknown property contract/);
  validateRequirements({ bodyCount: 1 });
});
