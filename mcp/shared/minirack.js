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
};

// Watts are estimates for the power budget: `peak` is a busy device, `max` its supply rating.
export const DEVICES = {
  rpi4b: { name: "Raspberry Pi 4 Model B", size: [85.6, 56.5, 17], peak: 7.6, max: 15.3, perTray: 2, units: 0.5, tray: "Tray-0.5U-RPi4x2", limit: 8,
    power: "5.1 V USB-C pigtail; GPIO feed bypasses the Pi's input protection" },
  flexMini: { name: "UniFi Flex Mini (USW-Flex-Mini)", size: [107.16, 70.15, 21.17], peak: 2.5, max: 3, perTray: 1, units: 1, generated: true, limit: 2,
    power: "5 V USB-C pigtail" },
  lrs75: { name: "Mean Well LRS-75-5 (5 V, 14 A)", size: [99, 97, 30], supply: 70, perTray: 1, units: 1, generated: true, limit: 1,
    power: "Mains input: face the terminals inward, feed AC through the back passthrough panel with strain relief" },
};
export const FAN = { name: "Noctua NF-A12x25 5V PWM (120 mm)", peak: 1.5, max: 2, power: "5 V from the LRS-75-5; leave PWM open for full speed or drive it from a Pi GPIO" };

const PANELS = [[2, "Panel-2U-Solid"], [1, "Panel-1U-Solid"], [0.5, "Panel-0.5U-Solid"]];
const PASSTHROUGH = "Panel-1U-Mag-Passthrough";

function fillPanels(from, to, add) {
  for (const [size, file] of PANELS) while (to - from >= size - 1e-9) { add(file, from, size); from += size; }
}

// Trays stack from the bottom: supply first (heaviest), then the switch, then compute.
export function planRack({ counts = {}, fan = true, columns = "auto" } = {}) {
  const errors = [], warnings = [];
  const count = id => {
    const value = counts[id] ?? 0;
    if (!Number.isInteger(value) || value < 0 || value > DEVICES[id].limit) { errors.push(`${DEVICES[id].name}: enter 0 to ${DEVICES[id].limit}.`); return 0; }
    return value;
  };
  const n = { lrs75: count("lrs75"), flexMini: count("flexMini"), rpi4b: count("rpi4b") };
  const levels = [];
  for (const id of ["lrs75", "flexMini", "rpi4b"]) {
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

  const loads = [...["rpi4b", "flexMini"].map(id => ({ peak: DEVICES[id].peak * n[id], max: DEVICES[id].max * n[id] })), fan ? FAN : { peak: 0, max: 0 }];
  const power = { peak: loads.reduce((s, l) => s + l.peak, 0), max: loads.reduce((s, l) => s + l.max, 0), supply: n.lrs75 ? DEVICES.lrs75.supply : 0 };
  if (!power.supply && (n.rpi4b || n.flexMini)) warnings.push("No supply in the rack: every device needs its own adapter.");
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
  let screws = 0, magnets = 0;
  const supplyLevel = levels.find(level => level.id === "lrs75");
  if (column) {
    if (supplyLevel) { place(PASSTHROUGH, "back", supplyLevel.z, 1); magnets += 4; }
    for (const side of Object.keys(SIDES)) {
      const taken = placements.filter(entry => entry.side === side).sort((a, b) => a.z - b.z);
      let z = 0;
      for (const span of [...taken, { z: height, units: 0 }]) { fillPanels(z, span.z, (file, at, units) => place(file, side, at, units)); z = Math.max(z, span.z + span.units); }
    }
    // Microlab 2 README: 4 M3 pairs per screwed U on each side and 8 per cap (112 for a full 6U build).
    screws = 4 * (4 * height - (supplyLevel ? 1 : 0)) + 16;
  }
  const bom = new Map(), add = (file, qty = 1) => bom.set(file, (bom.get(file) || 0) + qty);
  for (const entry of placements) if (entry.file) add(entry.file);
  if (column) { add(column.file, 4); add("Structure-Cap-v2", 2); add(fan ? "Top-Panel-Fan-120" : "Top-Panel-Slots"); add("Top-Panel-Slots"); add("Structure-Feet-Round-10mm", 4); }
  const parts = [...bom].map(([file, qty]) => ({ file: `${file}.step`, qty }));
  const trays = [...generated].map(([id, qty]) => ({ id, qty, name: `${DEVICES[id].name} tray` }));
  const hardware = [
    { item: "M3 × 10 screw with nut", qty: screws },
    ...(magnets ? [{ item: "8 × 3 mm magnet (passthrough panel)", qty: magnets }] : []),
    ...(fan && column ? [{ item: FAN.name, qty: 1 }] : []),
  ];
  return { levels, used, height, column: column?.file ?? null, fan, power, warnings, errors, parts, trays, hardware, placements };
}

// A native plan that imports the starter tray and adds corner stops. The front lip stays
// low so ports on the front edge remain reachable.
export function trayPlan(id, assetId, clearance = 0.6, { prefix = "", offset = [0, 0, 0] } = {}) {
  const device = DEVICES[id];
  if (!device?.generated) throw new Error("This device uses a stock Microlab tray.");
  if (!(clearance >= 0 && clearance <= 3)) throw new Error("Clearance must be 0 to 3 mm.");
  const [w, d, h] = device.size, t = STARTER_TRAY, wall = 1.6, leg = 12, lip = 2.5, sink = 0.6;
  const stop = Math.min(10, h / 2), base = t.floorTop - sink;
  const half = w / 2 + clearance, front = t.front + wall + clearance, back = front + d + clearance;
  if (half + wall > t.floorHalfWidth || back + wall > t.back) throw new Error(`${device.name} does not fit the 1U starter tray floor.`);
  const box = (name, cx, cy, bw, bd, bh) => ({ id: prefix + name, kind: "box", parameters: { w: bw, d: bd, h: bh + sink }, position: [cx + offset[0], cy + offset[1], base + offset[2]] });
  const primitives = [];
  for (const side of [-1, 1]) {
    const name = side > 0 ? "right" : "left", x = side * (half + wall / 2);
    primitives.push(box(`front-side-${name}`, x, front + leg / 2 - wall / 2, wall, leg + wall, stop));
    primitives.push(box(`front-lip-${name}`, side * (half - leg / 2), t.front + wall / 2, leg, wall, lip));
    primitives.push(box(`back-side-${name}`, x, back - leg / 2 + wall / 2, wall, leg + wall, stop));
    primitives.push(box(`back-stop-${name}`, side * (half - leg / 2), back + wall / 2, leg, wall, stop));
  }
  const tray = `${prefix}tray`;
  const operations = [{ id: tray, type: "import", assetId, position: offset }, ...primitives.map(p => ({ id: `join-${p.id}`, type: "combine", target: tray, tool: p.id, operation: "join" }))];
  return { name: `Microlab tray · ${device.name}`.slice(0, 80), mode: "advanced", primitives, operations };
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
  put("Structure-Cap-v2", [0, 0, 0]);
  put("Structure-Cap-v2", [0, 0, top + FRAME.capHeight], [180, 0, 0]);
  for (const angle of [0, 90, 180, -90]) put(plan.column.replace(/\.step$/, ""), [...turn([-FRAME.columnCentre, -FRAME.columnCentre], angle), FRAME.columnBase], [0, 0, angle]);
  put(plan.fan ? "Top-Panel-Fan-120" : "Top-Panel-Slots", [0, 0, top + FRAME.capHeight]);
  put("Top-Panel-Slots", [0, 0, -FRAME.panel]);
  for (const entry of plan.placements) {
    const angle = SIDES[entry.side];
    if (entry.generated) {
      const built = trayPlan(entry.generated, asset(STARTER_TRAY.file.replace(/\.step$/, "")), clearance, { prefix: `tray-${++n}-`, offset: [0, -half + 52, slot(entry.z)] });
      primitives.push(...built.primitives); operations.push(...built.operations);
      continue;
    }
    const depth = FRAME.depth[entry.file] ?? FRAME.panel;
    put(entry.file, [...turn([0, -half + depth / 2], angle), slot(entry.z)], [0, 0, angle]);
  }
  return { name: `Microlab rack · ${plan.used}U of ${plan.height}U`, mode: "advanced", primitives, operations };
}

export function assemblyFiles(plan) {
  const files = new Set(["Structure-Cap-v2.step", `${plan.column}.step`, plan.fan ? "Top-Panel-Fan-120.step" : "Top-Panel-Slots.step", "Top-Panel-Slots.step"]);
  for (const entry of plan.placements) files.add(entry.generated ? STARTER_TRAY.file : `${entry.file}.step`);
  return [...files];
}
