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
import { ACCENT, CHAMFER, CORNER, COVER, DEVICES, innerGusset, chamferedPlan, coverSize, faceWindowWidth, notchCoverPlan, GRIP, GUSSET, SHELL, TRAY_SPLICE, TRAY_WALL, PANEL, passthroughPlan, planRack, trayFacePanels, trayPlan, rackAssemblyPlan, assemblyFiles, shellFootprint, shellPlan, shellSpan, STARTER_TRAY, ventFields } from "../shared/minirack.js";
import { buildModelPlan } from "../browser/plans/model-plan.js";
import { rackPartFiles, rackPartPlan, rackPartRows } from "../browser/plans/rack-parts.js";
import { MCP_PLAN_LIMITS } from "../browser/plans/plan-input.js";
import { buildHolePattern } from "../browser/plans/hole-pattern.js";
import { inspectPrintability, inspectTriangleMesh, sampleSolidIntervals } from "../shared/geometry.js";
import { LRS75_FACE_THICKNESS, LRS75_MOUNT, LRS75_TRAY_FILE, M3_SNAP_SEAT_FILE, TRAY_FIT } from "../shared/minirack.js";
import { CAPS, CORNER_COLUMN_PART } from "../shared/minirack-structure.js";
import { parseSTL } from "../../src/meshimport.js";

const root = fileURLToPath(new URL("../..", import.meta.url));
const rackAsset = file => readFile(join(root, [M3_SNAP_SEAT_FILE, LRS75_TRAY_FILE].includes(file) ? "src/assets/minirack" : "third_party/microlab-2/step", file));

// Stand-in asset ids for the plan-shape tests, which never reach the kernel.
const FAKE_IDS = Object.fromEntries(["Tray-1U-Template-Starter-2", "Panel-0.5U-Solid", "Panel-1U-Solid", "Panel-2U-Solid"]
  .map((file, index) => [`${file}.step`, String(index).repeat(64)]));

test("4 Pi 4B, Flex Mini, LRS-75-5 and a top fan fit 4U columns with a power warning", () => {
  const plan = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 }, fan: true });
  assert.deepEqual(plan.errors, []);
  assert.equal(plan.used, 3);
  assert.equal(plan.column, "Structure-Col-4U");
  assert.deepEqual(plan.levels.map(level => [level.id, level.z, level.devices]), [["lrs75", 0, 1], ["flexMini", 1, 1], ["rpi4b", 2, 2], ["rpi4b", 2.5, 2]]);
  // Every stock wall part is printed chamfered, so it moves from the download list to the generated parts.
  assert.deepEqual(plan.parts, []);
  const qty = Object.fromEntries(plan.corners.filter(part => part.chamfer).map(part => [`${part.file}.step`, part.qty]));
  assert.deepEqual(qty, { "Tray-0.5U-RPi4x2.step": 2 }); // every panel is printed, only the Pi trays are stock
  assert.deepEqual(plan.corners.map(part => [part.file ?? part.id, part.qty]), [["Structure-Col-4U", 4], ["m3-snap-frame", 44], ["corner-strip", 4], ["Structure-Cap-v2", 1], ["Structure-Cap-v2", 1], ["Top-Panel-Fan-120", 1], ["Top-Panel-Slots", 1], ["Tray-0.5U-RPi4x2", 2], ["cable-grommet", 2]]);
  assert.deepEqual(plan.corners.filter(part => part.accent).map(part => part.file), ["Top-Panel-Fan-120"]);
  // The front's spare 1U stays open; each side is one 4U panel, the back 3U over the passthrough.
  assert.deepEqual(plan.shells.map(run => [run.id, run.units, run.mount]), [["shell-left-0", 4, "both"], ["shell-right-0", 4, "both"], ["shell-back-1", 3, "both"]]);
  assert.deepEqual(plan.walls, { left: [{ units: 4, mount: "both" }], right: [{ units: 4, mount: "both" }], back: [{ units: 3, mount: "both" }] });
  assert.deepEqual(plan.trays.map(tray => tray.id), ["lrs75", "flexMini"]);
  // 4 per U of tray front, 4 at the corners of every printed panel and the passthrough: 44 in all.
  // The wall screws are countersunk and sit flush, as are the caps' 16 flange screws.
  const item = id => plan.hardware.find(entry => entry.id === id);
  assert.equal(item("screw-panel").qty, 44 - 16);
  assert.match(item("screw-panel").item, /countersunk.*ISO 10642/);
  assert.equal(item("screw-flange").qty, 16);
  assert.match(item("screw-flange").item, /countersunk/);
  assert.equal(item("nut").qty, 44); // one nut per screw
  assert.match(item("nut").item, /hex nut/);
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
  // 127 mm deep: the floor runs back past the 104 mm starter tray, and past the back stops' fillets.
  const tray = trayPlan("macMiniM4", FAKE_IDS, 0.6);
  const floor = tray.primitives.find(part => part.id.endsWith("floor-extension"));
  assert.ok(floor && floor.parameters.d > 25 && floor.parameters.d < 31, `floor extension ${floor?.parameters.d}`);
  assert.ok(tray.operations.some(op => op.tool === floor.id && op.operation === "join"));
  // The slab alone would hinge on its seam with the stock floor: the back side stops run on as rails
  // that start TRAY_SPLICE mm forward of it, so slab and rail make an L across the seam.
  const rail = tray.primitives.find(part => part.id.endsWith("back-side-left"));
  assert.ok(rail.position[1] - rail.parameters.d / 2 <= STARTER_TRAY.back - TRAY_SPLICE + 1e-9, `rail starts at ${rail.position[1] - rail.parameters.d / 2}`);
});

test("generated trays build as one connected solid on the Microlab starter tray", { timeout: 120000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), "jumpstart-minirack-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const output = join(dir, "kernel.cjs");
  await build({
    stdin: { contents: 'export { initKernel, buildBodies, setAsset } from "./src/kernel.js"; export { resolveNode } from "./src/store.js";', resolveDir: root },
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
  // The Mac Mini tray below needs the 2U face plate, which this rack does not use.
  for (const file of [...assemblyFiles(planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 } })), "Panel-2U-Solid.step"]) {
    const part = await rackAsset(file);
    ids[file] = createHash("sha256").update(part).digest("hex");
    kernel.setAsset(ids[file], "step", new Uint8Array(part));
  }
  const rack = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 } });
  const faceDownTray = rackPartRows(rack).find(row => row.ref === "tray-lrs75");
  const [faceDownFile] = rackPartFiles(faceDownTray);
  const faceDownAsset = ids[faceDownFile];
  const faceDownPlan = rackPartPlan(faceDownTray, ids, {});
  const faceDownDocument = buildModelPlan({
    id: "face-down-tray", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [],
    assets: { [faceDownAsset]: { kind: "step", name: faceDownFile, data: "" } },
  }, faceDownPlan).document;
  assert.equal(faceDownDocument.bodies.length, 1);
  const [faceDownBody] = faceDownDocument.bodies;
  const [faceDownResult] = kernel.buildBodies([{ id: faceDownBody.id, rev: faceDownBody.id, node: kernel.resolveNode(faceDownBody.node, faceDownDocument) }]);
  assert.ok(faceDownResult.mesh, faceDownResult.error);
  const faceDownMesh = faceDownResult.mesh;
  const topology = inspectTriangleMesh(faceDownMesh);
  assert.equal(topology.disconnectedComponents, 1);
  assert.deepEqual([topology.boundaryEdges, topology.nonManifoldEdges, topology.inconsistentWindingEdges], [0, 0, 0]);
  const { min, max } = faceDownMesh.bbox;
  assert.ok(Math.abs(min[2]) < 0.001, `front face on bed: ${min[2]} mm`);
  [199.6, 44.45, 106.7].forEach((size, axis) => assert.ok(Math.abs(max[axis] - min[axis] - size) < 0.01, `print axis ${axis}: ${max[axis] - min[axis]} mm`));
  const faceDownPrint = inspectPrintability(faceDownMesh, { overhangAngle: 45, baseZone: 0.02 });
  assert.ok(faceDownPrint.overhangArea < 0.02, `overhang area: ${faceDownPrint.overhangArea} mm²`);
  const [front] = sampleSolidIntervals(faceDownMesh, { axis: "z", point: [70, -10, 0] }).intervals;
  assert.ok(Math.abs(front[0]) < 0.001 && Math.abs(front[1] - LRS75_FACE_THICKNESS) < 0.02, "the front face matches the side-panel rim without shifting the bed face");
  for (const x of [-89.3, 89.3]) for (const y of [-11.125, 11.125]) {
    assert.deepEqual(sampleSolidIntervals(faceDownMesh, { axis: "z", point: [x, y, 0] }).intervals, [], "the extended panel keeps all four rack holes through");
  }
  const armWidths = z => sampleSolidIntervals(faceDownMesh, { axis: "x", point: [0, 10, z] }).intervals
    .map(([a, b]) => b - a);
  const [leftRoot, rightRoot] = armWidths(4.05), [leftArm, rightArm] = armWidths(4.7);
  assert.ok(leftRoot > leftArm + 0.6 && rightRoot > rightArm + 0.6, "both arm roots taper into the front face");
  const span = (y, z) => sampleSolidIntervals(faceDownMesh, { axis: "x", point: [0, y, z] }).intervals;
  const rootSections = [4.2, 6, 9, 11.3, 12].map(z => span(20.225, z));
  assert.ok(rootSections.every(intervals => intervals.length === 3), "only the three arm roots extend from the front");
  const rootWidth = ([a, b]) => b - a;
  for (let arm = 0; arm < 3; arm++) {
    const widths = rootSections.map(intervals => rootWidth(intervals[arm]));
    assert.ok(widths.slice(1, 4).every((width, i) => width < widths[i] - 0.1), "each root tapers continuously");
    assert.ok(Math.abs(widths[4] - widths[3]) < 0.02, "the taper ends flush with the arm");
  }
  assert.deepEqual(rootSections[1].map(interval => interval.map(value => +value.toFixed(1))),
    [[-52.4, -35.5], [-15.5, 9.5], [35.5, 52.4]], "four triangular gussets widen the roots on their inward sides");
  assert.deepEqual(rootSections.at(-1).map(interval => interval.map(value => +value.toFixed(1))),
    [[-52.4, -40], [-11, 5], [40, 52.4]]);
  for (const y of [-21.975, 21.975]) {
    const [[a, b]] = span(y, 1);
    assert.ok(Math.abs(b - a - 195.1) < 0.02, "the front has a 2.5 mm corner chamfer at each end");
  }
  for (const x of [-50.2, 50.2]) {
    const heights = [5, 20, 30, 34].map(z => {
      const { intervals } = sampleSolidIntervals(faceDownMesh, { axis: "y", point: [x, 0, z] });
      assert.equal(intervals.length, 1, "the sidewall and arm have a continuous section");
      return intervals[0][1] - intervals[0][0];
    });
    assert.ok(heights[0] > 44 && heights.every((h, i) => i === 0 || h < heights[i - 1]), "each sidewall tapers smoothly out of the full-height root");
    const side = sampleSolidIntervals(faceDownMesh, { axis: "z", point: [x, 21, 0] }).intervals;
    assert.equal(side.length, 1, "the short front support remains solid");
    assert.ok(Math.abs(side[0][1] - 34.21) < 0.02, "the outboard support ends on the angled trim");
  }
  for (const depth of [29.2, 84.2]) {
    const at = x => sampleSolidIntervals(faceDownMesh, { axis: "y", point: [x, 0, depth] }).intervals;
    assert.deepEqual(at(-3), [], "both M3 holes pass through the central arm");
    assert.equal(at(0).length, 1, "the central arm surrounds each mounting hole");
    const [seat] = at(0);
    assert.ok(Math.abs(rootWidth(seat) - LRS75_MOUNT.seat) < 0.02, "the measured M3 seat matches its BOM allowance");
  }
  const [leftTransition, , rightTransition] = span(20.625, 38);
  assert.ok([leftTransition, rightTransition].every(tie => Math.abs(rootWidth(tie) - 5.3) < 0.02), "the diagonal ties widen gradually inside the side supports");
  const shoulders = [34, 38, 42, 44.5].map(z => span(20.625, z));
  assert.ok(shoulders.every(section => section.length === 3), "each tip blends into a single diagonal with no isolated slices");
  for (const edge of [section => -section[0][0], section => section[2][1]]) {
    const extents = shoulders.map(edge);
    assert.ok(extents.slice(1).every((width, i) => width < extents[i] - 1), "the outboard silhouette narrows into the diagonal");
  }
  const [leftTie, centreArm, rightTie] = span(20.625, 60);
  assert.ok(leftTie?.[1] < centreArm?.[0] && rightTie?.[0] > centreArm?.[1], "the two ties approach the central arm diagonally");
  for (const y of [19.125, 20.625, 22.125]) {
    const [left, , right] = span(y, 60);
    assert.ok([left, right].every(tie => Math.abs(rootWidth(tie) - 4.3) < 0.02), "the rectangular ties are 4.3 mm wide across their thickness");
  }
  const [seat] = sampleSolidIntervals(faceDownMesh, { axis: "y", point: [0, 0, 60] }).intervals;
  for (const [x, depth] of [[-46, 30], [46, 30], [(leftTie[0] + leftTie[1]) / 2, 60], [(rightTie[0] + rightTie[1]) / 2, 60]]) {
    const [section] = sampleSolidIntervals(faceDownMesh, { axis: "y", point: [x, 0, depth] }).intervals;
    assert.ok(section.every((face, i) => Math.abs(face - seat[i]) < 0.02), "both faces of the supports and ties lie on the 3.2 mm central seat planes");
  }
  assert.equal(span(20.625, 79).length, 1, "both ties connect to the central arm before the rear M3 hole");
  const [rear, ...otherRearSpans] = span(20.225, 100);
  assert.ok(rear?.[0] < -3 && rear[1] > 0 && otherRearSpans.length === 0, "only the central arm reaches the rear");
  for (const y of [-11.125, 11.125]) {
    const screwMouths = z => {
      const [left, middle, right] = sampleSolidIntervals(faceDownMesh, { axis: "x", point: [0, y, z] }).intervals;
      return [middle[0] - left[1], right[0] - middle[1]];
    };
    const [leftMouth, rightMouth] = screwMouths(0.1), [leftBore, rightBore] = screwMouths(2.5);
    assert.ok(leftMouth > leftBore + 1 && rightMouth > rightBore + 1, "the bed-side screw holes have a lead-in");
  }
  const assets = Object.fromEntries(Object.entries(ids).map(([file, id]) => [id, { kind: "step", name: file, data: "" }]));
  const assembly = buildModelPlan({ id: "rack", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets }, rackAssemblyPlan(rack, ids));
  const world = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }, boxes = {};
  const lidTop = 25.15 + 4 * 44.5 + 0.35 + 24.8 + 4;
  let above = 0;
  for (const body of assembly.document.bodies) {
    const [result] = kernel.buildBodies([{ id: body.id, rev: body.id, node: kernel.resolveNode(body.node, assembly.document) }]);
    assert.equal(result.ok, true, `${body.name}: ${result.error}`);
    const v = result.mesh.vertices, m = body.m, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    let diagonal = 0;
    const face = [];
    for (let i = 0; i < v.length; i += 3) {
      const p = [0, 1, 2].map(k => m[k] * v[i] + m[4 + k] * v[i + 1] + m[8 + k] * v[i + 2] + m[12 + k]);
      // A wall point in its wall's outer 4 mm: [distance from the plate's side edge, height].
      const across = Math.abs(p[1]) > 102 ? Math.abs(p[0]) : Math.abs(p[0]) > 102 ? Math.abs(p[1]) : null;
      if (across !== null) face.push([SHELL.width / 2 - across, p[2]]);
      for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
      diagonal = Math.max(diagonal, Math.abs(p[0]) + Math.abs(p[1]));
      // The accent is an inlay, flush: nothing stands above the lid's top face.
      if (p[2] > lidTop + 0.01) above++;
      // The inlay body lies in the lid's top face, round its edge.
      if (body.name === "Lid inlay, accent colour") {
        const fromEdge = Math.min(106 - Math.max(Math.abs(p[0]), Math.abs(p[1])), (212 - CORNER.bevel - Math.abs(p[0]) - Math.abs(p[1])) / Math.SQRT2);
        assert.ok(fromEdge > ACCENT.inset - 0.01 && fromEdge < ACCENT.inset + ACCENT.width + 0.01 && p[2] > lidTop - ACCENT.depth - 0.01, `inlay ${fromEdge} mm in from the edge at ${p[2]}`);
      }
    }
    // The lid in the rack is the lid built alone (one source of truth): its top face stops the chamfer
    // short of every edge, the straight sides and the 45 degree corner faces alike.
    if (/^Top-Panel-Fan-120$/.test(body.name)) {
      const { LID_EDGE } = await import("../shared/minirack.js");
      let topDiagonal = 0, topSide = 0;
      for (let i = 0; i < v.length; i += 3) {
        const p = [0, 1, 2].map(k => m[k] * v[i] + m[4 + k] * v[i + 1] + m[8 + k] * v[i + 2] + m[12 + k]);
        if (p[2] < lidTop - 0.01) continue;
        topDiagonal = Math.max(topDiagonal, Math.abs(p[0]) + Math.abs(p[1])); topSide = Math.max(topSide, Math.abs(p[0]), Math.abs(p[1]));
      }
      assert.ok(topSide < 106 - LID_EDGE.chamfer + 0.05, `rack lid top reaches ${topSide} of 106 at its sides`);
      assert.ok(topDiagonal < 212 - CORNER.bevel - LID_EDGE.chamfer * Math.SQRT2 + 0.05, `rack lid top reaches ${topDiagonal} at its corner faces`);
    }
    // Every vertical edge is one 45 degree bevel: nothing, cap or lid included, sits outside it.
    assert.ok(diagonal < 212 - CORNER.bevel + 0.05, `${body.name} pokes past the corner bevel: ${diagonal}`);
    // Every wall plate between the caps has 45 degree corners, not the stock R 2 rounding.
    if (lo[2] > 25 && hi[2] < 204) for (const [edge, z] of face) assert.ok(edge + Math.min(z - lo[2], hi[2] - z) > CHAMFER - 0.1, `${body.name} corner not chamfered at ${edge}, ${z}`);
    (boxes[body.name] ||= []).push({ lo, hi, diagonal });
    // The cable grommet's flange sits on the back face, proud of the footprint by its thickness.
    if (body.name === "Cable grommet") { assert.ok(hi[1] - 106 <= 1.2 + 1e-6, `grommet proud by ${hi[1] - 106}`); continue; }
    for (let k = 0; k < 3; k++) { world.min[k] = Math.min(world.min[k], lo[k]); world.max[k] = Math.max(world.max[k], hi[k]); }
  }
  assert.equal(above, 0, "nothing stands above the lid");
  assert.ok(assembly.document.bodies.some(body => body.name === "Lid inlay, accent colour"));
  assert.equal(assembly.document.bodies.length, 23); // 2 caps, 4 columns, 4 corner strips, 2 top panels, the lid inlay, 4 trays, the switch's notch cover, both sides, the back and the cable panel, the cable grommet
  // Everything stays inside the 212 mm cap footprint, from the bottom panel to the fan panel.
  for (const k of [0, 1]) assert.ok(world.min[k] > -106.2 && world.max[k] < 106.2, `footprint ${world.min} ${world.max}`);
  assert.ok(Math.abs(world.min[2] + 4) < 0.1 && Math.abs(world.max[2] - (25.15 + 4 * 44.5 + 0.35 + 24.8 + 4)) < 0.2, `height ${world.max[2]}`);
  // The size the Studio shows is the built rack's, floor to lid.
  assert.ok(Math.abs(rack.size.height - (world.max[2] - world.min[2])) < 0.2, `size ${rack.size.height} vs ${world.max[2] - world.min[2]}`);
  // Columns span both caps; each front part stays between the caps.
  for (const column of boxes["Structure-Col-4U"]) assert.ok(Math.abs(column.lo[2] - 5) < 0.1 && column.hi[2] > 203.5);
  // The corner strips carry each corner out to the cap edge on both walls, so no notch shows, from cap to cap.
  for (const cap of boxes["Structure-Cap-v2"]) assert.ok(cap.diagonal > 212 - CORNER.bevel - 0.1, "the cap reaches the bevel");
  const strips = Object.entries(boxes).filter(([name]) => /corner strip/i.test(name)).flatMap(([, list]) => list);
  assert.equal(strips.length, 4, Object.keys(boxes).join(", "));
  for (const strip of strips) {
    assert.ok([0, 1].every(k => Math.abs(strip.lo[k] + 106) < 0.1 || Math.abs(strip.hi[k] - 106) < 0.1), JSON.stringify(strip));
    assert.ok(Math.abs(strip.lo[2] - 24.8) < 0.1 && Math.abs(strip.hi[2] - (25.15 + 4 * 44.5 + 0.35)) < 0.1, JSON.stringify(strip));
  }
  // The Mac Mini is deeper than the starter floor, so its tray grows backwards and must still be one solid.
  // The Mac Mini needs a floor extension, so its depth follows the fit: the device plus 2 × TRAY_FIT and the walls.
  for (const [id, depth] of [["flexMini", 104], ["lrs75", 104], ["macMiniM4", 132.82 + 2 * TRAY_FIT]]) {
    const doc = { id: "rack", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets: { ...assets, [assetId]: { kind: "step", name: STARTER_TRAY.file, data: "" } } };
    const compiled = buildModelPlan(doc, trayPlan(id, { ...ids, [STARTER_TRAY.file]: assetId }));
    assert.equal(compiled.createdBodyIds.length, 1, id);
    const body = compiled.document.bodies.find(entry => entry.id === compiled.createdBodyIds[0]);
    const [result] = kernel.buildBodies([{ id, rev: id, node: kernel.resolveNode(body.node, compiled.document) }]);
    assert.equal(result.ok, true, result.error);
    const mesh = inspectTriangleMesh(result.mesh);
    assert.equal(mesh.disconnectedComponents, 1, id);
    assert.equal(mesh.boundaryEdges, 0, id);
    const size = result.mesh.bbox.max.map((value, axis) => value - result.mesh.bbox.min[axis]);
    assert.ok(Math.abs(size[0] - 199.8) < 0.2 && Math.abs(size[1] - depth) < 0.2, `${id} tray footprint: ${size}`);
    // The face plate closes the slot, so the tray is now a full slot tall and has a port window.
    assert.ok(Math.abs(size[2] - DEVICES[id].units * 44.5) < 0.6, `${id} tray height: ${size}`);
    // The stop fillets add material at the wall roots and no overhang: floor down, the tray hangs
    // exactly as much as it does without them.
    const plain = buildModelPlan(doc, trayPlan(id, { ...ids, [STARTER_TRAY.file]: assetId }, undefined, { gussets: false }));
    const bare = plain.document.bodies.find(entry => entry.id === plain.createdBodyIds[0]);
    const [without] = kernel.buildBodies([{ id: `${id}-plain`, rev: `${id}-plain`, node: kernel.resolveNode(bare.node, plain.document) }]);
    const volume = m => Math.abs(inspectTriangleMesh(m).signedVolume);
    // 4 side fillets over leg + wall and 2 behind the back stops over leg, each GUSSET² / 2 in section;
    // the Mac Mini's floor extension also grows by the fillet's depth.
    const fillets = (4 * (12 + TRAY_WALL) + 2 * 12) * GUSSET ** 2 / 2;
    assert.ok(volume(result.mesh) - volume(without.mesh) > fillets * 0.9, `${id} fillets add ${volume(result.mesh) - volume(without.mesh)} mm³`);
    const overhang = m => inspectPrintability(m).overhangArea;
    assert.ok(overhang(result.mesh) <= overhang(without.mesh) + 0.5, `${id} fillets overhang ${overhang(result.mesh)} vs ${overhang(without.mesh)} mm²`);
    // print-design, wall roots: the inner face of each stop has its gusset too, inside the clearance,
    // when the fit leaves room for one (INNER_GUSSET). 0.1 mm over the floor it reaches gi - 0.1 into
    // the device's space, and 0.1 over gi it is gone. At the default 0.1 mm per side there is no room:
    // the inner face stands square from the floor up, the waiver the plan documents.
    const placed = { vertices: result.mesh.vertices, triangles: result.mesh.triangles, matrix: body.m };
    const half = DEVICES[id].size[0] / 2 + TRAY_FIT, gi = innerGusset(TRAY_FIT), floor = STARTER_TRAY.floorTop;
    const frontStop = STARTER_TRAY.front + TRAY_WALL + TRAY_FIT + 6;
    const edgeAt = z => sampleSolidIntervals(placed, { axis: "x", point: [0, frontStop, z] }).intervals.find(([a, b]) => a < -half && b > -half - 1)?.[1];
    if (gi) assert.ok(Math.abs(edgeAt(floor + 0.1) - (-half + gi - 0.1)) < 0.02, `${id} inner gusset edge ${edgeAt(floor + 0.1)} for face ${-half}`);
    else assert.ok(Math.abs(edgeAt(floor + 0.1) + half) < 0.02, `${id} square inner face at the floor ${edgeAt(floor + 0.1)} for face ${-half}`);
    assert.ok(Math.abs(edgeAt(floor + gi + 0.1) + half) < 0.02, `${id} stop face above the gusset ${edgeAt(floor + gi + 0.1)}`);
    // The front lips are cut away by the face window above the floor, so they need no gusset. A
    // closed face (the supply) has no window: there the plate itself stands in front of them.
    const lip = sampleSolidIntervals(placed, { axis: "y", point: [-(half - 6), 0, floor + 1] }).intervals;
    if (!DEVICES[id].closed) assert.ok(!lip.some(([a, b]) => a < STARTER_TRAY.front + TRAY_WALL && b > STARTER_TRAY.front + 0.1), `${id} lip ${JSON.stringify(lip)}`);
  }

  // Every stock wall part and generated tray takes its screws flush: a 45 degree cone opens each of
  // its holes from the outer face (y min), and face down on the bed the cones add no overhang.
  const sunk = async (label, plan, assetMap, holes) => {
    const doc = () => ({ id: label, seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets: assetMap });
    const without = { ...plan, primitives: plan.primitives.filter(p => !/screw-sinks/.test(p.id)), operations: plan.operations.filter(op => !/screw-sinks/.test(op.id)) };
    const mesh = p => { const compiled = buildModelPlan(doc(), p); assert.equal(compiled.createdBodyIds.length, 1, label);
      const body = compiled.document.bodies.find(entry => entry.id === compiled.createdBodyIds[0]);
      const [built] = kernel.buildBodies([{ id: `${label}-${Math.random()}`, rev: Math.random().toString(), node: kernel.resolveNode(body.node, compiled.document) }]);
      assert.equal(built.ok, true, `${label}: ${built.error}`);
      // Into rack coordinates: a stock panel is imported turned half a turn.
      const v = built.mesh.vertices, m = body.m, w = new Float64Array(v.length);
      for (let i = 0; i < v.length; i += 3) for (let k = 0; k < 3; k++) w[i + k] = m[k] * v[i] + m[4 + k] * v[i + 1] + m[8 + k] * v[i + 2] + m[12 + k];
      const det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
      const t = built.mesh.triangles, triangles = det < 0 ? Uint32Array.from(t, (_, i) => t[i - (i % 3) + [0, 2, 1][i % 3]]) : t;
      const ys = Array.from({ length: w.length / 3 }, (_, i) => w[3 * i + 1]);
      return { vertices: w, triangles, bbox: { min: [0, Math.min(...ys), 0] } }; };
    const cut = mesh(plan), plain = mesh(without);
    assert.equal(inspectTriangleMesh(cut).disconnectedComponents, 1, label);
    const face = cut.bbox.min[1];
    // 3 mm out from a hole's centre the cone (6.7 mm mouth, 45 degrees) starts 0.35 mm below the face.
    for (const [x, z] of holes) {
      const solid = G => sampleSolidIntervals(G, { axis: "y", point: [x + 3.0, face - 5, z + 0.0013] }).intervals.filter(([a]) => a < face + 4.5);
      assert.ok(Math.abs(solid(plain)[0][0] - face) < 0.01, `${label} at ${x}, ${z}: the stock face is solid there`);
      assert.ok(Math.abs(solid(cut)[0][0] - face - 0.35) < 0.05, `${label} at ${x}, ${z}: cone starts ${solid(cut)[0][0] - face} mm in`);
    }
    // Outer face (y min) down on the bed: (x, y, z) -> (x, -z, y).
    const faceDown = m => { const v = m.vertices, w = new Float64Array(v.length); for (let i = 0; i < v.length; i += 3) { w[i] = v[i]; w[i + 1] = -v[i + 2]; w[i + 2] = v[i + 1]; } return { vertices: w, triangles: m.triangles }; };
    const hang = m => inspectPrintability(faceDown(m)).overhangArea;
    assert.ok(hang(cut) <= hang(plain) + 0.5, `${label}: countersinks overhang ${hang(cut)} vs ${hang(plain)} mm²`);
  };
  const grid = (units, first) => Array.from({ length: Math.round(units / 0.5) }, (_, k) => [-89.3, 89.3].map(x => [x, first + k * 22.25])).flat();
  for (const [file, units] of [["Panel-0.5U-Solid", 0.5], ["Panel-1U-Solid", 1], ["Panel-2U-Solid", 2], ["Tray-0.5U-RPi4x2", 0.5]]) {
    const part = await readFile(join(root, "third_party/microlab-2/step", `${file}.step`)), id = createHash("sha256").update(part).digest("hex");
    kernel.setAsset(id, "step", new Uint8Array(part));
    await sunk(file, chamferedPlan(file, { [`${file}.step`]: id }, units), { [id]: { kind: "step", name: `${file}.step`, data: "" } }, grid(units, 11.15));
  }
  await sunk("flexMini tray", trayPlan("flexMini", { ...ids, [STARTER_TRAY.file]: assetId }), { ...assets, [assetId]: { kind: "step", name: STARTER_TRAY.file, data: "" } }, grid(1, 11.125));

  // Each printed panel is one solid plate.
  const mono = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 } });
  assert.deepEqual(mono.shells.map(run => run.name), ["Left panel 4U", "Right panel 4U", "Back panel 3U"]);
  for (const run of mono.shells) {
    const doc = { id: "shell", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets };
    const compiled = buildModelPlan(doc, shellPlan(run, ids));
    assert.equal(compiled.createdBodyIds.length, 1, run.name);
    const body = compiled.document.bodies.find(entry => entry.id === compiled.createdBodyIds[0]);
    const [result] = kernel.buildBodies([{ id: run.id, rev: run.id, node: kernel.resolveNode(body.node, compiled.document) }]);
    assert.equal(result.ok, true, `${run.name}: ${result.error}`);
    const mesh = inspectTriangleMesh(result.mesh);
    assert.equal(mesh.disconnectedComponents, 1, run.name);
    assert.equal(mesh.boundaryEdges, 0, run.name);
    const size = result.mesh.bbox.max.map((value, axis) => value - result.mesh.bbox.min[axis]);
    // One continuous face the height of the run, and no deeper than a panel. An end on a cap stops
    // CAP_FIT short of it: a 4U wall fills the 178.7 mm between the caps but 0.2 mm.
    assert.ok(Math.abs(size[2] - shellFootprint(run)) < 0.01, `${run.name} height ${size}`);
    if (run.units === 4) assert.ok(Math.abs(size[2] - (4 * 44.5 + 0.35 + 0.35 - 2 * 0.1)) < 0.01, `${run.name} height ${size}`);
    assert.ok(Math.abs(size[0] - 199.6) < 0.3, `${run.name} width ${size}`);
    assert.ok(size[1] <= 4.2, `${run.name} depth ${size}`);
  }

  // The planner's default stack, including the half-U blank between the Pi trays.
  {
    const { rackStack, stackAdd } = await import("../shared/minirack.js");
    const stack = stackAdd(rackStack({ rpi4b: 4, flexMini: 1, lrs75: 1 }), { id: "blank", units: 0.5 }, { at: 3 });
    const monoPlan = planRack({ stack });
    assert.deepEqual(monoPlan.errors, []);
    const monoIds = {};
    for (const file of assemblyFiles(monoPlan)) {
      const part = await rackAsset(file);
      monoIds[file] = createHash("sha256").update(part).digest("hex");
      kernel.setAsset(monoIds[file], "step", new Uint8Array(part));
    }
    const monoAssets = Object.fromEntries(Object.entries(monoIds).map(([file, id]) => [id, { kind: "step", name: file, data: "" }]));
    const doc = { id: "mono", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets: monoAssets };
    const built = buildModelPlan(doc, rackAssemblyPlan(monoPlan, monoIds));
    for (const body of built.document.bodies) {
      const [result] = kernel.buildBodies([{ id: body.id, rev: body.id, node: kernel.resolveNode(body.node, built.document) }]);
      assert.equal(result.ok, true, `mono ${body.name}: ${result.error}`);
    }
  }

  // The triangle lands on the real panel face whole: every hole of the wall's field, none dropped,
  // the field as wide and as tall as the points say. Resolved here with the browser's own pattern builder.
  const { ventFields: wallVents, floorGrillePoints, bevelledPlan } = await import("../shared/minirack.js");
  const leftRun = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 } }).shells.find(run => run.side === "left");
  for (const angle of [0, -90, 180]) {
    const doc = { id: "vents", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets };
    const compiled = buildModelPlan(doc, shellPlan(leftRun, ids, { angle, vents: "triangle" }));
    const pattern = compiled.pendingHolePatterns.find(entry => /vents/.test(entry.id ?? entry.operationId));
    const body = compiled.document.bodies.find(entry => entry.id === pattern.bodyId);
    const [result] = kernel.buildBodies([{ id: `vents-${angle}`, rev: `vents-${angle}`, node: kernel.resolveNode(body.node, compiled.document) }]);
    assert.equal(result.ok, true, result.error);
    const generated = buildHolePattern(body, result.mesh, pattern);
    const points = wallVents(199.6, 4 * 44.5 - 0.7, "triangle")[0].points;
    assert.equal(generated.holes, points.length, `angle ${angle}`);
    assert.equal(generated.dropped, 0, `angle ${angle}`);
    // Hex centres in world space: sketch x is U, sketch y is n x U.
    const { o, x, n } = generated.sketch.plane, y = [n[1] * x[2] - n[2] * x[1], n[2] * x[0] - n[0] * x[2], n[0] * x[1] - n[1] * x[0]];
    const local = generated.tool.profiles.map(({ pt }) => [0, 1, 2].map(k => o[k] + x[k] * pt[0] + y[k] * pt[1]));
    const m = body.m, world = local.map(p => [0, 1, 2].map(r => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]));
    const span = k => Math.max(...world.map(p => p[k])) - Math.min(...world.map(p => p[k])), extent = k => Math.max(...points.map(p => p[k])) - Math.min(...points.map(p => p[k]));
    const across = angle === 0 || angle === 180 ? 0 : 1;
    assert.ok(Math.abs(span(across) - extent(0)) < 0.1, `angle ${angle} width span ${span(across)}`);
    assert.ok(Math.abs(span(2) - extent(1)) < 0.1, `angle ${angle} height span ${span(2)}`);
    assert.ok(span(1 - across) < 0.1, `angle ${angle}: holes leave the face plane`);
  }
  // Every panel as printed (vents, the inner recess, the corner screws): every hole lands whole on the
  // real face, none dropped, and the plate stays one piece. Both vent styles.
  for (const vents of ["triangle", "circle"]) for (const run of planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 } }).shells) {
    const angle = { front: 0, left: -90, right: 90, back: 180 }[run.side];
    const doc = { id: "walls", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets };
    const compiled = buildModelPlan(doc, shellPlan(run, ids, { angle, vents }));
    const body = compiled.document.bodies.find(entry => entry.id === compiled.pendingHolePatterns[0].bodyId);
    const [result] = kernel.buildBodies([{ id: run.id, rev: run.id, node: kernel.resolveNode(body.node, compiled.document) }]);
    assert.equal(result.ok, true, result.error);
    assert.equal(inspectTriangleMesh(result.mesh).disconnectedComponents, 1, run.name);
    for (const pattern of compiled.pendingHolePatterns) {
      const generated = buildHolePattern(body, result.mesh, pattern);
      assert.equal(generated.dropped, 0, `${run.name} ${vents} dropped holes`);
      assert.ok(generated.holes > 0);
    }
  }
  // Both triangles point at the rack front (-y): their base stands at the back, so the holes sit, on
  // average, behind the middle of the wall in world space.
  for (const [side, angle] of [["left", -90], ["right", 90]]) {
    const run = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 } }).shells.find(entry => entry.side === side);
    const doc = { id: `point-${side}`, seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets };
    const compiled = buildModelPlan(doc, shellPlan(run, ids, { angle, vents: "triangle" }));
    const field = compiled.pendingHolePatterns.find(pattern => /vents/.test(pattern.id ?? pattern.operationId));
    const body = compiled.document.bodies.find(entry => entry.id === field.bodyId);
    const [result] = kernel.buildBodies([{ id: `point-${side}`, rev: `point-${side}`, node: kernel.resolveNode(body.node, compiled.document) }]);
    const generated = buildHolePattern(body, result.mesh, field);
    const { o, x, n } = generated.sketch.plane, y = [n[1] * x[2] - n[2] * x[1], n[2] * x[0] - n[0] * x[2], n[0] * x[1] - n[1] * x[0]];
    const m = body.m, worldY = generated.tool.profiles.map(({ pt }) => {
      const p = [0, 1, 2].map(k => o[k] + x[k] * pt[0] + y[k] * pt[1]);
      return m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
    });
    assert.ok(worldY.reduce((sum, v) => sum + v, 0) / worldY.length > 10, `${side} triangle points front`);
  }
  // The floor's grille: the slots filled, every hex of the field lands whole on the plate, the floor
  // stays one piece.
  {
    const doc = { id: "floor", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets };
    const compiled = buildModelPlan(doc, bevelledPlan("Top-Panel-Slots", ids, { feet: true }));
    const grille = compiled.pendingHolePatterns.filter(pattern => /floor-grille/.test(pattern.id ?? pattern.operationId));
    assert.equal(grille.length, Math.ceil(floorGrillePoints().length / 200));
    const body = compiled.document.bodies.find(entry => entry.id === grille[0].bodyId);
    const [result] = kernel.buildBodies([{ id: "floor", rev: "floor", node: kernel.resolveNode(body.node, compiled.document) }]);
    assert.equal(result.ok, true, result.error);
    assert.equal(inspectTriangleMesh(result.mesh).disconnectedComponents, 1, "floor");
    let holes = 0;
    for (const pattern of grille) { const generated = buildHolePattern(body, result.mesh, pattern); assert.equal(generated.dropped, 0, "floor grille dropped holes"); holes += generated.holes; }
    assert.equal(holes, floorGrillePoints().length);
  }
  // The back sockets: the inlet and keystone cutouts go through the 1U plate, which stays one piece.
  {
    const doc = { id: "sockets", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets };
    const run = { side: "back", z: 0, units: 1, mount: "both" };
    const volume = io => {
      const compiled = buildModelPlan(doc, shellPlan({ ...run, ...(io ? { io } : {}) }, ids, { angle: 180 }));
      const body = compiled.document.bodies.find(entry => entry.id === compiled.createdBodyIds[0]);
      const [result] = kernel.buildBodies([{ id: "sockets", rev: Math.random().toString(), node: kernel.resolveNode(body.node, compiled.document) }]);
      assert.equal(result.ok, true, result.error);
      const mesh = inspectTriangleMesh(result.mesh);
      assert.equal(mesh.disconnectedComponents, 1, "sockets panel");
      return Math.abs(mesh.signedVolume);
    };
    // 47 × 27.5 and two 14.8 × 16.3 openings through the 1.6 mm field, a little more for the reliefs.
    const removed = volume(null) - volume({ iec: "switched", lan: 2 });
    assert.ok(removed > (47 * 27.5 + 2 * 14.8 * 16.3) * 1.6 && removed < (47 * 27.5 + 2 * 14.8 * 16.3) * 1.6 * 1.25, `sockets removed ${removed} mm3`);
  }

  // The skin covers the stock panel holes, so a shell gets its four corner screw holes cut again,
  // right where the panel holes and the column nuts are.
  for (const angle of [0, -90, 180]) {
    const run = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 } }).shells[0];
    const doc = { id: "screws", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets };
    const compiled = buildModelPlan(doc, shellPlan(run, ids, { angle }));
    const pattern = compiled.pendingHolePatterns.find(entry => entry.id.endsWith("screw-holes"));
    const body = compiled.document.bodies.find(entry => entry.id === pattern.bodyId);
    const [result] = kernel.buildBodies([{ id: `screws-${angle}`, rev: `screws-${angle}`, node: kernel.resolveNode(body.node, compiled.document) }]);
    assert.equal(result.ok, true, result.error);
    const generated = buildHolePattern(body, result.mesh, pattern);
    assert.equal(generated.holes, 4, `angle ${angle}`);
    assert.equal(generated.dropped, 0, `angle ${angle}`);
    const m = body.m;
    {
      const world = generated.mod.at.map(({ p }) => [0, 1, 2].map(r => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]));
      const across = angle === 0 || angle === 180 ? 0 : 1, base = 25.15 + run.z * 44.5;
      for (const p of world) {
        assert.ok(Math.abs(Math.abs(p[across]) - PANEL.spanX / 2) < 0.05, `angle ${angle} across ${p}`);
        const row = p[2] - base;
        assert.ok(Math.abs(row - PANEL.pitchZ / 2) < 0.1 || Math.abs(row - (run.units * 44.5 - PANEL.pitchZ / 2)) < 0.1, `angle ${angle} row ${row}`);
      }
    }
  }

  // The reveal takes material off the show face's edges only: same outside size, less volume.
  {
    const run = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 } }).shells[0];
    for (const angle of [0, -90]) {
      const full = shellPlan(run, ids, { angle });
      const plain = { ...full, primitives: full.primitives.filter(p => !/reveal|groove/.test(p.id)),
        operations: full.operations.filter(op => !/reveal|groove|finish/.test(op.id)) };
      const volume = plan => {
        const doc = { id: "finish", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets };
        const compiled = buildModelPlan(doc, plan);
        const body = compiled.document.bodies.find(entry => entry.id === compiled.createdBodyIds[0]);
        const [result] = kernel.buildBodies([{ id: `finish-${angle}`, rev: Math.random().toString(), node: kernel.resolveNode(body.node, compiled.document) }]);
        assert.equal(result.ok, true, result.error);
        const mesh = inspectTriangleMesh(result.mesh);
        assert.equal(mesh.disconnectedComponents, 1, `finish ${angle}`);
        return { bbox: result.mesh.bbox, volume: Math.abs(mesh.signedVolume) };
      };
      const cut = volume(full), base = volume(plain);
      for (let k = 0; k < 3; k++) assert.ok(Math.abs((cut.bbox.max[k] - cut.bbox.min[k]) - (base.bbox.max[k] - base.bbox.min[k])) < 0.05, `angle ${angle} axis ${k} moved`);
      // Four 0.5 mm reveals round the face: under a tenth of a cm3.
      const removed = base.volume - cut.volume;
      assert.ok(removed > 50 && removed < 300, `angle ${angle} removed ${removed} mm3`);
    }
    // A side shell's grip: a notch through the plate mid-way along its bottom and top edges, half a
    // flat hex 18 mm wide at the edge, its flanks at 60 degrees, 7.8 mm in. A front panel has none.
    const across = (plan, z) => {
      const compiled = buildModelPlan({ id: "grip", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets }, plan);
      const body = compiled.document.bodies.find(entry => entry.id === compiled.createdBodyIds[0]);
      const [result] = kernel.buildBodies([{ id: `grip-${Math.random()}`, rev: Math.random().toString(), node: kernel.resolveNode(body.node, compiled.document) }]);
      assert.equal(result.ok, true, result.error);
      assert.equal(inspectTriangleMesh(result.mesh).disconnectedComponents, 1);
      // Body-local: the plate runs along x from z 0, its outer 1.6 mm field at y -2 to -0.4.
      return sampleSolidIntervals(result.mesh, { axis: "x", point: [0, -1, z] }).intervals;
    };
    for (const angle of [0, -90]) {
      const side = shellPlan({ ...run, side: "right" }, ids, { angle }), h = shellFootprint(run);
      // 1 mm in from each edge, which stands 0.025 mm inside its slot line, where the notch is drawn.
      for (const [z, edge] of [[1, "bottom"], [h - 1, "top"]]) {
        const cut = across(side, z);
        assert.equal(cut.length, 2, `angle ${angle} notch splits the ${edge} edge`);
        const gap = cut[1][0] - cut[0][1], expected = GRIP.width - 2 * 1.025 / Math.sqrt(3);
        assert.ok(Math.abs(gap - expected) < 0.1 && Math.abs(cut[0][1] + cut[1][0]) < 0.05, `angle ${angle} ${edge} notch ${gap} mm wide, expected ${expected}`);
      }
      for (const z of [GRIP.depth + 0.5, h - GRIP.depth - 0.5]) assert.equal(across(side, z).length, 1, `angle ${angle} notch stops ${GRIP.depth} mm in`);
    }
    assert.equal(across(shellPlan({ ...run, side: "front" }, ids), 1).length, 1, "a front panel has no notch");
  }

  // The cable panel: hex notches cut through the top edge, so a moulded plug can pass.
  {
    const build = plan => {
      const doc = { id: "cables", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets };
      const compiled = buildModelPlan(doc, plan);
      assert.equal(compiled.createdBodyIds.length, 1);
      const body = compiled.document.bodies.find(entry => entry.id === compiled.createdBodyIds[0]);
      const [result] = kernel.buildBodies([{ id: "cables", rev: Math.random().toString(), node: kernel.resolveNode(body.node, compiled.document) }]);
      assert.equal(result.ok, true, result.error);
      return result.mesh;
    };
    // A bare panel, to prove the notches actually remove material instead of missing the panel.
    const plain = passthroughPlan({ z: 0, ports: 1 }, ids);
    plain.primitives = plain.primitives.filter(p => p.kind !== "prism");
    plain.operations = plain.operations.filter(op => !/port-/.test(op.id));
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

test("each wall is a list of printed panels, each on screws or magnets, and survives a new device", () => {
  const before = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 } });
  const after = planRack({ counts: { rpi4b: 6, flexMini: 1, lrs75: 1 } });
  // Adding two Pis must not force a side or back reprint: the walls are full height either way.
  const walls = plan => plan.shells.filter(run => run.side !== "front");
  assert.deepEqual(walls(before), walls(after));
  // No stock panel anywhere: the front's spare slot is a printed cover too.
  assert.ok(!after.corners.some(part => part.chamfer && /Panel-\d/.test(part.file)));
  const screws = plan => plan.hardware.filter(entry => entry.id === "screw-panel" || entry.id === "screw-flange").reduce((sum, entry) => sum + entry.qty, 0);
  const nuts = plan => plan.hardware.find(entry => entry.id === "nut").qty;
  assert.equal(screws(before), nuts(before));
  // A split wall: the lower 2U on magnets alone, the upper 2U on both.
  const split = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 }, walls: { left: [{ units: 2, mount: "magnets" }, { units: 2, mount: "both" }] } });
  assert.deepEqual(split.shells.filter(run => run.side === "left").map(run => [run.z, run.units, run.mount, run.wall]), [[0, 2, "magnets", { z: 0, units: 4 }], [2, 2, "both", { z: 0, units: 4 }]]);
  // The magnet half drops its 4 screws, the screwed half brings 4: the same count as one 4U panel.
  assert.equal(screws(split), screws(before));
  const magnets = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 }, walls: { left: [{ units: 4, mount: "magnets" }] } });
  assert.equal(screws(magnets), screws(before) - 4);
  assert.equal(magnets.corners.find(part => part.frame).qty, before.corners.find(part => part.frame).qty - 4);
  const magnetPanel = shellPlan(split.shells.find(run => run.side === "left" && run.mount === "magnets"), {}, { angle: -90 });
  assert.ok(!magnetPanel.operations.some(op => op.id === "screw-holes"));
  assert.ok(magnetPanel.operations.some(op => op.id === "magnet-pockets"));
  // A list that does not fill the wall falls back to one panel per open span, keeping its mount.
  const loose = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 }, walls: { right: [{ units: 1, mount: "magnets" }] } });
  assert.deepEqual(loose.walls.right, [{ units: 4, mount: "magnets" }]);
});

test("a printed side panel is refused when it does not fit the saved printer", () => {
  const counts = { rpi4b: 4, flexMini: 1, lrs75: 1 };
  const a1mini = { name: "A1 mini", width: 180, depth: 180, height: 180, edgeMargin: 2 };
  const p1s = { name: "P1S", width: 256, depth: 256, height: 256, edgeMargin: 2 };
  assert.deepEqual(planRack({ counts, printArea: p1s }).errors, []);
  assert.match(planRack({ counts, printArea: a1mini }).errors[0], /exceeds the usable printer area/);
  // A 6U wall is 267 mm tall: too long for a 256 mm bed even though a 4U one fits.
  assert.match(planRack({ counts, columns: "6U", printArea: p1s }).errors[0], /Left panel 6U/);
});

test("every generated tray closes its slot with a face plate and a port window", () => {
  // The supply's plate stays whole: nothing on its front is used.
  const supply = trayPlan("lrs75", FAKE_IDS, 0.6);
  assert.ok(!supply.primitives.some(part => part.id === "face-window") && !supply.operations.some(op => op.tool === "face-window"));
  for (const id of ["flexMini", "macMiniM4", "zboxCI325"]) {
    const plan = trayPlan(id, FAKE_IDS, 0.6);
    const window = plan.primitives.find(part => part.id === "face-window");
    const faces = plan.operations.filter(op => op.type === "import" && op.id.startsWith("face-"));
    assert.ok(window && faces.length, `${id} face plate`);
    // The plate is a stock panel, not a drawn box, so it carries the stock screw bosses.
    assert.deepEqual(faces.map(op => op.assetId), trayFacePanels(id).map(panel => FAKE_IDS[`${panel.file}.step`]), id);
    assert.ok(faces.every(op => plan.operations.some(join => join.tool === op.id && join.operation === "join")), id);
    // The window is only as big as the device needs, so the screw bosses survive it.
    assert.ok(window.parameters.w > DEVICES[id].size[0] && window.parameters.w < 199.6 - 8, id);
    // It runs out through the plate's top edge, so there is no ceiling to bridge when the tray prints.
    assert.ok(window.position[2] + window.parameters.h > DEVICES[id].units * 44.5, id);
    // The window must be cut, never joined, or the slot would be blanked off.
    assert.ok(plan.operations.some(op => op.tool === window.id && op.operation === "cut"), id);
    assert.ok(!plan.operations.some(op => op.tool === window.id && op.operation === "join"), id);
    // No corner cut-outs: a triangle through the plate only weakens it.
    assert.ok(!plan.primitives.some(part => part.id.includes("chamfer")), id);
  }
});

test("side panels carry the triangle or the hex circle on their outer face, the back and covers stay solid", async () => {
  const { HEX, VENT_STYLES } = await import("../shared/minirack.js");
  assert.deepEqual(Object.keys(VENT_STYLES), ["triangle", "circle", "solid"]);
  const outward = { left: "-x", right: "+x" };
  const holes = op => op.layout.points;
  // Points measured from the slots' middle: a shell end grown to a cap moves its face centre by `lift`.
  const fields = (run, vents) => { const [bottom, top] = shellSpan(run), lift = (bottom + top) / 2 - (25.15 + (run.z + run.units / 2) * 44.5);
    return shellPlan(run, {}, { angle: { front: 0, left: -90, right: 90, back: 180 }[run.side], vents }).operations.filter(op => op.type === "holePattern" && /vents/.test(op.id))
      .map(op => ({ ...op, layout: { ...op.layout, points: op.layout.points.map(([x, y]) => [x, y + lift]) } })); };
  const plan = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 } });
  for (const run of plan.shells) {
    if (run.side === "back" || run.blank) { assert.deepEqual(fields(run, "triangle"), [], run.name); continue; }
    for (const style of ["triangle", "circle"]) {
      const vents = fields(run, style);
      assert.ok(vents.length, `${run.name} ${style}`);
      for (const field of vents) {
        assert.equal(field.shape, "hex");
        assert.equal(field.width, HEX.width);
        // Pointing at the inner face would vent into the rack and leave the show side blank.
        assert.equal(field.face, outward[run.side], run.name);
        assert.equal(field.layout.up, "+z");
        assert.ok(holes(field).length <= 200, `${run.name} ${holes(field).length} holes`);
      }
      // One grid, whole hexes: every pair of centres a pitch apart or more, so every web is 2 mm.
      const all = vents.flatMap(holes);
      const gap = Math.min(...all.flatMap((p, i) => all.slice(i + 1).map(q => Math.hypot(p[0] - q[0], p[1] - q[1]))));
      assert.ok(gap > HEX.pitch - 1e-6, `${run.name} pitch ${gap}`);
    }
    // The triangle's point faces the rack front on both walls: its widest column sits at the back.
    const tri = fields(run, "triangle").flatMap(holes), across = run.side === "right" ? -1 : 1;
    const column = x => tri.filter(p => Math.abs(p[0] * across - x) < 1e-6).length, xs = [...new Set(tri.map(p => p[0] * across))].sort((a, b) => a - b);
    assert.ok(column(xs[0]) > column(xs.at(-1)), `${run.name} triangle points front`);
    assert.deepEqual(fields(run, "solid"), [], run.name);
  }
  // The top U under the lid and its fan stays solid, and no hole stands with fewer than three neighbours.
  const { VENT, ventFields: wallVents } = await import("../shared/minirack.js");
  const wallH = 4 * 44.5 - SHELL.gap, tri = wallVents(SHELL.width, wallH, "triangle").flatMap(field => field.points);
  assert.ok(tri.every(([, y]) => y + HEX.width / 2 <= wallH / 2 - VENT.top + 1e-6), "a hole in the solid top zone");
  for (const p of tri) assert.ok(tri.filter(q => q !== p && Math.hypot(p[0] - q[0], p[1] - q[1]) < HEX.pitch + 1e-6).length >= 3, `lone hole at ${p}`);
  // Every column is symmetric about one hex row line, so each arrow of the shark is symmetric.
  for (const u of [2, 3, 4]) {
    const cols = Map.groupBy(wallVents(SHELL.width, u * 44.5 - SHELL.gap, "triangle").flatMap(field => field.points), ([x]) => x.toFixed(3));
    const centres = new Set([...cols.values()].map(col => { const ys = col.map(([, y]) => y); return ((Math.min(...ys) + Math.max(...ys)) / 2).toFixed(3); }));
    assert.equal(centres.size, 1, `${u}U columns centred on ${[...centres]}`);
  }
  // A wall split into panels keeps one drawing: the halves' holes are the whole wall's, moved into each panel.
  const left = plan.shells.find(run => run.side === "left");
  const whole = fields(left, "triangle").flatMap(holes);
  const halves = [0, 2].flatMap(z => fields({ ...left, z, units: 2 }, "triangle").flatMap(holes).map(([x, y]) => [x, y + (z + 1 - 2) * 44.5]));
  assert.ok(halves.length > 0 && halves.length < whole.length);
  for (const [x, y] of halves) assert.ok(whole.some(([a, b]) => Math.abs(a - x) < 1e-6 && Math.abs(b - y) < 1e-6), `${x}, ${y} is off the wall's grid`);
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
    const run = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 } }).shells.find(entry => entry.side === side);
    const panels = shellPlan(run, ids, { angle }).operations.filter(op => op.type === "import");
    assert.ok(panels.every(op => op.rotation[2] === angle + PANEL.flip), `${side} shell panels turned inward`);
  }
  // The wall screws are M3 countersunk; the only M4 countersunk ones are the fan's, through the
  // lid's DIN 7991 countersinks.
  const hardware = planRack({ counts: { rpi4b: 4, lrs75: 1 }, fan: false }).hardware;
  // The rubber feet are M4 too; nothing else is without the fan.
  assert.ok(!hardware.some(entry => /M4.*countersunk/i.test(entry.item) || (/M4/.test(entry.item) && !/feet/.test(entry.id))));
  const fanned = planRack({ counts: { rpi4b: 4, lrs75: 1 }, fan: true }).hardware;
  assert.match(fanned.find(entry => entry.id === "screw-fan").item, /M4 × 35 countersunk/);
  assert.equal(fanned.find(entry => entry.id === "screw-fan").qty, 4);
  assert.equal(fanned.find(entry => entry.id === "nut-fan").qty, 4);
});

test("the cable panel is the shell plate, 1U, with a chosen number of hex openings", () => {
  const counts = { rpi4b: 4, flexMini: 1, lrs75: 1 };
  const ids = { "Panel-1U-Solid.step": "1".repeat(64) };
  // One opening unless asked otherwise, and the stock magnetic passthrough is gone for good.
  const plan = planRack({ counts });
  assert.equal(plan.passthrough.ports, 1);
  assert.ok(!plan.parts.some(part => /Mag-Passthrough/.test(part.file)));
  assert.ok(!plan.hardware.some(entry => /passthrough/i.test(entry.item)));
  assert.equal(planRack({ counts, back: { kind: "cables", cables: 3 } }).passthrough.ports, 3);
  // A count it cannot make falls back to one; on magnets the panel loses its screw holes.
  assert.equal(planRack({ counts, back: { kind: "cables", cables: 4 } }).passthrough.ports, 1);
  assert.ok(!passthroughPlan({ z: 0, ports: 1, mount: "magnets" }, ids).operations.some(op => op.id === "screw-holes"));
  for (const ports of [1, 2, 3]) {
    const built = passthroughPlan({ z: 0, ports }, ids);
    // The recess stops a 6-line lip short of every notch, so the lead bears on the full 4 mm plate.
    const outline = built.sketches.find(sk => sk.id === "recess-profile").profile.points, top = 25.15 + 0.025 + 44.45;
    for (let i = 0; i < ports; i++) {
      const x = (i - (ports - 1) / 2) * 32, near = outline.filter(([a, b]) => Math.abs(a - x) < 11 + 2.64 + 1e-6 && b < top - 3);
      assert.ok(near.length >= 2 && near.every(([a, b]) => Math.abs(Math.abs(a - x) - (11 + 2.64)) < 1e-6 && Math.abs(top - b - (22 / Math.sqrt(3) + 2.64)) < 1e-6), `notch ${i}: ${JSON.stringify(near)}`);
    }
    // The shell's plate, not a stock panel: 4 corner screws, a magnet each side, no vents.
    assert.ok(!built.operations.some(op => op.type === "import"));
    assert.equal(built.operations.find(op => op.id === "screw-holes").layout.points.length, 4);
    assert.equal(built.operations.find(op => op.id === "magnet-pockets").layout.points.length, 2);
    assert.ok(!built.operations.some(op => /vents/.test(op.id)));
    const notches = built.primitives.filter(part => part.kind === "prism");
    assert.equal(notches.length, ports);
    const panelTop = 25.15 + 44.5;
    for (const notch of notches) {
      assert.equal(notch.parameters.sides, 6);
      // Centred on the panel's top edge: half the hexagon hangs above it, so the notch is open.
      assert.ok(Math.abs(notch.position[2] - panelTop) < 0.01, `notch at ${notch.position[2]} vs edge ${panelTop}`);
      // Deep enough to go clean through the 4 mm panel, centred on it. w and d span the corners
      // (r would be a fillet), so the flats are the cable width apart.
      assert.ok(notch.parameters.h > 4, "notch depth");
      assert.ok(Math.abs(notch.position[1] - notch.parameters.h / 2 - (106 - 4 / 2)) < 0.01, "notch centred on the panel");
      assert.ok(Math.abs(notch.parameters.w * Math.sqrt(3) / 2 - 22) < 0.01 && !notch.parameters.r, "notch width");
      assert.ok(built.operations.some(op => op.tool === notch.id && op.operation === "cut"), notch.id);
    }
    // Neighbouring notches must not run into each other.
    const centres = notches.map(notch => notch.position[0]).sort((a, b) => a - b);
    for (let i = 1; i < centres.length; i++) assert.ok(centres[i] - centres[i - 1] > 22, `notch spacing ${centres}`);
  }
});

test("a blank panel stays where it was put between shelves and prints as a front panel", async () => {
  const { rackStack, stackAdd } = await import("../shared/minirack.js");
  // The user's stack, top down: a Pi shelf, one 0.5U blank, the 2 x Pi shelf, the switch, the supply. It stays 4U.
  const stack = stackAdd(rackStack({ rpi4b: 3, flexMini: 1, lrs75: 1 }), { id: "blank", units: 0.5 }, { at: 3 });
  const plan = planRack({ stack });
  assert.deepEqual(plan.errors, []);
  assert.deepEqual(plan.levels.map(level => [level.label, level.z]), [["Mean Well LRS-75-5 (5 V, 14 A)", 0], ["UniFi Flex Mini (USW-Flex-Mini)", 1],
    ["2 × Raspberry Pi 4 Model B", 2], ["Blank panel 0.5U", 2.5], ["Raspberry Pi 4 Model B", 3]]);
  assert.equal(plan.used, 3.5);
  assert.equal(plan.column, "Structure-Col-4U");
  // The blank is a printed cover in its slot: the shell plate, a 1.6 mm field in its rim, no vents.
  const covers = plan.shells.filter(run => run.blank);
  assert.deepEqual(covers.map(run => [run.id, run.z, run.units]), [["shell-front-2.5", 2.5, 0.5]]);
  // The free 0.5U on top stays open: no cover is added there.
  const front = plan.placements.filter(entry => entry.side === "front");
  assert.equal(front.reduce((sum, entry) => sum + entry.units, 0), 3.5);
  // 4 per U of tray front, 4 at the corners of every printed panel and the passthrough, 2 on a half-U
  // cover: its one screw row, as on the stock 0.5U panel (two rows there would land on one line).
  const hardware = Object.fromEntries(plan.hardware.map(entry => [entry.id, entry.qty]));
  assert.equal(hardware["screw-panel"], 4 * 3 + 2 + 4 * 3 + 4);
  const row = shellPlan(covers[0], {}, { angle: 0 }).operations.find(op => op.id === "screw-holes").layout.points;
  assert.deepEqual(row.map(([a, b]) => [Math.abs(a), b]), [[89.3, 0], [89.3, 0]]);
  // The 3D rack builds each cover in its slot, recessed and without vents.
  const ids = Object.fromEntries([...assemblyFiles(plan), ...Object.keys(FAKE_IDS)].map((file, i) => [file, String(i % 10).repeat(64)]));
  const assembly = rackAssemblyPlan(plan, ids, 0.6, { devices: true });
  for (const run of covers) {
    const built = shellPlan(run, ids, { angle: 0 });
    assert.ok(built.sketches.some(sk => sk.id === "recess-profile") && !built.operations.some(op => /vents/.test(op.id)), run.name);
  }
  assert.ok(assembly.primitives.length <= MCP_PLAN_LIMITS.primitives, `${assembly.primitives.length} primitives`);
  assert.deepEqual(plan.levels.map(level => level.at), [0, 1, 2, 3, 4]);
  assert.deepEqual(plan.counts.rpi4b, 3);
  assert.match(planRack({ stack: [{ id: "blank", units: 0.7 }] }).errors[0], /Blank panel at shelf 1/);
  assert.match(planRack({ stack: [{ id: "rpi4b", devices: 3 }] }).errors[0], /Shelf 1/);
});

test("the stack can be reordered: add in weight order or at a gap, fill a Pi tray, move, remove, sort", async () => {
  const { rackStack, stackAdd, stackMove, stackRemove, stackSorted } = await import("../shared/minirack.js");
  const ids = stack => stack.map(entry => entry.id === "blank" ? `blank ${entry.units}` : `${entry.id} ${entry.devices}`);
  let stack = rackStack({ rpi4b: 3, flexMini: 1, lrs75: 1 });
  assert.deepEqual(ids(stack), ["lrs75 1", "flexMini 1", "rpi4b 2", "rpi4b 1"]);
  // A click fills the half Pi tray, then opens a new one on top.
  stack = stackAdd(stack, { id: "rpi4b" });
  assert.deepEqual(ids(stack), ["lrs75 1", "flexMini 1", "rpi4b 2", "rpi4b 2"]);
  // A second switch goes above the switches, under the Pis; a dropped one goes where it lands.
  assert.deepEqual(ids(stackAdd(stack, { id: "flexMini" })), ["lrs75 1", "flexMini 1", "flexMini 1", "rpi4b 2", "rpi4b 2"]);
  assert.deepEqual(ids(stackAdd(stack, { id: "flexMini" }, { at: 4 })), ["lrs75 1", "flexMini 1", "rpi4b 2", "rpi4b 2", "flexMini 1"]);
  // The supply allows one, so a second is ignored.
  assert.equal(stackAdd(stack, { id: "lrs75" }), stack);
  // Move the switch to the top, then back under the Pis; a move into its own gap changes nothing.
  stack = stackMove(stack, 1, 4);
  assert.deepEqual(ids(stack), ["lrs75 1", "rpi4b 2", "rpi4b 2", "flexMini 1"]);
  assert.equal(stackMove(stack, 1, 2), stack);
  assert.deepEqual(ids(stackMove(stack, 3, 1)), ["lrs75 1", "flexMini 1", "rpi4b 2", "rpi4b 2"]);
  // The planner follows the user's order: the switch shelf is on top and the passthrough still sits at the supply.
  const plan = planRack({ stack });
  assert.deepEqual(plan.errors, []);
  assert.deepEqual(plan.levels.map(level => [level.id, level.z]), [["lrs75", 0], ["rpi4b", 1], ["rpi4b", 1.5], ["flexMini", 2]]);
  assert.equal(plan.placements.find(entry => entry.cables).z, 0);
  // Sorting puts the switch back under the Pis and leaves a blank in its slot.
  const gapped = stackAdd(stack, { id: "blank", units: 0.5 }, { at: 2 });
  assert.deepEqual(ids(stackSorted(gapped)), ["lrs75 1", "flexMini 1", "blank 0.5", "rpi4b 2", "rpi4b 2"]);
  // A supply above lighter shelves is called out; at the bottom it is not.
  assert.match(planRack({ stack: stackMove(stack, 0, 2) }).orderWarning, /supply sits above 1 lighter shelf\. Put it on the bottom shelf/);
  assert.equal(planRack({ stack: [{ id: "blank", units: 0.5 }, ...stack] }).orderWarning, null);
  // The rack's outer size follows the columns the stack needs.
  assert.deepEqual([plan.size.height, planRack({ stack: [...stack, { id: "blank", units: 1 }, { id: "zboxCI325", devices: 1 }] }).size.height], [236.3, 325.3]);
  // Taking one Pi off a full tray leaves the tray; the last one takes the shelf.
  assert.deepEqual(ids(stackRemove(stackRemove(stack, 1), 1)), ["lrs75 1", "rpi4b 2", "flexMini 1"]);
  assert.deepEqual(ids(stackRemove(gapped, 2)), ids(stack));
});

test("free front height stays open: a shelf can move into it and leave a gap behind", async () => {
  const { stackDrop, stackMove, stackOpen, readRackRecipe } = await import("../shared/minirack.js");
  const ids = stack => stack.map(entry => entry.id === "gap" ? `gap ${entry.units}` : `${entry.id} ${entry.devices}`);
  const stack = [{ id: "lrs75", devices: 1 }, { id: "flexMini", devices: 1 }, { id: "rpi4b", devices: 2 }, { id: "rpi4b", devices: 2 }];
  // A 3U stack in 4U columns: no cover is added over the free 1U.
  assert.equal(planRack({ stack }).placements.some(e => e.side === "front" && e.z >= 3), false);
  // The top Pi tray moves up into the free height; its old slot stays open and gets no part.
  const up = stackDrop(stack, 3, 3);
  assert.deepEqual(ids(up), ["lrs75 1", "flexMini 1", "rpi4b 2", "gap 0.5", "rpi4b 2"]);
  const plan = planRack({ stack: up });
  assert.deepEqual(plan.errors, []);
  assert.deepEqual(plan.levels.map(level => [level.id, level.z]), [["lrs75", 0], ["flexMini", 1], ["rpi4b", 2], ["gap", 2.5], ["rpi4b", 3]]);
  assert.deepEqual(plan.placements.filter(e => e.side === "front").map(e => e.z), [0, 1, 2, 3]);
  // A drop onto another shelf is refused; moving back down closes the gap, and no gap is kept on top.
  assert.equal(stackDrop(up, 4, 2), up);
  assert.deepEqual(ids(stackMove(up, 4, 3)), ids(stack));
  // Removing a shelf leaves it open; removing the gap closes it.
  const opened = stackOpen(stack, 1);
  assert.deepEqual(ids(opened), ["lrs75 1", "gap 1", "rpi4b 2", "rpi4b 2"]);
  assert.deepEqual(ids(stackOpen(opened, 1)), ["lrs75 1", "rpi4b 2", "rpi4b 2"]);
  assert.deepEqual(ids(stackOpen(stack, 3)), ["lrs75 1", "flexMini 1", "rpi4b 2"]);
  // A saved gap reads back; a bad one does not.
  assert.deepEqual(readRackRecipe({ stack: up }).stack, up);
  assert.equal(readRackRecipe({ stack: [{ id: "gap", units: 0.3 }] }), null);
});

test("the heaviest rack stays inside one plan's primitive and operation budget", () => {
  const plan = planRack({ counts: { macMiniM4: 1, lrs75: 1, flexMini: 2 }, columns: "6U", fan: true });
  assert.deepEqual(plan.errors, []);
  const ids = Object.fromEntries([...assemblyFiles(plan), ...Object.keys(FAKE_IDS)].map((file, i) => [file, String(i % 10).repeat(64)]));
  const assembly = rackAssemblyPlan(plan, ids);
  assert.ok(assembly.primitives.length <= MCP_PLAN_LIMITS.primitives, `${assembly.primitives.length} primitives`);
  assert.ok(assembly.operations.length <= MCP_PLAN_LIMITS.operations, `${assembly.operations.length} operations`);
  // Identical corner trims are shared: one for the two caps, consumed only by its last use. The lid's
  // and the floor's carry their edge chamfers, so each is its own (shareCornerTrim shares only identical trims).
  const trims = assembly.primitives.filter(p => p.id.endsWith("corner-trim"));
  assert.equal(trims.length, 3);
  const plain = trims.find(p => !p.parameters.c), chamfered = trims.filter(p => p.parameters.c);
  const uses = assembly.operations.filter(op => op.tool === plain.id);
  assert.ok(uses.length >= 2 && uses.slice(0, -1).every(op => op.keepTool) && !uses.at(-1).keepTool);
  assert.equal(chamfered.length, 2);
  for (const trim of chamfered) assert.equal(assembly.operations.filter(op => op.tool === trim.id).length, 1);
});

test("the default rack links the repeated finished STEP columns and Pi tray", () => {
  const rack = planRack({ stack: [
    { id: "lrs75", devices: 1 }, { id: "flexMini", devices: 1 },
    { id: "rpi4b", devices: 2 }, { id: "blank", units: 0.5 }, { id: "rpi4b", devices: 2 },
  ] });
  const ids = Object.fromEntries(assemblyFiles(rack).map((file, i) => [file, String(i + 1).padStart(64, "0")]));
  const assets = Object.fromEntries(Object.entries(ids).map(([name, id]) => [id, { name, kind: "step" }]));
  const plan = rackAssemblyPlan(rack, ids);
  const { document, featureBodyIds } = buildModelPlan({ id: "rack", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets }, plan);
  const linked = document.bodies.filter(body => body.node.t === "instance");
  assert.equal(linked.length, 4);
  const placements = plan.operations.filter(op => op.type === "addInstance");
  for (const op of placements) {
    const body = linked.find(b => b.id === featureBodyIds[op.id]);
    const source = document.bodies.find(b => b.id === body.node.definitionBodyId);
    assert.equal(source.id, featureBodyIds[op.definitionBodyId]);
    assert.equal(source.node.t, "step");
    assert.ok(source.node.mods.length >= 3);
    assert.deepEqual(body.m.slice(12, 15), op.position);
  }
  assert.equal(new Set(linked.map(body => body.node.definitionBodyId)).size, 2);
  assert.deepEqual(placements.filter(op => op.name.startsWith("Structure-Col")).map(op => op.rotation[2]), [90, 180, -90]);
});

test("the chosen vent style reaches the 3D rack and every style stays inside the budget", async () => {
  const { VENT_STYLES } = await import("../shared/minirack.js");
  const plan = planRack({ counts: { macMiniM4: 1, lrs75: 1, flexMini: 2 }, columns: "6U", fan: true });
  const ids = Object.fromEntries([...assemblyFiles(plan), ...Object.keys(FAKE_IDS)].map((file, i) => [file, String(i % 10).repeat(64)]));
  const vents = style => JSON.stringify(rackAssemblyPlan(plan, ids, 0.6, { devices: true, vents: style }).operations.filter(op => op.type === "holePattern" && op.shape === "hex"));
  const seen = new Set();
  for (const style of Object.keys(VENT_STYLES)) {
    const assembly = rackAssemblyPlan(plan, ids, 0.6, { devices: true, vents: style });
    assert.ok(assembly.primitives.length <= MCP_PLAN_LIMITS.primitives && assembly.operations.length <= MCP_PLAN_LIMITS.operations, `${style}: ${assembly.primitives.length} primitives, ${assembly.operations.length} operations`);
    seen.add(vents(style));
  }
  assert.equal(seen.size, Object.keys(VENT_STYLES).length);
});

test("screw lengths match the measured panel, cap flange, foot and fan joints", async () => {
  const { JOINTS, screwFit, fastenerPlan, costRows, FEET } = await import("../shared/minirack.js");
  const ok = (joint, length) => screwFit(JOINTS[joint], length).ok;
  assert.deepEqual([6, 8, 10, 12].map(length => ok("panel", length)), [false, false, true, true]);
  assert.match(screwFit(JOINTS.panel, 6).note, /short of the nut/);
  assert.match(screwFit(JOINTS.panel, 8).note, /grips 1\.3/);
  assert.deepEqual([6, 8, 10, 12].map(length => ok("cap", length)), [false, true, false, false]);
  assert.match(screwFit(JOINTS.cap, 10).note, /bottoms on the column/);
  const plan = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 } });
  assert.match(plan.hardware.find(entry => entry.id === "screw-panel").item, /M3 × 10/);
  assert.equal(plan.hardware.find(entry => entry.id === "screw-cap").qty, 4);
  assert.match(plan.hardware.find(entry => entry.id === "screw-lid").item, /M3 × 8 countersunk/);
  // The foot nut now bears on the cap plate. Keep the existing M4 × 20 screws.
  assert.deepEqual([14, 16, 20].map(length => ok("feet", length)), [false, true, true]);
  assert.equal(JOINTS.feet.length, FEET.screw);
  assert.deepEqual([30, 35].map(length => ok("fan", length)), [false, true]);
  assert.match(screwFit(JOINTS.fan, 35).note, /2\.8 mm past the nut/);
  // DIN 7991 M4 threads only the last 14 mm: an M4 x 50 would leave the nut on the plain shank.
  assert.match(screwFit(JOINTS.fan, 50).note, /cannot tighten/);
  assert.match(planRack({ counts: { rpi4b: 4, lrs75: 1 }, fan: true }).hardware.find(entry => entry.id === "screw-fan").item, /M4 × 35/);
  assert.throws(() => fastenerPlan("feet", 20), /M3 joints only/);
  // One screw for two uses: the shopping list totals it on the first row and the copied text once.
  const { hardwareRows, shoppingText } = await import("../shared/minirack.js");
  const sixU = planRack({ counts: { rpi4b: 4, flexMini: 1 }, columns: "6U" });
  const rows = hardwareRows(sixU), m3 = rows.filter(row => /M3 × 10 countersunk/.test(row.name));
  assert.deepEqual(m3.map(row => row.buy), [m3[0].qty + m3[1].qty, null]);
  assert.equal(rows.indexOf(m3[1]), rows.indexOf(m3[0]) + 1);
  assert.equal(shoppingText(sixU).split("\n").filter(line => /M3 × 10 countersunk/.test(line)).length, 1);
  assert.match(shoppingText(sixU), new RegExp(`^${m3[0].buy} × M3 × 10 countersunk screw \\(ISO 10642`, "m"));
  const sample = fastenerPlan("panel", 10);
  // M3 x 10 countersunk: head flush in the panel's sink, the tip 0.9 mm past the nut.
  assert.ok(sample.primitives.some(p => p.id === "panel-sink") && sample.primitives.find(p => p.id === "screw").kind === "cone");
  assert.match(screwFit(JOINTS.panel, 10).note, /0\.9 mm past the nut/);
  assert.ok(sample.primitives.some(p => p.id === "nut") && sample.primitives.some(p => p.id === "screw"));
  const cost = costRows(plan, 1234.4, { filament: "20", nut: "0.02", "screw-panel": "0.05" });
  assert.equal(cost.rows[0].qty, 1.234);
  assert.equal(cost.rows.find(row => row.id === "screw-cap").price, null);
  assert.ok(Math.abs(cost.total - (1.234 * 20 + 44 * 0.02 + 28 * 0.05)) < 1e-9);
});

test("device dummies sit at datasheet size: Pis on the stock standoffs, the fan under the lid", async () => {
  const { deviceDummies, PI_TRAY, FAN } = await import("../shared/minirack.js");
  // Raspberry Pi 4 drawing: 49 x 58 mm hole pattern, holes 3.5 mm in from the edges, 85 x 56 board.
  assert.equal(PI_TRAY.boardY[1] - PI_TRAY.boardY[0], 85);
  // Standoff centres read from the tray STEP: x ±21.38 and ±70.38, y -78.88 and -20.88.
  assert.deepEqual([PI_TRAY.boardX - 49 / 2, PI_TRAY.boardX + 49 / 2].map(v => +v.toFixed(2)), [21.38, 70.38]);
  assert.deepEqual([PI_TRAY.boardY[1] - 3.5 - 58, PI_TRAY.boardY[1] - 3.5].map(v => +v.toFixed(2)), [-78.88, -20.88]);
  assert.ok(Math.abs(PI_TRAY.boardX * 2 - 56 - (2 * 21.38 - 7)) < 1e-9); // 3.5 mm edge margin on the inner side too
  const plan = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 } });
  const { primitives, operations } = deviceDummies(plan);
  const pis = primitives.filter(p => /Raspberry/.test(p.name));
  assert.equal(pis.length, 2); // one box per tray, the second board is a pattern copy
  assert.equal(operations.filter(op => op.type === "pattern" && /^device-\d+-pair$/.test(op.id)).length, 2);
  // Screw holes from the makers' drawings. The Pi's land on the stock standoff centres above,
  // for the first board and, through the pair pattern, the second.
  const pi = pis[0].id, piHoles = primitives.filter(p => p.id.startsWith(`${pi}-hole`));
  assert.deepEqual(piHoles.map(p => [+p.position[0].toFixed(2), +p.position[1].toFixed(2), p.parameters.w]), [[-70.38, -20.88, 2.7], [-70.38, -78.88, 2.7]]);
  assert.ok(operations.some(op => op.source === `${pi}-hole-1` && op.spacing === 49));
  const cutsBefore = operations.findIndex(op => op.id === `${pi}-pair`);
  assert.ok(operations.findIndex(op => op.target === pi && op.type === "combine") < cutsBefore, "holes are cut before the second board is copied");
  // Noctua: 4.3 mm on 105 mm, right through the frame, where the lid's countersinks are.
  const fanHoles = primitives.filter(p => p.id.startsWith("device-fan-hole"));
  assert.deepEqual(fanHoles.map(p => [p.position[0], p.position[1], p.parameters.w]), [[-52.5, -52.5, 4.3], [-52.5, 52.5, 4.3]]);
  assert.ok(fanHoles.every(p => p.parameters.h === 26));
  // LRS-75 bottom: 2 x M3 55 mm apart, at most 3 mm deep, and the 3.5 mm flange hole.
  const lrsBox = primitives.find(p => /LRS-75/.test(p.name)), lrsHoles = primitives.filter(p => p.id.startsWith(`${lrsBox.id}-`));
  assert.deepEqual(lrsHoles.map(p => [+(p.position[0] - lrsBox.position[0]).toFixed(2), +(p.position[1] - lrsBox.position[1]).toFixed(2), p.parameters.w, p.parameters.h]), [[-3, -26, 3, 4], [43, 45, 3.5, 4]]);
  assert.ok(operations.some(op => op.source === `${lrsBox.id}-hole-1` && op.axis === "Y" && op.spacing === 55));
  assert.deepEqual(pis[0].parameters, { w: 56.5, d: 85.6, h: 17 });
  const fan = primitives.find(p => p.id === "device-fan");
  assert.deepEqual(fan.parameters, { w: 120, d: 120, h: 25 });
  assert.ok(Math.abs(fan.position[2] + 25 - 230.3) < 1e-9); // under the grille of a 4U rack's lid
  const lrs = primitives.find(p => /LRS-75/.test(p.name));
  assert.deepEqual(lrs.parameters, { w: 97, d: 99, h: 30 });
  // A full rack has no room left: the boxes are dropped rather than breaking the plan.
  const heavy = planRack({ counts: { macMiniM4: 1, lrs75: 1, flexMini: 2 }, columns: "6U", fan: true });
  assert.ok(deviceDummies(heavy, 0.6, 1).skipped > 1);
  const ids = Object.fromEntries([...assemblyFiles(plan), ...Object.keys(FAKE_IDS)].map((file, i) => [file, String(i % 10).repeat(64)]));
  const assembly = rackAssemblyPlan(plan, ids, 0.6, { devices: true });
  assert.ok(assembly.primitives.length <= MCP_PLAN_LIMITS.primitives && assembly.primitives.some(p => p.id === "device-fan"));
});

test("the corner fit test: strip slides in the column groove with clearance and prints bevel down without supports", { timeout: 120000 }, async t => {
  const { cornerCouponPlan, STRIP, COUPON, NUT_TRAP } = await import("../shared/minirack.js");
  // Dovetail sizes against the 3d-model print rules: neck at least 2 mm, 1 mm or more of column wall.
  const g = STRIP.clearance, k = Math.SQRT1_2;
  assert.ok(STRIP.neck >= 2);
  assert.ok(STRIP.head > STRIP.neck + 2 * g, "the head must not pull through the groove's neck");
  assert.ok((STRIP.neckDepth - (STRIP.neck / 2 + g)) * k >= 1.1 && (STRIP.flareDepth - (STRIP.head / 2 + g)) * k >= 1.1, "column wall beside the groove");
  const dir = await mkdtemp(join(tmpdir(), "jumpstart-coupon-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const output = join(dir, "kernel.cjs");
  await build({
    stdin: { contents: 'export { initKernel, buildBodies, setAsset } from "./src/kernel.js"; export { resolveNode } from "./src/store.js";', resolveDir: root },
    bundle: true, platform: "node", format: "cjs", outfile: output, logLevel: "error",
    alias: { replicad: join(root, "third_party/replicad/src/index.ts"), "opentype.js": join(root, "third_party/opentype.js/dist/opentype.module.js"),
      flatbush: join(root, "third_party/flatbush/index.js"), flatqueue: join(root, "third_party/flatqueue/index.js") },
  });
  const kernel = createRequire(import.meta.url)(output);
  await kernel.initKernel(opencascade, gunzipSync(await readFile(join(root, "src/occt-gz.wasm"))));
  const bytes = await readFile(join(root, "third_party/microlab-2/step/Structure-Col-4U.step"));
  const assetId = createHash("sha256").update(bytes).digest("hex");
  kernel.setAsset(assetId, "step", new Uint8Array(bytes));
  const doc = { id: "coupon", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets: { [assetId]: { kind: "step", name: "Structure-Col-4U.step", data: "" } } };
  // The groove's head is cut STRIP.headGrowth narrower than drawn, because it prints that much wider
  // (measured). The clearance below is checked on the groove as it prints, so build it without that.
  const groove = growth => { const saved = STRIP.headGrowth; STRIP.headGrowth = growth;
    try { return cornerCouponPlan({ "Structure-Col-4U.step": assetId }); } finally { STRIP.headGrowth = saved; } };
  const width = plan => { const pts = plan.sketches.find(sk => /groove-profile/.test(sk.id)).profile.points, k = Math.SQRT1_2;
    const v = pts.map(([x, y]) => (x - y) * k); return Math.max(...v) - Math.min(...v); };
  assert.ok(Math.abs(width(groove(0)) - width(groove(STRIP.headGrowth)) - STRIP.headGrowth) < 1e-6, "the groove's head is cut narrower by the measured growth");
  const compiled = buildModelPlan(doc, groove(0));
  assert.equal(compiled.document.bodies.length, 2);
  const meshes = {};
  for (const body of compiled.document.bodies) {
    const [result] = kernel.buildBodies([{ id: body.id, rev: body.id, node: kernel.resolveNode(body.node, compiled.document) }]);
    assert.equal(result.ok, true, `${body.name}: ${result.error}`);
    const checked = inspectTriangleMesh(result.mesh);
    assert.equal(checked.disconnectedComponents, 1, body.name);
    assert.equal(checked.boundaryEdges, 0, body.name);
    const v = result.mesh.vertices, m = body.m, w = new Float64Array(v.length);
    for (let i = 0; i < v.length; i += 3) for (let r = 0; r < 3; r++) w[i + r] = m[r] * v[i] + m[4 + r] * v[i + 1] + m[8 + r] * v[i + 2] + m[12 + r];
    meshes[/strip/i.test(body.name) ? "strip" : "column"] = { v: w, t: result.mesh.triangles };
  }
  // Material intervals along a line parallel to X (axis 0) or Y (axis 1) at height z.
  const cast = (mesh, axis, other, z) => {
    const u = 1 - axis, hits = [], V = mesh.v, T = mesh.t;
    for (let i = 0; i < T.length; i += 3) {
      const A = T[i] * 3, B = T[i + 1] * 3, C = T[i + 2] * 3;
      const au = V[A + u] - other, aw = V[A + 2] - z, bu = V[B + u] - other, bw = V[B + 2] - z, cu = V[C + u] - other, cw = V[C + 2] - z;
      const d1 = au * bw - aw * bu, d2 = bu * cw - bw * cu, d3 = cu * aw - cw * au;
      if (!((d1 >= 0 && d2 >= 0 && d3 >= 0) || (d1 <= 0 && d2 <= 0 && d3 <= 0))) continue;
      const sum = d1 + d2 + d3; if (Math.abs(sum) < 1e-12) continue;
      hits.push((d2 * V[A + axis] + d3 * V[B + axis] + d1 * V[C + axis]) / sum);
    }
    hits.sort((a, b) => a - b);
    const out = []; for (let i = 0; i + 1 < hits.length; i += 2) out.push([hits[i], hits[i + 1]]);
    return out;
  };
  // Across the whole joint, mid height: the strip never overlaps the column, and the tightest gap is the clearance.
  const z = COUPON.bottom + COUPON.length / 2;
  let tightest = Infinity, samples = 0;
  for (let other = -106; other <= -95; other += 0.05) for (const axis of [0, 1]) {
    const spans = [...cast(meshes.strip, axis, other, z).map(s => [...s, "s"]), ...cast(meshes.column, axis, other, z).map(s => [...s, "c"])].sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < spans.length; i++) {
      if (spans[i][2] === spans[i - 1][2]) continue;
      const gap = spans[i][0] - spans[i - 1][1];
      assert.ok(gap > -1e-6, `strip and column overlap at axis ${axis}, ${other.toFixed(2)}: ${gap}`);
      tightest = Math.min(tightest, gap); samples++;
    }
  }
  assert.ok(samples > 50, `${samples} strip-to-column gaps sampled`);
  assert.ok(tightest >= g - 0.02, `tightest gap ${tightest}`);
  // Print pose: bevel face on the bed. No face that looks downward is steeper than 45 degrees from vertical.
  const down = [-k, -k, 0], V = meshes.strip.v, T = meshes.strip.t;
  const depth = P => V[P] * down[0] + V[P + 1] * down[1];
  let bed = -Infinity; for (let i = 0; i < V.length; i += 3) bed = Math.max(bed, depth(i));
  let worst = 0;
  for (let i = 0; i < T.length; i += 3) {
    const A = T[i] * 3, B = T[i + 1] * 3, C = T[i + 2] * 3;
    const e1 = [V[B] - V[A], V[B + 1] - V[A + 1], V[B + 2] - V[A + 2]], e2 = [V[C] - V[A], V[C + 1] - V[A + 1], V[C + 2] - V[A + 2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], len = Math.hypot(...n);
    if (len < 1e-12) continue;
    const facing = (n[0] * down[0] + n[1] * down[1] + n[2] * down[2]) / len;
    const onBed = facing > 0.999 && [A, B, C].every(P => Math.abs(depth(P) - bed) < 0.01);
    if (!onBed && facing > 0) worst = Math.max(worst, facing);
  }
  assert.ok(worst <= Math.cos(Math.PI / 4) + 1e-6, `steepest downward face is ${(Math.acos(worst) * 180 / Math.PI).toFixed(1)} degrees from the bed`);

  // The calibration plate: every piece sits on the bed (z = 0) in its print pose, apart from the others.
  const { calibrationPlan } = await import("../shared/minirack.js");
  const plateIds = { "Structure-Col-4U.step": assetId }, plateAssets = { ...doc.assets };
  for (const file of ["Top-Panel-Slots.step", "Top-Panel-Fan-120.step", "Structure-Cap-v2.step", M3_SNAP_SEAT_FILE]) {
    const part = await rackAsset(file);
    plateIds[file] = createHash("sha256").update(part).digest("hex");
    plateAssets[plateIds[file]] = { kind: "step", name: file, data: "" };
    kernel.setAsset(plateIds[file], "step", new Uint8Array(part));
  }
  const plate = buildModelPlan({ ...doc, id: "plate", assets: plateAssets }, calibrationPlan(plateIds));
  assert.equal(plate.document.bodies.length, 19); // fit gauge bar and key, grommet, notch slice, lid corner and ring corner, column slice, three strips, lying slice, nut block, plate, floor and cap foot points, joint column end and cap corner, two magnet pieces
  const boxes = [];
  for (const body of plate.document.bodies) {
    const [result] = kernel.buildBodies([{ id: `plate-${body.id}`, rev: `plate-${body.id}`, node: kernel.resolveNode(body.node, plate.document) }]);
    assert.equal(result.ok, true, `${body.name}: ${result.error}`);
    // The lid's inlay is the ring corner and the scales in it, in pieces by design.
    if (body.name !== "Lid inlay, accent colour") assert.equal(inspectTriangleMesh(result.mesh).disconnectedComponents, 1, body.name);
    const v = result.mesh.vertices, m = body.m, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    if (body.id === plate.featureBodyIds["lying-column"]) {
      // Sample the finished STEP Boolean in rack coordinates: the 4U's real M3 snap seat on each leg at
      // the third panel row, its floor 2.45 mm of wall as in the full lying column.
      const mesh = { vertices: Float64Array.from(v, (value, i) => value + [-91.8, -91.8, 5][i % 3]), triangles: result.mesh.triangles };
      for (const [axis, x, y] of [["y", -93, -100], ["x", -100, -93]]) {
        const floor = sampleSolidIntervals(mesh, { axis, point: [x, y, 80.725] }).intervals[0];
        assert.ok(floor && Math.abs((floor[1] - floor[0]) - 2.45) < 0.02, `lying ${axis} snap seat floor: ${floor}`);
      }
      // The mouth's corner-side edge carries a 0.6 mm 45 degree lead-in: 0.3 mm past it the leg ends 0.3 mm
      // short of its inner face. It runs the frame's 10.2 mm, so the bridge it makes is no longer than that,
      // then fades out over the ramps' 0.475 mm (0.1 mm into the fade it is already shallower) with no step.
      for (const [axis, x, y] of [["y", -93.8, -100], ["x", -100, -93.8]]) for (const [dz, end] of [[0, -97.1], [4.9, -97.1], [5.6, -96.8]]) {
        const leg = sampleSolidIntervals(mesh, { axis, point: [x, y, 80.725 + dz] }).intervals[0];
        assert.ok(leg && Math.abs(leg[1] - end) < 0.02, `lying ${axis} snap seat lead-in ${dz} mm along: ${leg}`);
      }
      for (const [axis, x, y] of [["y", -93.8, -100], ["x", -100, -93.8]]) {
        const leg = sampleSolidIntervals(mesh, { axis, point: [x, y, 80.725 + 5.2] }).intervals[0];
        assert.ok(leg && leg[1] > -97.1 + 0.05 && leg[1] < -96.8 - 0.05, `lying ${axis} snap seat lead-in fades: ${leg}`);
      }
    }
    if (body.id === plate.featureBodyIds["lying-column"]) {
      // The turned trial: the seat a quarter turn about its bore, on narrower feet.
      const turned = buildModelPlan({ ...doc, id: "turned", assets: plateAssets }, calibrationPlan(plateIds, ["lyingTurned"]));
      const tb = turned.document.bodies.find(b => b.id === turned.featureBodyIds["turned-column"]);
      const [tr] = kernel.buildBodies([{ id: "turned", rev: "turned", node: kernel.resolveNode(tb.node, turned.document) }]);
      assert.equal(tr.ok, true, tr.error);
      assert.equal(inspectTriangleMesh(tr.mesh).disconnectedComponents, 1, "turned slice is one piece");
      const tm = { vertices: Float64Array.from(tr.mesh.vertices, (value, i) => value + [-91.8, -91.8, 5][i % 3]), triangles: tr.mesh.triangles };
      const leg = (axis, x, y, dz) => sampleSolidIntervals(tm, { axis, point: [x, y, 80.725 + dz] }).intervals[0];
      for (const [axis, at] of [["y", (u, v) => [u, v]], ["x", (u, v) => [v, u]]]) {
        // Across the leg the mouth now reaches 84.5 (the upright seat stops at 85.1): the same 2.45 mm floor there.
        const floor = leg(axis, ...at(-84.5, -100), 0);
        assert.ok(floor && Math.abs(floor[1] - floor[0] - 2.45) < 0.02, `turned ${axis} floor at the leg end side: ${floor}`);
        // Along the column it is 8.4 mm: 4.6 mm off the row the wall is whole.
        const wall = leg(axis, ...at(-89.3, -100), 4.6);
        assert.ok(wall && Math.abs(wall[1] + 96.8) < 0.02, `turned ${axis} wall beside the mouth: ${wall}`);
      }
      // The narrow feet still cut a flat on the leg ends' round: the slice stands on the bed, not on a line.
      const tv = tr.mesh.vertices, m = tb.m;
      let bottom = Infinity, flat = 0;
      for (let i = 0; i < tv.length; i += 3) bottom = Math.min(bottom, m[2] * tv[i] + m[6] * tv[i + 1] + m[10] * tv[i + 2] + m[14]);
      for (let i = 0; i < tv.length; i += 3) if (m[2] * tv[i] + m[6] * tv[i + 1] + m[10] * tv[i + 2] + m[14] - bottom < 0.01) flat++;
      assert.ok(Math.abs(bottom) < 0.01 && flat >= 8, `turned slice bottom ${bottom}, ${flat} vertices on the bed`);
    }
    for (let i = 0; i < v.length; i += 3) for (let r = 0; r < 3; r++) {
      const w = m[r] * v[i] + m[4 + r] * v[i + 1] + m[8 + r] * v[i + 2] + m[12 + r];
      lo[r] = Math.min(lo[r], w); hi[r] = Math.max(hi[r], w);
    }
    assert.ok(Math.abs(lo[2]) < 0.01, `${body.name} floats or sinks: bottom at ${lo[2]}`);
    boxes.push({ name: body.name, lo, hi });
  }
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const [a, b] = [boxes[i], boxes[j]];
    // The lid's inlay lies in its own lid corner by design.
    if ([a.name, b.name].includes("Lid inlay, accent colour") && [a.name, b.name].includes("Top-Panel-Fan-120")) continue;
    assert.ok(a.hi[0] < b.lo[0] || b.hi[0] < a.lo[0] || a.hi[1] < b.lo[1] || b.hi[1] < a.lo[1], `${a.name} and ${b.name} overlap on the plate`);
  }
  // The strip lies on its 6.9 mm bevel: 30 mm long along Y, 7.07 mm up to the key tip (2.47 + 4.6).
  const strips = boxes.filter(box => /strip/i.test(box.name)).map(box => ({ ...box, length: box.hi[1] - box.lo[1] })).sort((a, b) => a.length - b.length);
  assert.deepEqual(strips.map(strip => Math.round(strip.length)), [25, 30, 35]);
  assert.deepEqual(strips.map(strip => strip.name.match(/0\.\d+/)[0]), COUPON.offsets.map(step => (Math.round((STRIP.clearance + step) * 1000) / 1000).toFixed(2)));
  for (const strip of strips) assert.ok(strip.hi[2] < 7.5, `${strip.name} stands ${strip.hi[2]} mm tall: not lying on its bevel`);
  // The tighter strip is fatter by the clearance it gives up: 0.1 mm more across between 0.05 and 0.15.
  assert.ok(strips[0].hi[2] - strips[2].hi[2] > 0.05, "the 0.05 strip's key stands taller than the 0.15 one");
  // The lying slice stands roof up on two level feet, 16 mm long round its seats. Its top is the groove's lips, cut level
  // LYING.crest under the roof corner (print-design: no lip narrower than two lines).
  const { LYING, crestHeight } = await import("../shared/minirack.js");
  const lying = boxes.filter(box => /Col/.test(box.name)).find(box => Math.abs(box.hi[1] - box.lo[1] - LYING.length) < 0.01 && box.hi[2] < 20);
  assert.ok(lying, "a 16 mm column slice lying down");
  const corner = 203.6 * Math.SQRT1_2 - (178.6 + LYING.foot * Math.SQRT1_2) * Math.SQRT1_2;
  assert.ok(Math.abs(lying.hi[2] - crestHeight()) < 0.01 && Math.abs(corner - LYING.crest - crestHeight()) < 1e-9, `lying slice height ${lying.hi[2]}, expected ${crestHeight()}`);
  // Lid and floor counterbores get a one-layer bridging slot (3.2 x 6, 0.2 mm) where the web starts,
  // running along the slot on one counterbore and turned a quarter for the next.
  {
    const { bevelledPlan, BRIDGE } = await import("../shared/minirack.js");
    const FRAME_PANEL = 4; // Top-Panel thickness
    const panelBytes = await readFile(join(root, "third_party/microlab-2/step/Top-Panel-Slots.step"));
    const panelId = createHash("sha256").update(panelBytes).digest("hex");
    kernel.setAsset(panelId, "step", new Uint8Array(panelBytes));
    const panelDoc = { ...doc, id: "floor", assets: { [panelId]: { kind: "step", name: "Top-Panel-Slots.step", data: "" } } };
    const floor = buildModelPlan(panelDoc, bevelledPlan("Top-Panel-Slots", { "Top-Panel-Slots.step": panelId }));
    const body = floor.document.bodies[0];
    const [result] = kernel.buildBodies([{ id: "floor", rev: "floor", node: kernel.resolveNode(body.node, floor.document) }]);
    assert.equal(result.ok, true, result.error);
    assert.equal(inspectTriangleMesh(result.mesh).boundaryEdges, 0);
    let V = result.mesh.vertices, T = result.mesh.triangles;
    // Material along a vertical line at (x, y), as [bottom, top] spans.
    const column = (x, y) => {
      const hits = [];
      for (let i = 0; i < T.length; i += 3) {
        const A = T[i] * 3, B = T[i + 1] * 3, C = T[i + 2] * 3;
        const au = V[A] - x, aw = V[A + 1] - y, bu = V[B] - x, bw = V[B + 1] - y, cu = V[C] - x, cw = V[C + 1] - y;
        const d1 = au * bw - aw * bu, d2 = bu * cw - bw * cu, d3 = cu * aw - cw * au;
        if (!((d1 >= 0 && d2 >= 0 && d3 >= 0) || (d1 <= 0 && d2 <= 0 && d3 <= 0))) continue;
        const sum = d1 + d2 + d3; if (Math.abs(sum) < 1e-12) continue;
        hits.push((d2 * V[A + 2] + d3 * V[B + 2] + d1 * V[C + 2]) / sum);
      }
      return hits.sort((a, b) => a - b);
    };
    const a = BRIDGE.at, off = 2.3; // inside the 6 mm counterbore, outside the 3.2 mm hole
    const top = BRIDGE.ceiling - BRIDGE.layer;
    for (const [inSlot, beside] of [[[a, a + off], [a + off, a]], [[-a - off, a], [-a, a + off]]]) {
      const slotSpan = column(...inSlot), besideSpan = column(...beside);
      assert.ok(Math.abs(slotSpan.at(-1) - top) < 0.01, `slot at ${inSlot}: web top ${slotSpan.at(-1)}, expected ${top}`);
      assert.ok(Math.abs(besideSpan.at(-1) - BRIDGE.ceiling) < 0.01, `beside the slot at ${beside}: web top ${besideSpan.at(-1)}`);
    }
    // With feet, the floor's 3.2 mm holes open to 4.5 for the M4 screws: no web left 2 mm off centre.
    {
      const { FEET } = await import("../shared/minirack.js");
      const footed = buildModelPlan(panelDoc, bevelledPlan("Top-Panel-Slots", { "Top-Panel-Slots.step": panelId }, { feet: true }));
      const fb = footed.document.bodies[0];
      const [built] = kernel.buildBodies([{ id: "floor-feet", rev: "floor-feet", node: kernel.resolveNode(fb.node, footed.document) }]);
      assert.equal(built.ok, true, built.error);
      const keep = { V, T };
      const F = built.mesh.vertices, G = built.mesh.triangles;
      const spans = (x, y) => { const hits = []; for (let i = 0; i < G.length; i += 3) { const A = G[i] * 3, B = G[i + 1] * 3, C = G[i + 2] * 3;
        const au = F[A] - x, aw = F[A + 1] - y, bu = F[B] - x, bw = F[B + 1] - y, cu = F[C] - x, cw = F[C + 1] - y;
        const d1 = au * bw - aw * bu, d2 = bu * cw - bw * cu, d3 = cu * aw - cw * au;
        if ((d1 >= 0 && d2 >= 0 && d3 >= 0) || (d1 <= 0 && d2 <= 0 && d3 <= 0)) hits.push(1); } return hits.length; };
      for (const [x, y] of [[a + 2, a], [-a, a + 2], [-a - 2, -a], [a, -a - 2]]) assert.equal(spans(x, y), 0, `foot hole at ${x}, ${y}`);
      assert.ok(spans(a + FEET.hole / 2 + 0.3, a) > 0, "material just outside the 4.5 mm hole");
      // The floor's bottom face, the one under the rack, is chamfered round like the lid's top
      // (LID_EDGE): nothing on it reaches the sides or the 45 degree corner faces.
      const { LID_EDGE, CORNER: cut } = await import("../shared/minirack.js");
      let low = Infinity; for (let i = 2; i < F.length; i += 3) low = Math.min(low, F[i]);
      let side = 0, diagonal = 0;
      for (let i = 0; i < F.length; i += 3) if (F[i + 2] < low + 0.01) { side = Math.max(side, Math.abs(F[i]), Math.abs(F[i + 1])); diagonal = Math.max(diagonal, Math.abs(F[i]) + Math.abs(F[i + 1])); }
      assert.ok(side < 106 - LID_EDGE.chamfer + 0.05, `floor bottom reaches ${side} of 106 at its sides`);
      assert.ok(diagonal < 212 - cut.bevel - LID_EDGE.chamfer * Math.SQRT2 + 0.05, `floor bottom reaches ${diagonal} at its corner faces`);
      assert.ok(keep);
    }
    // 45 degree rule, top face down (a half turn about X): the only downward faces left are the
    // bridges over the counterbores, 3.0 to 3.2 mm above the bed; nothing higher hangs.
    const flipped = new Float64Array(V.length);
    for (let i = 0; i < V.length; i += 3) { flipped[i] = V[i]; flipped[i + 1] = -V[i + 1]; flipped[i + 2] = -V[i + 2]; }
    const print = inspectPrintability({ vertices: flipped, triangles: T });
    assert.ok(print.overhangArea > 0 && print.highestOverhangAboveBed <= FRAME_PANEL - BRIDGE.ceiling + BRIDGE.layer + 0.01,
      `floor top face down overhangs up to ${print.highestOverhangAboveBed} mm (${print.overhangArea} mm²)`);
    assert.ok(print.overhangBounds.min[2] - print.bedZ >= FRAME_PANEL - BRIDGE.ceiling - 0.01, "an overhang below the counterbore webs");
    // The lid's corner counterbores are plugged and countersunk instead: solid from the bottom face
    // up to the 45 degree cone, a clear 3.2 mm hole, and no bridge slot left in the web.
    const { LID_SINK, SCREW_SINK } = await import("../shared/minirack.js");
    assert.equal(LID_SINK.hole, 3.2);
    const lidBytes = await readFile(join(root, "third_party/microlab-2/step/Top-Panel-Fan-120.step"));
    const lidId = createHash("sha256").update(lidBytes).digest("hex");
    kernel.setAsset(lidId, "step", new Uint8Array(lidBytes));
    const lidDoc = { ...doc, id: "lid", assets: { [lidId]: { kind: "step", name: "Top-Panel-Fan-120.step", data: "" } } };
    const lid = buildModelPlan(lidDoc, bevelledPlan("Top-Panel-Fan-120", { "Top-Panel-Fan-120.step": lidId }, { accent: true }));
    const lidBody = lid.document.bodies.find(body => body.name !== "Lid inlay, accent colour");
    const [lidBuilt] = kernel.buildBodies([{ id: "lid", rev: "lid", node: kernel.resolveNode(lidBody.node, lid.document) }]);
    assert.equal(lidBuilt.ok, true, lidBuilt.error);
    assert.equal(inspectTriangleMesh(lidBuilt.mesh).boundaryEdges, 0);
    V = lidBuilt.mesh.vertices; T = lidBuilt.mesh.triangles;
    for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
      const r = 2.3, spans = column(sx * (a + r), sy * a);
      const coneTop = FRAME_PANEL - (SCREW_SINK.countersinkDiameter / 2 - r);
      assert.equal(spans.length, 2, `lid at corner ${sx},${sy}: ${spans}`);
      assert.ok(Math.abs(spans[0]) < 0.01 && Math.abs(spans[1] - coneTop) < 0.05, `lid at corner ${sx},${sy}: ${spans}, cone at ${coneTop}`);
      assert.equal(column(sx * (a + LID_SINK.hole / 2 - 0.05), sy * a).length, 0, `lid hole at corner ${sx},${sy}`);
      assert.equal(column(sx * (a + LID_SINK.hole / 2 + 0.05), sy * a).length, 2, `solid just outside the lid bore at corner ${sx},${sy}`);
      // The stock hole over the column corner is filled: solid the lid's full 4 mm there.
      const plug = column(sx * 99.5, sy * 99.5);
      assert.ok(plug.length === 2 && Math.abs(plug[0]) < 0.01 && Math.abs(plug[1] - FRAME_PANEL) < 0.01, `lid corner hole filled at ${sx},${sy}: ${plug}`);
    }
    // The top edge is chamfered 45 degrees all round (LID_EDGE), on the straight sides and on the
    // bevelled corners: half the chamfer in, the top is half the chamfer down; past it, full height,
    // still outside the accent ring. Top face down this is the lid's bed edge.
    const { LID_EDGE, ACCENT: ring, CORNER: bevel } = await import("../shared/minirack.js");
    assert.ok(LID_EDGE.chamfer >= 0.4 && LID_EDGE.chamfer < ring.inset, "a bed-edge chamfer that stays outside the inlay");
    const topAt = (x, y) => column(x, y).at(-1);
    const half = LID_EDGE.chamfer / 2, past = (LID_EDGE.chamfer + ring.inset) / 2;
    for (const [x, y] of [[106 - half, 0], [0, -(106 - half)], [-(106 - half), 20], [0, 106 - half]])
      assert.ok(Math.abs(topAt(x, y) - (FRAME_PANEL - half)) < 0.05, `side chamfer at ${x},${y}: top ${topAt(x, y)}`);
    assert.ok(Math.abs(topAt(106 - past, 0) - FRAME_PANEL) < 0.05, `full height inside the chamfer: ${topAt(106 - past, 0)}`);
    const diagonal = inset => (212 - bevel.bevel - inset * Math.SQRT2) / 2;   // on the corner's 45 degree face, `inset` in
    for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
      assert.ok(Math.abs(topAt(sx * diagonal(half), sy * diagonal(half)) - (FRAME_PANEL - half)) < 0.05, `corner chamfer at ${sx},${sy}`);
      assert.ok(Math.abs(topAt(sx * diagonal(past), sy * diagonal(past)) - FRAME_PANEL) < 0.05, `corner full height at ${sx},${sy}`);
    }
    // Under the middle of the inlay the lid stops `depth` short of its top face: the inlay fills the rest.
    const { ACCENT: A } = await import("../shared/minirack.js");
    const mid = column(0, -(106 - A.inset - A.width / 2));
    assert.ok(mid.length === 2 && Math.abs(mid[1] - (FRAME_PANEL - A.depth)) < 0.05, `inlay recess ${mid}`);
    // The fan grille: the fill fuses into the top face, so every hex lands whole on it, none dropped,
    // the lid stays one piece, and the fan still gets over half its swept area open.
    const { LID_GRILLE } = await import("../shared/minirack.js");
    assert.equal(inspectTriangleMesh(lidBuilt.mesh).disconnectedComponents, 1);
    const [grille] = lid.pendingHolePatterns.filter(pattern => /grille/.test(pattern.id));
    const generated = buildHolePattern(lidBody, lidBuilt.mesh, grille);
    assert.equal(generated.dropped, 0, `grille dropped ${generated.dropped} of ${generated.total}`);
    const open = generated.holes * LID_GRILLE.width ** 2 * Math.sqrt(3) / 2, swept = Math.PI * (60 ** 2 - 20 ** 2);
    assert.ok(open > 0.5 * swept, `grille opens ${Math.round(open)} of ${Math.round(swept)} mm² swept`);
    // The accent is the ring alone: no hex scales across the top, as prisms or as recesses.
    assert.equal(lid.document.bodies.filter(body => body.name === "Lid inlay, accent colour").length, 1);
    assert.ok(!lid.pendingHolePatterns.some(pattern => /scale/.test(pattern.id)), "no scale recesses");
  }

  const spanX = Math.max(...boxes.map(box => box.hi[0])) - Math.min(...boxes.map(box => box.lo[0]));
  const spanY = Math.max(...boxes.map(box => box.hi[1])) - Math.min(...boxes.map(box => box.lo[1]));
  assert.ok(spanX <= 252 && spanY <= 252, `the plate needs ${spanX.toFixed(1)} x ${spanY.toFixed(1)} mm, more than the X2D's 252 mm`);
  // The foot mount: the floor point lies top face down (4 mm), the cap point stands cut off over its boss (8 mm).
  const floorPoint = boxes.find(box => /Top-Panel/.test(box.name)), capPoint = boxes.find(box => /Cap/.test(box.name));
  assert.ok(floorPoint && Math.abs(floorPoint.hi[2] - 4) < 0.01, `floor foot point height ${floorPoint?.hi[2]}`);
  assert.ok(capPoint && Math.abs(capPoint.hi[2] - 8) < 0.01, `cap foot point height ${capPoint?.hi[2]}`);
  // The nut trap block prints upright: 18 mm tall, the 5 mm wall standing.
  const nut = boxes.find(box => /Col/.test(box.name) && Math.abs(box.hi[2] - 18) < 0.5);
  assert.ok(nut && Math.abs(nut.hi[2] - 18) < 0.01, "nut trap block height");
  // The magnet coupon: a 4 mm plate with pockets up (2.2 mm under them, like the shell boss) and a
  // 12 mm wall with pockets sideways, five sizes each around the shell's pocket.
  const { MAGNET, MAGNET_FITS } = await import("../shared/minirack.js");
  assert.deepEqual(MAGNET_FITS, [4.02, 4.12, 4.22, 4.32, 4.42]);
  assert.ok(MAGNET_FITS.includes(MAGNET.hole));
  const magnetPlate = boxes.find(box => box.name === "Magnet pockets, shell side"), magnetWall = boxes.find(box => box.name === "Magnet pockets, column side");
  assert.ok(Math.abs(magnetPlate.hi[2] - (2.2 + MAGNET.depth)) < 0.01 && Math.abs(magnetWall.hi[2] - 12) < 0.01);
  assert.ok(Math.abs(magnetWall.hi[1] - magnetWall.lo[1] - 5) < 0.01, "the column side wall is the 5 mm web");
});

test("printed panels carry magnet pockets beside the screw holes", async () => {
  const { CHAMFER, MAGNET, PLATE, PLATE_CORNER_RIM_TRIM, REVEAL, SHELL, lines, magnetLevels, planRack, readRackRecipe, panelPlan, shellPlan, shellSpan, passthroughPlan, columnPlan, rackAssemblyPlan } = await import("../shared/minirack.js");
  const FRAME_PANEL = 4;
  const plan = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 } });
  const left = plan.shells.find(run => run.side === "left");
  // Every inner half U: a 4U wall has 7, the 3U back over the passthrough has 5.
  assert.deepEqual(magnetLevels(0, 4), [0.5, 1, 1.5, 2, 2.5, 3, 3.5]);
  assert.deepEqual(magnetLevels(1, 3), [1.5, 2, 2.5, 3, 3.5]);
  assert.deepEqual(magnetLevels(2.5, 1), [3]);
  assert.deepEqual(magnetLevels(0, 1), [0.5]);
  assert.deepEqual(magnetLevels(0, 4, 1), [1, 2, 3]);
  const ids = new Proxy({}, { get: () => "1".repeat(64) });
  // Two edges per plate, a magnet in the plate and one in the column: (7 + 7 + 5 + 1 on the cable panel) x 2 x 2.
  assert.equal(plan.hardware.find(entry => entry.id === "magnet").qty, 80);
  // The plate is a 2 mm field: 4 mm only in the rim and in a pad round every screw and magnet,
  // and the pads sit on the column (81.8 to 101.8 mm out) with wall left round the magnet pocket.
  const side = shellPlan(left, ids, { angle: -90 }), outline = side.sketches.find(sk => sk.id === "recess-profile").profile.points;
  assert.equal(side.features.find(f => f.id === "recess").distance, FRAME_PANEL - PLATE.field + 1);
  // Past the grip notch's lip, which keeps the full plate round the notch mid-way along the bottom edge.
  const inner = outline.filter(([a]) => a > GRIP.width && a < SHELL.width / 2 - PLATE.rim - PLATE_CORNER_RIM_TRIM - 0.01);
  assert.ok(inner.every(([a]) => a >= 81.8 && a <= 89.3 - MAGNET.hole / 2 - lines(6) + 1e-9), `pad edges ${[...new Set(inner.map(p => p[0]))]}`);
  // Every magnet and both screws on each edge sit in a pad; pads closer than a wall merge.
  const spans = []; for (let i = 0; i < inner.length; i += 2) spans.push([inner[i][1], inner[i + 1][1]].sort((p, q) => p - q));
  const run = left, slotZ = z => 25.15 + z * 44.5, mid = (slotZ(run.z) + slotZ(run.z + run.units)) / 2, up = run.units * 44.5 / 2 - 11.125;
  for (const z of [mid - up, mid + up, ...magnetLevels(run.z, run.units).map(slotZ)]) assert.ok(spans.some(([lo, hi]) => z - lo >= PLATE.pad / 2 - 1e-6 && hi - z >= PLATE.pad / 2 - 1e-6), `no pad at ${z}`);
  // Thin walls are whole extrusion lines for the 0.4 mm nozzle: 0.42 outer, 0.45 inner.
  assert.deepEqual([lines(4), lines(6), PLATE.rim, PLATE.field], [1.74, 2.64, 2.64, 1.6]);
  const frontRun = { side: "front", z: 1, units: 1, mount: "screws" };
  const frontPlan = shellPlan(frontRun, ids);
  const frontProfile = frontPlan.sketches.find(sk => sk.id === "recess-profile").profile.points;
  const [frontBottom, frontTop] = shellSpan(frontRun), edge = SHELL.width / 2 - PLATE.rim;
  const low = frontBottom + PLATE.rim, high = frontTop - PLATE.rim;
  const has = (x, z) => frontProfile.some(([a, b]) => Math.abs(a - x) < 1e-8 && Math.abs(b - z) < 1e-8);
  for (const point of [
    [edge - PLATE_CORNER_RIM_TRIM, low], [edge, low + PLATE_CORNER_RIM_TRIM],
    [edge, high - PLATE_CORNER_RIM_TRIM], [edge - PLATE_CORNER_RIM_TRIM, high],
    [-edge + PLATE_CORNER_RIM_TRIM, high], [-edge, high - PLATE_CORNER_RIM_TRIM],
    [-edge, low + PLATE_CORNER_RIM_TRIM], [-edge + PLATE_CORNER_RIM_TRIM, low],
  ]) assert.ok(has(...point), `six-line corner rim point ${point}`);
  assert.ok(!has(edge, low) && !has(-edge, low) && !has(edge, high) && !has(-edge, high), "the recess corners are clipped");
  const insetToChamfer = Math.abs((edge - (low + PLATE_CORNER_RIM_TRIM - frontBottom)) - (SHELL.width / 2 - CHAMFER)) / Math.SQRT2;
  assert.ok(Math.abs(insetToChamfer - PLATE.rim) < 1e-8, "the corner chamfer keeps the full six-line rim width");
  const edgeChamfer = frontPlan.operations.find(op => op.id === "rim-edge-chamfer");
  assert.equal(edgeChamfer?.modifier.type, "chamfer");
  assert.equal(edgeChamfer.modifier.distance, REVEAL);
  assert.equal(edgeChamfer.modifier.chain, false);
  assert.equal(edgeChamfer.modifier.edges.length, 4, "one print-face edge at each outer corner");
  assert.deepEqual(edgeChamfer.modifier.edges.map(({ m }) => m.map(value => Math.round(value * 1000) / 1000)).sort((a, b) => a[0] - b[0] || a[2] - b[2]), [
    [-98.55, -FRAME_PANEL / 2, 1.25], [-98.55, -FRAME_PANEL / 2, 43.2],
    [98.55, -FRAME_PANEL / 2, 1.25], [98.55, -FRAME_PANEL / 2, 43.2],
  ]);
  // The back over the passthrough stays solid: no vents, the cable opening's upper half.
  const back = plan.shells.find(run => run.side === "back");
  assert.equal(back.ports, 1);
  const backPlan = shellPlan(back, ids, { angle: 180 });
  assert.ok(!backPlan.operations.some(op => op.type === "holePattern" && /vents/.test(op.id)));
  // The cable opening is one hex on the seam: the same prism cuts the panel's lower half and the
  // shell's upper half, and both plates keep a 4 mm lip round their half.
  const cablePanel = passthroughPlan({ z: back.z - 1, ports: 1 }, ids);
  const [shellPort] = backPlan.primitives.filter(p => /^port-/.test(p.id)), [panelPort] = cablePanel.primitives.filter(p => /^port-/.test(p.id));
  assert.deepEqual(shellPort.position, panelPort.position);
  assert.ok(Math.abs(shellPort.position[2] - (25.15 + back.z * 44.5)) < 1e-9, "on the seam");
  const lowLip = backPlan.sketches.find(sk => sk.id === "recess-profile").profile.points.filter(([a, b]) => Math.abs(a) < 20 && b < 25.15 + back.z * 44.5 + 20);
  assert.ok(lowLip.length >= 4, "the shell keeps a lip round its notch");
  // In the rack assembly one prism per opening cuts both panels, and the grommet shows as a hex ring.
  const rackWithCables = rackAssemblyPlan(plan, new Proxy({}, { get: () => "1".repeat(64) }));
  const portCuts = rackWithCables.operations.filter(op => op.type === "combine" && /port-1$/.test(op.tool ?? ""));
  assert.equal(new Set(portCuts.map(op => op.tool)).size, 1);
  assert.equal(portCuts.length, 2);
  assert.ok(portCuts[0].keepTool, "the prism survives the first cut");
  assert.ok(rackWithCables.primitives.some(p => p.name === "Cable grommet"));
  // Nothing is cut into a face that prints on the bed but the edge reveal: a groove there bridges.
  for (const part of [backPlan, cablePanel, ...plan.shells.map(run => shellPlan(run, ids, { angle: -90 }))]) assert.ok(!part.primitives.some(p => /groove/.test(p.id)));
  // The 6U dual-magnet column keeps its 8 mm pockets at mid-U, so only whole U lines get a magnet.
  assert.equal(planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 }, columns: "6U" }).hardware.find(entry => entry.id === "magnet").qty, 4 * (5 + 5 + 4)); // the free front 3U stays open
  assert.match(plan.hardware.find(entry => entry.id === "magnet").item, /4\.05 × 1\.68/);
  // The screws stay, so one print takes either.
  assert.ok(plan.hardware.some(entry => entry.id === "screw-panel"));
  const shell = shellPlan(left, ids);
  // Blind pockets in the inner 4 mm face, a pair (one per edge, on the screw line) at every half U.
  const pockets = shell.operations.find(op => op.id === "magnet-pockets");
  assert.deepEqual([pockets.face, pockets.hole], ["+y", { diameter: MAGNET.hole, depth: MAGNET.depth }]); // angle 0: the inner face looks +y
  assert.equal(shellPlan(left, ids, { angle: -90 }).operations.find(op => op.id === "magnet-pockets").face, "+x");
  assert.equal(pockets.layout.points.length, 2 * 7);
  assert.ok(pockets.layout.points.every(([a]) => Math.abs(Math.abs(a) - 89.3) < 1e-9));
  const zs = [...new Set(pockets.layout.points.map(([, b]) => b))].sort((p, q) => p - q);
  assert.ok(zs.slice(1).every((z, i) => Math.abs(z - zs[i] - 22.25) < 1e-9));
  // No stock panel inside: the shell is one box, so its inner face is flat.
  assert.ok(!shell.operations.some(op => op.type === "import"));
  // A Ø6 × 2 rack: wider, deeper pockets in shell and column, wider pads, and the Ø6 magnet on the list.
  const big = shellPlan(left, ids, { angle: -90, magnet: "d6" });
  assert.deepEqual(big.operations.find(op => op.id === "magnet-pockets").hole, { diameter: 6.2, depth: 2.1 });
  const bigPads = big.sketches.find(sk => sk.id === "recess-profile").profile.points.filter(([a]) => a > GRIP.width && a < SHELL.width / 2 - PLATE.rim - PLATE_CORNER_RIM_TRIM - 0.01);
  assert.ok(bigPads.every(([a]) => a >= 81.8 && a <= 89.3 - 6.2 / 2 - lines(6) + 1e-9), `d6 pad edges ${bigPads}`);
  assert.equal(readRackRecipe({ stack: [], magnet: "d6" }).magnet, "d6");
  assert.equal(readRackRecipe({ stack: [], magnet: "d9" }).magnet, "d4");
  assert.match(planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 }, walls: { left: [{ units: 4, mount: "magnets" }] }, magnet: "d6" }).hardware.find(entry => entry.id === "magnet").item, /Ø6 × 2 mm/);
  const bigColumn = columnPlan(plan.column, ids, { magnet: "d6" });
  assert.ok(bigColumn.primitives.filter(p => /magnet-pocket/.test(p.id)).every(p => p.parameters.w === 6.2 && p.parameters.h === 3.1));
  assert.equal(columnPlan("Structure-Col-4U.step", ids).primitives.filter(p => /magnet-pocket/.test(p.id)).length, 2);
  // The assembled rack shows every pocket the printed parts carry, on the columns and the shells.
  const assembled = rackAssemblyPlan(plan, ids);
  assert.ok(assembled.primitives.some(p => /column-.*magnet-pocket/.test(p.id)));
  assert.equal(assembled.operations.filter(op => /magnet-pockets$/.test(op.id)).length, plan.shells.length + 1);
  const panel = panelPlan(ids);
  assert.equal(panel.operations.find(op => op.id === "magnet-pockets").layout.points.length, 2 * 3);
});

test("the final LRS-75 tray mounts in the rack with the correct pose and its existing M3 screws", () => {
  const plan = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 } });
  const ids = Object.fromEntries(assemblyFiles(plan).map((file, i) => [file, String(i + 1).padStart(64, "0")]));
  const assembly = rackAssemblyPlan(plan, ids);
  const imported = assembly.operations.find(op => op.type === "import" && op.assetId === ids[LRS75_TRAY_FILE]);
  assert.deepEqual(imported.rotation, [-90, 0, 0]);
  assert.ok(Math.abs(imported.position[2] - 44.45 / 2 - 25.15) < 1e-9 && imported.position[1] === -106);
  const screws = plan.hardware.find(entry => entry.id === "screw-psu");
  assert.equal(screws.qty, 2);
  assert.match(screws.item, /M3 × 5.*3\.2 mm seat.*nominal 1\.8 mm.*maximum 3 mm/);
});

test("column nut traps keep M3 clearance on both walls and the 4U has roof reliefs", async () => {
  const { columnPlan, NUT_TRAP, FASTENER, calibrationPlan } = await import("../shared/minirack.js");
  assert.equal(NUT_TRAP.flats, FASTENER.nutFlats + 0.2);
  assert.equal(NUT_TRAP.flats, 5.7);
  const ids = new Proxy({}, { get: () => "1".repeat(64) });
  for (const [file, rows] of [["Structure-Col-4U.step", 8], ["Structure-Col-6U-dual-magnet.step", 12]]) for (const angle of [0, 90, 180, -90]) {
    const plan = columnPlan(file, ids, { angle });
    const traps = plan.primitives.filter(p => /nut-trap/.test(p.id) && p.parameters.sides === 6);
    assert.equal(traps.length, 2, `${file} ${angle}`);
    // A prism's w spans its corners; corner up means the corner lies on world +Z after the turn.
    for (const trap of traps) assert.ok(Math.abs(trap.parameters.w - NUT_TRAP.flats * 2 / Math.sqrt(3)) < 1e-9 && trap.parameters.sides === 6);
    assert.ok(plan.operations.filter(op => /nut-trap.*-row$/.test(op.id)).every(op => op.count === rows && Math.abs(op.spacing - 22.25) < 1e-9));
    assert.equal(plan.primitives.filter(p => /nut-trap.*-roof$/.test(p.id)).length, rows === 8 ? 2 : 0);
  }
  // The 4U's cap screw traps, one per wall in each cap, get the recut too; the 6U's sit elsewhere.
  const capTraps = file => columnPlan(file, ids).primitives.filter(p => /cap-trap/.test(p.id) && p.parameters.sides === 6);
  assert.deepEqual(capTraps("Structure-Col-4U.step").map(p => Math.round(p.position[2] * 1e6) / 1e6).sort((a, b) => a - b), [15, 15, 213.3, 213.3]);
  assert.equal(capTraps("Structure-Col-6U-dual-magnet.step").length, 0);
  // The strip groove runs the column's whole length, ends included.
  const groove = columnPlan("Structure-Col-4U.step", ids).sketches.find(sk => sk.id === "strip-groove-profile");
  assert.equal(groove.origin[2], 4);
  assert.equal(columnPlan("Structure-Col-4U.step", ids).features.find(f => f.id === "strip-groove").distance, 218.2 + 2);
  // The trap test print gets the same recut trap.
  assert.ok(calibrationPlan(ids, ["nut"]).primitives.some(p => p.id === "nut-trap"));
});

test("the dovetail fit gauge: each groove is the key grown by its fit, less the measured head growth, and needs no column", async () => {
  const { fitGaugePlan, calibrationPlan, FIT_GAUGE, STRIP } = await import("../shared/minirack.js");
  const plan = fitGaugePlan();
  const span = (pts, axis) => Math.max(...pts.map(p => p[axis])) - Math.min(...pts.map(p => p[axis]));
  const key = plan.sketches.find(sk => sk.id === "fit-key-profile").profile.points;
  const keyHead = Math.max(...key.filter(p => p[1] > FIT_GAUGE.base + STRIP.flareDepth - 1e-9).map(p => p[0])) - Math.min(...key.filter(p => p[1] > FIT_GAUGE.base + STRIP.flareDepth - 1e-9).map(p => p[0]));
  assert.ok(Math.abs(keyHead - STRIP.head) < 1e-9);
  // The comb's points inside the bar (its face at y = -depth / 2), one groove per pitch from x = 2.
  const comb = plan.sketches.find(sk => sk.id === "fit-grooves-profile").profile.points, face = -FIT_GAUGE.depth / 2;
  FIT_GAUGE.fits.forEach((fit, i) => {
    const cx = 2 + FIT_GAUGE.pitch * (i + 0.5), groove = comb.filter(([x, y]) => Math.abs(x - cx) < FIT_GAUGE.pitch / 2 && y > face);
    assert.ok(Math.abs(span(groove, 0) - (STRIP.head - STRIP.headGrowth + 2 * fit)) < 1e-9, `groove ${i + 1} head width`);
    assert.ok(Math.abs(Math.max(...groove.map(p => p[1])) - (face + STRIP.depth + fit)) < 1e-9, `groove ${i + 1} depth`);
  });
  assert.ok(comb.every(([, y]) => y < FIT_GAUGE.depth / 2 - 2), "the bar keeps 2 mm behind every groove");
  const { MATERIALS } = await import("../shared/minirack.js");
  for (const { name, slide, seat } of Object.values(MATERIALS)) for (const fit of [slide, seat]) assert.ok(fit >= FIT_GAUGE.fits[0] && fit <= FIT_GAUGE.fits.at(-1), `the gauge brackets the ${name} fits`);
  // The head compensation once drew a 2.5 mm groove head for the 3.0 mm key: nothing could slide in.
  assert.ok(STRIP.head - STRIP.headGrowth + 2 * Math.min(STRIP.clearance, ...FIT_GAUGE.fits) > STRIP.head, "every groove head is drawn wider than the key head");
  assert.equal(calibrationPlan({}, ["fit"]).primitives[0].id, "fit-bar");
  assert.throws(() => calibrationPlan({}, ["fit", "corner"]), /Missing Structure-Col-4U/);
});

test("the column sleeve seats both columns in the stock cap with the material's seat fit, holes, traps and ends clear", { timeout: 180000 }, async t => {
  const { columnPlan, columnPrintPlan, m3SnapFramePlan, MATERIALS, PRINT, printFit, SOCKET, STRIP, MICROLAB: LAB } = await import("../shared/minirack.js");
  const dir = await mkdtemp(join(tmpdir(), "jumpstart-sleeve-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const output = join(dir, "kernel.cjs");
  await build({
    stdin: { contents: 'export { initKernel, buildBodies, setAsset } from "./src/kernel.js"; export { resolveNode } from "./src/store.js";', resolveDir: root },
    bundle: true, platform: "node", format: "cjs", outfile: output, logLevel: "error",
    alias: { replicad: join(root, "third_party/replicad/src/index.ts"), "opentype.js": join(root, "third_party/opentype.js/dist/opentype.module.js"),
      flatbush: join(root, "third_party/flatbush/index.js"), flatqueue: join(root, "third_party/flatqueue/index.js") },
  });
  const kernel = createRequire(import.meta.url)(output);
  await kernel.initKernel(opencascade, gunzipSync(await readFile(join(root, "src/occt-gz.wasm"))));
  const ids = {}, assets = {};
  for (const column of [...LAB.columns.map(c => c.file), "Structure-Cap-v2"]) {
    const bytes = await readFile(join(root, "third_party/microlab-2/step", `${column}.step`));
    ids[`${column}.step`] = createHash("sha256").update(bytes).digest("hex");
    assets[ids[`${column}.step`]] = { kind: "step", name: `${column}.step`, data: "" };
    kernel.setAsset(ids[`${column}.step`], "step", new Uint8Array(bytes));
  }
  const snapTool = await rackAsset(M3_SNAP_SEAT_FILE);
  const snapId = createHash("sha256").update(snapTool).digest("hex");
  ids[M3_SNAP_SEAT_FILE] = snapId;
  assets[snapId] = { kind: "step", name: M3_SNAP_SEAT_FILE, data: "" };
  kernel.setAsset(snapId, "step", new Uint8Array(snapTool));
  const fit = printFit("seat"), meshOf = (compiled, body) => {
    const [result] = kernel.buildBodies([{ id: body.id, rev: body.id, node: kernel.resolveNode(body.node, compiled.document) }]);
    assert.equal(result.ok, true, `${body.name}: ${result.error}`);
    const v = result.mesh.vertices, m = body.m, vertices = [];
    for (let i = 0; i < v.length; i += 3) for (let r = 0; r < 3; r++) vertices.push(m[r] * v[i] + m[4 + r] * v[i + 1] + m[8 + r] * v[i + 2] + m[12 + r]);
    return { vertices, triangles: Array.from(result.mesh.triangles) };
  };
  // Along `axis` through `point`, the column's first and last material and the cap's walls either side.
  const across = (meshes, axis, point) => {
    const col = sampleSolidIntervals(meshes.column, { axis, point }).intervals.filter(([, b]) => b < -60);
    const cap = sampleSolidIntervals(meshes.cap, { axis, point }).intervals.filter(([a, b]) => a < -60 && b > -120);
    const lo = col[0][0], hi = col.at(-1)[1];
    const wallLo = Math.max(...cap.map(([, b]) => b).filter(b => b <= lo + 1e-6)), wallHi = Math.min(...cap.map(([a]) => a).filter(a => a >= hi - 1e-6));
    return { col, cap, lo, hi, play: (lo - wallLo) + (wallHi - hi), gaps: [lo - wallLo, wallHi - hi] };
  };
  for (const column of LAB.columns) {
    const plan = columnPlan(`${column.file}.step`, ids, { magnets: false, traps: false });
    const doc = { id: column.file, seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets };
    // The bottom cap as the rack places it, and the top one turned over at the column's far end.
    const top = 25.15 + column.units * LAB.unit + 0.35 + 24.8; // slotBase + units + capGap + capHeight, as rackAssemblyPlan places it
    plan.operations.push({ id: "cap", type: "import", assetId: ids["Structure-Cap-v2.step"] },
      { id: "cap-top", type: "import", assetId: ids["Structure-Cap-v2.step"], position: [0, 0, top], rotation: [180, 0, 0] });
    const compiled = buildModelPlan(doc, plan), meshes = {};
    const bodies = compiled.document.bodies;
    assert.equal(bodies.length, 3, bodies.map(body => body.name).join(", "));
    assert.ok(plan.features.some(feature => feature.id === "strip-groove"), "the printed column carries the strip groove");
    // In plan order: the column, then the bottom and top caps.
    [meshes.column, meshes.cap, meshes.capTop] = bodies.map(body => meshOf(compiled, body));
    const zs = meshes.column.vertices.filter((_, i) => i % 3 === 2);
    assert.ok(Math.abs(Math.min(...zs) - 5) < 1e-3 && Math.abs(Math.max(...zs) - (5 + column.length)) < 1e-3, `${column.file}: the sleeve stays within the column's ends`);
    // 5 mm in from each end: clear of the cap screw holes 8.4 to 11.6 mm in.
    for (const [cap, z] of [["cap", 10], ["capTop", 5 + column.length - 5]]) {
      const m = { column: meshes.column, cap: meshes[cap] };
      // Y: across the leg along X, through both its sleeve faces. X: across the 4U's other leg the same
      // way, or along the 6U's long leg, sleeved only at its end.
      const l = column.sleeve === "l", y = across(m, "y", [l ? -94.5 : -89, 0, z]), x = across(m, "x", [0, l ? -94.5 : -99, z]);
      const facePlay = l && cap === "cap" ? 5 + 2 * SOCKET.gap - SOCKET.bottom4U : 2 * fit;
      for (const [name, side, play] of [["y", y, facePlay], ["x", x, l ? facePlay : SOCKET.gap + fit]]) {
        assert.ok(side.gaps.every(g => g > -1e-4), `${column.file} ${cap} ${name}: overlap ${side.gaps}`);
        assert.ok(Math.abs(side.play - play) < 0.01, `${column.file} ${cap} ${name}: play ${side.play.toFixed(3)}, want ${play}; column ${JSON.stringify(side.col)}, cap ${JSON.stringify(side.cap)}`);
      }
    }
    // The cap screw holes stay open: no sleeve over their mouths, 10 mm from each end.
    for (const z of [15, 5 + column.length - 10.1]) {
      const col = sampleSolidIntervals(meshes.column, { axis: "y", point: [column.hole, 0, z] }).intervals.filter(([, b]) => b < -60);
      assert.ok(col.every(([a]) => a > -101.8 - 1e-4), `${column.file}: sleeve over the hole at z ${z}`);
    }
  }
  {
    const plan = columnPrintPlan("Structure-Col-4U", ids, { mounted: true });
    const variant = "v1";
    const compiled = buildModelPlan({ id: variant, seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets }, plan);
    const mesh = meshOf(compiled, compiled.document.bodies[0]);
    const at = (axis, x, y, z) => sampleSolidIntervals(mesh, { axis, point: [x, y, z] }).intervals[0];
    for (const [axis, x, y] of [["y", -93, -100], ["x", -100, -93]]) {
      const material = at(axis, x, y, 36.225);
      assert.ok(Math.abs((material[1] - material[0]) - 2.45) < 0.02, `${variant} ${axis} panel snap seat floor`);
    }
    for (const [axis, x, y] of [["y", -91.6, -100], ["x", -100, -91.6]]) {
      const lower = at(axis, x, y, 15), upper = at(axis, x, y, 213.3);
      assert.ok(Math.abs(lower[1] - (-99.35)) < 0.02,
        `${variant} ${axis} bottom cap must match its fastening system`);
      assert.ok(Math.abs(upper[1] - (-99.35)) < 0.02, `${variant} ${axis} top seat floor`);
    }
    for (const [axis, x, y] of [["y", -85.6, -100], ["x", -100, -85.6]]) {
      const upper = at(axis, x, y, 213.3);
      assert.ok(Math.abs(upper[1] - (-99.35)) < 0.02,
        `${variant} ${axis} top seat extends across the full width`);
    }
  }
  const insert = buildModelPlan({ id: "m3-retainer", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets }, m3SnapFramePlan());
  const frame = meshOf(insert, insert.document.bodies[0]);
  const opening = z => sampleSolidIntervals(frame, { axis: "x", point: [0, 0, z] }).intervals;
  assert.ok(Math.abs(opening(0.9)[1][0] - opening(0.9)[0][1] - 5.7) < 0.01, "full flats below the retainer");
  assert.ok(Math.abs(opening(1.75)[1][0] - opening(1.75)[0][1] - 5.4) < 0.01, "one retention bump at the specified height");
  // The corner strips print in one piece, bevel face down (6.87 mm tall: 2.47 + the 4.6 mm key, less
  // STRIP.play), with 0.3 mm per side in the groove,
  // inside the X2D's 256 mm plate; the 6U's 267.7 mm strip lies corner to corner.
  const { cornerStripPrintPlan } = await import("../shared/minirack.js");
  for (const column of LAB.columns) {
    const plan = cornerStripPrintPlan(column.units), doc = { id: `strip-${column.units}`, seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets: {} };
    const compiled = buildModelPlan(doc, plan);
    assert.equal(compiled.document.bodies.length, 1);
    assert.match(plan.features[0].name, /0\.30 mm fit/);
    const mesh = meshOf(compiled, compiled.document.bodies[0]);
    assert.equal(inspectTriangleMesh(mesh).disconnectedComponents, 1);
    const axis = k => mesh.vertices.filter((_, i) => i % 3 === k), span = k => Math.max(...axis(k)) - Math.min(...axis(k));
    assert.ok(Math.abs(Math.min(...axis(2))) < 1e-3 && Math.abs(Math.max(...axis(2)) - 6.87) < 0.01, `${column.units}U strip stands ${Math.max(...axis(2)).toFixed(2)} mm`);
    assert.ok(span(0) <= 256 && span(1) <= 256, `${column.units}U strip spans ${span(0).toFixed(1)} x ${span(1).toFixed(1)} mm`);
  }
  // Another material resizes the strip and upper sleeve. The 4U lower seat follows the printed cap.
  const saved = { ...MATERIALS.plaPlus };
  try {
    PRINT.material = "plaPlus"; Object.assign(MATERIALS.plaPlus, { slide: 0.125, seat: 0.15 });
    assert.equal(STRIP.clearance, 0.125);
    assert.ok(columnPlan("Structure-Col-4U.step", ids).primitives.filter(p => /sleeve-top/.test(p.id)).every(p => Math.abs(Math.min(p.parameters.w, p.parameters.d) - 0.05) < 1e-9));
    MATERIALS.plaPlus.seat = SOCKET.gap;
    assert.equal(columnPlan("Structure-Col-4U.step", ids).primitives.filter(p => /sleeve-top/.test(p.id)).length, 0);
    const bottom = columnPlan("Structure-Col-4U.step", ids).primitives.filter(p => /sleeve-bottom/.test(p.id));
    assert.equal(bottom.length, 4);
    assert.ok(bottom.every(p => Math.abs(Math.min(p.parameters.w, p.parameters.d) - (SOCKET.bottom4U - 5) / 2) < 1e-9));
    const roofs = columnPlan("Structure-Col-4U.step", ids).primitives.filter(p => /seat-chamfer/.test(p.id));
    assert.equal(roofs.length, 4);
    const chamfer = SOCKET.chamfer + (SOCKET.bottom4U - 5) / 4;
    assert.ok(roofs.every(p => p.kind === "roof" && p.position[2] === 5 && p.parameters.h === chamfer && p.parameters.w === 2 * chamfer));
  } finally { PRINT.material = "petg"; Object.assign(MATERIALS.plaPlus, saved); }
});

test("a notch cover closes the face window over a short device and clips behind the field", async t => {
  const plan = planRack({ counts: { lrs75: 1, flexMini: 1 } });
  // The supply's face is closed (nothing on its front is used), so only the switch gets a cover.
  assert.deepEqual(plan.covers.map(cover => [cover.device, cover.qty]), [["flexMini", 1]]);
  assert.equal(coverSize("lrs75"), null);
  // Flush with the plate top, 0.5 mm over the device (the gap measured on the rack: 20.18 mm).
  assert.ok(Math.abs(coverSize("flexMini").height - 20.18) < 1e-9);
  const dir = await mkdtemp(join(tmpdir(), "jumpstart-cover-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const output = join(dir, "kernel.cjs");
  await build({
    stdin: { contents: 'export { initKernel, buildBodies } from "./src/kernel.js"; export { resolveNode } from "./src/store.js";', resolveDir: root },
    bundle: true, platform: "node", format: "cjs", outfile: output, logLevel: "error",
    alias: { replicad: join(root, "third_party/replicad/src/index.ts"), "opentype.js": join(root, "third_party/opentype.js/dist/opentype.module.js"),
      flatbush: join(root, "third_party/flatbush/index.js"), flatqueue: join(root, "third_party/flatqueue/index.js") },
  });
  const kernel = createRequire(import.meta.url)(output);
  await kernel.initKernel(opencascade, gunzipSync(await readFile(join(root, "src/occt-gz.wasm"))));
  const doc = { id: "cover", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets: {} };
  const compiled = buildModelPlan(doc, notchCoverPlan("flexMini", 0.6));
  assert.equal(compiled.document.bodies.length, 1);
  const [body] = compiled.document.bodies;
  const [result] = kernel.buildBodies([{ id: body.id, rev: body.id, node: kernel.resolveNode(body.node, compiled.document) }]);
  assert.equal(result.ok, true, result.error);
  const mesh = { vertices: result.mesh.vertices, triangles: result.mesh.triangles, matrix: body.m };
  const checked = inspectTriangleMesh(mesh);
  assert.equal(checked.disconnectedComponents, 1);
  assert.equal(checked.boundaryEdges, 0);
  const edge = faceWindowWidth("flexMini", 0.6) / 2, { bottom, top } = coverSize("flexMini"), front = STARTER_TRAY.front;
  const span = (axis, point) => sampleSolidIntervals(mesh, { axis, point }).intervals;
  // Across the barb, just behind its catch face: the barb reaches past the window edge into the pocket.
  const catchY = front + COVER.field + COVER.catch;
  const [, end] = span("x", [0, catchY + 0.1, bottom + 1]).at(-1);
  assert.ok(end > edge + 0.4 && end < edge + COVER.barb, `barb reaches ${end}, window edge ${edge}`);
  // Just in front of it nothing sticks out: the catch face stands square, a pull cannot slide it off.
  const [, before] = span("x", [0, catchY - 0.1, bottom + 1]).at(-1);
  assert.ok(Math.abs(before - (edge - COVER.side)) < 1e-3, `in front of the catch at ${before}`);
  // In the field, the cover stays inside the window with its side clearance.
  const side = span("x", [0, front + 1, bottom + 1]).at(-1)[1];
  assert.ok(Math.abs(side - (edge - COVER.side)) < 1e-3, `cover side at ${side}`);
  // Behind the skin the slot frees the beam everywhere but under the bridge.
  const beamX = edge - COVER.side - COVER.beam - COVER.slot / 2, inBack = front + 3;
  const [[from, to], ...rest] = span("z", [beamX, inBack, 0]);
  assert.ok(!rest.length && Math.abs(from - (top - COVER.bridge)) < 1e-3 && Math.abs(to - top) < 1e-3, `slot column ${from}..${to}`);
  // The face shows no slit: the skin runs the full height in front of the slot.
  const [[skinFrom, skinTo], ...skinRest] = span("z", [beamX, front + COVER.skin / 2, 0]);
  assert.ok(!skinRest.length && Math.abs(skinFrom - bottom) < 1e-3 && Math.abs(skinTo - top) < 1e-3, `skin ${skinFrom}..${skinTo}`);
  // And the beam is free of the skin: in the gap in front of it, only the bridge.
  const [[gapFrom]] = span("z", [edge - COVER.side - COVER.beam / 2, front + COVER.skin + COVER.skinGap / 2, 0]);
  assert.ok(gapFrom > top - COVER.bridge - COVER.slot - 1e-3, `beam joins the skin at ${gapFrom}`);
  // print-design, snap beams: the slot ends round, so beside its centre the bridge starts lower.
  const offCentre = COVER.slot / 2 * 0.8, rise = COVER.slot / 2 - Math.sqrt((COVER.slot / 2) ** 2 - offCentre ** 2);
  const [[low]] = span("z", [beamX + offCentre, inBack, 0]);
  assert.ok(Math.abs(low - (top - COVER.bridge - rise)) < 0.03, `slot end at ${low}, round would be ${top - COVER.bridge - rise}`);
  // The vent: every hex of the honeycomb lands on the face, clear of the beams.
  const [vent] = compiled.pendingHolePatterns.filter(pattern => /cover-vent/.test(pattern.id));
  const placed = buildHolePattern(body, result.mesh, vent);
  assert.ok(placed.holes >= 20 && placed.dropped === 0, `vent ${placed.holes} placed, ${placed.dropped} dropped`);
  assert.ok(vent.layout.points.every(([a]) => Math.abs(a) + COVER.vent.width / Math.sqrt(3) <= edge - COVER.side - COVER.beam - COVER.slot - COVER.vent.clear + 1e-9));
});

test("the rack and standalone caps share the flange bores and the bottom M4 foot seats", async () => {
  const { minirackPartPlan, FOOT_NUT } = await import("../shared/minirack.js");
  const ids = { "Structure-Cap-v2.step": "c".repeat(64) };
  const printed = minirackPartPlan(CAPS[0], ids);
  assert.equal(printed.sketches, undefined);
  assert.ok(!printed.primitives.some(p => /cap-(key|plug)/.test(p.id)));
  const top = 25.15 + 4 * 44.5 + 0.35 + 24.8;
  const placed = minirackPartPlan(CAPS[1], ids, { position: [0, 0, top], rotation: [180, 0, 0] });
  // Each flange screw hole (two per side, 15 mm up the 4 mm outer wall, cap's own frame) gets the
  // walls' flush countersink from one hole modifier, so it adds no bodies to the assembly.
  for (const plan of [printed, placed]) {
    const sinks = plan.operations.find(op => op.id === "cap-sinks").modifier;
    assert.equal(sinks.at.length, 8);
    assert.deepEqual(sinks.at.slice(0, 2), [{ p: [89.3, -106, 15], n: [0, -1, 0] }, { p: [-89.3, -106, 15], n: [0, -1, 0] }]);
    assert.ok(sinks.at.every(({ p, n }) => Math.abs(p[0] * n[0] + p[1] * n[1] - 106) < 1e-9));
    assert.deepEqual([sinks.kind, sinks.countersinkDiameter, sinks.through, sinks.depth], ["csink", 6.7, false, 4]);
  }
  // Both caps get the same eight inner-wall bores in the print pose.
  for (const plan of [printed, placed]) {
    const bore = plan.primitives.find(p => p.id === "cap-flange-bore");
    assert.deepEqual(bore.position, [-89.3, -99.75, 15]);
    assert.deepEqual([bore.kind, bore.parameters.w, bore.parameters.h], ["cylinder", 3.2, 8]);
    assert.equal(plan.operations.find(op => op.id === "cap-flange-bore-pair").count, 2);
    assert.equal(plan.operations.find(op => op.id === "cap-flange-bore-ring").count, 4);
    assert.ok(!plan.primitives.some(p => /^cap-nut-/.test(p.id)));
  }
  const rack = planRack({ counts: { rpi4b: 1 }, columns: "4U" });
  assert.deepEqual(rack.corners.filter(p => p.file === "Structure-Cap-v2").map(p => [p.id, p.qty, !!p.feet]),
    [["corner-cap", 1, true], ["corner-cap-top", 1, false]]);
  const rackIds = Object.fromEntries(assemblyFiles(rack).map((file, i) => [file, String(i + 1).padStart(64, "0")]));
  const assembly = rackAssemblyPlan(rack, rackIds);
  for (const [index, part] of CAPS.entries()) {
    const prefix = `edge-${index + 1}-`;
    const standalone = minirackPartPlan(part, rackIds, { prefix });
    assert.deepEqual(assembly.primitives.filter(p => p.id.startsWith(prefix)), standalone.primitives.filter(p => !p.id.endsWith("corner-trim") || prefix === "edge-1-"));
    assert.deepEqual(assembly.operations.filter(o => (o.id.startsWith(prefix) || o.target === `${prefix}part`) && o.tool !== "edge-1-corner-trim" && o.id !== "edge-2-place-cap"),
      standalone.operations.filter(o => o.tool !== `${prefix}corner-trim`));
  }
  assert.deepEqual(assembly.operations.find(o => o.id === "edge-2-place-cap"),
    { id: "edge-2-place-cap", type: "transform", target: "edge-2-part", position: [0, 0, top], rotation: [180, 0, 0], relative: false });
  const pocket = printed.primitives.find(p => p.id === "foot-nut-pocket");
  assert.deepEqual([pocket.position[2], pocket.parameters.h, pocket.parameters.sides], [FOOT_NUT.seat, FOOT_NUT.depth + 1, 6]);
  assert.ok(Math.abs(pocket.parameters.w * Math.sqrt(3) / 2 - 7.2) < 1e-9);
  assert.ok(!placed.primitives.some(p => /foot-nut/.test(p.id)));
});

test("the column prints lying, grooved corner up, on feet cut level into its inner legs", async () => {
  const { columnPrintPlan } = await import("../shared/minirack.js");
  for (const [file, turned] of [["Structure-Col-4U", false], ["Structure-Col-6U-dual-magnet", true]]) {
    const plan = columnPrintPlan(file, { [`${file}.step`]: "a".repeat(64), [M3_SNAP_SEAT_FILE]: "b".repeat(64) });
    const moves = plan.operations.filter(op => op.type === "transform" && op.target === "column");
    assert.deepEqual(moves.slice(0, 2).map(op => op.rotation), [[0, 0, 45], [-90, 0, 0]]);
    // The level cut keeps the column above the bed, the whole length.
    const bed = plan.primitives.find(p => p.id === "column-bed");
    assert.equal(bed.position[2], 0);
    assert.ok(plan.operations.some(op => op.id === "keep-column-bed" && op.operation === "intersect"));
    // Only the 6U (307 mm) turns corner to corner to fit the 256 mm plate.
    assert.equal(moves.length === 4, turned);
  }
});

test("the rack uses one printable 4U column and the same snap seat at all rows", async () => {
  const { minirackPartPlan } = await import("../shared/minirack.js");
  const rack = planRack({ counts: { rpi4b: 1 }, columns: "4U" });
  const ids = Object.fromEntries(assemblyFiles(rack).map((file, i) => [file, String(i + 1).padStart(64, "0")]));
  const clean = minirackPartPlan(CORNER_COLUMN_PART, ids);
  assert.ok(!clean.primitives.some(p => p.id.startsWith("cap-trap-")));
  assert.ok(!clean.primitives.some(p => p.id.startsWith("nut-trap-")));
  assert.deepEqual(clean.operations.filter(o => o.type === "import" && o.id.startsWith("panel-snap-seat-")).map(o => o.assetId),
    [ids[M3_SNAP_SEAT_FILE], ids[M3_SNAP_SEAT_FILE]]);
  assert.equal(clean.operations.filter(o => o.type === "import" && o.id.startsWith("cap-snap-seat-")).length, 2);
  assert.ok(clean.operations.some(o => o.id === "cap-snap-seat-x-row" && o.count === 2));
  assert.deepEqual(rack.corners.filter(p => p.column).map(p => p.id), ["corner-column"]);
  for (const units of ["4U", "6U"]) {
    const config = planRack({ counts: { rpi4b: 1 }, columns: units });
    const assets = Object.fromEntries(assemblyFiles(config).map((file, i) => [file, String(i + 1).padStart(64, "0")]));
    const prefix = "column-5-";
    const part = config.corners.find(p => p.column);
    const print = minirackPartPlan(part, assets, { prefix });
    const assembly = rackAssemblyPlan(config, assets);
    assert.deepEqual(assembly.primitives.filter(p => p.id.startsWith(prefix)), print.primitives);
    const operations = assembly.operations.filter(o => o.id.includes(prefix));
    const lastCut = print.operations.findIndex(o => o.tool === `${prefix}column-bed`);
    assert.ok(lastCut >= 0);
    assert.deepEqual(operations.slice(0, lastCut + 1), print.operations.slice(0, lastCut + 1));
    assert.ok(operations.slice(lastCut + 1).every(o => o.type === "transform"));
  }
});

// print-design, wall roots: every stock screw boss we print (lid, floor, solid panels) stands on a 45 degree ring. Half way out the ring the material reaches half a leg past
// the field; past the ring only the field is left; the floor's counterbore stays open.
test("stock screw bosses get a 45 degree ring at their roots", { timeout: 300000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), "jumpstart-flares-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const output = join(dir, "kernel.cjs");
  await build({
    stdin: { contents: 'export { initKernel, buildBodies, setAsset } from "./src/kernel.js"; export { resolveNode } from "./src/store.js";', resolveDir: root },
    bundle: true, platform: "node", format: "cjs", outfile: output, logLevel: "error",
    alias: { replicad: join(root, "third_party/replicad/src/index.ts"), "opentype.js": join(root, "third_party/opentype.js/dist/opentype.module.js"),
      flatbush: join(root, "third_party/flatbush/index.js"), flatqueue: join(root, "third_party/flatqueue/index.js") },
  });
  const kernel = createRequire(import.meta.url)(output);
  await kernel.initKernel(opencascade, gunzipSync(await readFile(join(root, "src/occt-gz.wasm"))));
  const { BOSS, BRIDGE, FOOT_NUT, bevelledPlan } = await import("../shared/minirack.js");
  const ids = {}, assets = {};
  for (const file of ["Top-Panel-Slots", "Top-Panel-Fan-120", "Panel-1U-Solid", "Structure-Cap-v2"]) {
    const bytes = await readFile(join(root, "third_party/microlab-2/step", `${file}.step`));
    ids[`${file}.step`] = createHash("sha256").update(bytes).digest("hex");
    assets[ids[`${file}.step`]] = { kind: "step", name: `${file}.step`, data: "" };
    kernel.setAsset(ids[`${file}.step`], "step", new Uint8Array(bytes));
  }
  // World-space mesh of the plan's one body, checked to be a single closed piece.
  const mesh = (label, plan, part) => {
    const built = buildModelPlan({ id: label, seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets }, plan);
    // The lid's accent inlay is its own body, in the lid's top face; the bosses are the lid's.
    const parts = built.document.bodies.filter(entry => entry.name !== "Lid inlay, accent colour");
    if (!part) assert.equal(parts.length, 1, label);
    const body = part ? parts.find(entry => entry.id === built.featureBodyIds[part]) : parts[0];
    assert.ok(body, label);
    const m = body.m;
    const [result] = kernel.buildBodies([{ id: label, rev: label, node: kernel.resolveNode(body.node, built.document) }]);
    assert.equal(result.ok, true, `${label}: ${result.error}`);
    const v = result.mesh.vertices, w = new Float64Array(v.length);
    for (let i = 0; i < v.length; i += 3) for (let k = 0; k < 3; k++) w[i + k] = m[k] * v[i] + m[4 + k] * v[i + 1] + m[8 + k] * v[i + 2] + m[12 + k];
    const world = { vertices: w, triangles: result.mesh.triangles };
    const check = inspectTriangleMesh(world);
    assert.equal(check.disconnectedComponents, 1, label);
    assert.equal(check.boundaryEdges, 0, label);
    assert.equal(check.degenerateTriangles, 0, label);
    return world;
  };
  const spans = (m, axis, point) => sampleSolidIntervals(m, { axis, point }).intervals;
  const r = BOSS.diameter / 2, { leg } = BOSS.flare, near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.05, `${what}: ${a}, expected ${b}`);

  // Lid and floor: bosses hang under the 2 mm field (z 2 to 4); top face down they stand up off it.
  const a = BRIDGE.at;
  for (const [label, plan] of [["floor", bevelledPlan("Top-Panel-Slots", ids, { feet: true })], ["lid", bevelledPlan("Top-Panel-Fan-120", ids, { accent: true })]]) {
    const m = mesh(label, plan);
    near(spans(m, "z", [a - r - leg / 2, a, 0])[0][0], BOSS.height - leg / 2, `${label} ring half way out`);
    near(spans(m, "z", [a - r - leg - 0.2, a, 0])[0][0], BOSS.height, `${label} field past the ring`);
    if (label === "floor") assert.ok(spans(m, "z", [a + 2.9, a, 0]).at(-1)[1] <= BRIDGE.ceiling + 0.01, "the floor's counterbore stays open over its web");
  }
  const footCap = mesh("bottom cap", bevelledPlan("Structure-Cap-v2", ids, { feet: true }));
  for (const [x, y] of [[a, a], [-a, a], [-a, -a], [a, -a]]) {
    const towardCenter = Math.sign(x);
    assert.deepEqual(spans(footCap, "z", [x - towardCenter * 2.1, y, 0]), [], "M4 clearance hole stays open");
    near(spans(footCap, "z", [x - towardCenter * 3, y, 0])[0][1], FOOT_NUT.seat, "flat M4 nut seat");
    near(spans(footCap, "z", [x - towardCenter * 4.6, y, 0]).at(-1)[1], FOOT_NUT.seat + FOOT_NUT.depth, "reinforced nut pocket rim");
  }
  const rack = planRack({ counts: { rpi4b: 1 }, columns: "4U", fan: false });
  for (const [i, file] of assemblyFiles(rack).entries()) {
    if (ids[file]) continue;
    const id = String(i + 1).padStart(64, "0");
    ids[file] = id;
    assets[id] = { kind: "step", name: file, data: "" };
  }
  const assembly = rackAssemblyPlan(rack, ids);
  const mountedBottom = mesh("assembled bottom cap", assembly, "edge-1-part");
  const top = 25.15 + 4 * 44.5 + 0.35 + 24.8;
  const mountedTop = mesh("assembled top cap", assembly, "edge-2-part");
  const topPrint = mesh("standalone top cap", bevelledPlan("Structure-Cap-v2", ids));
  const standaloneTop = { ...topPrint, vertices: topPrint.vertices.map((value, i) => i % 3 === 0 ? value : i % 3 === 1 ? -value : top - value) };
  for (const [mounted, standalone] of [[mountedBottom, footCap], [mountedTop, standaloneTop]]) {
    near(inspectTriangleMesh(mounted).signedVolume, inspectTriangleMesh(standalone).signedVolume, "Cap volume in both workflows");
    for (const [x, y] of [[a, a], [a - 3, a], [a - 4.6, a], [-89.3, -95.3], [95.3, 89.3]]) {
      assert.deepEqual(spans(mounted, "z", [x, y, 0]).flat().map(v => Math.round(v * 100)),
        spans(standalone, "z", [x, y, 0]).flat().map(v => Math.round(v * 100)), `Cap section at ${x}, ${y}`);
    }
  }
  for (const [cap, z, up] of [[mountedBottom, 15, 1], [mountedTop, top - 15, -1]]) {
    for (const offset of [-1.5, 0, 1.5]) {
      for (const [axis, point] of [["y", [-89.3, 0, z + offset]], ["x", [0, -89.3, z + offset]]]) {
        assert.ok(spans(cap, axis, point).every(([lo, hi]) => hi <= -106 || lo >= -92),
          `M3 passage stays open through both walls at z=${point[2]}`);
      }
    }
    assert.ok(spans(cap, "y", [-89.3, 0, z + up * 4]).some(([lo, hi]) => lo < -95.75 && hi > -95.75),
      "solid web above the bore fills the former nut shaft");
  }
  // A solid panel in front pose: outer face at y = -106, field to -104, bosses toward +y on x = ±89.3.
  {
    const m = mesh("panel", chamferedPlan("Panel-1U-Solid", ids, 1)), x = -PANEL.spanX / 2, z = 11.15, field = -106 + 4 - BOSS.height;
    for (const [px, pz] of [[x + r + leg / 2, z], [-x - r - leg / 2, z + PANEL.pitchZ]]) near(spans(m, "y", [px, 0, pz])[0][1], field + leg / 2, `panel ring at ${px}, ${pz}`);
    near(spans(m, "y", [x + r + leg + 0.2, 0, z])[0][1], field, "panel field past the ring");
  }
});


test("the parts and shopping lists split into table columns", async () => {
  const { partRows, hardwareRows } = await import("../shared/minirack.js");
  const plan = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 }, fan: true });
  const parts = partRows(plan), row = id => parts.find(entry => entry.id === id);
  assert.deepEqual([row("corner-cap").qty, row("corner-cap").pose], [1, "as modelled, wide face down"]);
  assert.equal(row("corner-cap-top").qty, 1);
  assert.ok(!/print /.test(row("corner-column").detail) && /^lying/.test(row("corner-column").pose));
  assert.ok(parts.every(entry => entry.qty > 0 && entry.name));
  const hardware = hardwareRows(plan), item = id => hardware.find(entry => entry.id === id);
  assert.deepEqual(item("screw-flange"), { buy: null, id: "screw-flange", qty: 16, name: "M3 × 10 countersunk screw", spec: "ISO 10642 / DIN 7991, stainless A2", use: "cap flanges into the columns, flush" });
  assert.equal(item("feet").use, "20 × 9 mm");
  assert.equal(hardware.length, plan.hardware.length);
  // The cost table splits the same way and puts the filament first.
  const { costRows } = await import("../shared/minirack.js");
  const cost = costRows(plan, 500).rows;
  assert.deepEqual([cost[0].name, cost[0].qty], ["Filament", 0.5]);
  assert.deepEqual(["name", "spec", "use"].map(key => cost.find(entry => entry.id === "screw-flange")[key]), ["M3 × 10 countersunk screw", "ISO 10642 / DIN 7991, stainless A2", "cap flanges into the columns, flush"]);
});

test("the cable grommet prints flat in the accent colour and fits the notch", { timeout: 180000 }, async t => {
  const { GROMMET, CABLE, printFit, grommetPlan, grommetLipHeight, lines, planRack } = await import("../shared/minirack.js");
  const plan = planRack({ counts: { rpi4b: 4, flexMini: 1, lrs75: 1 } });
  // Two per opening: one for each half.
  assert.deepEqual(plan.corners.filter(part => part.grommet).map(part => [part.id, part.qty]), [["cable-grommet", 2 * plan.passthrough.ports]]);
  // Grommet: the web lines the notch at the seat fit, the flange covers the plate, and the lip's
  // underside rises at 45 degrees (print-design, overhangs).
  assert.equal(GROMMET.fit, -0.05);
  assert.equal(GROMMET.web, lines(4));
  const grommet = grommetPlan(), lips = grommet.primitives.filter(p => /^grommet-lip-\d$/.test(p.id));
  // The lip rings step out lip / steps per 0.2 mm layer: steeper than 45 degrees from the bed.
  assert.equal(lips.length, GROMMET.steps);
  assert.ok(GROMMET.rise >= GROMMET.lip / GROMMET.steps, "lip underside within 45 degrees of vertical");
  // It starts right at the plate's back face: no gap to move in.
  assert.ok(Math.abs(lips[0].position[2] - (GROMMET.face + 4)) < 1e-9, "the lip starts at the plate's back face");
  const keep = grommet.primitives.find(p => p.id === "grommet-keep");
  assert.ok(Math.abs(keep.parameters.w * Math.sqrt(3) / 2 - (CABLE.width - 2 * GROMMET.fit)) < 1e-9, "web line to line in the notch");
  assert.equal(grommet.sketches.length, 1);
  // Both build as one piece in the kernel.
  const dir = await mkdtemp(join(tmpdir(), "jumpstart-grommet-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const output = join(dir, "kernel.cjs");
  await build({
    stdin: { contents: 'export { initKernel, buildBodies } from "./src/kernel.js"; export { resolveNode } from "./src/store.js";', resolveDir: root },
    bundle: true, platform: "node", format: "cjs", outfile: output, logLevel: "error",
    alias: { replicad: join(root, "third_party/replicad/src/index.ts"), "opentype.js": join(root, "third_party/opentype.js/dist/opentype.module.js"),
      flatbush: join(root, "third_party/flatbush/index.js"), flatqueue: join(root, "third_party/flatqueue/index.js") },
  });
  const kernel = createRequire(import.meta.url)(output);
  await kernel.initKernel(opencascade, gunzipSync(await readFile(join(root, "src/occt-gz.wasm"))));
  for (const part of [grommet]) {
    const doc = { id: part.name, seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets: {} };
    const compiled = buildModelPlan(doc, part);
    assert.equal(compiled.document.bodies.length, 1, part.name);
    const [body] = compiled.document.bodies;
    const [result] = kernel.buildBodies([{ id: body.id, rev: body.id, node: kernel.resolveNode(body.node, compiled.document) }]);
    assert.equal(result.ok, true, result.error);
    assert.equal(inspectTriangleMesh(result.mesh).disconnectedComponents, 1, part.name);
    // Across the upright sides, at the web's height: the two webs alone, each lining the notch at the
    // seat fit. Across the bottom of the U: the web and the flange's V, so the hex is corner down.
    const v = result.mesh.vertices, m = body.m, world = [];
    for (let i = 0; i < v.length; i += 3) for (let k = 0; k < 3; k++) world.push(m[k] * v[i] + m[4 + k] * v[i + 1] + m[8 + k] * v[i + 2] + m[12 + k]);
    const mesh = { vertices: world, triangles: Array.from(result.mesh.triangles) }, edge = CABLE.width / 2 - GROMMET.fit;
    const webs = sampleSolidIntervals(mesh, { axis: "x", point: [0, -3, 3] }).intervals;
    assert.equal(webs.length, 2, JSON.stringify(webs));
    for (const [a, b] of webs) assert.ok(Math.abs(Math.max(Math.abs(a), Math.abs(b)) - edge) < 0.01 && Math.abs(b - a - GROMMET.web) < 0.01, JSON.stringify(webs));
    // The lip runs round the bottom of the U too: at the V's corner it stands lip out past the web.
    const lipZ = GROMMET.face + 4 + grommetLipHeight() / 2, [[atLip]] = [sampleSolidIntervals(mesh, { axis: "y", point: [0, 0, lipZ] }).intervals];
    assert.ok(Math.abs(atLip[0] + (CABLE.width - 2 * GROMMET.fit + 2 * GROMMET.lip) / Math.sqrt(3)) < 0.01, `lip at the V: ${atLip}`);
    const [[low]] = [sampleSolidIntervals(mesh, { axis: "y", point: [0, 0, 0.6] }).intervals];
    assert.ok(Math.abs(low[0] + (CABLE.width + 2 * GROMMET.flange) / Math.sqrt(3)) < 0.01, `flange reaches the V's corner: ${low}`);
  }
});

test("every test print fits one plate, the tolerance plate included", () => {
  return import("../shared/minirack.js").then(({ CALIBRATION, calibrationPlan }) => {
    const ids = new Proxy({}, { get: () => "1".repeat(64) });
    // Without the lid's hex scales every test fits one plan, the back connector coupon included;
    // the turned seat trial prints on its own beside the lying slice.
    assert.doesNotThrow(() => calibrationPlan(ids, Object.keys(CALIBRATION).filter(id => id !== "lyingTurned")));
    assert.doesNotThrow(() => calibrationPlan(ids, ["lying", "lyingTurned"]));
    const all = calibrationPlan(ids);
    assert.ok(all.sketches.length <= 12, `${all.sketches.length} sketches`);
    // The lid set prints the lid's corner top face down with its inlay, both bodies turned together.
    const lid = calibrationPlan(ids, ["lid"]);
    assert.ok(lid.operations.some(op => op.target === "lid-part" && op.rotation?.[0] === 180));
    assert.ok(!lid.operations.some(op => op.type === "holePattern"), "no grille pattern on the corner");
    assert.ok(lid.operations.some(op => op.id === "keep-lid-inlay-window") && lid.operations.filter(op => op.rotation?.[0] === 180).map(op => op.target).sort().join() === "lid-accent-inlay,lid-part");
    // The tolerance plate needs no STEP.
    const set = calibrationPlan({}, ["tolerance"]);
    assert.deepEqual(["tolerance-plate", "grommet"].map(id => [...set.primitives, ...set.features].some(p => p.id === id)), [true, true]);
  });
});

test("the Pi tray's USB windows are closed by a flush skin, Ethernet stays open", () => {
  return import("../shared/minirack.js").then(({ PI_BLANK, chamferedPlan, rackAssemblyPlan, planRack, lines }) => {
    const ids = new Proxy({}, { get: () => "1".repeat(64) });
    const printed = chamferedPlan("Tray-0.5U-RPi4x2", ids, 0.5), skin = printed.primitives.find(p => p.id === "usb-blank");
    // On the face's outer side, spanning both USB windows of a board, copied to the other board.
    assert.ok(Math.abs(skin.position[1] - skin.parameters.d / 2 - PI_BLANK.face) < 1e-9 && skin.parameters.d === lines(2));
    assert.ok(skin.position[0] - skin.parameters.w / 2 <= -72.55 && skin.position[0] + skin.parameters.w / 2 >= -39.5 && skin.position[0] + skin.parameters.w / 2 < -36.5, "stops short of the Ethernet window");
    assert.equal(printed.operations.find(op => op.id === "usb-blank-pair").spacing, PI_BLANK.pitch);
    assert.ok(printed.operations.some(op => op.id === "join-usb-blank" && op.operation === "join"));
    // The assembled rack shows it on every Pi tray.
    const plan = planRack({ counts: { rpi4b: 4 } });
    const trays = plan.placements.filter(entry => entry.file === "Tray-0.5U-RPi4x2").length;
    const assembly = rackAssemblyPlan(plan, ids);
    assert.equal(assembly.primitives.filter(p => /usb-blank$/.test(p.id)).length, 1);
    assert.equal(assembly.operations.filter(op => op.type === "addInstance" && op.name === "Tray-0.5U-RPi4x2").length, trays - 1);
  });
});

test("the lid's accent is a flush colour inlay in its first layers, not a groove", () => {
  return import("../shared/minirack.js").then(({ ACCENT, bevelledPlan, rackAssemblyPlan, planRack, lines }) => {
    const ids = new Proxy({}, { get: () => "1".repeat(64) });
    const lid = bevelledPlan("Top-Panel-Fan-120", ids, { accent: true });
    const inlay = lid.primitives.find(p => p.id === "accent-inlay");
    // Three 0.2 mm layers from the top face (the first ones on the bed), 4 lines wide, flush.
    assert.equal(ACCENT.depth, 0.6);
    assert.equal(ACCENT.width, lines(4));
    assert.ok(Math.abs(inlay.position[2] + inlay.parameters.h - 4) < 1e-9 && Math.abs(inlay.parameters.h - ACCENT.depth) < 1e-9);
    // The ring is the inlay, cut from the lid and kept as the second body.
    assert.ok(lid.operations.some(op => op.id === "cut-accent" && op.tool === "accent-inlay" && op.operation === "cut" && op.keepTool));
    assert.equal(inlay.name, "Lid inlay, accent colour");
    assert.ok(!lid.primitives.some(p => /groove/.test(p.id)));
    // No separate ring to print any more.
    assert.ok(!planRack({ counts: { rpi4b: 1 }, fan: true }).corners.some(part => part.id === "corner-accent"));
    assert.ok(rackAssemblyPlan(planRack({ counts: { rpi4b: 1 }, fan: true }), ids).primitives.some(p => /accent-inlay$/.test(p.id)));
  });
});

test("the lid's accent is the ring round its edge alone, with no hex scales", async () => {
  const { bevelledPlan } = await import("../shared/minirack.js");
  const ids = { "Top-Panel-Fan-120.step": "a".repeat(64) };
  const plan = bevelledPlan("Top-Panel-Fan-120", ids, { accent: true });
  assert.ok(!plan.primitives.some(p => /scale/.test(p.id)) && !plan.operations.some(op => /scale/.test(op.id)), "no scale prisms, patterns or recesses");
  assert.equal(plan.primitives.filter(p => p.name === "Lid inlay, accent colour").length, 1, "the ring is the inlay");
});
test("the tolerance plate brackets every fit still taken from a starting value, labelled, in one piece", { timeout: 180000 }, async t => {
  const { TOLERANCE, MAGNET, NUT_TRAP, SCREW_CLEARANCE, FEET, CABLE, calibrationPlan } = await import("../shared/minirack.js");
  // Each row brackets the value the rack uses now.
  const within = (list, value) => Math.min(...list) <= value + 1e-9 && Math.max(...list) >= value - 1e-9;
  assert.ok(within(TOLERANCE.magnets, MAGNET.hole), "magnet pockets");
  assert.ok(within(TOLERANCE.nuts, NUT_TRAP.flats), "nut traps");
  assert.ok(within(TOLERANCE.holes, SCREW_CLEARANCE) && TOLERANCE.holes.includes(FEET.hole), "screw and foot holes");
  const plan = calibrationPlan({}, ["tolerance"]);
  const byId = id => plan.primitives.find(p => p.id === id);
  // Every feature carries its size, engraved 0.6 mm into the top face beside it (print-design, engraving).
  assert.equal(TOLERANCE.label.depth, 0.6);
  const features = plan.primitives.filter(p => /^tolerance-(magnet|nut|hole)-\d+$/.test(p.id));
  assert.equal(features.length, TOLERANCE.magnets.length + TOLERANCE.nuts.length + TOLERANCE.holes.length);
  for (const f of features) {
    const label = byId(`${f.id}-label`);
    assert.ok(label && label.kind === "text" && Math.abs(label.position[2] - (4 - TOLERANCE.label.depth)) < 1e-9, f.id);
  }
  assert.deepEqual(TOLERANCE.nuts.map((f, i) => byId(`tolerance-nut-${i + 1}-label`).parameters.text), TOLERANCE.nuts.map(f => f.toFixed(1)));
  // Pockets open upward and leave a floor; holes go through.
  assert.ok(byId("tolerance-magnet-1").position[2] === 4 - MAGNET.depth && byId("tolerance-nut-1").position[2] === 4 - NUT_TRAP.depth);
  assert.ok(byId("tolerance-hole-1").position[2] < 0 && byId("tolerance-hole-1").parameters.h > 4);
  // The cable notch is the panel's: 22 mm across flats, centred on the plate's top edge.
  const notch = byId("tolerance-notch");
  assert.ok(Math.abs(notch.parameters.w - CABLE.width * 2 / Math.sqrt(3)) < 1e-9);
  // Plate and grommet both build as single pieces in the kernel.
  const dir = await mkdtemp(join(tmpdir(), "jumpstart-tolerance-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const output = join(dir, "kernel.cjs");
  await build({
    stdin: { contents: 'export { initKernel, buildBodies } from "./src/kernel.js"; export { resolveNode } from "./src/store.js";', resolveDir: root },
    bundle: true, platform: "node", format: "cjs", outfile: output, logLevel: "error",
    alias: { replicad: join(root, "third_party/replicad/src/index.ts"), "opentype.js": join(root, "third_party/opentype.js/dist/opentype.module.js"),
      flatbush: join(root, "third_party/flatbush/index.js"), flatqueue: join(root, "third_party/flatqueue/index.js") },
  });
  const kernel = createRequire(import.meta.url)(output);
  await kernel.initKernel(opencascade, gunzipSync(await readFile(join(root, "src/occt-gz.wasm"))));
  const compiled = buildModelPlan({ id: "tolerance", seq: 0, mode: "advanced", bodies: [], sketches: [], planes: [], joints: [], assets: {} }, plan);
  assert.equal(compiled.document.bodies.length, 2);
  for (const body of compiled.document.bodies) {
    const [result] = kernel.buildBodies([{ id: body.id, rev: body.id, node: kernel.resolveNode(body.node, compiled.document) }]);
    assert.equal(result.ok, true, `${body.name}: ${result.error}`);
    assert.equal(inspectTriangleMesh(result.mesh).disconnectedComponents, 1, body.name);
  }
});

test("the back connector coupon tries three C14 and three keystone cutouts in the cable panel's field", async () => {
  const { calibrationPlan, CONNECTOR, PLATE, LID_COUPON } = await import("../shared/minirack.js");
  const plan = calibrationPlan({}, ["connector"]), get = id => plan.primitives.find(p => p.id === id);
  // The field the latches clip into is the cable panel's, inside a 4 mm rim.
  assert.equal(get("connector-field").position[2], PLATE.field);
  for (const [kind, sizes] of [["c14", CONNECTOR.c14], ["keystone", CONNECTOR.keystone]]) sizes.forEach(([w, d], i) => {
    const cut = get(`connector-${kind}-${i + 1}`), relief = get(`connector-${kind}-${i + 1}-relief`);
    assert.deepEqual([cut.parameters.w, cut.parameters.d], [w, d]);
    assert.ok(cut.position[2] < 0 && cut.position[2] + cut.parameters.h > 4, `${kind} ${i + 1} goes through`);
    // print-design, bed edges: each opening is relieved at the bed face, where its flange seats.
    assert.ok(Math.abs(relief.parameters.w - w - 2 * CONNECTOR.relief) < 1e-9);
    assert.ok(Math.abs(relief.position[2] + relief.parameters.h - CONNECTOR.relief) < 1e-9);
    assert.match(get(`connector-${kind}-${i + 1}-label`).parameters.text, new RegExp(`^${w}x${d}$`));
  });
  // With the lid corner on the same row it still fits the X2D's 256 mm bed.
  assert.ok(LID_COUPON.size + 10 + CONNECTOR.size[0] <= 256);
  const both = calibrationPlan({}, ["connector", "tolerance"]);
  assert.ok(both.primitives.some(p => p.id === "tolerance-plate") && both.primitives.some(p => p.id === "connector-plate"));
  // "All tests" leaves it out: it is a print of its own.
  const ids = { "Structure-Col-4U.step": "a".repeat(64), "Structure-Cap-v2.step": "b".repeat(64), "Top-Panel-Slots.step": "c".repeat(64), "Top-Panel-Fan-120.step": "d".repeat(64) };
  ids[M3_SNAP_SEAT_FILE] = "e".repeat(64);
  assert.ok(!calibrationPlan(ids).primitives.some(p => p.id === "connector-plate"));
});
