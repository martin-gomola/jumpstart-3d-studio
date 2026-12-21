import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { resolve } from "node:path";
import { resolveDesignContract, validateDesignContract, MAX_CONTRACT_BYTES } from "../shared/design-contract.js";
import { requirementsSchema } from "../shared/requirements.js";
import { validateRequirements, evaluateRequirements } from "../browser/inspection/preview-requirements.js";
import { createRevisionHistory, designRevision, previewTouchedBodies } from "../browser/agent-contracts.js";

const width = (id, expected = 2) => ({ id, kind: "dimension", axis: "X", expected, tolerance: 0.01 });
const stored = () => ({ version: 1, revision: 3, bodyCount: 2,
  bodies: [{ target: "aaaaaa-1", checks: [width("w"), { id: "parts", kind: "components", expected: 1 }] }, { target: "bbbbbb-1", checks: [width("w")] }],
  pairs: [{ id: "gap", a: "aaaaaa-1", b: "bbbbbb-1", minimumClearance: 1 }] });

test("requirementsSchema stays at least 150 bytes below the pre-contract baseline", () => {
  // Baseline before the contract property: 8092 bytes. tools/list must stay below 94,000.
  const size = Buffer.byteLength(JSON.stringify(requirementsSchema), "utf8");
  assert.ok(size <= 7940, `requirementsSchema is ${size} bytes`);
  assert.ok(requirementsSchema.properties.contract);
  assert.throws(() => validateRequirements({ contract: {} }), /property count/);
  assert.throws(() => validateRequirements({ contract: { mode: "merge", extra: 1 } }), /unknown property extra/);
});

test("merge inherits omitted checks, adds without reason and requires reason to change settled entries", () => {
  const omitted = resolveDesignContract({ stored: stored() });
  assert.equal(omitted.nextContract, undefined);
  assert.deepEqual(omitted.effectiveRequirements, { bodyCount: 2, bodies: stored().bodies, pairs: stored().pairs });
  assert.deepEqual(omitted.report, { mode: "merge", previousRevision: 3, nextRevision: 3, changed: false, inheritedCount: 5, added: [], updated: [], waived: [] });

  const narrowed = resolveDesignContract({ stored: stored(), requirements: { bodies: [{ target: "aaaaaa-1", checks: [width("w")] }], preserveBodyIds: ["bbbbbb-1"] } });
  assert.equal(narrowed.effectiveRequirements.bodies[0].checks.length, 2, "narrowed retry keeps the settled components check");
  assert.deepEqual(narrowed.effectiveRequirements.preserveBodyIds, ["bbbbbb-1"]);
  assert.equal(narrowed.nextContract, undefined);
  assert.equal(narrowed.report.inheritedCount, 5);

  const added = resolveDesignContract({ stored: stored(), requirements: { bodies: [{ target: "aaaaaa-1", checks: [width("depth", 3)] }] } });
  assert.deepEqual(added.report.added, ["body:aaaaaa-1:depth"]);
  assert.equal(added.nextContract.revision, 4);
  assert.equal(added.nextContract.bodies[0].checks.length, 3);

  for (const requirements of [{ bodyCount: 3 }, { bodies: [{ target: "aaaaaa-1", checks: [width("w", 5)] }] }, { pairs: [{ id: "gap", a: "aaaaaa-1", b: "bbbbbb-1", minimumClearance: 2 }] }])
    assert.throws(() => resolveDesignContract({ stored: stored(), requirements }), /requires requirements\.contract\.reason: (bodyCount|body:aaaaaa-1:w|pair:gap)/);
  const updated = resolveDesignContract({ stored: stored(), requirements: { bodyCount: 3, contract: { reason: "  added a foot  " } } });
  assert.equal(updated.nextContract.bodyCount, 3);
  assert.equal(updated.nextContract.revision, 4);
  assert.deepEqual(updated.report.updated, ["bodyCount"]);
  assert.equal(updated.report.reason, "added a foot");
  assert.throws(() => resolveDesignContract({ stored: stored(), requirements: { bodyCount: 3, contract: { reason: "   " } } }), /reason must not be blank/);
  assert.throws(() => validateRequirements({ bodyCount: 3, contract: { reason: "   " } }), /reason must not be blank/);
});

test("waivers match exact stored keys, require reason and are reported", () => {
  const reason = "redesign";
  const one = resolveDesignContract({ stored: stored(), requirements: { contract: { waive: ["body:aaaaaa-1:parts"], reason } } });
  assert.deepEqual(one.nextContract.bodies[0].checks.map(check => check.id), ["w"]);
  assert.deepEqual(one.report.waived, ["body:aaaaaa-1:parts"]);
  assert.equal(one.report.reason, reason);
  const whole = resolveDesignContract({ stored: stored(), requirements: { contract: { waive: ["body:bbbbbb-1", "bodyCount", "pair:gap"], reason } } });
  assert.deepEqual(whole.nextContract, { version: 1, revision: 4, bodies: [stored().bodies[0]] });
  const all = resolveDesignContract({ stored: { version: 1, revision: 1, bodyCount: 2 }, requirements: { contract: { waive: ["bodyCount"], reason } } });
  assert.equal(all.nextContract, null);
  assert.equal(all.report.nextRevision, null);
  assert.throws(() => resolveDesignContract({ stored: stored(), requirements: { contract: { waive: ["bodyCount"] } } }), /requires requirements\.contract\.reason/);
  for (const key of ["body:missing", "body:aaaaaa-1:missing", "pair:missing", "widget:x"])
    assert.throws(() => resolveDesignContract({ stored: stored(), requirements: { contract: { waive: [key], reason } } }), /does not match|malformed/);
  assert.throws(() => resolveDesignContract({ stored: stored(), requirements: { contract: { waive: ["bodyCount", "bodyCount"], reason } } }), /duplicates/);
  assert.throws(() => validateRequirements({ contract: { waive: ["bodyCount", "bodyCount"], reason } }), /duplicates/);
  assert.throws(() => resolveDesignContract({ stored: stored(), requirements: { bodyCount: 2, contract: { waive: ["bodyCount"], reason } } }), /conflicts/);
  assert.throws(() => resolveDesignContract({ stored: stored(), requirements: { bodies: [{ target: "aaaaaa-1", checks: [width("w")] }], contract: { waive: ["body:aaaaaa-1:w"], reason } } }), /conflicts/);
  // Ids containing ':' resolve against stored entries, whole body first.
  const colon = { version: 1, revision: 1, bodies: [{ target: "a:b", checks: [width("c")] }, { target: "a", checks: [width("b"), width("d")] }] };
  assert.deepEqual(resolveDesignContract({ stored: colon, requirements: { contract: { waive: ["body:a:b"], reason } } }).nextContract.bodies.map(body => body.target), ["a"]);
  assert.deepEqual(resolveDesignContract({ stored: colon, requirements: { contract: { waive: ["body:a:d"], reason } } }).nextContract.bodies.map(body => [body.target, body.checks.length]), [["a:b", 1], ["a", 1]]);
  assert.deepEqual(resolveDesignContract({ stored: colon, requirements: { contract: { waive: ["body:a:b:c"], reason } } }).nextContract.bodies.map(body => body.target), ["a"]);
});

test("colliding colon ids stay distinct entries and an ambiguous single-check waiver fails closed", () => {
  const reason = "redesign";
  const collide = { version: 1, revision: 1, bodies: [{ target: "a:b", checks: [width("c")] }, { target: "a", checks: [width("b:c")] }] };
  assert.throws(() => resolveDesignContract({ stored: collide, requirements: { contract: { waive: ["body:a:b:c"], reason } } }), /ambiguous across 2 stored checks/);
  assert.equal(collide.bodies.every(body => body.checks.length === 1), true, "the stored contract is untouched");
  assert.equal(resolveDesignContract({ stored: collide }).report.inheritedCount, 2);
  const updated = resolveDesignContract({ stored: collide, requirements: { bodies: [{ target: "a", checks: [width("b:c", 3)] }], contract: { reason } } });
  assert.deepEqual(updated.report.updated, ["body:a:b:c"]);
  assert.equal(updated.report.inheritedCount, 1, "the other body:a:b:c entry is still inherited");
  assert.deepEqual(updated.nextContract.bodies.map(body => [body.target, body.checks[0].expected]), [["a:b", 2], ["a", 3]]);
  const replaced = resolveDesignContract({ stored: collide, requirements: { bodyCount: 1, contract: { mode: "replace", reason } } });
  assert.deepEqual(replaced.report.dropped, ["body:a:b:c", "body:a:b:c"]);
  assert.deepEqual(resolveDesignContract({ stored: collide, requirements: { contract: { mode: "clear", reason } } }).report.dropped, ["body:a:b:c", "body:a:b:c"]);
  // Whole-body precedence still applies to the colliding prefix.
  assert.deepEqual(resolveDesignContract({ stored: collide, requirements: { contract: { waive: ["body:a:b"], reason } } }).nextContract.bodies.map(body => body.target), ["a"]);
});

test("replace and clear require reason, reject invalid combinations and report dropped keys", () => {
  assert.throws(() => resolveDesignContract({ stored: stored(), requirements: { bodyCount: 1, contract: { mode: "replace" } } }), /requires a reason/);
  assert.throws(() => resolveDesignContract({ stored: stored(), requirements: { contract: { mode: "clear" } } }), /requires a reason/);
  assert.throws(() => validateRequirements({ bodyCount: 1, contract: { mode: "clear", reason: "x" } }), /clear cannot be combined/);
  assert.throws(() => resolveDesignContract({ stored: stored(), requirements: { bodyCount: 1, contract: { mode: "clear", reason: "x" } } }), /clear cannot be combined/);
  assert.throws(() => validateRequirements({ contract: { mode: "replace", waive: ["bodyCount"], reason: "x" } }), /waive cannot be combined/);
  assert.throws(() => resolveDesignContract({ stored: stored(), requirements: { contract: { mode: "clear", waive: ["bodyCount"], reason: "x" } } }), /waive cannot be combined/);
  const replaced = resolveDesignContract({ stored: stored(), requirements: { bodyCount: 1, bodies: [{ target: "aaaaaa-1", checks: [width("w")] }], contract: { mode: "replace", reason: "single part" } } });
  assert.deepEqual(replaced.nextContract, { version: 1, revision: 4, bodyCount: 1, bodies: [{ target: "aaaaaa-1", checks: [width("w")] }] });
  assert.deepEqual(replaced.report.updated, ["bodyCount"]);
  assert.deepEqual(replaced.report.dropped, ["body:aaaaaa-1:parts", "body:bbbbbb-1:w", "pair:gap"]);
  assert.equal(replaced.report.inheritedCount, 0);
  const cleared = resolveDesignContract({ stored: stored(), requirements: { preserveBodyIds: ["aaaaaa-1"], contract: { mode: "clear", reason: "start over" } } });
  assert.equal(cleared.nextContract, null);
  assert.deepEqual(cleared.effectiveRequirements, { preserveBodyIds: ["aaaaaa-1"] });
  assert.deepEqual(cleared.report, { mode: "clear", previousRevision: 3, nextRevision: null, changed: true, inheritedCount: 0, added: [], updated: [], waived: [], dropped: ["bodyCount", "body:aaaaaa-1:w", "body:aaaaaa-1:parts", "body:bbbbbb-1:w", "pair:gap"], reason: "start over" });
  assert.equal(resolveDesignContract({ requirements: { contract: { mode: "clear", reason: "noop" } } }).nextContract, undefined);
});

test("featureBodyIds canonicalize persisted targets and pair operands", () => {
  const state = resolveDesignContract({ requirements: { bodyCount: 2, bodies: [{ target: "plate", checks: [width("w")] }, { target: "missing", checks: [width("w")] }], pairs: [{ id: "gap", a: "plate", b: "lid", maximumOverlapVolume: 0 }] }, featureBodyIds: { plate: "pppppp-1", lid: "llllll-1" } });
  assert.deepEqual(state.nextContract.bodies.map(body => body.target), ["pppppp-1", "missing"]);
  assert.deepEqual([state.nextContract.pairs[0].a, state.nextContract.pairs[0].b], ["pppppp-1", "llllll-1"]);
  assert.equal(state.nextContract.revision, 1);
  assert.deepEqual(state.report.added, ["bodyCount", "body:pppppp-1:w", "body:missing:w", "pair:gap"]);
  assert.throws(() => resolveDesignContract({ requirements: { bodies: [{ target: "plate", checks: [width("w")] }, { target: "pppppp-1", checks: [width("w")] }] }, featureBodyIds: { plate: "pppppp-1" } }), /same body/);
  assert.throws(() => resolveDesignContract({ requirements: { pairs: [{ id: "gap", a: "plate", b: "pppppp-1", minimumClearance: 0 }] }, featureBodyIds: { plate: "pppppp-1" } }), /same body/);
  assert.equal(resolveDesignContract({ requirements: { preserveBodyIds: ["x"] } }).report, null);
});

test("bounds and corrupted stored contracts are rejected", () => {
  for (const bad of [null, [], { version: 2, revision: 1, bodyCount: 1 }, { version: 1, revision: 0, bodyCount: 1 }, { version: 1, revision: 1.5, bodyCount: 1 }, { version: 1, revision: 1 }, { version: 1, revision: 1, bodyCount: 1, intent: {} }, { version: 1, revision: 1, bodies: [{ target: "a", checks: [width("w"), width("w")] }] }, { version: 1, revision: 1, pairs: [{ id: "p", a: "x", b: "x", minimumClearance: 0 }] }])
    assert.throws(() => validateDesignContract(bad));
  assert.throws(() => resolveDesignContract({ stored: { version: 1, revision: 1, bogus: true } }), /unknown property bogus/);
  const full = id => ({ target: id, checks: Array.from({ length: 8 }, (_, i) => width(`c${i}`)) });
  const eight = { version: 1, revision: 1, bodies: Array.from({ length: 8 }, (_, i) => full(`b${i}`)) };
  validateDesignContract(eight);
  assert.throws(() => resolveDesignContract({ stored: eight, requirements: { bodies: [{ target: "extra", checks: [width("w")] }] } }), /64-check limit/);
  const long = "x".repeat(120);
  const huge = { version: 1, revision: 1, bodies: Array.from({ length: 8 }, (_, b) => ({ target: `${b}${long}`.slice(0, 120), checks: Array.from({ length: 8 }, (_, i) => ({ id: `${i}${long}`.slice(0, 120), kind: "socketArray", side: "min", centers: Array.from({ length: 24 }, () => [1.123456789, 2.123456789]), widthX: 1, widthY: 1, depth: 1 })) })) };
  assert.ok(Buffer.byteLength(JSON.stringify(huge)) > MAX_CONTRACT_BYTES);
  assert.throws(() => validateDesignContract(huge), /exceeds 32768 bytes/);
});

test("evaluateRequirements ignores a contract-only control", () => {
  const context = { document: { bodies: [] }, geometries: new Map(), beforeSignatures: new Map(), afterSignatures: new Map() };
  assert.equal(evaluateRequirements({ contract: { reason: "x" } }, context), undefined);
  assert.equal(evaluateRequirements({ bodyCount: 0, contract: { reason: "x" } }, context).passed, true);
});

test("inherited contracted bodies count as touched, and contract changes refuse rebase", async () => {
  const bundle = await build({ stdin: { contents: 'export { resolveNode } from "./src/store.js";', resolveDir: process.cwd() }, bundle: true, write: false, format: "esm", platform: "node",
    alias: { "opentype.js": resolve("third_party/opentype.js/dist/opentype.module.js") } });
  const { resolveNode } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`);
  const body = id => ({ id, name: id, m: [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1], node: { t: "prim", kind: "box", p: { w: 10, d: 10, h: 10 }, mods: [] } });
  const doc = () => ({ id: "doc", name: "Example", ver: 1, bodies: [body("aaaaaa-1"), body("bbbbbb-1"), body("cccccc-1")], sketches: [], assets: {}, joints: [], params: [],
    designContract: { version: 1, revision: 1, bodies: [{ target: "bbbbbb-1", checks: [width("w")] }] } });
  const params = { plan: { operations: [{ id: "move", type: "transform", target: "aaaaaa-1" }] } };
  assert.deepEqual(new Set(previewTouchedBodies("preview_model", params, doc())), new Set(["aaaaaa-1", "bbbbbb-1"]));
  assert.deepEqual(previewTouchedBodies("preview_model", { ...params, requirements: { contract: { waive: ["body:bbbbbb-1"], reason: "x" } } }, doc()), ["aaaaaa-1"]);
  assert.deepEqual(previewTouchedBodies("preview_model", { ...params, requirements: { contract: { mode: "clear", reason: "x" } } }, doc()), ["aaaaaa-1"]);
  const counted = doc(); counted.designContract.bodyCount = 3;
  assert.equal(previewTouchedBodies("preview_model", params, counted).length, 3);
  const paired = doc(); paired.designContract = { version: 1, revision: 1, pairs: [{ id: "gap", a: "cccccc-1", b: "bbbbbb-1", minimumClearance: 0 }] };
  assert.deepEqual(new Set(previewTouchedBodies("preview_model", params, paired)), new Set(["aaaaaa-1", "bbbbbb-1", "cccccc-1"]));

  const current = doc(), history = createRevisionHistory(resolveNode), from = history.remember(current);
  current.bodies[2].node.p.w++;
  assert.ok(history.check(from, current, { action: "preview_model", params }), "an uncontracted body may change");
  const contracted = doc(), contractedHistory = createRevisionHistory(resolveNode), base = contractedHistory.remember(contracted);
  contracted.bodies[1].node.p.w++;
  assert.throws(() => contractedHistory.check(base, contracted, { action: "preview_model", params }), /bbbbbb-1 \(changed\)/);
  const relaxed = doc(), relaxedHistory = createRevisionHistory(resolveNode), start = relaxedHistory.remember(relaxed);
  relaxed.designContract = { ...relaxed.designContract, revision: 2, bodyCount: 3 };
  assert.notEqual(designRevision(relaxed), start);
  assert.throws(() => relaxedHistory.check(start, relaxed, { action: "preview_model", params }), /The document changed/);

  // Waiving body:a:b removes body a:b (whole body first) but keeps body a's check b.
  const colon = () => ({ id: "doc", name: "Example", ver: 1, bodies: [body("a:b"), body("a"), body("target-1"), body("other-1")], sketches: [], assets: {}, joints: [], params: [],
    designContract: { version: 1, revision: 1, bodies: [{ target: "a:b", checks: [width("c")] }, { target: "a", checks: [width("b")] }] } });
  const waived = { plan: { operations: [{ id: "move", type: "transform", target: "target-1" }] }, requirements: { contract: { waive: ["body:a:b"], reason: "x" } } };
  assert.deepEqual(new Set(previewTouchedBodies("preview_model", waived, colon())), new Set(["target-1", "a"]));
  assert.deepEqual(new Set(previewTouchedBodies("preview_model", { ...waived, requirements: { contract: { waive: ["body:missing"], reason: "x" } } }, colon())), new Set(["target-1", "a", "a:b"]), "an invalid waiver fails closed");
  const keptHistory = createRevisionHistory(resolveNode), kept = colon(), keptBase = keptHistory.remember(kept);
  kept.bodies[1].node.p.w++;
  assert.throws(() => keptHistory.check(keptBase, kept, { action: "preview_model", params: waived }), /a \(changed\)/);
  const otherHistory = createRevisionHistory(resolveNode), other = colon(), otherBase = otherHistory.remember(other);
  other.bodies[3].node.p.w++;
  assert.ok(otherHistory.check(otherBase, other, { action: "preview_model", params: waived }), "an uncontracted body may change");
});

test("bridge persists the contract on apply, enforces it on later previews and clears it with undo or clear", async () => {
  let request;
  const ui = {
    "ai-status.js": 'export const STATUS_HOLD_MS=0; export const initAgentStatus=()=>()=>{}; export const initAiSetupPanel=()=>({open(){}});',
    "model-notes.jsx": 'export const initNotesWorkspace=()=>()=>{};',
    "viewport-selection.jsx": 'export const mountViewportSelection=()=>{}; export const partReference=()=>"";',
    "template-panel.jsx": 'export const initTemplatePanel=options=>{globalThis.captureBridgeRequest(options.request); return {};};',
    "parameter-card.jsx": 'export const initParameterCard=()=>({select(){}});',
  };
  const built = await build({ stdin: { contents: 'export { initMcp } from "./mcp/browser/editor-bridge.js"; export { store } from "./src/store.js";', resolveDir: process.cwd() }, bundle: true, write: false, format: "esm", platform: "node",
    alias: { "opentype.js": resolve("third_party/opentype.js/dist/opentype.module.js"), three: resolve("third_party/three/build/three.module.js") },
    plugins: [{ name: "headless-ui", setup(builder) {
      builder.onLoad({ filter: /mcp\/browser\/ui\// }, args => {
        const source = ui[args.path.split("/").at(-1)];
        return source === undefined ? undefined : { contents: source, loader: "js" };
      });
    } }],
  });
  const { initMcp, store } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
  const saved = new Map(["location", "document", "captureBridgeRequest"].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const body = (id, name = id) => ({ id, name, m: [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1], node: { t: "prim", kind: "box", p: { w: 10, d: 10, h: 10 }, mods: [] } });
  try {
    globalThis.location = { protocol: "https:", hostname: "example.test", href: "https://example.test/" };
    globalThis.document = { createElement: () => ({}), getElementById: () => ({ append() {} }) };
    globalThis.captureBridgeRequest = value => { request = value; };
    store.load({ id: "doc", name: "Example", ver: 1, bodies: [body("aaaaaa-1", "Panel"), body("bbbbbb-1", "Foot")], sketches: [], assets: {}, joints: [], params: [], mode: "advanced", seq: 2, planes: [] });
    const mesh = { vertices: [0,0,0, 2,0,0, 2,2,0, 0,2,0, 0,0,2, 2,0,2, 2,2,2, 0,2,2], triangles: [0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7], volume: 8 };
    const views = new Map();
    const app = { mode: "advanced", sel: [], sketcher: { active: false }, uiListeners: new Set(), setMode(mode) { this.mode = mode; }, select(ids) { this.sel = ids; },
      vp: { view: { target: { toArray: () => [0,0,0] } } },
      scene: { errors: new Map(), views, bodyWorldBox: () => ({ min: { x: 0, y: 0, z: 0 }, max: { x: 2, y: 2, z: 2 } }), allBox: () => ({ min: { x: 0 }, max: { x: 2 }, isEmpty: () => false }) },
    };
    const addView = item => views.set(item.id, { data: mesh, group: { visible: true, matrix: { elements: item.m } } });
    store.doc.bodies.forEach(addView);
    initMcp(app);
    const preview = (requirements, extra = {}) => request("preview_model", { expectedRevision: designRevision(store.doc), includeImage: false, summary: true,
      plan: { operations: [{ id: "move", type: "transform", target: "aaaaaa-1", position: [1, 0, 0] }] }, ...(requirements ? { requirements } : {}), ...extra });

    const before = designRevision(store.doc);
    const first = await preview({ bodyCount: 2, bodies: [{ target: "aaaaaa-1", checks: [width("w")] }] });
    assert.equal(first.valid, true, JSON.stringify(first.errors));
    assert.deepEqual(first.designContract, { mode: "merge", previousRevision: null, nextRevision: 1, changed: true, inheritedCount: 0, added: ["bodyCount", "body:aaaaaa-1:w"], updated: [], waived: [] });
    assert.deepEqual(first.acceptance.contract, first.designContract);
    await request("apply_model", { previewId: first.previewId });
    const settled = { version: 1, revision: 1, bodyCount: 2, bodies: [{ target: "aaaaaa-1", checks: [width("w")] }] };
    assert.deepEqual(store.doc.designContract, settled);
    assert.deepEqual((await request("get_document", {})).designContract, settled);
    assert.deepEqual((await request("get_document", { compact: true })).designContract, { version: 1, revision: 1, bodyCount: 2, bodyTargetCount: 1, pairCount: 0 });
    const applied = designRevision(store.doc);
    assert.notEqual(applied, before);

    const undone = await request("undo", { expectedRevision: applied });
    assert.equal(store.doc.designContract, undefined);
    assert.equal(undone.document.designContract, undefined);
    await request("apply_model", { previewId: (await preview({ bodyCount: 2, bodies: [{ target: "aaaaaa-1", checks: [width("w")] }] })).previewId });
    assert.deepEqual(store.doc.designContract, settled);

    const omitted = await preview();
    assert.equal(omitted.valid, true);
    assert.deepEqual(omitted.acceptance.checks.map(check => check.id).sort(), ["bodyCount", "w"]);
    assert.equal(omitted.designContract.inheritedCount, 2);
    assert.equal(omitted.designContract.changed, false);

    const extra = body("cccccc-1", "Extra");
    store.doc.bodies.push(extra); addView(extra);
    const violated = await preview();
    assert.equal(violated.valid, false);
    assert.match(violated.errors[0].error, /bodyCount: measured 3; required 2/);
    await assert.rejects(request("apply_model", { previewId: violated.previewId }), /bodyCount: measured 3; required 2/);
    const narrowed = await preview({ bodies: [{ target: "aaaaaa-1", checks: [width("w")] }] });
    assert.equal(narrowed.valid, false, "narrowed requirements still carry the settled bodyCount");
    store.doc.bodies.pop();

    await assert.rejects(preview({ bodies: [{ target: "aaaaaa-1", checks: [width("w", 3)] }] }), /requires requirements\.contract\.reason: body:aaaaaa-1:w/);
    const changed = await preview({ bodies: [{ target: "aaaaaa-1", checks: [width("w", 2.001)] }], contract: { reason: "measured tolerance" } });
    assert.equal(changed.valid, true);
    assert.deepEqual(changed.designContract.updated, ["body:aaaaaa-1:w"]);
    assert.equal(changed.designContract.nextRevision, 2);
    await request("apply_model", { previewId: changed.previewId });
    assert.equal(store.doc.designContract.revision, 2);

    // A wider panel violates the inherited body check while bodyCount still passes.
    const panel = views.get("aaaaaa-1");
    views.set("aaaaaa-1", { ...panel, data: { ...mesh, vertices: mesh.vertices.map((value, index) => index % 3 === 0 ? value * 2 : value) } });
    const wide = await preview();
    assert.equal(wide.valid, false);
    assert.deepEqual(wide.acceptance.checks.map(check => [check.id, check.pass]).sort(), [["bodyCount", true], ["w", false]]);
    await assert.rejects(request("apply_model", { previewId: wide.previewId }), /Preview requirements did not pass: w \(aaaaaa-1\)/);
    views.set("aaaaaa-1", panel);

    await request("undo", { expectedRevision: designRevision(store.doc) });
    assert.equal(store.doc.designContract.revision, 1);
    assert.equal(store.doc.designContract.bodies[0].checks[0].expected, 2);

    const fresh = await request("preview_new_document", { expectedRevision: designRevision(store.doc), name: "Fresh" });
    assert.equal(fresh.designContract, undefined);

    const cleared = await preview({ contract: { mode: "clear", reason: "new direction" } });
    assert.deepEqual(cleared.designContract.dropped, ["bodyCount", "body:aaaaaa-1:w"]);
    await request("apply_model", { previewId: cleared.previewId });
    assert.equal(store.doc.designContract, undefined);
    assert.equal((await request("get_document", { compact: true })).designContract, undefined);
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
    }
  }
});
