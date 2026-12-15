import test from "node:test";
import assert from "node:assert/strict";
import { PI_BLANK, PI_LAYOUTS, PI_ROOTS, chamferedPlan, lines, piLayout, piTrayRef, planRack, rackAssemblyPlan, readRackRecipe, setPiLayout } from "../shared/minirack.js";
import { STARTING_POINTS, rackPartAt, rackPartFiles, rackPartPlan, rackPartRows } from "../browser/plans/rack-parts.js";
import { rackDrawing, shelvesOf } from "../browser/ui/rack-builder-draw.js";

const pi = layout => setPiLayout({ id: "rpi4b", devices: 2 }, layout);
const fake = files => Object.fromEntries(files.map(file => [file, file.replace(/\W/g, "").padEnd(64, "0").slice(0, 64)]));

test("a Pi shelf keeps its layout, a plain tray holds no Pi, and a count that no longer fits falls back", () => {
  const read = readRackRecipe({ stack: [pi("pair"), pi("edge"), pi("centre"), pi("plain")] });
  assert.deepEqual(read.stack, [{ id: "rpi4b", devices: 2 }, { id: "rpi4b", devices: 1 }, { id: "rpi4b", devices: 1, layout: "centre" }, { id: "rpi4b", devices: 0, layout: "plain" }]);
  assert.equal(readRackRecipe({ stack: [{ id: "rpi4b", devices: 0 }] }), null, "no Pi needs the plain layout");
  assert.equal(piLayout({ id: "rpi4b", devices: 1, layout: "plain" }), "edge", "a Pi added to a plain tray makes it a one-Pi tray");
  const plan = planRack(read);
  assert.deepEqual(plan.errors, []);
  assert.equal(plan.counts.rpi4b, 4);
});

test("each layout prints its own part: the dual tray, the single stock tray, or the dual tray closed", () => {
  const plan = planRack({ stack: [pi("pair"), pi("edge"), pi("centre"), pi("plain")] });
  const rows = Object.fromEntries(rackPartRows(plan).map(row => [row.ref, row]));
  assert.equal(rows["chamfer-Tray-0.5U-RPi4x2"].qty, 2, "pair and edge are the same print");
  assert.equal(rows["chamfer-Tray-0.5U-RPi4"].part.file, "Tray-0.5U-RPi4");
  assert.equal(rows["pi-tray-plain"].part.blanks, "all");
  for (const layout of Object.keys(PI_LAYOUTS)) assert.ok(rows[piTrayRef(layout)], `${layout} has its part`);
  // Each shelf on the drawing picks the part it prints.
  const shelves = shelvesOf(plan, plan.height);
  assert.deepEqual(shelves.filter(e => e.kind === "pi").map(entry => rackPartAt(plan, { type: "shelf", entry })), ["chamfer-Tray-0.5U-RPi4x2", "chamfer-Tray-0.5U-RPi4x2", "chamfer-Tray-0.5U-RPi4", "pi-tray-plain"]);
});

test("trays that hold a Pi keep every window open; the plain tray closes them, two lines thick, flush with the face", () => {
  const skins = (file, opts) => chamferedPlan(file, fake([`${file}.step`]), 0.5, opts).primitives.filter(p => p.id.startsWith("usb-blank"));
  const span = p => [p.position[0] - p.parameters.w / 2, p.position[0] + p.parameters.w / 2];
  // The USB jacks stand 0.37 mm proud of the face (official RPi4 STEP), so no skin fits there.
  assert.deepEqual(skins("Tray-0.5U-RPi4x2"), []);
  assert.deepEqual(skins("Tray-0.5U-RPi4"), []);
  // Plain: both boards' USB and RJ45 windows.
  const plain = chamferedPlan("Tray-0.5U-RPi4x2", fake(["Tray-0.5U-RPi4x2.step"]), 0.5, { blanks: "all" });
  const usb = plain.primitives.find(p => p.id === "usb-blank"), rj45 = plain.primitives.find(p => p.id === "usb-blank-rj45");
  assert.ok(span(usb)[0] <= PI_BLANK.x[0] && span(usb)[1] >= PI_BLANK.x[1]);
  assert.ok(span(rj45)[0] <= PI_BLANK.rj45.x[0] && span(rj45)[1] >= PI_BLANK.rj45.x[1]);
  for (const id of ["usb-blank", "usb-blank-rj45"]) assert.ok(plain.operations.some(op => op.source === id && op.count === 2 && op.spacing === PI_BLANK.pitch));
  for (const p of [usb, rj45]) {
    assert.equal(p.parameters.d, lines(2), "a 2-line skin");
    assert.equal(p.position[1] - p.parameters.d / 2, PI_BLANK.face, "flush with the outer face");
  }
});

test("the dual Pi tray's face and fins get 45° root gussets of 1 mm on their floor side (print-design)", () => {
  const plan = chamferedPlan("Tray-0.5U-RPi4x2", fake(["Tray-0.5U-RPi4x2.step"]), 0.5);
  const profile = id => plan.sketches.find(s => s.id === `${id}-profile`).profile.points;
  const legs = points => { const [[a0, z0], [a1], [, z2]] = points; return [Math.abs(a1 - a0), z2 - z0].map(v => Math.round(v * 1e6) / 1e6); };
  // The face's runs along X behind its inner side, on the floor, and every gusset is joined.
  const face = profile("pi-root-face");
  assert.deepEqual(legs(face), [PI_ROOTS.leg + 0.2, PI_ROOTS.leg + 0.2], "45°, 1 mm legs plus 0.1 mm overlap each way");
  assert.ok(face[0][0] < PI_ROOTS.face && face[1][0] > PI_ROOTS.face && face[0][1] < PI_ROOTS.floor, "behind the face, on the floor");
  assert.equal(plan.features.find(f => f.id === "pi-root-face").distance, 2 * PI_ROOTS.span);
  PI_ROOTS.fins.forEach(([x, side], i) => {
    const fin = profile(`pi-root-fin-${i + 1}`);
    assert.deepEqual(legs(fin), [PI_ROOTS.leg + 0.2, PI_ROOTS.leg + 0.2]);
    assert.equal(Math.sign(fin[1][0] - x), side, `fin ${i + 1} gusset on its arm side`);
  });
  for (const id of ["pi-root-face", "pi-root-fin-1", "pi-root-fin-2", "pi-root-fin-3", "pi-root-fin-4"])
    assert.ok(plan.operations.some(op => op.type === "combine" && op.tool === id && op.operation === "join"), `${id} joined`);
  // Only the measured dual tray gets them.
  assert.ok(!chamferedPlan("Tray-0.5U-RPi4", fake(["Tray-0.5U-RPi4.step"]), 0.5).features.some(f => f.id.startsWith("pi-root")));
});

test("the drawing shows each layout's RJ45 windows: two, a free right one, one in the middle, none", () => {
  const plan = planRack({ stack: [pi("pair"), pi("edge"), pi("centre"), pi("plain")] });
  const front = rackDrawing({ height: plan.height, shelves: shelvesOf(plan, plan.height), placements: plan.placements, view: { sel: -1, solo: null, show: {}, vents: "triangle", fan: true } }).flat("front");
  assert.equal((front.match(/x="-36\.6"/g) || []).length, 2, "the dual trays' left windows");
  assert.equal((front.match(/x="55\.2"/g) || []).length, 2, "and their right ones");
  assert.equal((front.match(/x="9\.4"/g) || []).length, 1, "the single tray's middle window");
});

test("the assembled rack builds one body per Pi tray variant, skins only the plain one and instances the rest", () => {
  const plan = planRack({ stack: [pi("pair"), pi("pair"), pi("centre"), pi("plain"), pi("plain")] });
  const files = ["Tray-0.5U-RPi4x2.step", "Tray-0.5U-RPi4.step"];
  const ids = new Proxy(fake(files), { get: (target, key) => target[key] ?? String(key).replace(/\W/g, "").padEnd(64, "0").slice(0, 64) });
  const assembly = rackAssemblyPlan(plan, ids);
  const imports = assembly.operations.filter(op => op.type === "import" && [ids[files[0]], ids[files[1]]].includes(op.assetId));
  assert.equal(imports.length, 3, "pair, centre and plain each once");
  assert.equal(assembly.primitives.filter(p => /usb-blank$/.test(p.id)).length, 1, "one skin, on the plain tray");
  assert.equal(assembly.operations.filter(op => op.type === "addInstance" && op.name === "Tray-0.5U-RPi4x2").length, 2, "the second pair and plain trays are instances");
});

test("empty 0.5U and 1U frames are starting points in every rack, chamfered and countersunk", () => {
  for (const stack of [[pi("pair")], [{ id: "lrs75", devices: 1 }]]) {
    const rows = rackPartRows(planRack({ stack }));
    for (const start of STARTING_POINTS) {
      const row = rows.find(entry => entry.ref === start.id);
      assert.ok(row?.optional, `${start.id} is listed, optional`);
      assert.deepEqual(rackPartFiles(row), [`${start.file}.step`]);
      const built = rackPartPlan(row, fake(rackPartFiles(row)), { clearance: 0.1, vents: "triangle" });
      assert.ok(built.features.some(f => f.id.includes("chamfer")) || built.sketches.some(s => s.id.includes("chamfer")), "chamfered corners");
      assert.ok(built.primitives.some(p => p.id.includes("screw-sinks")), "countersunk screws");
      assert.equal(built.name, `${start.id}-v1`);
    }
  }
});
