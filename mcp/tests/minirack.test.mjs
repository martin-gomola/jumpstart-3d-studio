import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { gunzipSync } from "node:zlib";
import opencascade from "../../third_party/replicad-opencascadejs/dist/replicad_single.js";
import { planRack, trayPlan, rackAssemblyPlan, assemblyFiles, STARTER_TRAY } from "../shared/minirack.js";
import { buildModelPlan } from "../browser/plans/model-plan.js";
import { inspectTriangleMesh } from "../shared/geometry.js";

const root = fileURLToPath(new URL("../..", import.meta.url));

test("4 Pi 4B, Flex Mini, LRS-75-5 and a top fan fit 4U columns with a power warning", () => {
  const plan = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 }, fan: true });
  assert.deepEqual(plan.errors, []);
  assert.equal(plan.used, 3);
  assert.equal(plan.column, "Structure-Col-4U");
  assert.deepEqual(plan.levels.map(level => [level.id, level.z, level.devices]), [["lrs75", 0, 1], ["flexMini", 1, 1], ["rpi4b", 2, 2], ["rpi4b", 2.5, 2]]);
  const qty = Object.fromEntries(plan.parts.map(part => [part.file, part.qty]));
  assert.equal(qty["Tray-0.5U-RPi4x2.step"], 2);
  assert.equal(qty["Structure-Col-4U.step"], 4);
  assert.equal(qty["Top-Panel-Fan-120.step"], 1);
  assert.equal(qty["Panel-1U-Mag-Passthrough.step"], 1);
  // Front 1U spare, two 4U sides, 3U back above the passthrough.
  assert.equal(qty["Panel-2U-Solid.step"], 5);
  assert.equal(qty["Panel-1U-Solid.step"], 2);
  assert.deepEqual(plan.trays.map(tray => tray.id), ["lrs75", "flexMini"]);
  assert.equal(plan.hardware[0].qty, 76);
  assert.ok(plan.power.max > 60 && plan.power.max < plan.power.supply);
  assert.ok(plan.warnings.some(text => /% of the 70 W/.test(text)));
});

test("over-tall stacks and invalid counts are refused", () => {
  assert.match(planRack({ counts: { rpi4b: 8, flexMini: 2, lrs75: 1 }, columns: "4U" }).errors[0], /needs 5U/);
  assert.match(planRack({ counts: { rpi4b: 9 } }).errors[0], /0 to 8/);
  assert.throws(() => trayPlan("rpi4b", "0".repeat(64)), /stock/);
  assert.throws(() => trayPlan("lrs75", "0".repeat(64), 3), /does not fit/);
});

test("generated trays build as one connected solid on the Microlab starter tray", { timeout: 120000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), "jumpstart-minirack-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const output = join(dir, "kernel.cjs");
  await build({
    stdin: { contents: 'export { initKernel, buildBodies, setAsset } from "./src/kernel.js";', resolveDir: root },
    bundle: true, platform: "node", format: "cjs", outfile: output, logLevel: "error",
    alias: {
      replicad: join(root, "third_party/replicad/src/index.ts"),
      "opentype.js": join(root, "third_party/opentype.js/dist/opentype.module.js"),
      flatbush: join(root, "third_party/flatbush/index.js"), flatqueue: join(root, "third_party/flatqueue/index.js"),
    },
  });
  const kernel = createRequire(import.meta.url)(output);
  await kernel.initKernel(opencascade, gunzipSync(await readFile(join(root, "src/occt-gz.wasm"))));
  const bytes = await readFile(join(root, "third_party/microlab-2/step", STARTER_TRAY.file));
  const assetId = createHash("sha256").update(bytes).digest("hex");
  kernel.setAsset(assetId, "step", new Uint8Array(bytes));
  const ids = {};
  for (const file of assemblyFiles(planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 } }))) {
    const part = await readFile(join(root, "third_party/microlab-2/step", file));
    ids[file] = createHash("sha256").update(part).digest("hex");
    kernel.setAsset(ids[file], "step", new Uint8Array(part));
  }
  const rack = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 } });
  const assets = Object.fromEntries(Object.entries(ids).map(([file, id]) => [id, { kind: "step", name: file, data: "" }]));
  const assembly = buildModelPlan({ id: "rack", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets }, rackAssemblyPlan(rack, ids));
  const world = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }, boxes = {};
  for (const body of assembly.document.bodies) {
    const [result] = kernel.buildBodies([{ id: body.id, rev: body.id, node: body.node }]);
    assert.equal(result.ok, true, `${body.name}: ${result.error}`);
    const v = result.mesh.vertices, m = body.m, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < v.length; i += 3) for (let k = 0; k < 3; k++) {
      const value = m[k] * v[i] + m[4 + k] * v[i + 1] + m[8 + k] * v[i + 2] + m[12 + k];
      lo[k] = Math.min(lo[k], value); hi[k] = Math.max(hi[k], value);
    }
    (boxes[body.name] ||= []).push({ lo, hi });
    for (let k = 0; k < 3; k++) { world.min[k] = Math.min(world.min[k], lo[k]); world.max[k] = Math.max(world.max[k], hi[k]); }
  }
  assert.equal(assembly.document.bodies.length, 20); // 2 caps, 4 columns, 2 top panels, 4 trays, 8 side panels
  // Everything stays inside the 212 mm cap footprint, from the bottom panel to the fan panel.
  for (const k of [0, 1]) assert.ok(world.min[k] > -106.2 && world.max[k] < 106.2, `footprint ${world.min} ${world.max}`);
  assert.ok(Math.abs(world.min[2] + 4) < 0.1 && Math.abs(world.max[2] - (25.15 + 4 * 44.5 + 0.35 + 24.8 + 4)) < 0.2, `height ${world.max[2]}`);
  // Columns span both caps; each front part stays between the caps.
  for (const column of boxes["Structure-Col-4U"]) assert.ok(Math.abs(column.lo[2] - 5) < 0.1 && column.hi[2] > 203.5);
  for (const panel of boxes["Panel-2U-Solid"]) assert.ok(panel.lo[2] >= 25 && panel.hi[2] <= 203.6, JSON.stringify(panel));
  for (const id of ["flexMini", "lrs75"]) {
    const doc = { id: "rack", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets: { [assetId]: { kind: "step", name: STARTER_TRAY.file, data: "" } } };
    const compiled = buildModelPlan(doc, trayPlan(id, assetId));
    assert.equal(compiled.createdBodyIds.length, 1, id);
    const body = compiled.document.bodies.find(entry => entry.id === compiled.createdBodyIds[0]);
    const [result] = kernel.buildBodies([{ id, rev: id, node: body.node }]);
    assert.equal(result.ok, true, result.error);
    const mesh = inspectTriangleMesh(result.mesh);
    assert.equal(mesh.disconnectedComponents, 1, id);
    assert.equal(mesh.boundaryEdges, 0, id);
    const size = result.mesh.bbox.max.map((value, axis) => value - result.mesh.bbox.min[axis]);
    assert.ok(Math.abs(size[0] - 199.8) < 0.2 && Math.abs(size[1] - 104) < 0.2, `${id} keeps the starter footprint: ${size}`);
  }
});
