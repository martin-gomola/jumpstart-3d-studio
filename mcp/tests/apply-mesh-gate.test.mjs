import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compileFunction } from "node:vm";
import { applyMeshValidationError, applyMeshValidationSkip, designRevision, evaluateApplyMeshValidation, evaluateBodyMeshValidation } from "../browser/agent-contracts.js";
import { inspectGeometry } from "../browser/inspection/inspection.js";

const closedMesh = () => ({ vertices: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1], triangles: [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3] });
const validEntry = () => ({ valid: true, triangleCount: 4, degenerateTriangles: 0, boundaryEdges: 0,
  nonManifoldEdges: 0, inconsistentWindingEdges: 0, disconnectedComponents: 1 });
const compiled = () => ({ document: { id: "doc", bodies: [{ id: "panel" }] }, createdBodyIds: ["panel"], affectedBodyIds: [] });
const componentsCheck = (overrides = {}) => ({ kind: "components", bodyId: "panel", expected: 2, pass: true, ...overrides });
const geometry = () => new Map([["panel", { mesh: closedMesh() }]]);
const inspectEntry = entry => () => ({ meshValidation: entry });
const exemptBodies = [
  ["reference", { role: "reference" }],
  ["hardware", { role: "hardware" }],
  ["hole", { hole: true }],
  ["imported-mesh", { role: "design", node: { t: "mesh" } }],
  ["imported-mesh", { node: { t: "mesh", mods: [] } }],
];

function assertFailure(result, pattern, bodyId = "panel") {
  assert.equal(result.valid, false);
  assert.equal(result.bodies[bodyId].valid, false);
  const error = applyMeshValidationError(result);
  assert.ok(error instanceof Error);
  assert.ok(error.message.includes(bodyId));
  assert.match(error.message, pattern);
  assert.match(error.message, /correct the model and preview again/);
}

test("a real closed single-component mesh passes with the compatible response shape", () => {
  const result = evaluateApplyMeshValidation(compiled(), geometry(), inspectGeometry);
  assert.deepEqual(Object.keys(result).sort(), ["bodies", "source", "valid"]);
  assert.equal(result.source, "tessellation of the applied native document, built during preview");
  assert.equal(result.valid, true);
  assert.equal(result.bodies.panel.valid, true);
  assert.equal(result.bodies.panel.disconnectedComponents, 1);
  assert.equal(applyMeshValidationError(result), null);
});

for (const [field, value, message] of [
  ["boundaryEdges", 3, /boundary edges: 3/],
  ["nonManifoldEdges", 2, /non-manifold edges: 2/],
  ["degenerateTriangles", 1, /degenerate triangles: 1/],
  ["inconsistentWindingEdges", 4, /inconsistent winding edges: 4/],
  ["triangleCount", 0, /empty mesh/],
  ["triangleCount", NaN, /empty mesh/],
]) {
  test(`${field}=${value} always fails, even if the inspector reports valid`, () => {
    const entry = { ...validEntry(), [field]: value };
    assertFailure(evaluateApplyMeshValidation(compiled(), geometry(), inspectEntry(entry)), message);
    assert.equal(entry.valid, true, "evaluation must not mutate the inspector result");
    const accepted = { ...entry, disconnectedComponents: 2 };
    assertFailure(evaluateApplyMeshValidation(compiled(), geometry(), inspectEntry(accepted), { checks: [componentsCheck()] }), message);
  });
}

test("a real open mesh fails with boundary details", () => {
  const geometries = geometry();
  geometries.get("panel").mesh.triangles.splice(0, 3);
  assertFailure(evaluateApplyMeshValidation(compiled(), geometries, inspectGeometry), /boundary edges/);
});

test("a real empty mesh fails", () => {
  assertFailure(evaluateApplyMeshValidation(compiled(), new Map([["panel", { mesh: { vertices: [], triangles: [] } }]]), inspectGeometry), /empty mesh/);
});

test("inspection errors become failed entries with the original error", () => {
  const result = evaluateApplyMeshValidation(compiled(), geometry(), () => { throw new Error("Invalid triangle index"); });
  assert.deepEqual(result.bodies.panel, { valid: false, error: "Invalid triangle index" });
  assertFailure(result, /Invalid triangle index/);
});

test("a missing inspection result fails closed", () => {
  assertFailure(evaluateApplyMeshValidation(compiled(), geometry(), () => ({})), /Mesh validation result is missing/);
});

for (const missing of [undefined, {}, { mesh: null }]) {
  test(`missing preview mesh (${JSON.stringify(missing)}) fails for an existing visible body`, () => {
    const geometries = missing === undefined ? new Map() : new Map([["panel", missing]]);
    const result = evaluateApplyMeshValidation(compiled(), geometries, () => assert.fail("must not inspect absent geometry"));
    assert.deepEqual(result.bodies.panel, { valid: false, error: "Preview geometry is missing for candidate body" });
    assertFailure(result, /Preview geometry is missing/);
  });
}

test("created and affected candidates are evaluated once each, including all failures", () => {
  const plan = { document: { bodies: [{ id: "panel" }, { id: "foot" }, { id: "untouched" }] },
    createdBodyIds: ["panel"], affectedBodyIds: ["panel", "foot"] };
  const geometries = new Map([["panel", { mesh: { body: "panel" } }], ["foot", { mesh: { body: "foot" } }]]);
  const calls = [];
  const result = evaluateApplyMeshValidation(plan, geometries, (mesh, options) => {
    calls.push(mesh.body);
    assert.deepEqual(options, {});
    return { meshValidation: { ...validEntry(), boundaryEdges: 3 } };
  });
  assert.deepEqual(calls, ["panel", "foot"]);
  assertFailure(result, /panel: boundary edges: 3; foot: boundary edges: 3/);
  assert.deepEqual(Object.keys(result.bodies), ["panel", "foot"]);
});

test("removed and hidden candidates are ignored even with stale broken geometry", () => {
  const plan = { document: { bodies: [{ id: "hidden", hidden: true }, { id: "panel", hidden: false }] },
    createdBodyIds: ["removed", "hidden"], affectedBodyIds: ["panel"] };
  const geometries = geometry();
  geometries.set("removed", { mesh: {} });
  geometries.set("hidden", { mesh: {} });
  const result = evaluateApplyMeshValidation(plan, geometries, inspectGeometry);
  assert.equal(result.valid, true);
  assert.deepEqual(Object.keys(result.bodies), ["panel"]);
});

test("a blank document and a document with only ignored candidates pass vacuously", () => {
  for (const plan of [
    { document: { bodies: [] }, createdBodyIds: [], affectedBodyIds: [] },
    { document: { bodies: [{ id: "hidden", hidden: true }] }, createdBodyIds: ["removed"], affectedBodyIds: ["hidden"] },
  ]) {
    const result = evaluateApplyMeshValidation(plan, new Map(), () => assert.fail("no candidate should be inspected"));
    assert.equal(result.valid, true);
    assert.deepEqual(result.bodies, {});
  }
});

for (const check of [undefined, componentsCheck({ pass: false }), componentsCheck({ pass: null }),
  componentsCheck({ bodyId: "other" }), componentsCheck({ expected: 3 }), componentsCheck({ kind: "dimension" })]) {
  test(`two components fail without an exact passing acceptance check: ${JSON.stringify(check)}`, () => {
    const entry = { ...validEntry(), valid: false, disconnectedComponents: 2 };
    assertFailure(evaluateApplyMeshValidation(compiled(), geometry(), inspectEntry(entry), check && { checks: [check] }), /disconnected components: 2/);
  });
}

test("an explicit matching components check permits a real two-shell mesh without changing inspection policy", () => {
  const mesh = closedMesh();
  mesh.vertices.push(...closedMesh().vertices.map((value, i) => value + (i % 3 === 0 ? 3 : 0)));
  mesh.triangles.push(...closedMesh().triangles.map(index => index + 4));
  const geometries = new Map([["panel", { mesh }]]);
  assert.equal(inspectGeometry(mesh, {}).meshValidation.valid, false);
  const result = evaluateApplyMeshValidation(compiled(), geometries, inspectGeometry, { checks: [componentsCheck()] });
  assert.equal(result.valid, true);
  assert.equal(result.bodies.panel.valid, true);
  assert.equal(result.bodies.panel.allowedComponents, 2);
});

test("zero components cannot be explicitly accepted", () => {
  assertFailure(evaluateApplyMeshValidation(compiled(), geometry(), inspectEntry({ ...validEntry(), disconnectedComponents: 0 }),
    { checks: [componentsCheck({ expected: 0 })] }), /disconnected components: 0/);
});

for (const field of ["degenerateTriangles", "boundaryEdges", "nonManifoldEdges", "inconsistentWindingEdges"]) {
  for (const value of ["absent", undefined, NaN, null, -1]) {
    test(`${field} fails closed when ${String(value)}`, () => {
      const entry = { ...validEntry(), [field]: value };
      if (value === "absent") delete entry[field];
      const result = evaluateApplyMeshValidation(compiled(), geometry(), inspectEntry(entry));
      assertFailure(result, /mesh validation failed/);
      assert.equal(evaluateBodyMeshValidation({ ...entry, disconnectedComponents: 2 }, "panel", { checks: [componentsCheck()] }).valid, false);
    });
  }
}

test("component-only failures explain the explicit components requirement", () => {
  const entry = { ...validEntry(), valid: false, disconnectedComponents: 2 };
  const error = applyMeshValidationError(evaluateApplyMeshValidation(compiled(), geometry(), inspectEntry(entry)));
  assert.match(error.message, /requirements\.bodies\[\]\.checks/);
  assert.match(error.message, /\{ kind: "components", expected: 2 \}/);
  for (const defect of [{ boundaryEdges: 1 }, { degenerateTriangles: undefined }, { triangleCount: 0 }, { error: "Inspection failed" }]) {
    const invalid = evaluateApplyMeshValidation(compiled(), geometry(), inspectEntry({ ...entry, ...defect }));
    assert.doesNotMatch(applyMeshValidationError(invalid).message, /requirements\.bodies/);
  }
});

// Exercise the actual bridge branches without loading its browser-only UI dependencies.
const bridge = readFileSync(new URL("../browser/editor-bridge.js", import.meta.url), "utf8");
function bridgeSection(startMarker, endMarker) {
  const start = bridge.indexOf(startMarker), end = bridge.indexOf(endMarker);
  assert.ok(start >= 0, `Missing bridge marker: ${startMarker}`);
  assert.ok(end >= 0, `Missing bridge marker: ${endMarker}`);
  assert.ok(end > start, "Bridge section markers must be in order");
  return bridge.slice(start, end);
}
const applySource = bridgeSection("  function applyModel(", "  async function exportModel(");
const inspectSource = bridgeSection('      case "inspect_geometry": {', '      case "record_section_note": {');

function bridgeHarness(inspector = inspectGeometry) {
  const doc = { id: "doc", name: "Original", bodies: [] };
  let updates = 0;
  const store = { doc, update(fn) { updates++; fn(this.doc); } };
  const preview = { compiled: compiled(), geometries: geometry(), baseDocumentId: doc.id, baseSnapshot: designRevision(doc),
    baseMetadata: { name: doc.name }, plan: { name: "Test", mode: "advanced" }, addedJoints: [] };
  const previews = new Map([["preview", preview]]), applied = new Map();
  const context = { store, previews, applied, designRevision, evaluateApplyMeshValidation, evaluateBodyMeshValidation, applyMeshValidationError, applyMeshValidationSkip,
    inspectGeometry: inspector, assertIdle() {}, clone: structuredClone, currentRevision: () => designRevision(store.doc),
    app: { setMode() {}, select() {} }, inspectionSource: p => preview.geometries.get(p.bodyId) };
  const apply = compileFunction(`${applySource}\nreturn applyModel(previewId);`, ["previewId"], { contextExtensions: [context] });
  const inspect = compileFunction(`return (async () => { switch ("inspect_geometry") { ${inspectSource} } })();`, ["p"], { contextExtensions: [context] });
  return { apply, inspect, preview, previews, applied, store, updates: () => updates };
}

for (const [skipped, fields] of exemptBodies) {
  test(`exempt ${skipped} body applies with raw defect metrics (${JSON.stringify(fields)})`, () => {
    const harness = bridgeHarness();
    Object.assign(harness.preview.compiled.document.bodies[0], fields);
    const mesh = harness.preview.geometries.get("panel").mesh;
    mesh.triangles.splice(0, 3);
    const raw = inspectGeometry(mesh, {}).meshValidation;
    assert.equal(raw.valid, false);
    assert.ok(raw.boundaryEdges > 0);
    const result = harness.apply("preview");
    assert.equal(result.meshValidation.valid, true);
    assert.deepEqual(result.meshValidation.bodies.panel, { ...raw, valid: true, skipped });
    assert.equal(harness.updates(), 1);
  });

  for (const failure of ["missing", "throws"]) {
    test(`exempt ${skipped} body applies with ${failure} geometry (${JSON.stringify(fields)})`, () => {
      const harness = bridgeHarness(() => { throw new Error("Inspection failed"); });
      Object.assign(harness.preview.compiled.document.bodies[0], fields);
      if (failure === "missing") harness.preview.geometries.clear();
      const result = harness.apply("preview");
      assert.deepEqual(result.meshValidation.bodies.panel, { valid: true, skipped,
        error: failure === "missing" ? "Preview geometry is missing for candidate body" : "Inspection failed" });
      assert.equal(harness.updates(), 1);
    });
  }
}

test("a modified imported design mesh remains strictly gated", async () => {
  const harness = bridgeHarness(() => ({ meshValidation: { ...validEntry(), boundaryEdges: 3 }, checks: [] }));
  Object.assign(harness.preview.compiled.document.bodies[0], { role: "design", node: { t: "mesh", mods: [{}] } });
  await harness.inspect({ previewId: "preview", bodyId: "panel" });
  assert.equal(harness.preview.failedMesh, true);
  assert.throws(() => harness.apply("preview"), /panel: boundary edges: 3/);
  assert.equal(harness.updates(), 0);
});

for (const [kind, fields] of [["non-candidate", {}], ["hidden", { hidden: true }], ["removed", {}], ...exemptBodies]) {
  test(`inspecting ${kind} does not poison preview.failedMesh (${JSON.stringify(fields)})`, async () => {
    const harness = bridgeHarness(() => ({ meshValidation: { ...validEntry(), valid: false, boundaryEdges: 3 }, checks: [] }));
    Object.assign(harness.preview.compiled.document.bodies[0], fields);
    if (kind === "non-candidate") harness.preview.compiled.createdBodyIds = [];
    if (kind === "removed") harness.preview.compiled.document.bodies = [];
    harness.preview.failedMesh = false;
    await harness.inspect({ previewId: "preview", bodyId: "panel" });
    assert.equal(harness.preview.failedMesh, false);
    assert.equal(harness.preview.meshChecks?.has("panel") ?? false, false);
  });
}

test("apply refuses invalid or missing geometry before any mutation and retains the preview for retry", () => {
  for (const missing of [false, true]) {
    const harness = bridgeHarness();
    if (missing) harness.preview.geometries.clear();
    else harness.preview.geometries.get("panel").mesh.triangles.splice(0, 3);
    const original = harness.store.doc, snapshot = structuredClone(original);
    assert.throws(() => harness.apply("preview"), missing ? /panel: Preview geometry is missing/ : /panel: boundary edges/);
    assert.equal(harness.updates(), 0);
    assert.equal(harness.store.doc, original);
    assert.deepEqual(harness.store.doc, snapshot);
    assert.equal(harness.previews.get("preview"), harness.preview);
    assert.equal(harness.applied.size, 0);
    harness.preview.geometries = geometry();
    const result = harness.apply("preview");
    assert.equal(result.applied, true);
    assert.equal(result.meshValidation.valid, true);
    assert.equal(harness.updates(), 1);
    assert.equal(harness.previews.has("preview"), false);
    assert.equal(harness.apply("preview"), result, "successful apply remains idempotent");
    assert.equal(harness.updates(), 1);
  }
});

for (const structural of [false, true]) {
  test(`inspection honors accepted components while preserving structural rejection (${structural})`, async () => {
    const entry = { ...validEntry(), valid: false, disconnectedComponents: 2, boundaryEdges: structural ? 3 : 0 };
    const harness = bridgeHarness(() => ({ meshValidation: entry, checks: [] }));
    harness.preview.acceptance = { passed: true, checks: [componentsCheck()] };
    const result = await harness.inspect({ previewId: "preview", bodyId: "panel" });
    assert.equal(result.meshValidation.valid, false, "raw inspection definition stays unchanged");
    assert.equal(harness.preview.meshChecks.get("panel"), !structural);
    assert.equal(harness.preview.failedMesh, structural);
    if (structural) assert.throws(() => harness.apply("preview"), /boundary edges: 3/);
    else assert.equal(harness.apply("preview").meshValidation.valid, true);
    assert.equal(harness.updates(), structural ? 0 : 1);
  });
}
