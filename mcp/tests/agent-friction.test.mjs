import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { resolve } from "node:path";
import { acceptanceFailure, createRevisionHistory, designRevision, previewTouchedBodies, resolveBodyIds, summarizePreview, validateSummary } from "../browser/agent-contracts.js";
import { evaluateRequirements } from "../browser/inspection/preview-requirements.js";
import { failureGuidance } from "../shared/failure-guidance.js";
import { extendMcpTools } from "../server/tool-contracts.mjs";
import { validateToolInput } from "../shared/schema.js";
import { createNativeParametricModel } from "../browser/native-parameters.js";

// Use the editor's actual dependency resolution, with its pinned font library.
const bundle = await build({ stdin: { contents: 'export { resolveNode } from "./src/store.js";', resolveDir: process.cwd() }, bundle: true, write: false, format: "esm", platform: "node",
  alias: { "opentype.js": resolve("third_party/opentype.js/dist/opentype.module.js") } });
const { resolveNode } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`);
const body = (id, name = id) => ({ id, name, m: [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1], node: { t: "prim", kind: "box", p: { w: 10, d: 10, h: 10 }, mods: [] } });
const document = () => ({ id: "doc", name: "Example", ver: 1, bodies: [body("aaaaaa-1", "Panel"), body("bbbbbb-1", "Foot")], sketches: [], assets: {}, joints: [], params: [] });

test("summary preview keeps checks and dimensions and omits images, selectors, trees and meshes", () => {
  const result = { previewId: "p", revision: "r", valid: false, errors: [{ category: "acceptance" }], validation: { geometricRequirements: "failed" }, acceptance: { passed: false }, changes: { changed: ["a"] }, meshValidation: { valid: true }, rebased: { from: "old", to: "r" },
    imageDataUrl: "large image", imageData: "large image", images: [{ data: "large" }], mesh: { vertices: [1] }, parameters: { width: 10 },
    holePatterns: [{ dropped: 2 }], jointChanges: { added: ["hinge"] }, warnings: ["Dropped holes"], diff: { changed: ["width"] }, futureDecision: { passed: false },
    bodies: [{ id: "a", name: "Panel", dimensions: { x: 10, y: 20, z: 30 }, localDimensions: { x: 10, y: 20, z: 30 }, geometrySelectors: { faces: [1] }, featureTree: { data: "large" }, editing: { features: [1] }, vertices: [1], mesh: { vertices: [1], triangles: [0], normals: new Float32Array([1]), status: "ready" } }] };
  const copy = structuredClone(result), summary = summarizePreview(result);
  assert.deepEqual(result, copy);
  for (const key of Object.keys(result).filter(key => !["images", "imageData", "imageDataUrl", "bodies", "mesh"].includes(key))) assert.deepEqual(summary[key], result[key]);
  assert.deepEqual(summary.mesh, {});
  assert.deepEqual(summary.bodies, [{ id: "a", name: "Panel", dimensions: { x: 10, y: 20, z: 30 }, localDimensions: { x: 10, y: 20, z: 30 }, editing: { features: [1] }, mesh: { status: "ready" } }]);
  assert.doesNotMatch(JSON.stringify(summary), /imageData|"images"|geometrySelectors|featureTree|vertices|triangles|normals/);
  for (const value of [undefined, true, false]) assert.doesNotThrow(() => validateSummary(value));
  for (const value of ["true", 1, null, {}]) assert.throws(() => validateSummary(value), /boolean/);
});

test("every preview schema validates the optional summary boolean", () => {
  const tools = extendMcpTools([
    { name: "jumpstart_preview_model", inputSchema: { properties: {} } },
    { name: "jumpstart_get_document", inputSchema: { properties: {} } },
  ], { properties: { operations: { items: { oneOf: [] } } } });
  for (const tool of tools.filter(tool => tool.name.startsWith("jumpstart_preview_"))) {
    const schema = tool.inputSchema.properties.summary;
    assert.equal(schema.type, "boolean", tool.name);
    assert.match(schema.description, /dimensions/);
    assert.doesNotThrow(() => validateToolInput(true, schema));
    assert.throws(() => validateToolInput("true", schema), /boolean/);
    assert.ok(!tool.inputSchema.required?.includes("summary"));
  }
});

test("acceptance refusals name failed and unmeasured checks with measurements and cap the list", () => {
  const acceptance = evaluateRequirements({ bodyCount: 3, preserveBodyIds: ["aaaaaa-1"] }, { document: document(), geometries: new Map(), beforeSignatures: new Map([["aaaaaa-1", "old"]]), afterSignatures: new Map([["aaaaaa-1", "new"]]) });
  const text = acceptanceFailure(acceptance);
  assert.match(text, /bodyCount: measured 2; required 3/);
  assert.match(text, /preserve:aaaaaa-1 \(aaaaaa-1\)/);
  assert.equal(failureGuidance(new Error(text)).category, "acceptance");
  const checks = Array.from({ length: 8 }, (_, i) => ({ id: `width-${i}`, kind: "dimension", bodyId: "panel", measured: i, expected: 10, pass: i === 0 ? true : i === 1 ? null : false }));
  const capped = acceptanceFailure({ checks });
  assert.match(capped, /width-1 \(panel\): measured 1; required 10/);
  assert.match(capped, /and 2 more/);
  assert.doesNotMatch(capped, /width-0|width-6|width-7/);
  assert.match(acceptanceFailure({ checks: [{ pairId: "gap", id: "minimumClearance", measured: 1, expected: 2, pass: false }], pairs: [{ id: "gap", a: "panel", b: "foot" }] }), /panel, foot/);
});

test("bodyIds accept full ids, six-character prefixes and exact names and explain bad entries", () => {
  const bodies = document().bodies;
  assert.deepEqual(resolveBodyIds(["aaaaaa-1", "Foot"], bodies), ["aaaaaa-1", "bbbbbb-1"]);
  assert.deepEqual(resolveBodyIds(["aaaaaa"], bodies), ["aaaaaa-1"]);
  assert.throws(() => resolveBodyIds(["aaaaa"], bodies), /"aaaaa" is unknown/);
  assert.throws(() => resolveBodyIds(["panel"], bodies), /"panel" is unknown/);
  assert.throws(() => resolveBodyIds(["missing"], bodies), /"missing" is unknown/);
  assert.throws(() => resolveBodyIds(["aaaaaa-1", "Panel"], bodies), /"Panel" is duplicate/);
  bodies.push(body("aaaaaa-2", "Panel"));
  for (const entry of ["aaaaaa", "Panel"]) assert.throws(() => resolveBodyIds([entry], bodies), new RegExp(`"${entry}" is ambiguous with 2 matches`));
  assert.deepEqual(resolveBodyIds(["aaaaaa-1"], bodies), ["aaaaaa-1"]);
  for (const value of [null, [], [1], [""], ["x".repeat(121)]]) assert.throws(() => resolveBodyIds(value, bodies));
});

test("design revision ignores only save metadata and document name, retaining every design field", () => {
  const doc = document(), revision = designRevision(doc);
  doc.ver++; doc.name = "Renamed"; doc._updated = 123;
  assert.equal(designRevision(doc), revision);
  for (const mutate of [d => d.bodies[0].node.p.w++, d => d.bodies[0].name = "Export label", d => d.bodies[0].role = "hardware", d => d.sketches.push({ id: "s" }), d => d.assets.step = { data: "bytes" }, d => d.joints.push({ body: "aaaaaa-1" }), d => d.params.push({ name: "w", value: 10 })]) {
    const changed = structuredClone(doc); mutate(changed);
    assert.notEqual(designRevision(changed), revision);
  }
  const history = createRevisionHistory(resolveNode);
  const before = history.remember(doc); doc.ver++;
  assert.doesNotThrow(() => history.check(before, doc));
  doc.bodies[0].role = "hardware";
  assert.throws(() => history.check(before, doc), /aaaaaa-1 \(changed\)/);
  doc.bodies[0].node.p.w++;
  assert.throws(() => history.check(before, doc), /document changed/);
});

test("preview rebases an untouched target, refuses a changed target and never relaxes apply checks", () => {
  const doc = document(), history = createRevisionHistory(resolveNode), from = history.remember(doc);
  doc.bodies[1].node.p.w++;
  const preview = { action: "preview_model", params: { plan: { operations: [{ type: "transform", target: "aaaaaa-1" }] } } };
  assert.deepEqual(history.check(from, doc, preview), { from, to: designRevision(doc), changedBodyIds: ["bbbbbb-1"] });
  assert.throws(() => history.check(from, doc), /bbbbbb-1 \(changed\)/);
  assert.throws(() => history.check("unknown", doc, preview), /Current revision:/);
  doc.bodies[0].m[12]++;
  assert.throws(() => history.check(from, doc, preview), /aaaaaa-1 \(changed\)/);
  const removed = document(), removedHistory = createRevisionHistory(resolveNode), old = removedHistory.remember(removed);
  removed.bodies.shift();
  assert.throws(() => removedHistory.check(old, removed, preview), /aaaaaa-1 \(removed\)/);
});

test("rebase accounts for replaced, referenced, definition, parameter and selected bodies", () => {
  const doc = document();
  doc.bodies.push({ ...body("iiiiii-1"), node: { t: "instance", definitionBodyId: "bbbbbb-1" } });
  doc.mcpModels = [{ id: "model", bodyIds: ["bbbbbb-1"], template: { operations: [{ target: "aaaaaa-1" }] } }];
  const history = createRevisionHistory(resolveNode), from = history.remember(doc);
  doc.bodies[1].node.p.w++;
  for (const params of [{ replaceBodyIds: ["bbbbbb-1"] }, { plan: { operations: [{ source: "bbbbbb-1" }] } }, { plan: { operations: [{ definitionBodyId: "bbbbbb-1" }] } }, { plan: { operations: [{ target: "iiiiii-1" }] } }, { edit: { bodyId: "bbbbbb-1" } }, { bodyId: "bbbbbb-1" }, { requirements: { pairs: [{ a: "aaaaaa-1", b: "bbbbbb-1" }] } }]) {
    assert.throws(() => history.check(from, doc, { action: "preview_model", params }), /document changed/);
  }
  assert.throws(() => history.check(from, doc, { action: "preview_parameters", params: { modelId: "model" } }), /document changed/);
  assert.throws(() => history.check(from, doc, { action: "preview_model", params: { viewportSelectionId: "selection" }, selected: { bodyId: "bbbbbb-1" } }), /document changed/);
  assert.deepEqual(new Set(previewTouchedBodies("preview_model", { plan: { operations: [{ target: "iiiiii-1" }] } }, doc)), new Set(["iiiiii-1", "bbbbbb-1"]));
});

test("rebase checks pocket references and every current or removed drawer-layout member", () => {
  const doc = document();
  for (const body of doc.bodies) body.mcpDrawerLayout = { layoutId: "drawer" };
  const history = createRevisionHistory(resolveNode), from = history.remember(doc);
  const pocket = { action: "preview_model", params: { plan: { operations: [{ type: "gridfinity", kind: "insert", pockets: [{ referenceBodyId: "bbbbbb-1" }] }] } } };
  assert.deepEqual(previewTouchedBodies(pocket.action, pocket.params, doc), ["bbbbbb-1"]);
  const layout = { action: "preview_model", params: { plan: { operations: [{ type: "drawerLayout", layoutId: "drawer", replaceExisting: true }] } } };
  assert.deepEqual(new Set(previewTouchedBodies(layout.action, layout.params, doc)), new Set(["aaaaaa-1", "bbbbbb-1"]));
  const byId = { type: "drawerLayout", id: "drawer", replaceExisting: true };
  assert.deepEqual(new Set(previewTouchedBodies("preview_model", { plan: { operations: [byId] } }, doc)), new Set(["aaaaaa-1", "bbbbbb-1"]), "layoutId defaults to the operation id");
  doc.bodies[1].node.p.w++;
  for (const preview of [pocket, layout]) assert.throws(() => history.check(from, doc, preview), /bbbbbb-1 \(changed\)/);
  doc.bodies.pop();
  for (const preview of [pocket, layout]) assert.throws(() => history.check(from, doc, preview), /bbbbbb-1 \(removed\)/);
});

test("rebase refuses every non-body document change and all document-wide preview types", () => {
  const preview = { action: "preview_model", params: { plan: { operations: [{ target: "aaaaaa-1" }] } } };
  for (const [field, value] of Object.entries({ sketches: [{ id: "sketch" }], joints: [{ id: "joint" }], assets: { step: { data: "new" } }, params: [{ name: "width", value: 10 }],
    mcpModels: [{ id: "model" }], builderRecipes: [{ id: "rack", recipe: { counts: { pi: 1 } } }], mode: "advanced", seq: 1, futureDesignField: true,
  })) {
    const doc = document(), history = createRevisionHistory(resolveNode), from = history.remember(doc);
    doc[field] = value;
    assert.throws(() => history.check(from, doc, preview), /The document changed; read it again before continuing/, field);
  }
  const doc = document(), history = createRevisionHistory(resolveNode), from = history.remember(doc);
  doc.bodies[1].node.p.w++;
  for (const action of ["preview_new_document", "preview_native_parameters", "preview_parameters", "preview_minirack_part"]) {
    assert.throws(() => history.check(from, doc, { ...preview, action }), /The document changed; read it again before continuing/, action);
  }
  assert.equal(history.check(from, doc, preview).to, designRevision(doc));
});

test("a touched body's role, hole flag, name and other full-state changes prevent combine rebase", () => {
  for (const [field, value] of Object.entries({ role: "reference", hole: true, name: "Renamed", hidden: true, locked: true, color: "#123456", futureBodyField: 1 })) {
    const doc = document(); doc.bodies[0].role = "design";
    const history = createRevisionHistory(resolveNode), from = history.remember(doc);
    doc.bodies[0][field] = value;
    const preview = { action: "preview_model", params: { plan: { operations: [{ type: "combine", target: "aaaaaa-1", tool: "bbbbbb-1" }] } } };
    assert.throws(() => history.check(from, doc, preview), /aaaaaa-1 \(changed\)/, field);
  }
});

test("body revision history includes referenced assets and sketches and bounds stale diagnostics", () => {
  const native = createNativeParametricModel({ ...document(), bodies: [], planes: [], seq: 0 }, {
    parameters: [{ name: "width", expression: "10" }, { name: "height", expression: "10" }],
    rectangle: { id: "profile", widthExpression: "width", heightExpression: "height" }, extrude: { id: "part", distanceExpression: "5" },
  }).document;
  const sketches = createRevisionHistory(resolveNode), baseline = sketches.remember(native);
  native.sketches[0].pts[1].x++;
  assert.throws(() => sketches.check(baseline, native, { action: "preview_resize_body", params: { bodyId: native.bodies[0].id } }), /changed/);
  const doc = document();
  doc.bodies[0].node = { t: "step", asset: "step" }; doc.assets.step = { data: "first" };
  const history = createRevisionHistory(resolveNode, 2), old = history.remember(doc);
  doc.assets.step.data = "second";
  assert.throws(() => history.check(old, doc, { action: "preview_resize_body", params: { bodyId: "aaaaaa-1" } }), /aaaaaa-1 \(changed\)/);
  const next = history.remember(doc);
  doc.bodies[1].node.p.w++;
  history.remember(doc);
  assert.throws(() => history.check(old, doc, { action: "preview_model", params: {} }), error => !error.message.includes("Bodies:"));
  doc.bodies.shift();
  for (let i = 0; i < 7; i++) doc.bodies.push(body(`new-${i}`));
  assert.throws(() => history.check(next, doc), error => /Current revision:/.test(error.message) && /removed/.test(error.message) && /added/.test(error.message) && /and 4 more/.test(error.message));
});

test("bridge previews rebase, summarize and report named failures while apply preserves metadata and refuses design changes", async () => {
  let request;
  const ui = {
    "ai-status.js": 'export const STATUS_HOLD_MS=0; export const initAgentStatus=()=>()=>{}; export const initAiSetupPanel=()=>({open(){}});',
    "model-notes.jsx": 'export const initNotesWorkspace=()=>()=>{};',
    "viewport-selection.jsx": 'export const mountViewportSelection=()=>{}; export const partReference=()=>"";',
    "template-panel.jsx": 'export const initTemplatePanel=options=>{globalThis.captureBridgeRequest(options.request); return {};};',
    "parameter-card.jsx": 'export const initParameterCard=()=>({select(){}});',
  };
  const built = await build({ stdin: { contents: 'export { initMcp } from "./mcp/browser/editor-bridge.js"; export { store } from "./src/store.js"; export { createViewportSelection } from "./mcp/browser/viewport-selection.js";', resolveDir: process.cwd() }, bundle: true, write: false, format: "esm", platform: "node",
    alias: { "opentype.js": resolve("third_party/opentype.js/dist/opentype.module.js"), three: resolve("third_party/three/build/three.module.js") },
    plugins: [{ name: "headless-ui", setup(builder) {
      builder.onLoad({ filter: /mcp\/browser\/ui\// }, args => {
        const source = ui[args.path.split("/").at(-1)];
        return source === undefined ? undefined : { contents: source, loader: "js" };
      });
    } }],
  });
  const { initMcp, store, createViewportSelection } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
  const saved = new Map(["location", "document", "captureBridgeRequest"].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  try {
    globalThis.location = { protocol: "https:", hostname: "example.test", href: "https://example.test/" };
    globalThis.document = { createElement: () => ({}), getElementById: () => ({ append() {} }) };
    globalThis.captureBridgeRequest = value => { request = value; };
    store.load({ ...document(), mode: "advanced", seq: 2, planes: [] });
    const mesh = { vertices: [0,0,0, 2,0,0, 2,2,0, 0,2,0, 0,0,2, 2,0,2, 2,2,2, 0,2,2], triangles: [0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7], volume: 8 };
    const app = { mode: "advanced", sel: [], sketcher: { active: false }, uiListeners: new Set(), setMode(mode) { this.mode = mode; }, select(ids) { this.sel = ids; },
      vp: { view: { target: { toArray: () => [0,0,0] } } },
      scene: { errors: new Map(), views: new Map(store.doc.bodies.map(body => [body.id, { data: mesh, group: { visible: true, matrix: { elements: body.m } } }])),
        bodyWorldBox: () => ({ min: { x: 0, y: 0, z: 0 }, max: { x: 2, y: 2, z: 2 } }),
        allBox: () => ({ min: { x: 0 }, max: { x: 2 }, isEmpty: () => false }),
      },
    };
    assert.equal(initMcp(app).enabled, false);
    store.doc.bodies.push({ ...body("aaaaaa-cut", "Panel"), cutPreview: true }, { ...body("cccccc-cut", "Only cut"), cutPreview: true });
    for (const entry of ["Panel", "aaaaaa"]) {
      const selected = await request("get_document", { bodyIds: [entry] });
      assert.deepEqual(selected.selection.bodyIds, ["aaaaaa-1"]);
      assert.deepEqual(selected.bodies.map(body => body.id), ["aaaaaa-1"]);
    }
    for (const entry of ["Only cut", "cccccc", "cccccc-cut"]) await assert.rejects(request("get_document", { bodyIds: [entry] }), /is unknown/);
    store.doc.bodies = store.doc.bodies.filter(body => !body.cutPreview);
    const compact = await request("get_document", { compact: true, includeGeometry: true });
    assert.deepEqual(Object.keys(compact.bodies[0]).sort(), ["dimensions", "feature", "id", "name", "role"]);
    assert.equal(compact.sketches, undefined);
    assert.equal(compact.revision, (await request("get_document", {})).revision);
    const read = await request("get_document", { bodyIds: ["Panel"], includeGeometry: true });
    assert.deepEqual(read.selection.bodyIds, ["aaaaaa-1"]);
    const old = read.revision;
    store.doc.bodies[1].node.p.w++;
    const params = { expectedRevision: old, includeImage: false, plan: { operations: [{ id: "move", type: "transform", target: "aaaaaa-1", position: [1, 0, 0] }] } };
    assert.deepEqual((await request("get_document", { compact: true })).editingState, { ready: true });
    app.command = {};
    assert.match((await request("get_document", {})).editingState.blocker, /Finish or cancel the open Sketch or CAD command/);
    await assert.rejects(request("preview_model", { ...params, expectedRevision: "unknown" }), /Finish or cancel the open Sketch or CAD command/);
    app.command = null;
    const framing = { detail: { min: [0, 0, 0], max: [1, 1, 1] }, section: { axis: "X", offset: 1 } };
    assert.equal((await request("preview_model", { ...params, ...framing, summary: true })).valid, true);
    await assert.rejects(request("preview_model", { ...params, ...framing, includeImage: true }), /four-image budget/);
    const preview = await request("preview_model", { ...params, summary: true });
    assert.equal(preview.valid, true);
    assert.deepEqual(preview.rebased, { from: old, to: designRevision(store.doc), changedBodyIds: ["bbbbbb-1"] });
    assert.deepEqual(preview.bodies[0].dimensions, { x: 2, y: 2, z: 2 });
    assert.equal(preview.meshValidation.valid, true);
    assert.equal(preview.bodies[0].featureTree, undefined);
    store.doc.ver++; store.doc.name = "Human rename";
    const applied = await request("apply_model", { previewId: preview.previewId });
    assert.equal(applied.applied, true);
    assert.equal(store.doc.ver, 2);
    assert.equal(store.doc.name, "Human rename");
    assert.equal(store.doc.bodies[1].node.p.w, 11);
    const current = (await request("get_document", {})).revision;
    const full = await request("preview_model", { ...params, expectedRevision: current });
    assert.ok(full.bodies[0].featureTree);
    assert.ok(full.bodies[0].geometrySelectors);
    store.doc.bodies[1].node.p.w++;
    await assert.rejects(request("apply_model", { previewId: full.previewId }), /document changed after preview/);
    store.doc.bodies[0].node.p.w++;
    await assert.rejects(request("preview_model", { ...params, expectedRevision: current }), /aaaaaa-1 \(changed\)/);
    const failed = await request("preview_model", { ...params, expectedRevision: designRevision(store.doc), summary: true, requirements: { bodyCount: 3 } });
    assert.equal(failed.valid, false);
    assert.match(failed.errors[0].error, /bodyCount: measured 2; required 3/);
    assert.equal(failed.errors[0].category, "acceptance");
    await assert.rejects(request("apply_model", { previewId: failed.previewId }), /bodyCount: measured 2; required 3/);
    await assert.rejects(request("preview_model", { ...params, summary: "true" }), /summary must be a boolean/);
    for (const target of ["aaaaaa", "Panel"]) await assert.rejects(request("preview_model", { ...params, expectedRevision: designRevision(store.doc), plan: { operations: [{ id: "move", type: "transform", target, position: [1, 0, 0] }] } }), /unknown body|unavailable|earlier|reference/i);
    await assert.rejects(request("preview_model", { plan: { primitives: [{ id: "new", kind: "box" }] }, replaceBodyIds: ["aaaaaa"] }), /Every replaceBodyId must exist/);

    const history = createRevisionHistory(resolveNode), selectedRevision = history.remember(store.doc);
    app.vp.world = { add() {} };
    const signature = body => JSON.stringify(body.node);
    const selection = createViewportSelection(app, { revision: () => history.remember(store.doc), geometryFingerprint: signature,
      canRebase: selected => {
        try { history.check(selected.revision, store.doc, { action: "preview_model", params: { bodyId: selected.bodyId } }); return true; }
        catch { return false; }
      },
    });
    selection.getState().selection = { documentId: store.doc.id, bodyId: "aaaaaa-1", revision: selectedRevision, geometryFingerprint: signature(store.doc.bodies[0]) };
    store.doc.bodies[1].node.p.w++;
    assert.equal(selection.read().revision, designRevision(store.doc));
    store.doc.bodies[0].node.p.w++;
    assert.equal(selection.read(), null);
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
    }
  }
});
