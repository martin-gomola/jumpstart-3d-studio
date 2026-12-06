// Run with: npm run build && node mcp/tests/linked-components.live.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { inspectStl, request } from "../benchmarks/agent-runner.mjs";

const server = spawn(process.execPath, ["mcp/server/server.mjs"], {
  env: { ...process.env, JUMPSTART_MCP_PORT: "0" },
  stdio: ["pipe", "ignore", "pipe"],
});
let browser;
const exports = [];
try {
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Local MCP broker did not start")), 8000);
    server.stderr.on("data", data => {
      const match = /http:\/\/localhost:(\d+)\//.exec(String(data));
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
  });
  const url = "http://localhost:" + port;
  let editorId;
  const call = (name, args = {}) => request(url + "/__mcp/rpc", "jumpstart_" + name, { editorId, ...args }).then(result => result.value);
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  await page.goto(url + "/?mcp=1");
  for (let i = 0; i < 80 && !editorId; i++) {
    editorId = (await call("list_editors")).editors[0]?.editorId;
    if (!editorId) await new Promise(resolve => setTimeout(resolve, 200));
  }
  assert.ok(editorId);
  const get = () => call("get_document", { includeGeometry: true });
  const planPreview = (revision, plan, args = {}) => call("preview_model", { expectedRevision: revision, plan, includeImage: false, ...args });
  const apply = preview => {
    assert.equal(preview.valid, true, JSON.stringify(preview.errors));
    return call("apply_model", { previewId: preview.previewId });
  };
  const blank = await get();
  assert.equal(blank.bodies.length, 0);
  const placed = await apply(await planPreview(blank.revision, { name: "Three hinged arms",
    primitives: [{ id: "base", name: "Base", kind: "box", parameters: { w: 72, d: 24, h: 2 } }],
    sketches: [{ id: "profile", plane: "XY", origin: [0, 0, 3], profile: { type: "polygon", points: [[-2, 0], [2, 0], [2, 12], [-2, 12]] } }],
    features: [{ id: "arm", name: "Editable arm", type: "extrude", sketch: "profile", distance: 2 }],
  }));
  const baseId = placed.featureBodyIds.base;
  const definitionId = placed.featureBodyIds.arm;
  const definitionState = await get();
  const instancePlan = { name: "Three hinged arms", operations: [
    { type: "addInstance", id: "left", name: "Left arm", definitionBodyId: definitionId, position: [-18, 0, 0] },
    { type: "addInstance", id: "right", name: "Right arm", definitionBodyId: definitionId, position: [18, 0, 0], rotation: [0, 0, 180] },
  ] };
  await assert.rejects(() => call("preview_model", { plan: instancePlan }), /expectedRevision/);
  const instances = await apply(await planPreview(definitionState.revision, instancePlan));
  const armIds = [definitionId, instances.featureBodyIds.left, instances.featureBodyIds.right];
  const unjointed = await get();
  const body = (state, id) => state.bodies.find(entry => entry.id === id);
  const matrices = state => armIds.map(id => body(state, id).placementMatrix);
  assert.equal(body(unjointed, armIds[1]).definitionBodyId, definitionId);
  assert.equal(body(unjointed, armIds[2]).definitionBodyId, definitionId);
  assert.deepEqual(matrices(unjointed).slice(1).map(m => m.slice(12, 15)), [[-18, 0, 0], [18, 0, 0]]);
  await page.getByRole("button", { name: "Select definition for Left arm" }).click();
  assert.deepEqual((await get()).selectedBodyIds, [definitionId]);
  const jointed = await apply(await planPreview(unjointed.revision, { name: "Attach arms", operations: armIds.map((id, i) => ({
    type: "addJoint", id: "hinge-" + i, bodyId: id, parentBodyId: baseId,
    origin: [[0, -18, 18][i], 0, 3], axis: [0, 0, 1], limits: [-90, 90],
  })) }));
  const baseline = await get();
  const featureEdit = (state, id, targets) => call("preview_feature_edit", {
    expectedRevision: state.revision, expectedFingerprint: body(state, id).geometryFingerprint, includeImage: false,
    edit: { bodyId: id, featureId: "$base", action: "update", values: { distance: 4 } },
    requirements: { intent: { goal: "Thicken all three arms", targetBodyIds: targets } },
  });
  await assert.rejects(() => featureEdit(baseline, armIds[1], [armIds[1]]), /Edit definition body/);
  await assert.rejects(() => featureEdit(baseline, definitionId, [definitionId]), /all its linked instances/);
  const shared = await featureEdit(baseline, definitionId, armIds);
  assert.ok(armIds.every(id => body(shared, id).dimensions.z === 4));
  await apply(shared);
  const edited = await get();
  assert.ok(armIds.every(id => body(edited, id).dimensions.z === 4));
  assert.deepEqual(matrices(edited), matrices(baseline));
  assert.deepEqual(edited.joints, jointed.jointChanges.added);
  await call("save_document", { expectedRevision: edited.revision });
  await call("undo", { expectedRevision: edited.revision });
  const undone = await get();
  assert.ok(armIds.every(id => body(undone, id).dimensions.z === 2));
  await call("reopen_document", { expectedRevision: undone.revision, documentId: edited.document.id });
  const restored = await get();
  assert.deepEqual(restored.joints, edited.joints);
  assert.deepEqual(matrices(restored), matrices(edited));
  assert.ok(armIds.every(id => body(restored, id).dimensions.z === 4));
  assert.ok(armIds.slice(1).every(id => body(restored, id).definitionBodyId === definitionId));
  const exportName = "linked-three-arm-test-" + randomUUID();
  for (const format of ["stl", "3mf", "step"]) {
    const result = await call("export_model", { format, bodyIds: armIds, name: exportName });
    exports.push(result.path);
    assert.deepEqual(new Set(result.bodyIds), new Set(armIds));
    assert.ok(result.byteLength > 0);
    if (format === "stl") {
      const mesh = inspectStl(await readFile(result.path));
      assert.deepEqual(mesh.dimensions, { x: 40, y: 24, z: 4 });
    }
  }

  await page.locator("#ws-simulate").click();
  await page.locator("#sim-drive").click();
  for (const joint of restored.joints) {
    const slider = page.locator("#dr-a-" + joint.id + "-range");
    await slider.fill("90");
    const driven = await get();
    assert.equal(driven.revision, restored.revision);
    assert.notDeepEqual(body(driven, joint.bodyId).bounds, body(restored, joint.bodyId).bounds);
    for (const id of [baseId, ...armIds].filter(id => id !== joint.bodyId)) {
      assert.deepEqual(body(driven, id).bounds, body(restored, id).bounds);
    }
    await slider.fill("0");
  }
  console.log("Three-arm assembly passed shared edits, undo, save/reopen, export, and independent motion of each arm.");
} finally {
  await browser?.close();
  if (server.exitCode === null && server.signalCode === null) {
    const done = once(server, "exit");
    server.kill("SIGKILL");
    await done;
  }
  await Promise.all(exports.map(path => rm(path, { force: true })));
}
