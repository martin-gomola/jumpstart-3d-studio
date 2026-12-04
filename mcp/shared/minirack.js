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
// One model plan holds at most 64 primitives (MCP_PLAN_LIMITS in mcp/browser/plans/plan-input.js).
const MCP_PRIMITIVES = 64;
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
export const FAN = { name: "Noctua NF-A12x25 5V PWM (120 mm)", size: [120, 120, 25], peak: 1.5, max: 2, power: "5 V from the LRS-75-5; leave PWM open for full speed or drive it from a Pi GPIO" };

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

// The side each stock part prints on, from rankPrintOrientations on the STEP files: in these poses
// none has an overhang past 45 degrees except its 3.2 mm horizontal screw holes, which bridge.
export const PRINT_SIDE = { "Panel-": "outer flat face down", "Tray-": "floor down" };
export const printSide = file => Object.entries(PRINT_SIDE).find(([prefix]) => file.startsWith(prefix))?.[1] ?? null;
export const SHELLS = { classic: "Stock panels", mono: "One-piece sides" };

// Trays stack from the bottom: supply first (heaviest), then the switch, then compute.
export function planRack({ counts = {}, fan = true, columns = "auto", shell = "mono", printArea = false, cables = 1 } = {}) {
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
  // M3 nut in the column's trap rather than biting into plastic, so a panel can come off without stripping.
  const cablePanel = placements.find(entry => entry.cables);
  const passthrough = cablePanel ? { id: `passthrough-${cablePanel.z}`, z: cablePanel.z, ports: cablePanel.cables,
    name: `Cable passthrough, ${cablePanel.cables} × ${CABLE.width} mm hex` } : null;
  // Lengths come from JOINTS: a panel screw needs 9.1 mm to clear its nut, a lid or floor screw
  // only has 9 mm before it bottoms on the column. One length cannot do both.
  // One magnet in the shell and one in the column at every pocket the shell carries.
  const magnets = 2 * shells.reduce((sum, run) => sum + 2 * magnetLevels(run.z, run.units).length, 0);
  const hardware = [
    ...(screws ? [{ id: "screw-panel", item: `M3 × ${JOINTS.panel.length} socket head screw (ISO 4762), panels and trays`, qty: screws }] : []),
    ...(screws ? [{ id: "nut", item: `M3 hex nut (ISO 4032 / DIN 934)`, qty: screws }] : []),
    // The LRS-75 allows 3 mm of screw inside its case; through the 2.6 mm tray floor that is M3 x 5.
    ...(generated.has("lrs75") ? [{ id: "screw-psu", item: "M3 × 5 socket head screw (ISO 4762), supply through its tray floor (no longer: the LRS-75 takes 3 mm)", qty: 2 * generated.get("lrs75") }] : []),
    ...(column ? [{ id: "screw-cap", item: `M3 × ${JOINTS.cap.length} socket head screw (ISO 4762), lid and floor into the caps`, qty: 8 }] : []),
    ...(column ? [{ id: "feet", item: FEET.name, qty: 4 },
      { id: "screw-feet", item: `M4 × ${FEET.screw} socket head screw (ISO 4762), rubber feet`, qty: 4 },
      { id: "washer-feet", item: "M4 washer (ISO 7089), on the cap's boss under the foot nut", qty: 4 },
      { id: "nut-feet", item: "M4 hex nut (ISO 4032 / DIN 934), rubber feet", qty: 4 }] : []),
    ...(magnets ? [{ id: "magnet", item: `Ø${MAGNET.d} × ${MAGNET.t} mm disc magnet, shells to columns (optional, instead of the shell screws); glue every column magnet with the same pole out and every shell magnet with the other`, qty: magnets }] : []),
    ...(fan && column ? [{ id: "fan", item: FAN.name, qty: 1 },
      // The lid's 90° countersink (8.1 mm) takes a DIN 7991 head; 2 mm lid + 27 mm fan at its pads + 3.2 mm nut.
      { id: "screw-fan", item: "M4 × 35 countersunk screw (DIN 7991), fan through the lid", qty: 4 },
      { id: "nut-fan", item: "M4 hex nut (ISO 4032 / DIN 934), fan screws", qty: 4 }] : []),
  ];
  if (screws) warnings.push(`Panels need M3 × ${JOINTS.panel.length}: M3 × 8 grips only 1.3 mm of the nut and M3 × 6 misses it. The lid and floor need M3 × ${JOINTS.cap.length}: a 10 mm screw bottoms on the column. Screw check shows each length.`);
  // Every part on a vertical edge is printed with the bevelled corner, so none comes from the stock list.
  const corners = [];
  if (column) {
    corners.push({ id: "corner-column", file: column.file, qty: 4, column: true, name: `Corner column ${column.units}U`, note: `${column.file}, bevelled corner, print upright` });
    corners.push({ id: "corner-cap", file: "Structure-Cap-v2", qty: 2, feet: true, name: "Corner cap", note: "Structure-Cap-v2, bevelled, M4 holes for the feet, print as modelled, wide face down" });
    corners.push({ id: "corner-lid", file: fan ? "Top-Panel-Fan-120" : "Top-Panel-Slots", qty: 1, accent: true,
      name: "Lid", note: `${fan ? "Top-Panel-Fan-120" : "Top-Panel-Slots"}, print top face down` });
    corners.push({ id: "corner-accent", qty: 1, ring: true, name: "Accent ring", note: "print flat in the accent colour, press into the lid's groove" });
    corners.push({ id: "corner-floor", file: "Top-Panel-Slots", qty: 1, feet: true, name: "Floor", note: "Top-Panel-Slots, bevelled, M4 holes for the feet, print top face down" });
  }
  return { levels, used, height, column: column?.file ?? null, corners, fan, shell, cables: ports, power, warnings, errors, parts, trays, shells, passthrough, hardware, placements };
}

// M3 socket head screw (ISO 4762 / DIN 912) and hex nut (ISO 4032 / DIN 934), nominal sizes.
export const FASTENER = { d: 3, head: 5.5, headHeight: 3, key: 2.5, nutFlats: 5.5, nutHeight: 2.4, pitch: 0.5, lengths: [6, 8, 10, 12] };

// Every screwed joint in the rack, measured by ray casts through the stock STEP files in assembly:
// `grip` is plastic under the head before the thread has to bite. Panel joint: a 4 mm panel (its
// head recess faces the column, so the head sits on the flat outer face), a 0.2 mm gap and the
// column's 2.5 mm wall, then a 5.5 / 6.35 mm hex trap 2.5 mm deep that opens into the hollow
// column, so a longer screw only pokes into air. The cap flange screws stack the same way.
// Cap joint: the 4 mm lid or floor, then a 2.9 mm tapping hole 5 mm into the cap, with solid
// column behind it. Microlab's README asks for M3 x 10 (or 12) for the nut joints.
export const JOINTS = {
  panel: { name: "Panel, tray or cap flange into a column nut", grip: 6.7, nut: true, length: 10,
    layers: [["Panel", 4, FASTENER.d + 0.2], ["Gap", 0.2], ["Column wall", 2.5, FASTENER.d + 0.2]] },
  cap: { name: "Lid or floor into a cap", grip: 4, thread: 5, length: 8,
    layers: [["Lid or floor", 4, FASTENER.d + 0.2], ["Cap", 5, 2.9], ["Column, solid", 3]] },
};

// Does a screw of `length` hold in `joint`? A nut joint wants the whole nut plus one thread past it.
// A tapped joint wants at least one diameter of thread and must not bottom out.
export function screwFit(joint, length) {
  const reach = length - joint.grip;
  if (joint.nut) {
    const need = FASTENER.nutHeight + FASTENER.pitch;
    if (reach <= 0) return { ok: false, reach, note: `ends ${(-reach).toFixed(1)} mm short of the nut` };
    if (reach < FASTENER.nutHeight) return { ok: false, reach, note: `grips ${reach.toFixed(1)} of ${FASTENER.nutHeight} mm of the nut` };
    if (reach < need) return { ok: false, reach, note: `flush with the nut, no thread past it` };
    return { ok: true, reach, note: `${(reach - FASTENER.nutHeight).toFixed(1)} mm past the nut` };
  }
  if (reach > joint.thread) return { ok: false, reach, note: `${(reach - joint.thread).toFixed(1)} mm too long, bottoms on the column` };
  if (reach < FASTENER.d) return { ok: false, reach, note: `only ${reach.toFixed(1)} mm of thread in plastic` };
  return { ok: true, reach, note: `${reach.toFixed(1)} mm of thread in the cap` };
}

// A section through one joint with the screw in it, to scale, head up: the parts it clamps as slabs,
// the nut, and the screw with its hex key socket. Separate bodies, so each can be measured.
export function fastenerPlan(jointId, length) {
  const joint = JOINTS[jointId];
  if (!joint) throw new Error(`Unknown joint ${jointId}.`);
  if (!(length >= 2 && length <= 40)) throw new Error("Screw length must be 2 to 40 mm.");
  const f = FASTENER, slab = 16, primitives = [], operations = [];
  let z = 0;
  for (const [name, thick, hole] of joint.layers) {
    z -= thick;
    if (name === "Gap") continue;
    const id = name.toLowerCase().replace(/[^a-z]+/g, "-");
    // Half a slab: the cut face runs through the screw axis, so the screw and nut show inside.
    primitives.push({ id, kind: "box", parameters: { w: slab, d: slab / 2, h: thick }, position: [0, slab / 4, z] });
    if (hole) {
      primitives.push({ id: `${id}-hole`, kind: "cylinder", parameters: { w: hole, d: hole, h: thick + 2 }, position: [0, 0, z - 1] });
      operations.push({ id: `cut-${id}-hole`, type: "combine", target: id, tool: `${id}-hole`, operation: "cut" });
    }
  }
  if (joint.nut) {
    const corners = f.nutFlats * 2 / Math.sqrt(3);
    primitives.push({ id: "nut", kind: "prism", parameters: { w: corners, d: f.nutFlats, h: f.nutHeight, sides: 6 }, position: [0, 0, -joint.grip - f.nutHeight] });
    primitives.push({ id: "nut-thread", kind: "cylinder", parameters: { w: f.d, d: f.d, h: f.nutHeight + 2 }, position: [0, 0, -joint.grip - f.nutHeight - 1] });
    operations.push({ id: "cut-nut-thread", type: "combine", target: "nut", tool: "nut-thread", operation: "cut" });
  }
  const keyCorners = f.key * 2 / Math.sqrt(3);
  primitives.push({ id: "screw", kind: "cylinder", parameters: { w: f.head, d: f.head, h: f.headHeight }, position: [0, 0, 0] });
  primitives.push({ id: "screw-shank", kind: "cylinder", parameters: { w: f.d, d: f.d, h: length + 0.01 }, position: [0, 0, -length] });
  primitives.push({ id: "screw-socket", kind: "prism", parameters: { w: keyCorners, d: f.key, h: f.headHeight / 2 + 1, sides: 6 }, position: [0, 0, f.headHeight / 2] });
  operations.push({ id: "join-screw-shank", type: "combine", target: "screw", tool: "screw-shank", operation: "join" });
  operations.push({ id: "cut-screw-socket", type: "combine", target: "screw", tool: "screw-socket", operation: "cut" });
  return { name: `M3 × ${length} · ${joint.name}`.slice(0, 80), mode: "advanced", primitives, operations };
}

// Shopping cost: the plan's hardware plus filament. `prices` maps a row id to a unit price, and
// filament is priced per kg. Rows with no price yet count as 0 and say so with `price: null`.
export function costRows(plan, grams, prices = {}) {
  const rows = plan.hardware.map(entry => ({ id: entry.id, item: entry.item, qty: entry.qty, unit: "pc" }));
  if (grams > 0) rows.unshift({ id: "filament", item: "Filament", qty: Math.round(grams) / 1000, unit: "kg" });
  for (const row of rows) {
    const price = Number(prices[row.id]);
    row.price = prices[row.id] !== undefined && prices[row.id] !== "" && price >= 0 ? price : null;
    row.total = (row.price ?? 0) * row.qty;
  }
  return { rows, total: rows.reduce((sum, row) => sum + row.total, 0) };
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
  // The window runs out through the plate's top edge, so it has no ceiling to bridge when the tray
  // prints floor down; the panel above closes it, as with the cable notch.
  const window = { w: w + clearance * 2 + 0.4, z: t.floorTop - 0.2 };
  window.h = plateH + 1 - window.z;
  if (window.w > SHELL.width - FACE.frame * 2) throw new Error(`${device.name} is too wide for a face plate.`);
  if (t.floorTop + h + clearance > plateH) throw new Error(`${device.name} is too tall for its ${device.units}U face plate.`);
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
  // Screw clearance through the floor under the device's own bottom threads (DEVICE_HOLES), where
  // the dummy sits: centred across, against the front stops. Screwed from below; the head hangs
  // under the floor, which is the cap's open space on the bottom level the supply always takes.
  for (const [i, row] of (DEVICE_HOLES[id]?.rows ?? []).entries()) {
    const hole = `${prefix}screw-hole-${i + 1}`;
    primitives.push({ id: hole, kind: "cylinder", parameters: { w: SCREW_CLEARANCE, d: SCREW_CLEARANCE, h: t.floorTop + 2 },
      position: [row.x + offset[0], front + d / 2 + row.y + offset[1], -1 + offset[2]] });
    operations.push({ id: `${hole}-pair`, type: "pattern", source: hole, mode: "linear", axis: "X", count: 2, spacing: row.spacing },
      { id: `${hole}-set`, type: "group", members: [`${hole}-pair`], operation: "union" },
      { id: `cut-${hole}`, type: "combine", target: tray, tool: `${hole}-set`, operation: "cut" });
  }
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

// Magnets as a second way to hang a one-piece shell, printed into the same part as the screw holes.
// The shell's plate is 2 mm with 2.2 mm of air to the column, so each magnet sits in a boss that
// reaches the column like the stock screw bosses (0.2 mm short), and its mate in a blind pocket in
// the column's 5 mm web, both on the screw line. They sit on the U boundaries: the column web is
// solid there (16 mm between nut traps), and the 6U dual-magnet column keeps its own 8 mm pockets
// at mid-U. `hole` and `depth` are the pocket, not the magnet: printed holes come out tight, so
// tune them with a coupon. A shell carries one per inner U boundary on each edge.
export const MAGNET = { d: 4.05, t: 1.68, hole: 4.3, depth: 1.8, boss: 8 };
// Slot numbers (from the rack floor) of the U boundaries strictly inside a run.
export function magnetLevels(z, units) {
  const levels = [];
  for (let k = Math.floor(z) + 1; k < z + units - 1e-9; k++) levels.push(k);
  return levels;
}
// A cylinder (axis +Z) turned to point along a world direction [x, y].
const pointAlong = ([x, y]) => x > 0.5 ? [0, 90, 0] : x < -0.5 ? [0, -90, 0] : y > 0.5 ? [-90, 0, 0] : [90, 0, 0];
// One cylinder per level, as a primitive and one Z pattern, so a row costs one primitive.
function magnetRow(id, at, direction, diameter, h, levels) {
  const z = level => FRAME.slotBase + level * MICROLAB.unit;
  const primitives = [{ id, kind: "cylinder", parameters: { w: diameter, d: diameter, h }, position: at(z(levels[0])), rotation: pointAlong(direction) }];
  if (levels.length < 2) return { primitives, operations: [], tool: id };
  // A pattern is several bodies; a combine wants one, so the row is unioned first.
  return { primitives, operations: [{ id: `${id}-row`, type: "pattern", source: id, mode: "linear", axis: "Z", count: levels.length, spacing: MICROLAB.unit },
    { id: `${id}-set`, type: "group", members: [`${id}-row`], operation: "union" }], tool: `${id}-set` };
}

export function shellPlan(run, assetIds, { prefix = "", offset = [0, 0, 0], angle = 0, magnets = true } = {}) {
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
  const levels = magnets ? magnetLevels(run.z, run.units) : [];
  if (levels.length) {
    const inward = turn([0, 1], angle), face = -half + FRAME.panel;
    for (const [i, x] of [-PANEL.spanX / 2, PANEL.spanX / 2].entries()) {
      // The boss starts inside the plate so it fuses, and the pocket opens on the boss's top.
      const boss = magnetRow(`${prefix}magnet-boss-${i + 1}`, z => at([x, -half + SHELL.skin / 2], z), inward, MAGNET.boss, face + half - SHELL.skin / 2, levels);
      const pocket = magnetRow(`${prefix}magnet-pocket-${i + 1}`, z => at([x, face - MAGNET.depth], z), inward, MAGNET.hole, MAGNET.depth + 1, levels);
      primitives.push(...boss.primitives, ...pocket.primitives);
      operations.push(...boss.operations, { id: `join-${boss.tool}`, type: "combine", target, tool: boss.tool, operation: "join" },
        ...pocket.operations, { id: `cut-${pocket.tool}`, type: "combine", target, tool: pocket.tool, operation: "cut" });
    }
  }
  const finish = faceFinish(prefix, run, angle, at);
  primitives.push(...finish.primitives);
  operations.push(...finish.operations, { id: `cut-${finish.tool}`, type: "combine", target, tool: finish.tool, operation: "cut" });
  // One pattern instead of a primitive per hole: the plan caps primitives at 64.
  const points = ventPoints(SHELL.width, run.units * MICROLAB.unit - SHELL.gap);
  if (points.length) operations.push({ id: `${prefix}vents`, type: "holePattern", target, face: FACE_DIR[angle],
    layout: { type: "points", points, up: "+z" }, shape: "hex", width: VENT.width });
  // The skin closes the stock panel holes, so the four corner ones are cut again, right through,
  // where the column nuts wait: the outer holes of the lowest and highest panel row. A pattern, so
  // the 64-primitive budget is untouched.
  const across = PANEL.spanX / 2, up = run.units * MICROLAB.unit / 2 - PANEL.pitchZ / 2;
  operations.push({ id: `${prefix}screw-holes`, type: "holePattern", target, face: FACE_DIR[angle],
    layout: { type: "points", points: [[-across, -up], [across, -up], [-across, up], [across, up]], up: "+z" }, hole: { diameter: PANEL.hole } });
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
  const corners = CABLE.width * 2 / Math.sqrt(3), depth = FRAME.panel + 4;
  for (let i = 0; i < ports; i++) {
    const across = (i - (ports - 1) / 2) * CABLE.pitch;
    const cut = `${prefix}port-${i + 1}`;
    // A prism's w and d span its corners (r is a fillet), and it extrudes along -y once turned, so
    // it starts past the outer face and is centred on the panel's mid-plane.
    primitives.push({ id: cut, kind: "prism", parameters: { w: corners, d: corners, h: depth, sides: 6 },
      position: [across + offset[0], half - FRAME.panel / 2 + depth / 2 + offset[1], base + MICROLAB.unit + offset[2]], rotation: [90, 0, 0] });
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
// (0 keeps the corner square). It stops 1.2 mm short of `fill`, so the filler ends in a flat that
// prints as a wall instead of a knife edge.
export const CORNER = { fill: 6.1, bevel: 4.9 };
// Kept: the part inside |x| + |y| <= footprint - bevel, which is a box turned 45 degrees about the
// rack axis. One intersect trims all four corners, so each part spends a single primitive.
// `inset` moves every bevel plane inward by that much, for an outline parallel to the rack's own.
function cornerTrim(id, inset = 0) {
  const w = (MICROLAB.footprint - CORNER.bevel - inset * Math.SQRT2) * Math.SQRT2;
  return { id, kind: "box", parameters: { w, d: w, h: 400 }, position: [0, 0, -10], rotation: [0, 0, 45] };
}
// The accent is its own ring, printed flat in the accent colour and pressed into a groove in the
// lid's top face, so the lid prints face down with no filament change. The ring traces the bevelled
// outline `inset` in from the edge and stands `proud` above the lid; `fit` is the press clearance
// on each side of the groove. The lid is 4 mm thick only in its outer 10 mm and has a screw hole
// 6.5 mm in from each corner, so the groove keeps a 1.2 mm lip outside and 1.2 mm to those holes.
export const ACCENT = { inset: 1.3, width: 1.5, depth: 1, proud: 0.6, fit: 0.1 };
function ring(prefix, outer, inner, h, base) {
  const primitives = [], operations = [];
  const shape = (id, inset, height, z) => {
    const side = MICROLAB.footprint - 2 * inset;
    primitives.push({ id, kind: "box", parameters: { w: side, d: side, h: height }, position: [0, 0, z] }, cornerTrim(`${id}-trim`, inset));
    operations.push({ id: `trim-${id}`, type: "combine", target: id, tool: `${id}-trim`, operation: "intersect" });
  };
  shape(prefix, outer, h, base);
  shape(`${prefix}-hole`, inner, h + 2, base - 1);
  operations.push({ id: `cut-${prefix}-hole`, type: "combine", target: prefix, tool: `${prefix}-hole`, operation: "cut" });
  return { primitives, operations, id: prefix };
}
// `top` is the lid's top face.
const accentGroove = (prefix, top) => ring(`${prefix}accent-groove`, ACCENT.inset - ACCENT.fit, ACCENT.inset + ACCENT.width + ACCENT.fit, ACCENT.depth + 1, top - ACCENT.depth);
export function accentRingPlan({ prefix = "", top = FRAME.panel } = {}) {
  const built = ring(`${prefix}accent-ring`, ACCENT.inset, ACCENT.inset + ACCENT.width, ACCENT.depth + ACCENT.proud, top - ACCENT.depth);
  return { name: "Microlab lid accent ring", mode: "advanced", primitives: built.primitives, operations: built.operations };
}
// The lid and the floor are Top-Panel parts, printed top face down. Each has four screw counterbores,
// 6 mm across and 3 mm deep from the top face, at (±89.55, ±89.55) (measured in the STEP), over a 1 mm
// web with a 3.2 mm hole. Top face down, that web's underside is a ring hanging over the counterbore
// with its inner edge free. A one-layer slot (3.2 x 6 mm, 0.2 mm) cut into the web where it starts
// turns it into bridges: the first layer spans the counterbore beside the slot, the next spans the
// 3.2 mm slot across. The screw head still seats on a flat ring.
// Rubber feet: Adam Hall 4903 M4 (soft PVC, 20 x 9 mm, steel washer moulded in, 4 mm hole). Each
// hangs under the floor's 4 mm boss at a counterbore point and an M4 screw runs up from the foot's
// washer through the floor's 1 mm web and the bottom cap's 3 mm plate to a washer and nut on the cap's
// boss (its rim stands 5.5 mm over the floor, 3.6 to 5 mm out). Both holes open from 3.2 to 4.5 (ISO 273
// medium), so the feet also clamp the floor to the cap. Length: the rubber over the foot's steel disk
// (not published; about two washers, 1.6 mm, up to an estimated 5 mm) + 9.5 mm floor to boss + 0.8
// washer + 3.2 nut + a thread past = 15.6 to 19, so 20. The tip then ends in the cap's open space.
export const FEET = { name: "Adam Hall 4903 M4 rubber foot, 20 × 9 mm", diameter: 20, height: 9, hole: 4.5, screw: 20 };
// The slot is as wide as the widest hole it bridges, the floor's 4.5 mm foot hole.
export const BRIDGE = { at: 89.55, width: FEET.hole, length: 6, layer: 0.2, ceiling: 1 };
const isTopPanel = file => /^Top-Panel-/.test(file);
// One slot primitive, copied to all four counterbores and to every listed panel height (`bottoms`, the
// panels' bottom faces), merged into one tool body so several panels can share it.
function bridgeTool(prefix, bottoms) {
  const slot = `${prefix}bridge`, ops = [];
  const primitive = { id: slot, kind: "box", parameters: { w: BRIDGE.width, d: BRIDGE.length, h: BRIDGE.layer },
    position: [BRIDGE.at, BRIDGE.at, bottoms[0] + BRIDGE.ceiling - BRIDGE.layer] };
  ops.push({ id: `${slot}-ring`, type: "pattern", source: slot, mode: "circular", axis: "Z", count: 4, angle: 360, origin: [0, 0, 0] });
  let last = `${slot}-ring`;
  if (bottoms.length > 1) {
    ops.push({ id: `${slot}-stack`, type: "pattern", source: last, mode: "linear", axis: "Z", count: 2, spacing: bottoms[1] - bottoms[0] });
    last = `${slot}-stack`;
  }
  ops.push({ id: `${slot}-set`, type: "group", members: [last], operation: "union" });
  return { primitive, operations: ops, tool: `${slot}-set` };
}
// The four foot holes, one cylinder copied round the rack axis, from `bottom` up `h` mm.
function feetTool(prefix, bottom, h) {
  const hole = `${prefix}foot-hole`;
  return { primitive: { id: hole, kind: "cylinder", parameters: { w: FEET.hole, d: FEET.hole, h }, position: [BRIDGE.at, BRIDGE.at, bottom] },
    operations: [{ id: `${hole}-ring`, type: "pattern", source: hole, mode: "circular", axis: "Z", count: 4, angle: 360, origin: [0, 0, 0] },
      { id: `${hole}-set`, type: "group", members: [`${hole}-ring`], operation: "union" }], tool: `${hole}-set` };
}
// A stock part trimmed to the bevelled corners, placed in rack coordinates.
export function bevelledPlan(file, assetIds, { prefix = "", position = [0, 0, 0], rotation = [0, 0, 0], accent = false, bridges = true, feet = false } = {}) {
  const id = assetIds[`${file}.step`];
  if (!id) throw new Error(`Missing ${file}.step.`);
  const target = `${prefix}part`, trim = `${prefix}corner-trim`;
  const operations = [{ id: target, type: "import", assetId: id, position, rotation }];
  const primitives = CORNER.bevel > 0 ? [cornerTrim(trim)] : [];
  if (CORNER.bevel > 0) operations.push({ id: `trim-${trim}`, type: "combine", target, tool: trim, operation: "intersect" });
  if (accent) {
    const groove = accentGroove(prefix, position[2] + FRAME.panel);
    primitives.push(...groove.primitives);
    operations.push(...groove.operations, { id: `cut-${groove.id}`, type: "combine", target, tool: groove.id, operation: "cut" });
  }
  if (feet) {
    // Through the floor's web or the cap's plate and boss; nothing else of either part stands there.
    const holes = feetTool(prefix, position[2] - 1, 10);
    primitives.push(holes.primitive);
    operations.push(...holes.operations, { id: `cut-${holes.tool}`, type: "combine", target, tool: holes.tool, operation: "cut" });
  }
  if (bridges && isTopPanel(file)) {
    const bridge = bridgeTool(prefix, [position[2]]);
    primitives.push(bridge.primitive);
    operations.push(...bridge.operations, { id: `cut-${bridge.tool}`, type: "combine", target, tool: bridge.tool, operation: "cut" });
  }
  return { name: `Microlab ${file} · bevelled${accent ? ", accent groove" : ""}`.slice(0, 80), mode: "advanced", primitives, operations };
}
// The corner fill as its own strip, so its bevel can print face down on the bed while the column
// prints upright. It slides down a dovetail groove in the column's solid 5 x 5 mm outer corner and
// the caps hold it at both ends. Sizes follow the 3d-model print rules for the X2D, 0.4 mm, PLA:
// 0.2 mm sliding clearance per side, a 2.0 mm neck (free-standing tab minimum), and at least 1.1 mm
// of column wall beside the groove. `u` runs from the column's outer corner along the diagonal into
// it, `v` across. The neck runs to `neckDepth`, flares to the head by `flareDepth` (about 32 degrees
// from vertical when the strip prints bevel down) and stops at `depth`.
export const STRIP = { clearance: 0.2, neck: 2, head: 3, neckDepth: 2.8, flareDepth: 3.6, depth: 4.6 };
const COLUMN_FACE = -(FRAME.columnCentre + 10); // the column's outer faces, -101.8 for the (-X, -Y) corner
// Dovetail outline in rack XY for the (-X, -Y) corner, every edge moved out by `grow`: a true
// offset, so the slanted flanks keep the full clearance too, not just the flats.
function dovetail(grow, start) {
  const s = STRIP, k = Math.SQRT1_2, at = (u, v) => [COLUMN_FACE + (u + v) * k, COLUMN_FACE + (u - v) * k];
  const n = s.neck / 2, h = s.head / 2;
  const key = [at(start, -n), at(s.neckDepth, -n), at(s.flareDepth, -h), at(s.depth, -h), at(s.depth, h), at(s.flareDepth, h), at(s.neckDepth, n), at(start, n)];
  return grow ? offsetPolygon(key, grow) : key;
}
// Moves every edge of a simple polygon outward by `d` and joins neighbours where their lines meet.
// ponytail: fine for small offsets on short-edged outlines; an edge shorter than `d` would flip.
function offsetPolygon(points, d) {
  let area = 0;
  points.forEach((a, i) => { const b = points[(i + 1) % points.length]; area += a[0] * b[1] - b[0] * a[1]; });
  const side = area > 0 ? 1 : -1, len = points.length;
  const line = i => {
    const a = points[i], b = points[(i + 1) % len], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    const nx = side * dy / l, ny = -side * dx / l;
    return { p: [a[0] + nx * d, a[1] + ny * d], dir: [dx, dy] };
  };
  return points.map((_, i) => {
    const e = line((i + len - 1) % len), f = line(i), cross = e.dir[0] * f.dir[1] - e.dir[1] * f.dir[0];
    const t = ((f.p[0] - e.p[0]) * f.dir[1] - (f.p[1] - e.p[1]) * f.dir[0]) / cross;
    return [e.p[0] + e.dir[0] * t, e.p[1] + e.dir[1] * t];
  });
}
// The strip's L outline: the fill square, less the bevel and the column with clearance.
// The column's outer corner is rounded R 2 (measured in Structure-Col-4U.step). The strip keeps a
// sharp, straight inner corner anyway: the key's 2 mm neck covers the rounding, and beside the neck a
// flat face stands at most 0.15 mm farther off the rounding than an arc would, on 0.7 mm. Hidden, and
// straight faces print cleaner than an arc.
function stripOutline(clearance) {
  const o = -MICROLAB.footprint / 2, f = o + CORNER.fill, b = o + CORNER.bevel, g = COLUMN_FACE - clearance;
  return [[b, o], [f, o], [f, g], [g, g], [g, f], [o, f], [o, b]];
}
// The strip for one column, built in place for the (-X, -Y) corner from `bottom` up `length` mm.
// The groove is always cut for STRIP.clearance; a strip made for another `clearance` grows or
// shrinks its key and its faces instead, so test strips of several fits share one column slice.
export function cornerStripPlan({ prefix = "", bottom = FRAME.capHeight, length, clearance = STRIP.clearance } = {}) {
  const id = `${prefix}strip`, key = `${prefix}strip-key`;
  return {
    name: `Microlab corner strip · ${length.toFixed(1)} mm`, mode: "advanced",
    sketches: [
      { id: `${id}-profile`, plane: "XY", origin: [0, 0, bottom], profile: { type: "polygon", points: stripOutline(clearance) } },
      { id: `${key}-profile`, plane: "XY", origin: [0, 0, bottom], profile: { type: "polygon", points: dovetail(STRIP.clearance - clearance, -1) } },
    ],
    features: [
      { id, name: `Corner strip, ${clearance.toFixed(2)} mm fit`, type: "extrude", sketch: `${id}-profile`, distance: length },
      { id: key, type: "extrude", sketch: `${key}-profile`, distance: length, operation: "join", target: id },
    ],
  };
}
// A 30 mm fit test: a slice of the real column with the groove cut, and a strip of the same length,
// both in rack pose. Print the column slice upright and the strip bevel face down, then slide them.
// `fits` are the test strips' clearances per side: 0.15 matches a LEGO-style press fit on this printer,
// 0.2 is the 3d-model starting value for a sliding fit, 0.25 the loose end for a 268 mm strip.
export const COUPON = { length: 30, bottom: 80, fits: [0.15, 0.2, 0.25] };
// `length` mm of the real column from `bottom` up, in rack pose, with the dovetail groove cut.
function columnSlice(prefix, asset, bottom, length) {
  const centre = -FRAME.columnCentre;
  return {
    sketches: [{ id: `${prefix}groove-profile`, plane: "XY", origin: [0, 0, bottom - 1], profile: { type: "polygon", points: dovetail(STRIP.clearance, -2) } }],
    features: [{ id: `${prefix}groove`, type: "extrude", sketch: `${prefix}groove-profile`, distance: length + 2 }],
    primitives: [{ id: `${prefix}window`, kind: "box", parameters: { w: 24, d: 24, h: length }, position: [centre, centre, bottom] }],
    operations: [
      { id: `${prefix}column`, type: "import", assetId: asset, position: [centre, centre, FRAME.columnBase] },
      { id: `keep-${prefix}window`, type: "combine", target: `${prefix}column`, tool: `${prefix}window`, operation: "intersect" },
      { id: `cut-${prefix}groove`, type: "combine", target: `${prefix}column`, tool: `${prefix}groove`, operation: "cut" },
    ],
  };
}
export function cornerCouponPlan(assetIds, file = "Structure-Col-4U") {
  const id = assetIds[`${file}.step`];
  if (!id) throw new Error(`Missing ${file}.step.`);
  const { length, bottom } = COUPON;
  const strip = cornerStripPlan({ prefix: "coupon-", bottom, length }), slice = columnSlice("coupon-", id, bottom, length);
  return {
    name: `Microlab corner fit test · ${length} mm`, mode: "advanced",
    sketches: [...strip.sketches, ...slice.sketches], features: [...strip.features, ...slice.features],
    primitives: slice.primitives, operations: slice.operations,
  };
}
// The column printed lying, roof up: the grooved corner on top, both legs standing on their ends.
// The groove then opens upward and its flanks overhang about 32 degrees, while upright a 218 mm
// (4U) or 307 mm (6U) column stands on a 20 x 20 mm L and can let go of the bed. The legs end
// square to themselves, which would meet the bed on a line, so `foot` mm of each inner leg tip is
// cut level into a foot. The cut stays on the hidden inner side, 1.6 mm clear of the nut traps.
export const LYING = { bottom: 70, foot: 4.4 };
// Roof up, a rack point (x, y) of the (-X, -Y) column sits (x + y) / -root 2 high. A level cut at
// height Z crosses a leg end (x = face + 20, inner face y = face + 5) over root 2 (root 2 Z + 2 face + 25).
const footHeight = () => (-(2 * COLUMN_FACE + 25) + LYING.foot * Math.SQRT1_2) * Math.SQRT1_2;
// Test prints, laid out on one plate in the pose each piece prints in, so they can go to the
// printer as they are. `corner`: the corner fit test, column slice upright and strip bevel face
// down. `nut`: a slice of the column wall around one screw hole and its hex trap, printed upright
// like the column (the trap's corner points up, so it needs no support), and a 4 mm plate with the
// panel's 3.2 mm hole, to try the real M3 x 10 screw, plate, wall and nut stack.
export const CALIBRATION = {
  corner: { name: "Corner strip fit", note: "30 mm column slice and three strips: 25 mm = 0.15, 30 mm = 0.20, 35 mm = 0.25 mm per side" },
  lying: { name: "Column lying, roof up", note: "30 mm column slice printed on its leg ends with level feet: does the groove print clean?" },
  feet: { name: "Rubber foot mount", note: "one foot point of the floor and the bottom cap, 4.5 mm holes: fit the foot, M4 × 20, washer and nut" },
  nut: { name: "Nut trap and screw", note: "column wall with one hex trap and a 4 mm panel plate: M3 nut and M3 × 10" },
  magnet: { name: "Magnet pockets", note: "a plate (shell side, pockets up) and a 5 mm wall (column side, pockets sideways), each with 4.1, 4.2, 4.3, 4.4 and 4.5 mm pockets 1.8 mm deep, smallest at the notched end: the tightest one the magnet still goes into" },
};
// Pocket sizes the magnet coupon tries, around MAGNET.hole, smallest first.
export const MAGNET_FITS = [-0.2, -0.1, 0, 0.1, 0.2].map(step => Math.round((MAGNET.hole + step) * 100) / 100);
const HOLE_ROW = FRAME.slotBase + PANEL.pitchZ / 2;
const CALIBRATION_ROW = 45; // mm between the plate's two rows // centre of the first panel screw row
export function calibrationPlan(assetIds, ids = Object.keys(CALIBRATION), file = "Structure-Col-4U") {
  const asset = assetIds[`${file}.step`];
  if (!asset) throw new Error(`Missing ${file}.step.`);
  if (!ids.length || ids.some(id => !CALIBRATION[id])) throw new Error("Choose at least one test print.");
  const centre = -FRAME.columnCentre, plan = { name: "Microlab test prints", mode: "advanced", sketches: [], features: [], primitives: [], operations: [] };
  const move = (target, position, rotation = [0, 0, 0]) => plan.operations.push({ id: `place-${target}-${plan.operations.length}`, type: "transform", target, position, rotation, relative: true });
  let x = 0;
  if (ids.includes("corner")) {
    const coupon = cornerCouponPlan(assetIds, file);
    for (const key of ["sketches", "features", "primitives", "operations"]) plan[key].push(...coupon[key]);
    move("coupon-column", [-centre + x, -centre, -COUPON.bottom]);
    // Three fits against the same groove, told apart by length: the tighter, the shorter.
    for (const [fit, offset] of COUPON.fits.map((fit, i) => [fit, i])) {
      const prefix = fit === STRIP.clearance ? "coupon-" : `coupon-${Math.round(fit * 100)}-`, length = COUPON.length + (fit - STRIP.clearance) * 100;
      if (prefix !== "coupon-") {
        const extra = cornerStripPlan({ prefix, bottom: COUPON.bottom, length, clearance: fit });
        plan.sketches.push(...extra.sketches); plan.features.push(...extra.features);
      }
      // Bevel face down: a quarter turn about Z points its normal along -Y, a quarter turn about X
      // then points it down. The bevel plane x + y = -(footprint - bevel) lands that far over root 2.
      move(`${prefix}strip`, [0, 0, 0], [0, 0, 45]);
      move(`${prefix}strip`, [0, 0, 0], [90, 0, 0]);
      move(`${prefix}strip`, [x + 22 + offset * 12, COUPON.bottom + length / 2, (MICROLAB.footprint - CORNER.bevel) / 2 * Math.SQRT2]);
    }
    x += 70;
  }
  if (ids.includes("lying")) {
    const length = COUPON.length, slice = columnSlice("lying-", asset, LYING.bottom, length);
    for (const key of ["sketches", "features", "primitives", "operations"]) plan[key].push(...slice[key]);
    // Roof up: a quarter turn about Z points the corner along -Y, a quarter turn back about X points it up
    // and lays the column's length along Y. Then the foot plane drops to the bed and is cut level.
    move("lying-column", [0, 0, 0], [0, 0, 45]);
    move("lying-column", [0, 0, 0], [-90, 0, 0]);
    move("lying-column", [x + 15, -(LYING.bottom + length / 2), -footHeight()]);
    plan.primitives.push({ id: "lying-bed", kind: "box", parameters: { w: 40, d: length + 2, h: 30 }, position: [x + 15, 0, 0] });
    plan.operations.push({ id: "keep-lying-bed", type: "combine", target: "lying-column", tool: "lying-bed", operation: "intersect" });
    x += 40;
  }
  if (ids.includes("nut")) {
    // The wall along X between the corner and the column's open end, around the hole at x = -89.3.
    const hole = -PANEL.spanX / 2, w = 15, h = 18;
    plan.primitives.push({ id: "nut-window", kind: "box", parameters: { w, d: 6, h }, position: [hole, COLUMN_FACE + 2.9, HOLE_ROW - h / 2] });
    plan.operations.push(
      { id: "nut-column", type: "import", assetId: asset, position: [centre, centre, FRAME.columnBase] },
      { id: "keep-nut-window", type: "combine", target: "nut-column", tool: "nut-window", operation: "intersect" });
    move("nut-column", [-hole + x, -COLUMN_FACE, -(HOLE_ROW - h / 2)]);
    plan.primitives.push(
      { id: "nut-plate", name: "Panel plate, 4 mm", kind: "box", parameters: { w: 16, d: 16, h: FRAME.panel }, position: [x + 22, 0, 0] },
      { id: "nut-plate-hole", kind: "cylinder", parameters: { w: PANEL.hole, d: PANEL.hole, h: FRAME.panel + 2 }, position: [x + 22, 0, -1] });
    plan.operations.push({ id: "cut-nut-plate-hole", type: "combine", target: "nut-plate", tool: "nut-plate-hole", operation: "cut" });
    x += 45;
  }
  // Two rows, so the plate fits the X2D's 252 mm: the column and strip pieces, then the hardware tests.
  const secondRow = x;
  if (ids.includes("feet")) {
    // One foot point of the floor and of the bottom cap, 26 mm square, with the 4.5 mm holes and the
    // floor's bridging slot: the floor top face down, the cap as modelled, cut off over its boss.
    // Fit the rubber foot, M4 x 20, washer and nut through both to check the screw length.
    const part = file => { const id = assetIds[`${file}.step`]; if (!id) throw new Error(`Missing ${file}.step.`); return id; };
    const at = BRIDGE.at, size = 26, holes = feetTool("feet-", -1, 10), bridge = bridgeTool("feet-", [0]);
    plan.primitives.push(holes.primitive, bridge.primitive,
      { id: "feet-floor-window", kind: "box", parameters: { w: size, d: size, h: FRAME.panel }, position: [at, at, 0] },
      { id: "feet-cap-window", kind: "box", parameters: { w: size, d: size, h: 8 }, position: [at, at, 0] });
    plan.operations.push(
      { id: "feet-floor", type: "import", assetId: part("Top-Panel-Slots") },
      { id: "feet-cap", type: "import", assetId: part("Structure-Cap-v2") },
      ...holes.operations, ...bridge.operations,
      { id: "cut-feet-floor-holes", type: "combine", target: "feet-floor", tool: holes.tool, operation: "cut", keepTool: true },
      { id: "cut-feet-cap-holes", type: "combine", target: "feet-cap", tool: holes.tool, operation: "cut" },
      { id: "cut-feet-floor-bridge", type: "combine", target: "feet-floor", tool: bridge.tool, operation: "cut" },
      { id: "keep-feet-floor-window", type: "combine", target: "feet-floor", tool: "feet-floor-window", operation: "intersect" },
      { id: "keep-feet-cap-window", type: "combine", target: "feet-cap", tool: "feet-cap-window", operation: "intersect" });
    // Top face down: a half turn about X takes (x, y, z) to (x, -y, -z).
    move("feet-floor", [0, 0, 0], [180, 0, 0]);
    move("feet-floor", [x + size / 2 - at, at, FRAME.panel]);
    move("feet-cap", [x + size * 1.5 + 4 - at, -at, 0]);
    x += size * 2 + 12;
  }
  if (ids.includes("magnet")) {
    // Both halves of the joint as printed: the shell's pockets open upward through a boss with 2.2 mm
    // under them, the column's run sideways into a 5 mm web. A sideways hole prints tighter than an
    // upright one, so the two pieces can pick different sizes. The notched corner marks the smallest.
    const pitch = 8, w = pitch * MAGNET_FITS.length + 4, floor = SHELL.skin + 0.2, plateH = floor + MAGNET.depth, web = 5, wallH = 12;
    const cx = x + w / 2, wallY = 15, pocketAt = i => cx + (i - (MAGNET_FITS.length - 1) / 2) * pitch;
    plan.primitives.push(
      { id: "magnet-plate", name: "Magnet pockets, shell side", kind: "box", parameters: { w, d: 12, h: plateH }, position: [cx, 0, 0] },
      { id: "magnet-wall", name: "Magnet pockets, column side", kind: "box", parameters: { w, d: web, h: wallH }, position: [cx, wallY, 0] });
    const cut = (target, tool) => plan.operations.push({ id: `cut-${tool}`, type: "combine", target, tool, operation: "cut" });
    MAGNET_FITS.forEach((d, i) => {
      plan.primitives.push(
        { id: `magnet-plate-${i + 1}`, kind: "cylinder", parameters: { w: d, d, h: MAGNET.depth + 1 }, position: [pocketAt(i), 0, floor] },
        { id: `magnet-wall-${i + 1}`, kind: "cylinder", parameters: { w: d, d, h: MAGNET.depth + 1 }, position: [pocketAt(i), wallY - web / 2 - 1, wallH / 2], rotation: pointAlong([0, 1]) });
      cut("magnet-plate", `magnet-plate-${i + 1}`); cut("magnet-wall", `magnet-wall-${i + 1}`);
    });
    plan.primitives.push(
      { id: "magnet-plate-notch", kind: "box", parameters: { w: 3, d: 3, h: plateH + 2 }, position: [x, -6, -1], rotation: [0, 0, 45] },
      { id: "magnet-wall-notch", kind: "box", parameters: { w: 3, d: 3, h: wallH + 2 }, position: [x, wallY - web / 2, -1], rotation: [0, 0, 45] });
    cut("magnet-plate", "magnet-plate-notch"); cut("magnet-wall", "magnet-wall-notch");
  }
  if (secondRow > 0) {
    const row = { feet: ["feet-floor", "feet-cap"], nut: ["nut-column", "nut-plate"], magnet: ["magnet-plate", "magnet-wall"] };
    for (const target of Object.entries(row).filter(([id]) => ids.includes(id)).flatMap(([, targets]) => targets)) move(target, [-secondRow, -CALIBRATION_ROW, 0]);
  }
  return plan;
}
export function columnPlan(file, assetIds, { prefix = "", angle = 0, magnets = true } = {}) {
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
  // The column half of each shell magnet, on both outer faces: every inner U boundary, so a shell
  // finds its mate wherever its run starts. The pocket starts 1 mm proud of the face.
  const levels = magnets ? magnetLevels(0, column.units) : [];
  if (levels.length) {
    const line = -PANEL.spanX / 2, start = COLUMN_FACE - 1;
    for (const [i, [spot, direction]] of [[[line, start], [0, 1]], [[start, line], [1, 0]]].entries()) {
      const pocket = magnetRow(`${prefix}magnet-pocket-${i + 1}`, z => at(spot, z), turn(direction, angle), MAGNET.hole, MAGNET.depth + 1, levels);
      primitives.push(...pocket.primitives);
      operations.push(...pocket.operations, { id: `cut-${pocket.tool}`, type: "combine", target, tool: pocket.tool, operation: "cut" });
    }
  }
  return { name: `Microlab corner column · ${column.units}U`, mode: "advanced", primitives, operations };
}
// Every part that reaches a vertical rack edge, where it sits, and how many to print.
function edgeParts(plan) {
  const top = FRAME.slotBase + plan.height * MICROLAB.unit + FRAME.capGap + FRAME.capHeight;
  const lid = plan.fan ? "Top-Panel-Fan-120" : "Top-Panel-Slots";
  return [
    { file: "Structure-Cap-v2", position: [0, 0, 0], feet: true },
    { file: "Structure-Cap-v2", position: [0, 0, top], rotation: [180, 0, 0] },
    { file: lid, position: [0, 0, top], accent: true },
    { file: "Top-Panel-Slots", position: [0, 0, -FRAME.panel], feet: true },
  ];
}

const turn = ([x, y], degrees) => {
  const a = degrees * Math.PI / 180, round = value => Math.round(value * 1e6) / 1e6;
  return [round(x * Math.cos(a) - y * Math.sin(a)), round(x * Math.sin(a) + y * Math.cos(a))];
};

// The whole tower as one plan: every stock part is a positioned import, generated trays are
// built in place. `assetIds` maps each STEP file name to its SHA-256 id.
// Where the stock dual Pi tray holds its boards, measured from Tray-0.5U-RPi4x2.step: M2.5 standoffs
// 4.2 mm tall on the official 49 x 58 mm pattern (Raspberry Pi 4 mechanical drawing), long side
// front to back with the USB and Ethernet end at the front window. The holes sit 3.5 mm in from the
// board's back edge, so the 85 x 56 mm board runs from 102.38 to 17.38 mm behind the rack centre's front
// face line, and nothing on the tray rises above the standoffs under either board.
export const PI_TRAY = { standoff: 4.2, holes: [49, 58], boardX: 45.88, boardY: [-102.38, -17.38] };

// Mounting holes from each maker's own drawing, so a dummy shows whether a screw lands where the
// rack expects one. Positions are [x, y] from the box centre, with the box as the rack holds it.
//  - Raspberry Pi 4 B mechanical drawing: 4 x 2.7 mm (M2.5) through, 3.5 mm in from the edges on
//    58 x 49 mm on the 85 mm board. Long side front to back: +-24.5 across, 39 / -19 along.
//  - Mean Well LRS-75 spec, Mechanical Specification (case 240A, +-1 mm), bottom face: 2 x M3,
//    3 mm deepest screw, 55 mm apart, 20.5 mm from the terminal edge and 45.5 mm from the long
//    edge, and one 3.5 mm hole in the corner flange 4.5 / 91.5 mm in. The drawing does not say which
//    way round the supply sits in the rack: here the terminal edge is -X and the long edge -Y.
//    Its side M3 holes (L = 5) are not drawn: nothing in the rack screws into a side.
//  - Noctua NF-A12x25 public STEP: 4 x 4.3 mm through on 105 x 105 mm.
// The Flex Mini, Mac Mini M4 and ZBOX nano have no screw holes in their drawings.
// M3 clearance per the 3d-model print rules: printed holes close up, so 3.4 rather than 3.2.
export const SCREW_CLEARANCE = 3.4;
export const DEVICE_HOLES = {
  rpi4b: { diameter: 2.7, across: 49, rows: [85 / 2 - 3.5, 85 / 2 - 3.5 - 58] },
  lrs75: { diameter: 3, depth: 3, rows: [{ x: -99 / 2 + 20.5, y: -97 / 2 + 45.5, spacing: 55 }], flange: { diameter: 3.5, x: -99 / 2 + 4.5, y: -97 / 2 + 91.5 } },
  fan: { diameter: 4.3, pitch: 105 },
};
// Each device as a box of its datasheet size, where it sits in the rack, so a fit can be checked
// by eye and measured: generated trays put it on the floor against the front stops, the dual Pi
// tray on its standoffs, the fan under the lid's grille. Boxes, not models: ports and heat sinks
// are not drawn, but the screw holes are. `room` is how many primitives the rest of the plan left.
export function deviceDummies(plan, clearance = 0.6, room = Infinity) {
  const primitives = [], operations = [], half = MICROLAB.footprint / 2;
  const slot = z => FRAME.slotBase + z * MICROLAB.unit;
  const box = (id, name, [w, d, h], [x, y, z]) => primitives.push({ id, name, kind: "box", parameters: { w, d, h }, position: [x, y, z] });
  // A hole up from the box's bottom face: through when `depth` is missing. With `spacing`, a pair along X.
  const hole = (target, id, [x, y, bottom], diameter, h, spacing) => {
    primitives.push({ id, kind: "cylinder", parameters: { w: diameter, d: diameter, h: h + 1 }, position: [x, y, bottom - 1] });
    let tool = id;
    if (spacing) {
      operations.push({ id: `${id}-pair`, type: "pattern", source: id, mode: "linear", axis: "X", count: 2, spacing },
        { id: `${id}-set`, type: "group", members: [`${id}-pair`], operation: "union" });
      tool = `${id}-set`;
    }
    operations.push({ id: `cut-${tool}`, type: "combine", target, tool, operation: "cut" });
  };
  let n = 0;
  for (const level of plan.levels) {
    const device = DEVICES[level.id], name = `${device.name} (size dummy)`;
    if (level.generated) {
      const front = STARTER_TRAY.front + 1.6 + clearance;
      const centre = [0, -half + 52 + front + device.size[1] / 2], bottom = slot(level.z) + STARTER_TRAY.floorTop, id = `device-${++n}`;
      box(id, name, device.size, [...centre, bottom]);
      const holes = DEVICE_HOLES[level.id];
      if (holes) {
        holes.rows.forEach((row, i) => hole(id, `${id}-hole-${i + 1}`, [centre[0] + row.x, centre[1] + row.y, bottom], holes.diameter, holes.depth, row.spacing));
        if (holes.flange) hole(id, `${id}-flange`, [centre[0] + holes.flange.x, centre[1] + holes.flange.y, bottom], holes.flange.diameter, holes.depth);
      }
    } else if (level.id === "rpi4b") {
      const [w, d, h] = device.size, y = (PI_TRAY.boardY[0] + PI_TRAY.boardY[1]) / 2;
      // Long side front to back: the box is 56.5 wide and 85.6 deep.
      const id = `device-${++n}`, bottom = slot(level.z) + PI_TRAY.standoff, holes = DEVICE_HOLES.rpi4b;
      box(id, name, [d, w, h], [-PI_TRAY.boardX, y, bottom]);
      // Cut before the pair pattern below, so the second board copies the holes.
      holes.rows.forEach((along, i) => hole(id, `${id}-hole-${i + 1}`, [-PI_TRAY.boardX - holes.across / 2, y + along, bottom], holes.diameter, h, holes.across));
      if (level.devices > 1) operations.push({ id: `device-${n}-pair`, type: "pattern", source: `device-${n}`, mode: "linear", axis: "X", count: 2, spacing: PI_TRAY.boardX * 2 });
    }
  }
  if (plan.column) {
    // Rubber feet under the floor's bosses: one cylinder copied round the rack axis.
    primitives.push({ id: "device-foot", name: `${FEET.name} (size dummy)`, kind: "cylinder", parameters: { w: FEET.diameter, d: FEET.diameter, h: FEET.height },
      position: [BRIDGE.at, BRIDGE.at, -FRAME.panel - FEET.height] });
    operations.push({ id: "device-foot-ring", type: "pattern", source: "device-foot", mode: "circular", axis: "Z", count: 4, angle: 360, origin: [0, 0, 0] });
  }
  if (plan.fan) {
    // The lid's grille underside is 2 mm above its bottom face, inside a 192 mm recess the fan sits in.
    const grille = slot(plan.height) + FRAME.capGap + FRAME.capHeight + 2;
    box("device-fan", `${FAN.name} (size dummy)`, FAN.size, [0, 0, grille - FAN.size[2]]);
    const { diameter, pitch } = DEVICE_HOLES.fan;
    for (const [i, y] of [-pitch / 2, pitch / 2].entries()) hole("device-fan", `device-fan-hole-${i + 1}`, [-pitch / 2, y, grille - FAN.size[2]], diameter, FAN.size[2], pitch);
  }
  return primitives.length <= room ? { primitives, operations } : { primitives: [], operations: [], skipped: primitives.length };
}

export function rackAssemblyPlan(plan, assetIds, clearance = 0.6, { devices = false } = {}) {
  if (plan.errors.length || !plan.column) throw new Error(plan.errors[0] || "Choose columns first.");
  const asset = file => { const id = assetIds[`${file}.step`]; if (!id) throw new Error(`Missing ${file}.step.`); return id; };
  const operations = [], primitives = [];
  let n = 0;
  const put = (file, position, rotation = [0, 0, 0]) => operations.push({ id: `part-${++n}`, type: "import", assetId: asset(file), position, rotation });
  const slot = z => FRAME.slotBase + z * MICROLAB.unit;
  const half = MICROLAB.footprint / 2, top = slot(plan.height) + FRAME.capGap;
  const panels = [], footed = [];
  for (const part of edgeParts(plan)) {
    const built = bevelledPlan(part.file, assetIds, { prefix: `edge-${++n}-`, position: part.position, rotation: part.rotation, accent: part.accent, bridges: false });
    primitives.push(...built.primitives); operations.push(...built.operations);
    if (isTopPanel(part.file)) panels.push({ target: `edge-${n}-part`, bottom: part.position[2] });
    if (part.feet) footed.push(`edge-${n}-part`);
    if (part.accent) { const ringed = accentRingPlan({ prefix: `edge-${n}-`, top: part.position[2] + FRAME.panel }); primitives.push(...ringed.primitives); operations.push(...ringed.operations); }
  }

  for (const angle of [0, 90, 180, -90]) {
    // Magnet pockets stay out of the assembly: the 6U tower already uses 63 of 64 primitives.
    // The printable column and shell parts carry them.
    const built = columnPlan(plan.column, assetIds, { prefix: `column-${++n}-`, angle, magnets: false });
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
      const built = shellPlan(entry, assetIds, { prefix: `shell-${++n}-`, angle, magnets: false });
      primitives.push(...built.primitives); operations.push(...built.operations);
      continue;
    }
    const depth = FRAME.depth[entry.file] ?? FRAME.panel;
    put(entry.file, [...turn([0, -half + depth / 2], angle), slot(entry.z)], [0, 0, angle + (isSolidPanel(entry.file) ? PANEL.flip : 0)]);
  }
  const shared = shareCornerTrim(primitives, operations);
  // The lid and the floor share one bridge tool: a copy at the other panel's height cuts nothing.
  // A print aid only, so a rack that fills the plan's primitive budget previews without it; the lid
  // and floor printed from Generated parts always carry it.
  if (panels.length && shared.primitives.length < MCP_PRIMITIVES) {
    const bridge = bridgeTool("edge-", panels.map(panel => panel.bottom).sort((a, b) => a - b));
    shared.primitives.push(bridge.primitive);
    shared.operations.push(...bridge.operations, ...panels.map((panel, i) => ({ id: `cut-bridge-${panel.target}`, type: "combine", target: panel.target, tool: bridge.tool, operation: "cut", ...(i < panels.length - 1 ? { keepTool: true } : {}) })));
  }
  // One tall cylinder set opens the foot holes in the floor and the bottom cap together.
  if (footed.length && shared.primitives.length < MCP_PRIMITIVES) {
    const holes = feetTool("edge-", -FRAME.panel - 1, FRAME.panel + 10);
    shared.primitives.push(holes.primitive);
    shared.operations.push(...holes.operations, ...footed.map((target, i) => ({ id: `cut-feet-${target}`, type: "combine", target, tool: holes.tool, operation: "cut", ...(i < footed.length - 1 ? { keepTool: true } : {}) })));
  }
  if (devices) {
    const dummies = deviceDummies(plan, clearance, MCP_PRIMITIVES - shared.primitives.length);
    shared.primitives.push(...dummies.primitives); shared.operations.push(...dummies.operations);
  }
  return { name: `Microlab rack · ${plan.used}U of ${plan.height}U`, mode: "advanced", ...shared };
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
