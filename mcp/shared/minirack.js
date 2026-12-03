import { checkPrintFit } from "./print-area.js";

// Microlab 2 mini rack planner (https://github.com/canberkdurmus/microlab-2, MIT).
// Pure data and arithmetic: the UI renders it, the editor builds the generated trays.

export const MICROLAB = {
  footprint: 212,      // Cap and top panel outside size (mm)
  opening: 172,        // Clear span between the 20 mm columns (mm)
  unit: 44.5,          // Slot pitch of the Microlab 2 panels and trays (mm)
  fan: 120,            // Largest fan the stock panels take (mm)
  columns: [{ file: "Structure-Col-4U", units: 4 }, { file: "Structure-Col-6U-dual-magnet", units: 6 }],
};

// Assembly frame, read from the author's STEP placements: origin at the rack centre, Z 0 under
// the bottom cap. Columns sit 4.2 mm inside the cap edge, 5 mm deep in each cap; the first slot
// starts 0.35 mm above the cap. The column files model the (-X, -Y) corner.
const FRAME = { capHeight: 24.8, columnCentre: 91.8, columnBase: 5, slotBase: 25.15, capGap: 0.35, panel: 4,
  depth: { "Tray-0.5U-RPi4x2": 91.1, "Tray-1U-Template-Starter-2": 104 } };
const SIDES = { front: 0, left: -90, right: 90, back: 180 };

// Measured from Tray-1U-Template-Starter-2.step after the editor centres an import
// on X/Y with its base at Z 0. Column tabs sit at the -Y edge; between them the front is open.
export const STARTER_TRAY = {
  file: "Tray-1U-Template-Starter-2.step",
  floorTop: 2.6, front: -52, back: 52, floorHalfWidth: 79.4,
  // A generated floor may run back to here before it hits the back panel (rack interior, tray frame).
  maxBack: 150,
};

// `order` stacks the rack: 0 at the bottom, heaviest first. `units` is the slots the device occupies.
// Watts are estimates: `peak` is a busy device, `max` its supply rating. `external` ("mains" or "dc")
// means the device brings its own supply and stays off the 5 V rail.
export const DEVICES = {
  lrs75: { name: "Mean Well LRS-75-5 (5 V, 14 A)", order: 0, size: [99, 97, 30], supply: 70, perTray: 1, units: 1, generated: true, limit: 1,
    group: "Power", power: "Mains input: face the terminals inward, feed AC through the back passthrough panel with strain relief" },
  macMiniM4: { name: "Mac Mini M4", order: 1, size: [127, 127, 50], peak: 30, max: 155, external: "mains", perTray: 1, units: 2, generated: true, limit: 2,
    group: "Compute", power: "Mains: its own outlet behind the rack, cable through the back passthrough panel" },
  zboxCI325: { name: "Zotac ZBOX CI325 nano", order: 2, size: [127, 127, 45], peak: 15, max: 40, external: "dc", perTray: 1, units: 2, generated: true, limit: 2,
    group: "Compute", power: "19 V brick: keep the brick outside the rack, pass the DC lead through the back panel" },
  flexMini: { name: "UniFi Flex Mini (USW-Flex-Mini)", order: 3, size: [107.16, 70.15, 21.17], peak: 2.5, max: 3, perTray: 1, units: 1, generated: true, limit: 2,
    group: "Network", power: "5 V USB-C pigtail" },
  rpi4b: { name: "Raspberry Pi 4 Model B", order: 4, size: [85.6, 56.5, 17], peak: 7.6, max: 15.3, perTray: 2, units: 0.5, tray: "Tray-0.5U-RPi4x2", limit: 8,
    group: "Compute", power: "5.1 V USB-C pigtail; GPIO feed bypasses the Pi's input protection" },
};

// Catalog order for the UI and for the stack.
export const DEVICE_IDS = Object.keys(DEVICES).sort((a, b) => DEVICES[a].order - DEVICES[b].order);
export const FAN = { name: "Noctua NF-A12x25 5V PWM (120 mm)", peak: 1.5, max: 2, power: "5 V from the LRS-75-5; leave PWM open for full speed or drive it from a Pi GPIO" };

const PANELS = [[2, "Panel-2U-Solid"], [1, "Panel-1U-Solid"], [0.5, "Panel-0.5U-Solid"]];
// Our own passthrough: a stock solid panel with hexagonal cable openings cut through it, so it
// screws down exactly like every other panel and keeps the rack's hexagon language. The stock
// Panel-1U-Mag-Passthrough is magnetic and uses semicircular cutouts, so it is no longer used.
// 22 mm across flats on a 32 mm pitch: wide enough for a mains lead, and the 10 mm web between
// neighbours holds. The notch is cut as a prism, so there is no pattern margin to tune.
export const CABLE = { width: 22, pitch: 32, max: 3 };

function fillPanels(from, to, add) {
  for (const [size, file] of PANELS) while (to - from >= size - 1e-9) { add(file, from, size); from += size; }
}

// The stock panels a shell run swallows. A mono shell prints as one piece, so these are
// imports that get joined, not parts on the shopping list.
export function shellPanels(run) {
  const list = [];
  fillPanels(run.z, run.z + run.units, (file, z, units) => list.push({ file, z, units }));
  return list;
}

export const SHELLS = { classic: "Stock panels", mono: "One-piece sides" };

// Trays stack from the bottom: supply first (heaviest), then the switch, then compute.
export function planRack({ counts = {}, fan = true, columns = "auto", shell = "classic", printArea = false, cables = 1 } = {}) {
  const errors = [], warnings = [];
  const count = id => {
    const value = counts[id] ?? 0;
    if (!Number.isInteger(value) || value < 0 || value > DEVICES[id].limit) { errors.push(`${DEVICES[id].name}: enter 0 to ${DEVICES[id].limit}.`); return 0; }
    return value;
  };
  const n = Object.fromEntries(DEVICE_IDS.map(id => [id, count(id)]));
  const levels = [];
  for (const id of DEVICE_IDS) {
    const device = DEVICES[id];
    for (let left = n[id]; left > 0; left -= device.perTray) {
      const held = Math.min(device.perTray, left);
      levels.push({ id, units: device.units, devices: held, part: device.tray ?? null, generated: device.generated ?? null,
        label: held > 1 ? `${held} × ${device.name}` : device.name });
    }
  }
  const used = levels.reduce((sum, level) => sum + level.units, 0);
  const column = columns === "auto" ? MICROLAB.columns.find(entry => entry.units >= used) : MICROLAB.columns.find(entry => `${entry.units}U` === columns);
  if (!column) errors.push(columns === "auto" ? `The stack needs ${used}U; the tallest stock columns hold 6U.` : "Choose 4U or 6U columns.");
  else if (used > column.units) errors.push(`The stack needs ${used}U but ${column.units}U columns hold ${column.units}U.`);
  const height = column?.units ?? used;
  let z = 0;
  for (const level of levels) { level.z = z; z += level.units; }

  const sum = (ids, key) => ids.reduce((total, id) => total + (DEVICES[id][key] ?? 0) * n[id], 0);
  const railIds = DEVICE_IDS.filter(id => DEVICES[id].peak !== undefined && !DEVICES[id].external);
  const externalIds = DEVICE_IDS.filter(id => DEVICES[id].external && n[id] > 0);
  const power = {
    peak: sum(railIds, "peak") + (fan ? FAN.peak : 0),
    max: sum(railIds, "max") + (fan ? FAN.max : 0),
    supply: n.lrs75 ? DEVICES.lrs75.supply : 0,
    external: { peak: sum(externalIds, "peak"), max: sum(externalIds, "max") },
    outlets: externalIds.filter(id => DEVICES[id].external === "mains").reduce((total, id) => total + n[id], 0)
      + externalIds.filter(id => DEVICES[id].external === "dc").reduce((total, id) => total + n[id], 0) + (n.lrs75 ? 1 : 0),
  };
  const railCount = railIds.reduce((total, id) => total + n[id], 0);
  if (!power.supply && railCount) warnings.push("No supply in the rack: every 5 V device needs its own adapter.");
  if (power.outlets > 1) warnings.push(`${power.outlets} separate supplies: plan a strip behind the rack and keep the 19 V bricks outside it.`);
  for (const id of externalIds) {
    const depth = DEVICES[id].size[1];
    if (depth > STARTER_TRAY.back - STARTER_TRAY.front) warnings.push(`${DEVICES[id].name} is ${depth} mm deep: its tray runs ${Math.ceil(depth - (STARTER_TRAY.back - STARTER_TRAY.front))} mm past the stock floor and is held at the front only. Rest the back of the tray on the level below or add a rear foot.`);
  }
  if (power.supply && power.peak > power.supply * 0.8) warnings.push(`Busy load ${power.peak.toFixed(0)} W exceeds 80 % of the ${power.supply} W supply. Use a larger supply.`);
  else if (power.supply && power.max > power.supply) warnings.push(`At full USB load the devices could draw ${power.max.toFixed(0)} W, over the ${power.supply} W rating. Avoid bus-powered USB drives on the Pis.`);
  else if (power.supply && power.max > power.supply * 0.9) warnings.push(`Worst case ${power.max.toFixed(0)} W is ${Math.round(power.max / power.supply * 100)} % of the ${power.supply} W rating. Keep bus-powered USB drives off the Pis.`);
  if (power.supply) warnings.push("Set the LRS-75-5 V.ADJ trimmer to 5.1–5.2 V under load and use at least 18 AWG for the 5 V trunk.");

  // Front: trays, then solid panels. Back: a passthrough at the supply level when there is one.
  const placements = [], generated = new Map();
  const place = (file, side, z, units) => placements.push({ file, side, z, units });
  for (const level of levels) {
    if (level.part) place(level.part, "front", level.z, level.units);
    else { generated.set(level.id, (generated.get(level.id) || 0) + 1); place(null, "front", level.z, level.units); placements.at(-1).generated = level.id; }
  }
  let screws = 0;
  const runs = [];
  const ports = Number.isInteger(cables) && cables >= 1 && cables <= CABLE.max ? cables : 0;
  if (!ports) errors.push(`Choose 1 to ${CABLE.max} cable passthroughs.`);
  // One passthrough panel carries every mains and DC lead; put it at the lowest level that needs one.
  const cableLevel = levels.find(level => level.id === "lrs75" || DEVICES[level.id].external);
  if (column) {
    if (cableLevel) { place(null, "back", cableLevel.z, 1); Object.assign(placements.at(-1), { cables: ports }); }
    // The open spans left on each side once trays and the passthrough have their slots.
    for (const side of Object.keys(SIDES)) {
      const taken = placements.filter(entry => entry.side === side).sort((a, b) => a.z - b.z);
      let z = 0;
      for (const span of [...taken, { z: height, units: 0 }]) {
        if (span.z - z > 1e-9) runs.push({ side, z, units: span.z - z });
        z = Math.max(z, span.z + span.units);
      }
    }
    // Only the front stays modular: trays open to it, so its runs get re-cut every time a device is
    // added or moved, and a shell is printed for one run. Nothing mounts to the other three walls,
    // and the passthrough sits under the supply at the bottom, so those runs survive new devices.
    const monoSide = side => shell === "mono" && side !== "front";
    for (const run of runs) {
      if (monoSide(run.side)) { place(null, run.side, run.z, run.units); Object.assign(placements.at(-1), { shell: "solid" }); }
      else fillPanels(run.z, run.z + run.units, (file, at, units) => place(file, run.side, at, units));
    }
    // Microlab 2 README: 4 M3 pairs per screwed U on each side and 8 per cap (112 for a full 6U build).
    // A shell replaces that whole wall's screws with 4 at its corners.
    screws = 16;
    for (const side of Object.keys(SIDES)) {
      if (monoSide(side)) screws += 4 * runs.filter(run => run.side === side).length;
      else screws += 4 * height;
    }
    // The passthrough is a panel of its own, so it brings its own four screws on a mono back.
    if (cableLevel && monoSide("back")) screws += 4;
  }
  const bom = new Map(), add = (file, qty = 1) => bom.set(file, (bom.get(file) || 0) + qty);
  for (const entry of placements) if (entry.file) add(entry.file);
  if (column) add("Structure-Feet-Round-10mm", 4);
  const parts = [...bom].map(([file, qty]) => ({ file: `${file}.step`, qty }));
  const trays = [...generated].map(([id, qty]) => ({ id, qty, name: `${DEVICES[id].name} tray` }));
  const shells = placements.filter(entry => entry.shell).map(entry => ({
    id: `shell-${entry.side}-${entry.z}`, side: entry.side, z: entry.z, units: entry.units,
    name: `${entry.side[0].toUpperCase() + entry.side.slice(1)} shell ${entry.units}U`,
  }));
  // A one-piece side wall is printed flat, so its whole face has to land on the bed.
  for (const run of shells) {
    try { checkPrintFit(printArea, SHELL.width, shellFootprint(run), FRAME.panel, run.name); }
    catch (error) { errors.push(error.message); }
  }
  // No countersinks: a recess on the outer wall would wreck the face that prints against the bed.
  // The stock panel already recesses the head on its inner side, and every screw lands in a
  // heat-set insert rather than biting into plastic, so a panel can come off without stripping.
  const cablePanel = placements.find(entry => entry.cables);
  const passthrough = cablePanel ? { id: `passthrough-${cablePanel.z}`, z: cablePanel.z, ports: cablePanel.cables,
    name: `Cable passthrough, ${cablePanel.cables} × ${CABLE.width} mm hex` } : null;
  const hardware = [
    ...(screws ? [{ item: "M3 × 8 socket head screw", qty: screws }] : []),
    ...(screws ? [{ item: `M3 heat-set insert, ${INSERT.outer} × ${INSERT.length} mm`, qty: screws }] : []),
    ...(fan && column ? [{ item: FAN.name, qty: 1 }] : []),
  ];
  if (screws) warnings.push(`Heat-set inserts go in the columns, screws pass through the panels. The stock Microlab holes are drawn for M3 screws and nuts, so check a column hole against the ${INSERT.outer} mm insert before melting one in: ream it out where it is tighter, and skip the insert where the column already has a nut trap.`);
  // Every part on a vertical edge is printed with the bevelled corner, so none comes from the stock list.
  const corners = [];
  if (column) {
    corners.push({ id: "corner-column", file: column.file, qty: 4, column: true, name: `Corner column ${column.units}U (${column.file}, bevelled corner)` });
    corners.push({ id: "corner-cap", file: "Structure-Cap-v2", qty: 2, name: "Structure-Cap-v2, bevelled corners" });
    corners.push({ id: "corner-lid", file: fan ? "Top-Panel-Fan-120" : "Top-Panel-Slots", qty: 1, accent: true,
      name: `${fan ? "Top-Panel-Fan-120" : "Top-Panel-Slots"} lid, accent rim (change filament at ${FRAME.panel.toFixed(1)} mm)` });
    corners.push({ id: "corner-floor", file: "Top-Panel-Slots", qty: 1, name: "Top-Panel-Slots floor, bevelled corners" });
  }
  return { levels, used, height, column: column?.file ?? null, corners, fan, shell, cables: ports, power, warnings, errors, parts, trays, shells, passthrough, hardware, placements };
}

// A native plan that imports the starter tray and adds corner stops. The front lip stays
// low so ports on the front edge remain reachable.
// The face plate IS a stock Microlab panel with the device window cut out of it, so it carries the
// same screw bosses, width and thickness as every other panel on the rack. Nothing is measured.
export function trayFacePanels(id) { return shellPanels({ z: 0, units: DEVICES[id].units }); }

export function trayPlan(id, assetIds, clearance = 0.6, { prefix = "", offset = [0, 0, 0] } = {}) {
  const asset = file => { const found = assetIds?.[`${file}.step`]; if (!found) throw new Error(`Missing ${file}.step.`); return found; };
  const device = DEVICES[id];
  if (!device?.generated) throw new Error("This device uses a stock Microlab tray.");
  if (!(clearance >= 0 && clearance <= 3)) throw new Error("Clearance must be 0 to 3 mm.");
  const [w, d, h] = device.size, t = STARTER_TRAY, wall = 1.6, leg = 12, lip = 2.5, sink = 0.6;
  const stop = Math.min(10, h / 2), base = t.floorTop - sink;
  const half = w / 2 + clearance, front = t.front + wall + clearance, back = front + d + clearance;
  if (half + wall > t.floorHalfWidth) throw new Error(`${device.name} is wider than the 1U starter tray floor.`);
  if (back + wall > t.maxBack) throw new Error(`${device.name} is deeper than the rack interior.`);
  const box = (name, cx, cy, bw, bd, bh) => ({ id: prefix + name, kind: "box", parameters: { w: bw, d: bd, h: bh + sink }, position: [cx + offset[0], cy + offset[1], base + offset[2]] });
  const primitives = [];
  // Devices deeper than the stock floor get a floor extension joined to the starter tray's back edge.
  // ponytail: a plain cantilevered slab; add ribs or a rear foot if your device is heavy.
  if (back + wall > t.back) {
    const extra = back + wall - t.back;
    primitives.push({ id: `${prefix}floor-extension`, kind: "box", parameters: { w: 2 * (half + wall), d: extra + 0.2, h: t.floorTop },
      position: [offset[0], t.back + extra / 2 - 0.1 + offset[1], offset[2]] });
  }
  for (const side of [-1, 1]) {
    const name = side > 0 ? "right" : "left", x = side * (half + wall / 2);
    primitives.push(box(`front-side-${name}`, x, front + leg / 2 - wall / 2, wall, leg + wall, stop));
    primitives.push(box(`front-lip-${name}`, side * (half - leg / 2), t.front + wall / 2, leg, wall, lip));
    primitives.push(box(`back-side-${name}`, x, back - leg / 2 + wall / 2, wall, leg + wall, stop));
    primitives.push(box(`back-stop-${name}`, side * (half - leg / 2), back + wall / 2, leg, wall, stop));
  }
  // A face plate closes the slot the way a stock Microlab tray does: a plate flush with the rack
  // face, with a window the device slides through so its ports stay reachable.
  const plateH = device.units * MICROLAB.unit - 0.05;
  const window = { w: w + clearance * 2 + 0.4, h: h + clearance + 0.4, z: t.floorTop - 0.2 };
  if (window.w > SHELL.width - FACE.frame * 2) throw new Error(`${device.name} is too wide for a face plate.`);
  if (window.z + window.h > plateH - FACE.frame) throw new Error(`${device.name} is too tall for its ${device.units}U face plate.`);
  const port = { id: `${prefix}face-window`, kind: "box", parameters: { w: window.w, d: FRAME.panel + 2, h: window.h },
    position: [offset[0], t.front + FRAME.panel / 2 + offset[1], window.z + offset[2]] };

  const tray = `${prefix}tray`;
  const operations = [{ id: tray, type: "import", assetId: asset(STARTER_TRAY.file.replace(/\.step$/, "")), position: offset }];
  let faces = 0;
  for (const panel of trayFacePanels(id)) {
    const face = `${prefix}face-${++faces}`;
    operations.push({ id: face, type: "import", assetId: asset(panel.file), rotation: [0, 0, PANEL.flip],
      position: [offset[0], t.front + FRAME.panel / 2 + offset[1], panel.z * MICROLAB.unit + offset[2]] });
    operations.push({ id: `join-${face}`, type: "combine", target: tray, tool: face, operation: "join" });
  }
  operations.push(...primitives.map(p => ({ id: `join-${p.id}`, type: "combine", target: tray, tool: p.id, operation: "join" })));
  operations.push({ id: `cut-${port.id}`, type: "combine", target: tray, tool: port.id, operation: "cut" });
  primitives.push(port);
  return { name: `Microlab tray · ${device.name}`.slice(0, 80), mode: "advanced", primitives, operations };
}

// One printed shell per open run: the stock panels for that run, bridged by a skin that
// overlaps their outer face. The outer surface stays flush with the cap, the stacking seams
// disappear, and the Microlab screw bosses stay where they are, so nothing needs measuring.
// `width` is measured from Panel-1U-Solid.step: the skin covers the whole panel face, columns included,
// so no stacking seam is left showing. Panels are 44.45 tall on a 44.5 pitch, so the skin bridges 0.05 gaps.
export const SHELL = { skin: 2, gap: 0.7, width: 199.6 };
// Face plate on a generated tray: as wide as a stock panel, thin enough to clear the device behind it.
export const FACE = { thickness: 2, frame: 4 };
// Brass heat-set inserts: the 4 mm panels are too thin to thread, and the columns would crack.
export const INSERT = { outer: 4, length: 5 };

// Measured out of the stock STEP files (see mcp/tests/minirack.test.mjs for the numbers):
// each solid panel carries 4 M3 clearance holes per U, 3.2 mm through, with a 7.2 x 2 mm recess
// on ONE face. Mounted as exported that recess lands on the show side. Turning the panel half a
// turn about Z puts it inside instead: the hole grid is symmetric about both axes, so it still
// lines up, and the outer wall stays a smooth face that prints straight onto the bed.
export const PANEL = { hole: 3.2, recess: { diameter: 7.2, depth: 2 }, pitchZ: 22.25, spanX: 178.6, flip: 180 };
const isSolidPanel = file => /^Panel-[\d.]+U-Solid$/.test(file);

// Hex vents, not round ones. Honest reason: this wall prints flat, so the holes run up the Z axis
// and a circle would not stair-step here either. The hexagon buys a consistent design language, a
// stiffer web between holes, and an opening that still prints clean if a wall is ever stood up,
// where a circle's top arc would need bridging.
// The layout is the design: a honeycomb (every other row shifted half a pitch), cut as a window
// whose corners step in at 60 degrees, `corner` holes deep. Every hole sits 14 mm from all six
// neighbours, so for the same web it fits more holes than a square grid, and the webs run three
// ways, which stiffens the wall. Across flats 10 mm leaves a 2.4 mm web at the hex points and
// 4 mm at the flats, several perimeters at any sane nozzle. The 24 mm margin keeps clear of the
// screw bosses and the stacking rims, and the tallest 6U wall stays under the 200 holes one
// pattern allows.
export const VENT = { width: 10, pitch: 14, margin: 24, corner: 2, max: 200 };
const VENT_ROW = VENT.pitch * Math.sqrt(3) / 2;

// Hole centres [across, up] from the middle of a width x height face, whole holes only.
export function ventPoints(width, height) {
  const reach = VENT.width / Math.sqrt(3), room = span => span - 2 * (VENT.margin + reach);
  const cols = Math.max(0, Math.floor(room(width) / VENT.pitch) + 1);
  // An odd row count puts a full row on both edges, so the window is symmetric top to bottom.
  let rows = Math.max(0, Math.floor(room(height) / VENT_ROW) + 1);
  if (rows % 2 === 0) rows--;
  if (cols < 3 || rows < 1) return [];
  const corner = Math.min(VENT.corner, (rows - 1) / 2, Math.floor((cols - 1) / 2));
  const points = [];
  for (let j = 0; j < rows; j++) {
    const n = j % 2 ? cols - 1 : cols, drop = Math.max(0, corner - Math.min(j, rows - 1 - j));
    for (let i = drop; i < n - drop; i++) points.push([(i - (n - 1) / 2) * VENT.pitch, (j - (rows - 1) / 2) * VENT_ROW]);
  }
  return points.slice(0, VENT.max);
}
// World direction the outer face of a shell points once the run is turned onto its side.
const FACE_DIR = { 0: "-y", 90: "+x", 180: "+y", "-90": "-x" };

// The printed size of one shell, laid flat on the bed. Panels are 44.45 tall on a 44.5 pitch,
// so a run is that much shorter than its slot count. Print it skin side down: the bed face is
// the one that comes out smooth, and on this part that face is the one people see.
export function shellFootprint(run) { return run.units * MICROLAB.unit - 0.05; }

// The shell prints show face down, so its face edges are first layers. A 0.5 mm reveal on all four
// takes off the elephant's foot that would otherwise flare into the column beside it, and leaves
// the thin shadow line that hides a height step between neighbours. The grooves are the accent
// lines, in shadow rather than colour: on the bed they are a 1 mm gap in the first layers under a
// 1 mm bridge, so they print clean with no filament change.
export const REVEAL = 0.5;
export const GROOVE = { width: 1, depth: 0.6, inset: 12, length: 140 };
function faceFinish(prefix, run, angle, at) {
  const half = MICROLAB.footprint / 2, edge = SHELL.width / 2, s = REVEAL * Math.SQRT2;
  const bottom = FRAME.slotBase + run.z * MICROLAB.unit, h = shellFootprint(run);
  const alongX = angle % 180 === 0, axis = alongX ? "X" : "Y", k = alongX ? 0 : 1;
  // Each cut is one primitive patterned twice; a box turns about its base centre, so the
  // 45 degree ones are stepped back by half their height to centre them on the edge.
  const primitives = [], operations = [], members = [];
  const twice = (id, axisName, spacing) => { operations.push({ id: `${id}-pair`, type: "pattern", source: id, mode: "linear", axis: axisName, count: 2, spacing }); members.push(`${id}-pair`); };
  // Vertical edges: start from the one nearer the world origin side of the pattern axis.
  const sides = [at([-edge, -half], bottom - 1), at([edge, -half], bottom - 1)].sort((p, q) => p[k] - q[k]);
  primitives.push({ id: `${prefix}reveal-side`, kind: "box", parameters: { w: s, d: s, h: h + 2 }, position: sides[0], rotation: [0, 0, 45] });
  twice(`${prefix}reveal-side`, axis, SHELL.width);
  const e = at([0, -half], bottom), lift = s / 2 * Math.SQRT1_2;
  primitives.push({ id: `${prefix}reveal-edge`, kind: "box",
    parameters: alongX ? { w: SHELL.width + 2, d: s, h: s } : { w: s, d: SHELL.width + 2, h: s },
    position: alongX ? [e[0], e[1] + lift, e[2] - lift] : [e[0] - lift, e[1], e[2] - lift], rotation: alongX ? [45, 0, 0] : [0, 45, 0] });
  twice(`${prefix}reveal-edge`, "Z", h);
  if (h - 2 * GROOVE.inset > GROOVE.width * 4) {
    primitives.push({ id: `${prefix}groove`, kind: "box", parameters: { w: GROOVE.length, d: GROOVE.depth * 2, h: GROOVE.width },
      position: at([0, -half], bottom + GROOVE.inset - GROOVE.width / 2), rotation: [0, 0, angle] });
    twice(`${prefix}groove`, "Z", h - 2 * GROOVE.inset);
  }
  operations.push({ id: `${prefix}finish`, type: "group", members, operation: "union" });
  return { primitives, operations, tool: `${prefix}finish` };
}

export function shellPlan(run, assetIds, { prefix = "", offset = [0, 0, 0], angle = 0 } = {}) {
  const asset = file => { const id = assetIds[`${file}.step`]; if (!id) throw new Error(`Missing ${file}.step.`); return id; };
  const half = MICROLAB.footprint / 2, skinY = -half + SHELL.skin / 2;
  const slot = z => FRAME.slotBase + z * MICROLAB.unit;
  const at = ([x, y], z) => { const [tx, ty] = turn([x, y], angle); return [tx + offset[0], ty + offset[1], z + offset[2]]; };
  const rotation = [0, 0, angle];
  const operations = [], primitives = [];
  let n = 0;
  for (const panel of shellPanels(run)) operations.push({ id: `${prefix}panel-${++n}`, type: "import", assetId: asset(panel.file),
    position: at([0, -half + FRAME.panel / 2], slot(panel.z)), rotation: [0, 0, angle + PANEL.flip] });
  if (!operations.length) throw new Error("A shell run must cover at least 0.5U.");
  const skin = `${prefix}skin`;
  primitives.push({ id: skin, kind: "box", parameters: { w: SHELL.width, d: SHELL.skin, h: run.units * MICROLAB.unit - SHELL.gap },
    position: at([0, skinY], slot(run.z) + SHELL.gap / 2), rotation });
  const target = `${prefix}panel-1`;
  for (let i = 2; i <= n; i++) operations.push({ id: `${prefix}join-panel-${i}`, type: "combine", target, tool: `${prefix}panel-${i}`, operation: "join" });
  operations.push({ id: `${prefix}join-skin`, type: "combine", target, tool: skin, operation: "join" });
  const finish = faceFinish(prefix, run, angle, at);
  primitives.push(...finish.primitives);
  operations.push(...finish.operations, { id: `cut-${finish.tool}`, type: "combine", target, tool: finish.tool, operation: "cut" });
  // One pattern instead of a primitive per hole: the plan caps primitives at 64.
  const points = ventPoints(SHELL.width, run.units * MICROLAB.unit - SHELL.gap);
  if (points.length) operations.push({ id: `${prefix}vents`, type: "holePattern", target, face: FACE_DIR[angle],
    layout: { type: "points", points, up: "+z" }, shape: "hex", width: VENT.width });
  return { name: `Microlab shell · ${run.side} ${run.units}U`.slice(0, 80), mode: "advanced", primitives, operations };
}

// The cable panel: a stock 1U solid panel with a row of hexagonal openings cut straight through,
// so it screws down like any other panel and matches the vents. One opening by default.
export function passthroughPlan(entry, assetIds, { prefix = "", offset = [0, 0, 0], angle = 180 } = {}) {
  const ports = entry.ports ?? 1;
  if (!(Number.isInteger(ports) && ports >= 1 && ports <= CABLE.max)) throw new Error(`Choose 1 to ${CABLE.max} cable passthroughs.`);
  if (angle !== 180) throw new Error("The cable panel only goes on the back wall.");
  const id = assetIds["Panel-1U-Solid.step"];
  if (!id) throw new Error("Missing Panel-1U-Solid.step.");
  const half = MICROLAB.footprint / 2;
  const base = FRAME.slotBase + entry.z * MICROLAB.unit;
  const target = `${prefix}panel`;
  const operations = [{ id: target, type: "import", assetId: id,
    position: [offset[0], half - FRAME.panel / 2 + offset[1], base + offset[2]], rotation: [0, 0, angle + PANEL.flip] }];
  // Each opening is one hexagonal prism laid on its side and centred ON the panel's top edge, so
  // only its lower half eats into the panel: the result is a hex notch open upwards. A moulded
  // mains plug will not pass a closed hole; the lead drops in from above and the panel over it
  // closes the notch. A prism cut is resolved by buildModelPlan, which a node test does cover,
  // unlike holePattern's face fitting, which only runs in the browser.
  const primitives = [];
  const radius = CABLE.width / Math.sqrt(3);
  for (let i = 0; i < ports; i++) {
    const across = (i - (ports - 1) / 2) * CABLE.pitch;
    const cut = `${prefix}port-${i + 1}`;
    primitives.push({ id: cut, kind: "prism", parameters: { r: radius, h: FRAME.panel + 2, sides: 6 },
      position: [across + offset[0], half + 1 + offset[1], base + MICROLAB.unit + offset[2]], rotation: [90, 0, 0] });
    operations.push({ id: `cut-${cut}`, type: "combine", target, tool: cut, operation: "cut" });
  }
  return { name: `Microlab cable panel · ${ports} × ${CABLE.width} mm hex notch`.slice(0, 80), mode: "advanced", primitives, operations };
}
// The stock column stands 4.2 mm inside the cap edge and the panels stop 6.2 mm short of it, so
// every vertical rack edge shows a notch. Each column gets a filler that runs from panel edge to
// cap edge on both walls, and every part that reaches a vertical edge (columns, caps, top and bottom
// panels) has its corners taken off at 45 degrees on the same plane, so the walls meet in one flat
// bevel from foot to lid. `fill` stops at the 199.8 mm generated trays, which sit 0.1 mm wider than
// the 199.6 mm panels, so a tray never runs into a column. `bevel` is the leg of the 45 degree cut
// (equal to `fill` meets both walls at their edges; 0 keeps the corner square).
export const CORNER = { fill: 6.1, bevel: 6.1 };
// Kept: the part inside |x| + |y| <= footprint - bevel, which is a box turned 45 degrees about the
// rack axis. One intersect trims all four corners, so each part spends a single primitive.
// `inset` moves every bevel plane inward by that much, for an outline parallel to the rack's own.
function cornerTrim(id, inset = 0) {
  const w = (MICROLAB.footprint - CORNER.bevel - inset * Math.SQRT2) * Math.SQRT2;
  return { id, kind: "box", parameters: { w, d: w, h: 400 }, position: [0, 0, -10], rotation: [0, 0, 45] };
}
// The accent rim stands proud on the lid's top face and nothing else reaches that high, so it is
// the last layers of the lid's print: one filament change at `FRAME.panel` mm and one purge, never
// a swap per layer. It traces the bevelled outline, `width` in from the edge.
export const ACCENT = { width: 2.5, height: 0.6 };
function accentRim(prefix, z) {
  const primitives = [], operations = [];
  const ring = (id, inset, h, base) => {
    const side = MICROLAB.footprint - 2 * inset;
    primitives.push({ id, kind: "box", parameters: { w: side, d: side, h }, position: [0, 0, base] }, cornerTrim(`${id}-trim`, inset));
    operations.push({ id: `trim-${id}`, type: "combine", target: id, tool: `${id}-trim`, operation: "intersect" });
  };
  // The rim sinks 0.2 mm into the lid so the two fuse; the colour change still lands on the lid's top face.
  ring(`${prefix}accent`, 0, ACCENT.height + 0.2, z - 0.2);
  ring(`${prefix}accent-hole`, ACCENT.width, ACCENT.height + 2, z - 1);
  operations.push({ id: `cut-${prefix}accent-hole`, type: "combine", target: `${prefix}accent`, tool: `${prefix}accent-hole`, operation: "cut" });
  return { primitives, operations, id: `${prefix}accent` };
}
// A stock part trimmed to the bevelled corners, placed in rack coordinates.
export function bevelledPlan(file, assetIds, { prefix = "", position = [0, 0, 0], rotation = [0, 0, 0], accent = false } = {}) {
  const id = assetIds[`${file}.step`];
  if (!id) throw new Error(`Missing ${file}.step.`);
  const target = `${prefix}part`, trim = `${prefix}corner-trim`;
  const operations = [{ id: target, type: "import", assetId: id, position, rotation }];
  const primitives = CORNER.bevel > 0 ? [cornerTrim(trim)] : [];
  if (CORNER.bevel > 0) operations.push({ id: `trim-${trim}`, type: "combine", target, tool: trim, operation: "intersect" });
  if (accent) {
    const rim = accentRim(prefix, position[2] + FRAME.panel);
    primitives.push(...rim.primitives);
    operations.push(...rim.operations, { id: `join-${rim.id}`, type: "combine", target, tool: rim.id, operation: "join" });
  }
  return { name: `Microlab ${file} · bevelled${accent ? ", accent rim" : ""}`.slice(0, 80), mode: "advanced", primitives, operations };
}
export function columnPlan(file, assetIds, { prefix = "", angle = 0 } = {}) {
  const column = MICROLAB.columns.find(entry => `${entry.file}.step` === file || entry.file === file);
  if (!column) throw new Error(`Unknown column ${file}.`);
  const id = assetIds[`${column.file}.step`];
  if (!id) throw new Error(`Missing ${column.file}.step.`);
  const half = MICROLAB.footprint / 2, size = CORNER.fill;
  const bottom = FRAME.capHeight, top = FRAME.slotBase + column.units * MICROLAB.unit + FRAME.capGap, h = top - bottom;
  const at = ([x, y], z) => [...turn([x, y], angle), z];
  const target = `${prefix}column`, fill = `${prefix}corner-fill`, trim = `${prefix}corner-trim`;
  const primitives = [{ id: fill, kind: "box", parameters: { w: size, d: size, h }, position: at([-half + size / 2, -half + size / 2], bottom), rotation: [0, 0, angle] }];
  const operations = [
    { id: target, type: "import", assetId: id, position: at([-FRAME.columnCentre, -FRAME.columnCentre], FRAME.columnBase), rotation: [0, 0, angle] },
    { id: `${prefix}join-corner-fill`, type: "combine", target, tool: fill, operation: "join" },
  ];
  if (CORNER.bevel > 0) {
    primitives.push(cornerTrim(trim));
    operations.push({ id: `trim-${trim}`, type: "combine", target, tool: trim, operation: "intersect" });
  }
  return { name: `Microlab corner column · ${column.units}U`, mode: "advanced", primitives, operations };
}
// Every part that reaches a vertical rack edge, where it sits, and how many to print.
function edgeParts(plan) {
  const top = FRAME.slotBase + plan.height * MICROLAB.unit + FRAME.capGap + FRAME.capHeight;
  const lid = plan.fan ? "Top-Panel-Fan-120" : "Top-Panel-Slots";
  return [
    { file: "Structure-Cap-v2", position: [0, 0, 0] },
    { file: "Structure-Cap-v2", position: [0, 0, top], rotation: [180, 0, 0] },
    { file: lid, position: [0, 0, top], accent: true },
    { file: "Top-Panel-Slots", position: [0, 0, -FRAME.panel] },
  ];
}

const turn = ([x, y], degrees) => {
  const a = degrees * Math.PI / 180, round = value => Math.round(value * 1e6) / 1e6;
  return [round(x * Math.cos(a) - y * Math.sin(a)), round(x * Math.sin(a) + y * Math.cos(a))];
};

// The whole tower as one plan: every stock part is a positioned import, generated trays are
// built in place. `assetIds` maps each STEP file name to its SHA-256 id.
export function rackAssemblyPlan(plan, assetIds, clearance = 0.6) {
  if (plan.errors.length || !plan.column) throw new Error(plan.errors[0] || "Choose columns first.");
  const asset = file => { const id = assetIds[`${file}.step`]; if (!id) throw new Error(`Missing ${file}.step.`); return id; };
  const operations = [], primitives = [];
  let n = 0;
  const put = (file, position, rotation = [0, 0, 0]) => operations.push({ id: `part-${++n}`, type: "import", assetId: asset(file), position, rotation });
  const slot = z => FRAME.slotBase + z * MICROLAB.unit;
  const half = MICROLAB.footprint / 2, top = slot(plan.height) + FRAME.capGap;
  for (const part of edgeParts(plan)) {
    const built = bevelledPlan(part.file, assetIds, { prefix: `edge-${++n}-`, position: part.position, rotation: part.rotation, accent: part.accent });
    primitives.push(...built.primitives); operations.push(...built.operations);
  }
  for (const angle of [0, 90, 180, -90]) {
    const built = columnPlan(plan.column, assetIds, { prefix: `column-${++n}-`, angle });
    primitives.push(...built.primitives); operations.push(...built.operations);
  }
  for (const entry of plan.placements) {
    const angle = SIDES[entry.side];
    if (entry.generated) {
      const built = trayPlan(entry.generated, assetIds, clearance, { prefix: `tray-${++n}-`, offset: [0, -half + 52, slot(entry.z)] });
      primitives.push(...built.primitives); operations.push(...built.operations);
      continue;
    }
    if (entry.cables) {
      const built = passthroughPlan(entry, assetIds, { prefix: `cables-${++n}-`, angle });
      primitives.push(...built.primitives); operations.push(...built.operations);
      continue;
    }
    if (entry.shell) {
      const built = shellPlan(entry, assetIds, { prefix: `shell-${++n}-`, angle });
      primitives.push(...built.primitives); operations.push(...built.operations);
      continue;
    }
    const depth = FRAME.depth[entry.file] ?? FRAME.panel;
    put(entry.file, [...turn([0, -half + depth / 2], angle), slot(entry.z)], [0, 0, angle + (isSolidPanel(entry.file) ? PANEL.flip : 0)]);
  }
  return { name: `Microlab rack · ${plan.used}U of ${plan.height}U`, mode: "advanced", ...shareCornerTrim(primitives, operations) };
}

// Every part is trimmed by the same diamond, so the assembly keeps one and reuses it: each use but
// the last keeps the tool. Eight copies would otherwise eat an eighth of the plan's 64 primitives.
function shareCornerTrim(primitives, operations) {
  const trims = new Set(primitives.filter(p => p.id.endsWith("corner-trim")).map(p => p.id));
  if (trims.size < 2) return { primitives, operations };
  const [shared] = trims, uses = operations.filter(op => op.type === "combine" && trims.has(op.tool));
  return {
    primitives: primitives.filter(p => p.id === shared || !trims.has(p.id)),
    operations: operations.map(op => uses.includes(op) ? { ...op, tool: shared, ...(op === uses.at(-1) ? {} : { keepTool: true }) } : op),
  };
}

export function assemblyFiles(plan) {
  const files = new Set(["Structure-Cap-v2.step", `${plan.column}.step`, plan.fan ? "Top-Panel-Fan-120.step" : "Top-Panel-Slots.step", "Top-Panel-Slots.step"]);
  for (const entry of plan.placements) {
    if (entry.cables) files.add("Panel-1U-Solid.step");
    else if (entry.generated) { files.add(STARTER_TRAY.file); for (const panel of trayFacePanels(entry.generated)) files.add(`${panel.file}.step`); }
    else if (entry.shell) for (const panel of shellPanels(entry)) files.add(`${panel.file}.step`);
    else files.add(`${entry.file}.step`);
  }
  return [...files];
}
