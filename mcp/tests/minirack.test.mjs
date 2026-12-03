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
import { ACCENT, CORNER, DEVICES, PANEL, passthroughPlan, planRack, trayFacePanels, trayPlan, rackAssemblyPlan, assemblyFiles, shellPlan, STARTER_TRAY, ventPoints } from "../shared/minirack.js";
import { buildModelPlan } from "../browser/plans/model-plan.js";
import { buildHolePattern } from "../browser/plans/hole-pattern.js";
import { inspectTriangleMesh } from "../shared/geometry.js";

const root = fileURLToPath(new URL("../..", import.meta.url));
// Stand-in asset ids for the plan-shape tests, which never reach the kernel.
const FAKE_IDS = Object.fromEntries(["Tray-1U-Template-Starter-2", "Panel-0.5U-Solid", "Panel-1U-Solid", "Panel-2U-Solid"]
  .map((file, index) => [`${file}.step`, String(index).repeat(64)]));

test("4 Pi 4B, Flex Mini, LRS-75-5 and a top fan fit 4U columns with a power warning", () => {
  const plan = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 }, fan: true });
  assert.deepEqual(plan.errors, []);
  assert.equal(plan.used, 3);
  assert.equal(plan.column, "Structure-Col-4U");
  assert.deepEqual(plan.levels.map(level => [level.id, level.z, level.devices]), [["lrs75", 0, 1], ["flexMini", 1, 1], ["rpi4b", 2, 2], ["rpi4b", 2.5, 2]]);
  const qty = Object.fromEntries(plan.parts.map(part => [part.file, part.qty]));
  assert.equal(qty["Tray-0.5U-RPi4x2.step"], 2);
  assert.equal(qty["Structure-Col-4U.step"], undefined);
  assert.deepEqual(plan.corners.map(part => [part.file, part.qty]), [["Structure-Col-4U", 4], ["Structure-Cap-v2", 2], ["Top-Panel-Fan-120", 1], ["Top-Panel-Slots", 1]]);
  assert.deepEqual(plan.corners.filter(part => part.accent).map(part => part.file), ["Top-Panel-Fan-120"]);
  assert.equal(qty["Top-Panel-Fan-120.step"], undefined);
  assert.equal(qty["Panel-1U-Solid.step"], 2); // the cable panel is generated, so it is not a stock part
  // Front 1U spare, two 4U sides, 3U back above the passthrough.
  assert.equal(qty["Panel-2U-Solid.step"], 5);
  assert.equal(qty["Panel-1U-Solid.step"], 2);
  assert.deepEqual(plan.trays.map(tray => tray.id), ["lrs75", "flexMini"]);
  assert.equal(plan.hardware[0].qty, 80); // every U on all four sides now screws down, the cable panel included
  assert.match(plan.hardware[0].item, /socket head/);
  assert.equal(plan.hardware[1].qty, 80); // one heat-set insert per screw
  assert.match(plan.hardware[1].item, /heat-set insert/);
  assert.ok(plan.power.max > 60 && plan.power.max < plan.power.supply);
  assert.ok(plan.warnings.some(text => /% of the 70 W/.test(text)));
});

test("over-tall stacks and invalid counts are refused", () => {
  assert.match(planRack({ counts: { rpi4b: 8, flexMini: 2, lrs75: 1 }, columns: "4U" }).errors[0], /needs 5U/);
  assert.match(planRack({ counts: { rpi4b: 9 } }).errors[0], /0 to 8/);
  assert.throws(() => trayPlan("rpi4b", {}), /stock/);
});

test("a Mac Mini M4 stacks as 2U, stays off the 5 V rail and gets an extended tray floor", () => {
  const plan = planRack({ counts: { macMiniM4: 1, lrs75: 1, rpi4b: 2 }, fan: true });
  assert.deepEqual(plan.errors, []);
  assert.equal(plan.used, 3.5);
  assert.deepEqual(plan.levels.map(level => [level.id, level.z, level.units]), [["lrs75", 0, 1], ["macMiniM4", 1, 2], ["rpi4b", 3, 0.5]]);
  // 155 W of Mac Mini must not land on the 70 W 5 V supply.
  assert.ok(plan.power.max < plan.power.supply);
  assert.equal(plan.power.external.max, 155);
  assert.equal(plan.power.outlets, 2);
  assert.ok(plan.warnings.some(text => /past the stock floor/.test(text)));
  // 127 mm deep: the floor runs back past the 104 mm starter tray.
  const tray = trayPlan("macMiniM4", FAKE_IDS, 0.6);
  const floor = tray.primitives.find(part => part.id.endsWith("floor-extension"));
  assert.ok(floor && floor.parameters.d > 25 && floor.parameters.d < 30, `floor extension ${floor?.parameters.d}`);
  assert.ok(tray.operations.some(op => op.tool === floor.id && op.operation === "join"));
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
  const lidTop = 25.15 + 4 * 44.5 + 0.35 + 24.8 + 4;
  let above = 0;
  for (const body of assembly.document.bodies) {
    const [result] = kernel.buildBodies([{ id: body.id, rev: body.id, node: body.node }]);
    assert.equal(result.ok, true, `${body.name}: ${result.error}`);
    const v = result.mesh.vertices, m = body.m, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    let diagonal = 0;
    for (let i = 0; i < v.length; i += 3) {
      const p = [0, 1, 2].map(k => m[k] * v[i] + m[4 + k] * v[i + 1] + m[8 + k] * v[i + 2] + m[12 + k]);
      for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
      diagonal = Math.max(diagonal, Math.abs(p[0]) + Math.abs(p[1]));
      // Above the lid's top face only the accent rim exists, so one filament change colours it alone.
      if (p[2] > lidTop + 0.01) {
        above++;
        const fromEdge = Math.min(106 - Math.max(Math.abs(p[0]), Math.abs(p[1])), (212 - CORNER.bevel - Math.abs(p[0]) - Math.abs(p[1])) / Math.SQRT2);
        assert.ok(fromEdge < ACCENT.width + 0.01, `${body.name} has material above the lid ${fromEdge} mm in from the edge`);
      }
    }
    // Every vertical edge is one 45 degree bevel: nothing, cap or lid included, sits outside it.
    assert.ok(diagonal < 212 - CORNER.bevel + 0.05, `${body.name} pokes past the corner bevel: ${diagonal}`);
    (boxes[body.name] ||= []).push({ lo, hi, diagonal });
    for (let k = 0; k < 3; k++) { world.min[k] = Math.min(world.min[k], lo[k]); world.max[k] = Math.max(world.max[k], hi[k]); }
  }
  assert.ok(above > 0, "the lid carries an accent rim");
  assert.equal(assembly.document.bodies.length, 20); // 2 caps, 4 columns, 2 top panels, 4 trays, 8 side panels
  // Everything stays inside the 212 mm cap footprint, from the bottom panel to the fan panel.
  for (const k of [0, 1]) assert.ok(world.min[k] > -106.2 && world.max[k] < 106.2, `footprint ${world.min} ${world.max}`);
  assert.ok(Math.abs(world.min[2] + 4) < 0.1 && Math.abs(world.max[2] - (25.15 + 4 * 44.5 + 0.35 + 24.8 + 4 + ACCENT.height)) < 0.2, `height ${world.max[2]}`);
  // Columns span both caps; each front part stays between the caps.
  for (const column of boxes["Structure-Col-4U"]) assert.ok(Math.abs(column.lo[2] - 5) < 0.1 && column.hi[2] > 203.5);
  // The corner filler carries each column out to the cap edge on both walls, so no notch shows.
  for (const cap of boxes["Structure-Cap-v2"]) assert.ok(cap.diagonal > 212 - CORNER.bevel - 0.1, "the cap reaches the bevel");
  for (const column of boxes["Structure-Col-4U"]) assert.ok([0, 1].every(k => Math.abs(column.lo[k] + 106) < 0.1 || Math.abs(column.hi[k] - 106) < 0.1), JSON.stringify(column));
  for (const panel of boxes["Panel-2U-Solid"]) assert.ok(panel.lo[2] >= 25 && panel.hi[2] <= 203.6, JSON.stringify(panel));
  // The Mac Mini is deeper than the starter floor, so its tray grows backwards and must still be one solid.
  for (const [id, depth] of [["flexMini", 104], ["lrs75", 104], ["macMiniM4", 131.4]]) {
    const doc = { id: "rack", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets: { ...assets, [assetId]: { kind: "step", name: STARTER_TRAY.file, data: "" } } };
    const compiled = buildModelPlan(doc, trayPlan(id, { ...ids, [STARTER_TRAY.file]: assetId }));
    assert.equal(compiled.createdBodyIds.length, 1, id);
    const body = compiled.document.bodies.find(entry => entry.id === compiled.createdBodyIds[0]);
    const [result] = kernel.buildBodies([{ id, rev: id, node: body.node }]);
    assert.equal(result.ok, true, result.error);
    const mesh = inspectTriangleMesh(result.mesh);
    assert.equal(mesh.disconnectedComponents, 1, id);
    assert.equal(mesh.boundaryEdges, 0, id);
    const size = result.mesh.bbox.max.map((value, axis) => value - result.mesh.bbox.min[axis]);
    assert.ok(Math.abs(size[0] - 199.8) < 0.2 && Math.abs(size[1] - depth) < 0.2, `${id} tray footprint: ${size}`);
    // The face plate closes the slot, so the tray is now a full slot tall and has a port window.
    assert.ok(Math.abs(size[2] - DEVICES[id].units * 44.5) < 0.6, `${id} tray height: ${size}`);
  }

  // Each mono shell must fuse its stock panels into one solid.
  const mono = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 }, shell: "mono" });
  assert.deepEqual(mono.shells.map(run => run.name), ["Left shell 4U", "Right shell 4U", "Back shell 3U"]);
  for (const run of mono.shells) {
    const doc = { id: "shell", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets };
    const compiled = buildModelPlan(doc, shellPlan(run, ids));
    assert.equal(compiled.createdBodyIds.length, 1, run.name);
    const body = compiled.document.bodies.find(entry => entry.id === compiled.createdBodyIds[0]);
    const [result] = kernel.buildBodies([{ id: run.id, rev: run.id, node: body.node }]);
    assert.equal(result.ok, true, `${run.name}: ${result.error}`);
    const mesh = inspectTriangleMesh(result.mesh);
    assert.equal(mesh.disconnectedComponents, 1, run.name);
    assert.equal(mesh.boundaryEdges, 0, run.name);
    const size = result.mesh.bbox.max.map((value, axis) => value - result.mesh.bbox.min[axis]);
    // One continuous face the height of the run, and no deeper than a panel.
    assert.ok(Math.abs(size[2] - (run.units * 44.5 - 0.05)) < 0.3, `${run.name} height ${size}`);
    assert.ok(Math.abs(size[0] - 199.6) < 0.3, `${run.name} width ${size}`);
    assert.ok(size[1] <= 4.2, `${run.name} depth ${size}`);
  }

  // The whole one-piece build, not just the pieces: shells, face plates and the cable panel together.
  {
    const monoPlan = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 }, shell: "mono" });
    const monoIds = {};
    for (const file of assemblyFiles(monoPlan)) {
      const part = await readFile(join(root, "third_party/microlab-2/step", file));
      monoIds[file] = createHash("sha256").update(part).digest("hex");
      kernel.setAsset(monoIds[file], "step", new Uint8Array(part));
    }
    const monoAssets = Object.fromEntries(Object.entries(monoIds).map(([file, id]) => [id, { kind: "step", name: file, data: "" }]));
    const doc = { id: "mono", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets: monoAssets };
    const built = buildModelPlan(doc, rackAssemblyPlan(monoPlan, monoIds));
    for (const body of built.document.bodies) {
      const [result] = kernel.buildBodies([{ id: body.id, rev: body.id, node: body.node }]);
      assert.equal(result.ok, true, `mono ${body.name}: ${result.error}`);
    }
  }

  // The vents land on the real shell face as one HUD window: across the full width, up the
  // height, corners stepped in. Resolved here with the browser's own pattern builder.
  for (const angle of [0, -90, 180]) {
    const run = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 }, shell: "mono" }).shells[0];
    const doc = { id: "vents", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets };
    const compiled = buildModelPlan(doc, shellPlan(run, ids, { angle }));
    const pattern = compiled.pendingHolePatterns[0];
    const body = compiled.document.bodies.find(entry => entry.id === pattern.bodyId);
    const [result] = kernel.buildBodies([{ id: `vents-${angle}`, rev: `vents-${angle}`, node: body.node }]);
    assert.equal(result.ok, true, result.error);
    const generated = buildHolePattern(body, result.mesh, pattern);
    const points = ventPoints(199.6, run.units * 44.5 - 0.7);
    assert.equal(generated.holes, points.length, `angle ${angle}`);
    assert.equal(generated.dropped, 0, `angle ${angle}`);
    // Hex centres in world space: sketch x is U, sketch y is n x U.
    const { o, x, n } = generated.sketch.plane, y = [n[1] * x[2] - n[2] * x[1], n[2] * x[0] - n[0] * x[2], n[0] * x[1] - n[1] * x[0]];
    const local = generated.tool.profiles.map(({ pt }) => [0, 1, 2].map(k => o[k] + x[k] * pt[0] + y[k] * pt[1]));
    const m = body.m, world = local.map(p => [0, 1, 2].map(r => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]));
    const span = k => Math.max(...world.map(p => p[k])) - Math.min(...world.map(p => p[k]));
    const across = angle === 0 || angle === 180 ? 0 : 1;
    assert.ok(Math.abs(span(across) - 140) < 0.1, `angle ${angle} width span ${span(across)}`);
    const up = points.map(p => p[1]);
    assert.ok(Math.abs(span(2) - (Math.max(...up) - Math.min(...up))) < 0.1, `angle ${angle} height span ${span(2)}`);
    assert.ok(span(1 - across) < 0.1, `angle ${angle}: holes leave the face plane`);
  }

  // The reveal and the grooves take material off the show face only: same outside size, less volume.
  {
    const run = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 }, shell: "mono" }).shells[0];
    for (const angle of [0, -90]) {
      const full = shellPlan(run, ids, { angle });
      const plain = { ...full, primitives: full.primitives.filter(p => !/reveal|groove/.test(p.id)),
        operations: full.operations.filter(op => !/reveal|groove|finish/.test(op.id)) };
      const volume = plan => {
        const doc = { id: "finish", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets };
        const compiled = buildModelPlan(doc, plan);
        const body = compiled.document.bodies.find(entry => entry.id === compiled.createdBodyIds[0]);
        const [result] = kernel.buildBodies([{ id: `finish-${angle}`, rev: Math.random().toString(), node: body.node }]);
        assert.equal(result.ok, true, result.error);
        const mesh = inspectTriangleMesh(result.mesh);
        assert.equal(mesh.disconnectedComponents, 1, `finish ${angle}`);
        return { bbox: result.mesh.bbox, volume: Math.abs(mesh.signedVolume) };
      };
      const cut = volume(full), base = volume(plain);
      for (let k = 0; k < 3; k++) assert.ok(Math.abs((cut.bbox.max[k] - cut.bbox.min[k]) - (base.bbox.max[k] - base.bbox.min[k])) < 0.05, `angle ${angle} axis ${k} moved`);
      // Four 0.5 mm reveals and two 140 x 1 x 0.6 mm grooves: roughly 0.6 cm3, never more than a few.
      const removed = base.volume - cut.volume;
      assert.ok(removed > 100 && removed < 3000, `angle ${angle} removed ${removed} mm3`);
    }
  }

  // The cable panel: hex notches cut through the top edge, so a moulded plug can pass.
  {
    const build = plan => {
      const doc = { id: "cables", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets };
      const compiled = buildModelPlan(doc, plan);
      assert.equal(compiled.createdBodyIds.length, 1);
      const body = compiled.document.bodies.find(entry => entry.id === compiled.createdBodyIds[0]);
      const [result] = kernel.buildBodies([{ id: "cables", rev: Math.random().toString(), node: body.node }]);
      assert.equal(result.ok, true, result.error);
      return result.mesh;
    };
    // A bare panel, to prove the notches actually remove material instead of missing the panel.
    const plain = passthroughPlan({ z: 0, ports: 1 }, ids);
    plain.primitives = [];
    plain.operations = plain.operations.filter(op => op.type === "import");
    const bare = build(plain);
    for (const ports of [1, 3]) {
      const mesh = build(passthroughPlan({ z: 0, ports }, ids));
      assert.notEqual(mesh.triangles?.length ?? mesh.vertices.length, bare.triangles?.length ?? bare.vertices.length, `${ports} notches changed nothing`);
      const checked = inspectTriangleMesh(mesh);
      assert.equal(checked.disconnectedComponents, 1, `${ports} ports`);
      assert.equal(checked.boundaryEdges, 0, `${ports} ports`);
      const size = mesh.bbox.max.map((value, axis) => value - mesh.bbox.min[axis]);
      assert.ok(Math.abs(size[0] - 199.6) < 0.3 && Math.abs(size[2] - 44.45) < 0.3, `${ports} ports footprint ${size}`);
    }
  }
});

test("one-piece sides survive a new device; the front and back stay modular", () => {
  const before = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 }, shell: "mono" });
  const after = planRack({ counts: { rpi4b: 6, flexMini: 1, lrs75: 1 }, shell: "mono" });
  // Adding two Pis must not force a side shell reprint: the walls are full height either way.
  assert.deepEqual(before.shells.map(run => run.name), after.shells.map(run => run.name));
  // Only the front is re-cut from stock panels; nothing mounts to the other three walls.
  assert.ok(!after.shells.some(run => run.side === "front"));
  assert.ok(after.shells.some(run => run.side === "back"));
  assert.ok(after.parts.some(part => /Panel-\d/.test(part.file)));
  // The supply sits at the bottom, so the passthrough never moves and the back shell survives.
  assert.deepEqual(before.shells.find(run => run.side === "back"), after.shells.find(run => run.side === "back"));
  // Fewer screws than the stock build, but the back keeps its own.
  const classic = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 } });
  const screws = plan => plan.hardware.find(entry => /screw/.test(entry.item)).qty;
  const inserts = plan => plan.hardware.find(entry => /insert/.test(entry.item)).qty;
  assert.equal(screws(before), inserts(before));
  assert.ok(screws(before) < screws(classic) && screws(before) > 4 * before.height);
});

test("a one-piece side shell is refused when it does not fit the saved printer", () => {
  const counts = { rpi4b: 4, flexMini: 1, lrs75: 1 };
  const a1mini = { name: "A1 mini", width: 180, depth: 180, height: 180, edgeMargin: 2 };
  const p1s = { name: "P1S", width: 256, depth: 256, height: 256, edgeMargin: 2 };
  assert.deepEqual(planRack({ counts, shell: "mono", printArea: p1s }).errors, []);
  assert.match(planRack({ counts, shell: "mono", printArea: a1mini }).errors[0], /exceeds the usable printer area/);
  // A 6U wall is 267 mm tall: too long for a 256 mm bed even though a 4U one fits.
  assert.match(planRack({ counts, shell: "mono", columns: "6U", printArea: p1s }).errors[0], /Left shell 6U/);
  // Stock panels are small, so the classic build stays printable on the same machine.
  assert.deepEqual(planRack({ counts, printArea: a1mini }).errors, []);
});

test("every generated tray closes its slot with a face plate and a port window", () => {
  for (const id of ["flexMini", "lrs75", "macMiniM4", "zboxCI325"]) {
    const plan = trayPlan(id, FAKE_IDS, 0.6);
    const window = plan.primitives.find(part => part.id === "face-window");
    const faces = plan.operations.filter(op => op.type === "import" && op.id.startsWith("face-"));
    assert.ok(window && faces.length, `${id} face plate`);
    // The plate is a stock panel, not a drawn box, so it carries the stock screw bosses.
    assert.deepEqual(faces.map(op => op.assetId), trayFacePanels(id).map(panel => FAKE_IDS[`${panel.file}.step`]), id);
    assert.ok(faces.every(op => plan.operations.some(join => join.tool === op.id && join.operation === "join")), id);
    // The window is only as big as the device needs, so the screw bosses survive it.
    assert.ok(window.parameters.w > DEVICES[id].size[0] && window.parameters.w < 199.6 - 8, id);
    assert.ok(window.parameters.h > DEVICES[id].size[2] && window.parameters.h < DEVICES[id].units * 44.5, id);
    // The window must be cut, never joined, or the slot would be blanked off.
    assert.ok(plan.operations.some(op => op.tool === window.id && op.operation === "cut"), id);
    assert.ok(!plan.operations.some(op => op.tool === window.id && op.operation === "join"), id);
    // No corner cut-outs: a triangle through the plate only weakens it.
    assert.ok(!plan.primitives.some(part => part.id.includes("chamfer")), id);
  }
});

test("side shells get a hex vent field on their outer face, within the pattern limit", () => {
  const ids = { "Panel-0.5U-Solid.step": "0".repeat(64), "Panel-1U-Solid.step": "1".repeat(64), "Panel-2U-Solid.step": "2".repeat(64) };
  // Which way the outer face points once each wall is turned into place.
  const outward = { left: "-x", right: "+x", back: "+y" };
  for (const columns of ["4U", "6U"]) {
    const plan = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 }, shell: "mono", columns });
    for (const run of plan.shells) {
      const angle = { left: -90, right: 90, back: 180 }[run.side];
      const vents = shellPlan(run, ids, { angle }).operations.find(op => op.type === "holePattern");
      assert.ok(vents, `${run.name} vents`);
      assert.equal(vents.shape, "hex");
      // Pointing at the inner face would vent into the rack and leave the show side blank.
      assert.equal(vents.face, outward[run.side], run.name);
      const points = vents.layout.points;
      assert.ok(points.length <= 200, `${run.name} ${points.length} holes`);
      assert.equal(vents.layout.up, "+z", run.name);
      // Whole hexes only: the builder rejects centres closer than the hex's circumscribed diameter.
      const gap = Math.min(...points.flatMap((p, i) => points.slice(i + 1).map(q => Math.hypot(p[0] - q[0], p[1] - q[1]))));
      assert.ok(gap > vents.width * 2 / Math.sqrt(3), `${run.name} pitch ${gap} vs hex ${vents.width}`);
      // A window with stepped corners: the outer rows are shorter than the middle row.
      const row = b => points.filter(p => Math.abs(p[1] - b) < 1e-6).length, bs = points.map(p => p[1]);
      assert.ok(row(Math.max(...bs)) < row(0) || row(Math.max(...bs)) < row(7), run.name);
      assert.ok(!shellPlan(run, ids, { angle }).primitives.some(part => part.id.includes("chamfer")), run.name);
    }
  }
});

test("solid panels mount recess inward, so the outer wall is a smooth printable face", () => {
  const ids = { "Tray-1U-Template-Starter-2.step": "a".repeat(64), "Panel-0.5U-Solid.step": "0".repeat(64), "Panel-1U-Solid.step": "1".repeat(64), "Panel-2U-Solid.step": "2".repeat(64) };
  // Measured from the stock STEP: a 7.2 x 2 mm recess on one face only, on the hole grid below.
  assert.equal(PANEL.recess.diameter, 7.2);
  assert.equal(PANEL.hole, 3.2);
  // The grid is symmetric about both panel axes, which is why a half turn still lines up.
  assert.equal(PANEL.pitchZ * 2, 44.5);
  for (const id of ["flexMini", "macMiniM4"]) {
    const faces = trayPlan(id, ids, 0.6).operations.filter(op => op.type === "import" && op.id.startsWith("face-"));
    assert.ok(faces.every(op => op.rotation?.[2] === PANEL.flip), `${id} face plate turned inward`);
  }
  for (const [side, angle] of [["left", -90], ["right", 90], ["back", 180]]) {
    const run = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 }, shell: "mono" }).shells.find(entry => entry.side === side);
    const panels = shellPlan(run, ids, { angle }).operations.filter(op => op.type === "import");
    assert.ok(panels.every(op => op.rotation[2] === angle + PANEL.flip), `${side} shell panels turned inward`);
  }
  // Nothing in the build asks for a countersunk head any more.
  const hardware = planRack({ counts: { rpi4b: 4, lrs75: 1 }, shell: "mono" }).hardware;
  assert.ok(!hardware.some(entry => /countersunk/i.test(entry.item)));
});

test("the cable panel is a screwed stock panel with a chosen number of hex openings", () => {
  const counts = { rpi4b: 4, flexMini: 1, lrs75: 1 };
  const ids = { "Panel-1U-Solid.step": "1".repeat(64) };
  // One opening unless asked otherwise, and the stock magnetic passthrough is gone for good.
  const plan = planRack({ counts, shell: "mono" });
  assert.equal(plan.passthrough.ports, 1);
  assert.ok(!plan.parts.some(part => /Mag-Passthrough/.test(part.file)));
  assert.ok(!plan.hardware.some(entry => /magnet/i.test(entry.item)));
  assert.match(planRack({ counts, cables: 0 }).errors[0], /1 to 3/);
  assert.match(planRack({ counts, cables: 4 }).errors[0], /1 to 3/);
  for (const ports of [1, 2, 3]) {
    const built = passthroughPlan({ z: 0, ports }, ids);
    const panel = built.operations.find(op => op.type === "import");
    // Same stock panel and the same half turn as the front panels, so the screwing matches.
    assert.equal(panel.assetId, ids["Panel-1U-Solid.step"]);
    assert.equal(panel.rotation[2], 180 + PANEL.flip);
    const notches = built.primitives.filter(part => part.kind === "prism");
    assert.equal(notches.length, ports);
    const panelTop = panel.position[2] + 44.5;
    for (const notch of notches) {
      assert.equal(notch.parameters.sides, 6);
      // Centred on the panel's top edge: half the hexagon hangs above it, so the notch is open.
      assert.ok(Math.abs(notch.position[2] - panelTop) < 0.01, `notch at ${notch.position[2]} vs edge ${panelTop}`);
      // Deep enough to go clean through the 4 mm panel.
      assert.ok(notch.parameters.h > 4, "notch depth");
      assert.ok(built.operations.some(op => op.tool === notch.id && op.operation === "cut"), notch.id);
    }
    // Neighbouring notches must not run into each other.
    const centres = notches.map(notch => notch.position[0]).sort((a, b) => a - b);
    for (let i = 1; i < centres.length; i++) assert.ok(centres[i] - centres[i - 1] > 22, `notch spacing ${centres}`);
  }
});

test("the heaviest rack stays inside one plan's primitive and operation budget", () => {
  const plan = planRack({ counts: { macMiniM4: 1, lrs75: 1, flexMini: 2 }, shell: "mono", columns: "6U", fan: true });
  assert.deepEqual(plan.errors, []);
  const ids = Object.fromEntries([...assemblyFiles(plan), ...Object.keys(FAKE_IDS)].map((file, i) => [file, String(i % 10).repeat(64)]));
  const assembly = rackAssemblyPlan(plan, ids);
  assert.ok(assembly.primitives.length <= 64, `${assembly.primitives.length} primitives`);
  assert.ok(assembly.operations.length <= 128, `${assembly.operations.length} operations`);
  // One shared corner trim, consumed only by its last use.
  const trims = assembly.primitives.filter(p => p.id.endsWith("corner-trim"));
  assert.equal(trims.length, 1);
  const uses = assembly.operations.filter(op => op.tool === trims[0].id);
  assert.ok(uses.length >= 8 && uses.slice(0, -1).every(op => op.keepTool) && !uses.at(-1).keepTool);
});
