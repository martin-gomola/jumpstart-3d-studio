import { checkPrintFit } from "./print-area.js";
import { MCP_PLAN_LIMITS } from "../browser/plans/plan-input.js";
import { CAP_FILE, CAPS, COLUMN_4U_FILE, COLUMNS, CORNER_COLUMN_PART, CAP_SINK, FOOT_NUT, M3_FIRST_PANEL_ROW, M3_SNAP_SEAT_FILE, SOCKET, rackPrintName } from "./minirack-structure.js";
import { LRS75_TRAY_FILE } from "./lrs75-pilot.js";

export { CAP_SINK, FOOT_NUT, M3_SNAP_SEAT_FILE, SOCKET, rackPrintName };

// Microlab 2 mini rack planner (https://github.com/canberkdurmus/microlab-2, MIT).
// Pure data and arithmetic: the UI renders it, the editor builds the generated trays.

export const MICROLAB = {
  footprint: 212,      // Cap and top panel outside size (mm)
  opening: 172,        // Clear span between the 20 mm columns (mm)
  unit: 44.5,          // Slot pitch of the Microlab 2 panels and trays (mm)
  fan: 120,            // Largest fan the stock panels take (mm)
  columns: COLUMNS,
};

// Assembly frame, read from the author's STEP placements: origin at the rack centre, Z 0 under
// the bottom cap. Columns sit 4.2 mm inside the cap edge, 5 mm deep in each cap; the first slot
// starts 0.35 mm above the cap. The column files model the (-X, -Y) corner.
const FRAME = { capHeight: 24.8, columnCentre: 91.8, columnBase: 5, slotBase: 25.15, capGap: 0.35, panel: 4,
  depth: { "Tray-0.5U-RPi4x2": 91.1, "Tray-0.5U-RPi4": 91.1, "Tray-1U-Template-Starter-2": 104, "Tray-0.5U-Template-Starter": 7 } };
// Every plan names the code that built it, so an agent looking at a rack body lands in the right function.
const source = fn => `mcp/shared/minirack.js#${fn}`;
// One model plan holds at most MCP_PLAN_LIMITS.primitives primitives (mcp/browser/plans/plan-input.js).
const MCP_PRIMITIVES = MCP_PLAN_LIMITS.primitives;
// The caps' flange screws into the column nuts, 8 per cap (Microlab 2 README).
const CAP_FLANGE_SCREWS = 16;
const SIDES = { front: 0, left: -90, right: 90, back: 180 };

// Measured from Tray-1U-Template-Starter-2.step after the editor centres an import
// on X/Y with its base at Z 0. Column tabs sit at the -Y edge; between them the front is open.
export const STARTER_TRAY = {
  file: "Tray-1U-Template-Starter-2.step",
  floorTop: 2.6, front: -52, back: 52, floorHalfWidth: 79.4,
  // A generated floor may run back to here before it hits the back panel (rack interior, tray frame).
  maxBack: 150,
};
export { LRS75_TRAY_FILE };
export const LRS75_TRAY_VERSION = 10;
export const LRS75_FACE_THICKNESS = FRAME.panel;
const LRS75_TRAY_HALF_HEIGHT = 44.45 / 2;
export const LRS75_MOUNT = { seat: 3.2, screw: 5, maxPenetration: 3 };

// `order` stacks the rack: 0 at the bottom, heaviest first. `units` is the slots the device occupies.
// Watts are estimates: `peak` is a busy device, `max` its supply rating. `external` ("mains" or "dc")
// means the device brings its own supply and stays off the 5 V rail.
export const DEVICES = {
  // `closed`: nothing on the front is used (mains and 5 V leave at the back), so its face plate has no window.
  lrs75: { name: "Mean Well LRS-75-5 (5 V, 14 A)", order: 0, size: [99, 97, 30], supply: 70, perTray: 1, units: 1, generated: true, limit: 1, closed: true,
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
// What a Pi shelf holds (stack entry `layout`, Raspberry Pi 4 only), measured on the stock trays:
// pair and edge print Tray-0.5U-RPi4x2 (edge leaves its right board position free, as stock), centre
// prints Tray-0.5U-RPi4 (one board in the middle), plain the dual tray with every window closed.
export const PI_LAYOUTS = {
  pair: { name: "2 Pis", short: "2 Pis", devices: 2 },
  edge: { name: "1 Pi, left", short: "1 left", devices: 1 },
  centre: { name: "1 Pi, centred", short: "1 centred", devices: 1, file: "Tray-0.5U-RPi4" },
  plain: { name: "Plain tray", short: "Plain", devices: 0 },
};
// A Pi shelf set to `layout`, with the device count that layout holds.
export const setPiLayout = (entry, layout) => ({ ...entry, layout, devices: PI_LAYOUTS[layout].devices });
// The part id a Pi shelf of `layout` prints (rack-parts.js rows).
export const piTrayRef = layout => layout === "plain" ? "pi-tray-plain" : `chamfer-${PI_LAYOUTS[layout].file ?? "Tray-0.5U-RPi4x2"}`;
// A shelf's layout: the one it names when its device count matches, else the count's own.
export const piLayout = entry => PI_LAYOUTS[entry?.layout]?.devices === entry?.devices ? entry.layout : entry?.devices === 2 ? "pair" : entry?.devices === 0 ? "plain" : "edge";
// A device count a stack entry may hold: a Pi shelf may hold none when it is a plain tray.
const devicesOk = entry => Number.isInteger(entry.devices) && entry.devices >= (entry.id === "rpi4b" && entry.layout === "plain" ? 0 : 1) && entry.devices <= DEVICES[entry.id].perTray;
export const FAN = { name: "Noctua NF-A12x25 5V PWM (120 mm)", size: [120, 120, 25], pitch: 105, peak: 1.5, max: 2, power: "5 V from the LRS-75-5; leave PWM open for full speed or drive it from a Pi GPIO" };
// The lid fans, by frame size (mm). pitch is the square screw-hole spacing of that frame size; peak
// and max are Noctua's typical and maximum input power (W) for the 5 V PWM model. The 120 mm lid is
// the stock Top-Panel-Fan-120; the others are cut into the stock slotted top (bevelledPlan, fan).
export const FANS = {
  80: { name: "Noctua NF-A8 5V PWM (80 mm)", size: [80, 80, 25], pitch: 71.5, peak: 0.74, max: 0.75, power: FAN.power },
  92: { name: "Noctua NF-A9 5V PWM (92 mm)", size: [92, 92, 25], pitch: 82.5, peak: 1.07, max: 1.3, power: FAN.power },
  120: FAN,
  140: { name: "Noctua NF-A14 5V PWM (140 mm)", size: [140, 140, 25], pitch: 124.5, peak: 0.99, max: 1.3, power: FAN.power },
};
export const fanSpec = size => FANS[size] ?? FAN;
// The lid's file and the fan size it cuts itself (0: the stock fan lid or no fan).
export const lidFile = plan => plan.fan && fanSpec(plan.fanSize) === FAN ? "Top-Panel-Fan-120" : "Top-Panel-Slots";
const lidFan = plan => plan.fan && fanSpec(plan.fanSize) !== FAN ? plan.fanSize : 0;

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
// First match wins: the dual Pi tray prints on its face (PI_USB_FRAME), the other trays on their floor.
export const PRINT_SIDE = { "Panel-": "outer flat face down", "Tray-0.5U-RPi4x2": "front face down", "Tray-": "floor down" };
export const printSide = file => Object.entries(PRINT_SIDE).find(([prefix]) => file.startsWith(prefix))?.[1] ?? null;
// The side walls and the back are lists of printed panels, bottom up, each `{ units, mount }`. A panel
// spans any whole half U; `magnets` hangs it on the magnets alone (no screw holes, no snap frames
// behind them), `both` on its four corner screws and the magnet pockets, which may stay empty. Every printed panel is the shell
// plate: a 1.6 mm field inside a 4 mm rim, so no panel is solid where it carries nothing.
export const WALL_SIDES = ["left", "right", "back"];
export const PANEL_UNITS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4];
export const MOUNTS = { magnets: "Magnets", both: "Both" };
// Older recipes saved "screws": the same plate as "both" without pockets, so it reads as "both".
const readMount = mount => mount === "screws" ? "both" : Object.hasOwn(MOUNTS, mount) ? mount : undefined;
const DEFAULT_MOUNT = "both";
// The back's 1U port panel at the lowest level that needs mains: the hex cable passthrough, or
// sockets, an IEC C14 inlet (`plain`, or `switched` with fuse and switch) and 0 to 2 RJ45 keystones.
// It carries leads and plugs, so it always hangs on screws (and its magnets); magnets alone are for panels that only cover.
export const BACK_PORTS = { cables: "Cable passthrough", io: "Sockets" };
export const IEC = { none: "None", plain: "C14 inlet", switched: "C14, fuse, switch" };
export const LAN_MAX = 2;
// The finish of the screws that show: the walls', the cap flanges', the lid's and the fan's heads.
export const SCREW_FINISH = { silver: { name: "Silver", spec: "stainless A2" }, black: { name: "Black", spec: "black oxide" } };
export const DEFAULT_BACK = { kind: "cables", cables: 1, iec: "switched", lan: 2 };
// Blank cover panels the user drops between shelves, so devices need not sit right on top of each other.
export const BLANK_UNITS = [0.5, 1];
// An empty front slot the user leaves between shelves: `{ id: "gap", units }`, open, no part printed.
const isGapUnits = units => typeof units === "number" && units > 0 && units <= 6 && Number.isInteger(units * 2);


// Outside size of the assembled rack (mm) for a column height in U: the floor under the bottom cap, the
// caps, the slots and the lid (its accent is a flush inlay). The rubber feet add `feet` below.
export function rackSize(units) {
  const lidTop = FRAME.slotBase + units * MICROLAB.unit + FRAME.capGap + FRAME.capHeight + FRAME.panel;
  return { width: MICROLAB.footprint, depth: MICROLAB.footprint, height: Math.round((lidTop + FRAME.panel) * 10) / 10, feet: FEET.height };
}

// The default stack, bottom up: supply first (heaviest), then the switch, then compute, Pis two to a tray.
export function rackStack(counts = {}) {
  const stack = [];
  for (const id of DEVICE_IDS) for (let left = counts[id] ?? 0; left > 0; left -= DEVICES[id].perTray) stack.push({ id, devices: Math.min(DEVICES[id].perTray, left) });
  return stack;
}

// Editing a stack (bottom up), for the planner UI. `item` is `{ id }` for a device, `{ id: "blank", units }` for a cover.
// With no `at`, a device lands in weight order (above the shelves at least as heavy) and a blank on top;
// a device with room on one of its own shelves fills that one first (`into` names which).
// Plain copies: the bundle targets ES2020, before toSpliced, with and findLastIndex.
const spliced = (list, at, remove, ...add) => { const copy = [...list]; copy.splice(at, remove, ...add); return copy; };
const lastIndex = (list, test) => { for (let k = list.length - 1; k >= 0; k--) if (test(list[k], k)) return k; return -1; };
const weight = entry => entry.id === "blank" || entry.id === "gap" ? null : DEVICES[entry.id].order;
const entryUnits = entry => entry.id === "blank" || entry.id === "gap" ? entry.units : DEVICES[entry.id].units;
// Gaps merged and none left on top, where the free height already is.
function tidy(stack) {
  const out = [];
  for (const entry of stack) {
    if (entry.id === "gap" && out.at(-1)?.id === "gap") out[out.length - 1] = { id: "gap", units: out.at(-1).units + entry.units };
    else out.push(entry);
  }
  while (out.at(-1)?.id === "gap") out.pop();
  return out.length === stack.length && out.every((entry, k) => entry === stack[k]) ? stack : out;
}
export function stackAdd(stack, item, { at, into } = {}) {
  if (item.id === "blank") return BLANK_UNITS.includes(item.units) ? spliced(stack, at ?? stack.length, 0, { id: "blank", units: item.units }) : stack;
  const device = DEVICES[item.id];
  if (!device || stack.reduce((sum, entry) => sum + (entry.id === item.id ? entry.devices : 0), 0) >= device.limit) return stack;
  const roomy = k => stack[k]?.id === item.id && stack[k].devices < device.perTray;
  const fill = into !== undefined ? (roomy(into) ? into : -1) : at === undefined ? lastIndex(stack, (_, k) => roomy(k)) : -1;
  if (fill >= 0) return spliced(stack, fill, 1, { ...stack[fill], devices: stack[fill].devices + 1 });
  const natural = lastIndex(stack, entry => weight(entry) !== null && weight(entry) <= device.order) + 1;
  return spliced(stack, at ?? natural, 0, { id: item.id, devices: 1 });
}
// One device off a shelf, or the whole blank.
export function stackRemove(stack, at) {
  return stack[at]?.devices > 1 ? spliced(stack, at, 1, { ...stack[at], devices: stack[at].devices - 1 }) : spliced(stack, at, 1);
}
// Move the entry at `from` to the gap `to` (0 is under the bottom shelf, stack.length over the top).
export function stackMove(stack, from, to) {
  if (to === from || to === from + 1) return stack;
  const rest = spliced(stack, from, 1);
  return tidy(spliced(rest, to > from ? to - 1 : to, 0, stack[from]));
}
// Take the shelf at `at` out and leave its slot open; taking out a gap closes it.
export function stackOpen(stack, at) {
  if (!stack[at]) return stack;
  return tidy(stack[at].id === "gap" ? spliced(stack, at, 1) : spliced(stack, at, 1, { id: "gap", units: entryUnits(stack[at]) }));
}
// Move the entry at `from` so it starts at rack height `z`, leaving an open gap where it was. Unchanged
// when it would overlap another shelf.
export function stackDrop(stack, from, z) {
  const placed = [];
  let at = 0;
  stack.forEach((entry, k) => { if (k !== from && entry.id !== "gap") placed.push({ entry, z: at }); at += entryUnits(entry); });
  const moved = stack[from], top = z + entryUnits(moved);
  if (!moved || moved.id === "gap" || z < 0 || placed.some(p => p.z < top - 1e-9 && z < p.z + entryUnits(p.entry) - 1e-9)) return stack;
  placed.push({ entry: moved, z });
  placed.sort((p, q) => p.z - q.z);
  const out = [];
  at = 0;
  for (const p of placed) { if (p.z - at > 1e-9) out.push({ id: "gap", units: p.z - at }); out.push(p.entry); at = p.z + entryUnits(p.entry); }
  return tidy(out);
}
// Heaviest first again; blanks keep their slots.
export function stackSorted(stack) {
  const devices = stack.filter(entry => weight(entry) !== null).sort((p, q) => weight(p) - weight(q));
  let k = 0;
  return stack.map(entry => weight(entry) === null ? entry : devices[k++]);
}

// A device tray's fit around the device: 0.2 mm in total, 0.1 mm per side (confirmed by the user on
// printed trays, 2026-12-07). Plans take it per side; the UI shows the total.
export const TRAY_FIT = 0.1;
// The stack a new rack starts with: supply, switch, four Pis and a 1U blank on top, so the default
// fills its 4U with no empty slot. A 1U cover has a U line inside for magnets; a half-U one does not.
export const DEFAULT_STACK = stackAdd(rackStack({ rpi4b: 4, flexMini: 1, lrs75: 1 }), { id: "blank", units: 1 });
// Racks to start from in the Rack builder's library, bottom up: each fits the 4U columns.
export const RACK_PRESETS = [
  { id: "homelab", name: "Homelab starter", note: "Supply, switch, 4 Raspberry Pis and a blank", stack: DEFAULT_STACK },
  { id: "cluster", name: "Pi cluster", note: "Supply, switch and 6 Raspberry Pis", stack: [{ id: "lrs75", devices: 1 }, { id: "flexMini", devices: 1 }, { id: "rpi4b", devices: 2 }, { id: "rpi4b", devices: 2 }, { id: "rpi4b", devices: 2 }] },
  { id: "desk", name: "Mac Mini desk rack", note: "Supply, switch and a Mac Mini M4", stack: [{ id: "lrs75", devices: 1 }, { id: "flexMini", devices: 1 }, { id: "macMiniM4", devices: 1 }] },
];

// Rack builder settings from outside (a document, the /rack page): the validated settings, or null
// when a shelf is one this planner does not know. Unknown or bad options fall back to defaults.
export function readRackRecipe(input) {
  if (!input || !Array.isArray(input.stack)) return null;
  const known = entry => entry?.id === "blank" ? BLANK_UNITS.includes(entry.units) : entry?.id === "gap" ? isGapUnits(entry.units)
    : DEVICES[entry?.id] && devicesOk(entry);
  if (!input.stack.every(known)) return null;
  const pick = (value, ok, fallback) => ok(value) ? value : fallback;
  return {
    stack: input.stack.map(entry => entry.id === "gap" ? { id: "gap", units: entry.units } : entry.id === "blank" ? { id: "blank", units: entry.units, ...(readMount(entry.mount) ? { mount: readMount(entry.mount) } : {}) }
      : { id: entry.id, devices: entry.devices, ...(entry.id === "rpi4b" && ["centre", "plain"].includes(piLayout(entry)) ? { layout: piLayout(entry) } : {}) }),
    fan: pick(input.fan, v => typeof v === "boolean", true),
    fanSize: pick(input.fanSize, v => Number.isInteger(v) && Object.hasOwn(FANS, v), 120),
    grip: pick(input.grip, v => typeof v === "boolean", true),
    // Only the 4U corner column prints on a 25 x 25 cm bed; the 6U needs a joint between two pieces first.
    columns: "4U",
    vents: pick(input.vents, v => Object.hasOwn(VENT_STYLES, v), VENT.style),
    magnet: pick(input.magnet, v => Object.hasOwn(MAGNETS, v), "d4"),
    walls: readWalls(input.walls),
    back: readBack(input.back, input.cables),
    clearance: pick(input.clearance, v => Number.isFinite(v) && v >= 0 && v <= 3, TRAY_FIT),
    material: pick(input.material, v => Object.hasOwn(MATERIALS, v), "petg"),
    screws: pick(input.screws, v => Object.hasOwn(SCREW_FINISH, v), "silver"),
    colors: Object.fromEntries(Object.entries(RACK_COLORS).map(([key, fallback]) => [key, pick(input.colors?.[key], v => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v), fallback)])),
  };
}
const readPanel = panel => PANEL_UNITS.includes(panel?.units) && readMount(panel.mount) ? { units: panel.units, mount: readMount(panel.mount) } : null;
// A wall list that does not read whole is left out: planRack then gives that wall one panel per open span.
function readWalls(input) {
  const walls = {};
  for (const side of WALL_SIDES) {
    const list = Array.isArray(input?.[side]) ? input[side].map(readPanel) : null;
    if (list?.length && list.every(Boolean)) walls[side] = list;
  }
  return walls;
}
// `cables` is the older recipes' passthrough count.
function readBack(input, cables) {
  const ok = (value, test, fallback) => test(value) ? value : fallback;
  return {
    kind: ok(input?.kind, v => Object.hasOwn(BACK_PORTS, v), DEFAULT_BACK.kind),
    cables: ok(input?.cables ?? cables, v => Number.isInteger(v) && v >= 1 && v <= CABLE.max, DEFAULT_BACK.cables),
    iec: ok(input?.iec, v => Object.hasOwn(IEC, v), DEFAULT_BACK.iec),
    lan: ok(input?.lan, v => Number.isInteger(v) && v >= 0 && v <= LAN_MAX, DEFAULT_BACK.lan),
  };
}
// Lays a wall's panels bottom up into its open spans; null when they do not fill them exactly.
export function tileWall(spans, list) {
  const runs = [];
  let k = 0;
  for (const [from, to] of spans) for (let z = from; z < to - 1e-9;) {
    const panel = list?.[k++];
    if (!panel || z + panel.units > to + 1e-9) return null;
    runs.push({ z, units: panel.units, mount: panel.mount });
    z += panel.units;
  }
  return k === (list?.length ?? 0) ? runs : null;
}
// One step of the wall editor on a wall's panels as planRack laid them (`{ z, units, mount }`, bottom
// up): `grow` takes half a U from the panel above (the one below for the top panel of a span), and a
// neighbour that reaches nothing goes; `shrink` gives half a U to the panel above, or starts a new
// half-U panel there when it is the top of its span; `mount` sets the panel's mount. Neighbours are
// only panels that touch it, so the port panel's slot is never crossed. Returns the wall's new
// `{ units, mount }` list for the recipe.
export function editWall(runs, i, step, mount) {
  const list = runs.map(run => ({ ...run })), touches = (a, b) => a && b && Math.abs(a.z + a.units - b.z) < 1e-9;
  const above = touches(list[i], list[i + 1]) ? i + 1 : null, below = touches(list[i - 1], list[i]) ? i - 1 : null;
  if (step === "mount") list[i].mount = mount;
  else if (step === "grow") {
    const k = above ?? below;
    if (k === null) return null;
    list[i].units += 0.5; list[k].units -= 0.5;
    if (k === above) list[k].z += 0.5; else list[i].z -= 0.5;
    if (list[k].units < 1e-9) list.splice(k, 1);
  } else if (step === "shrink") {
    if (list[i].units <= 0.5) return null;
    list[i].units -= 0.5;
    if (above !== null) { list[above].units += 0.5; list[above].z -= 0.5; }
    else list.splice(i + 1, 0, { z: list[i].z + list[i].units, units: 0.5, mount: list[i].mount });
  }
  return list.map(({ units, mount: m }) => ({ units, mount: m }));
}
// A printed panel's mount set from outside the Rack builder (the parts manager): a blank's on its stack
// entry, a wall panel's in its wall's list. `run` is a plan shell; null when it has no mount of its
// own to set (the port panel, a half-U panel).
export function setPanelMount(settings, plan, run, mount) {
  if (!Object.hasOwn(MOUNTS, mount) || run.io || run.units <= 0.5) return null;
  if (run.blank) {
    if (run.at === undefined) return null;
    return { ...settings, stack: settings.stack.map((entry, i) => i === run.at ? { ...entry, mount } : entry) };
  }
  if (!WALL_SIDES.includes(run.side)) return null;
  const runs = plan.placements.filter(e => e.side === run.side && e.shell && !e.io).sort((a, b) => a.z - b.z);
  const i = runs.findIndex(e => Math.abs(e.z - run.z) < 1e-9);
  const list = i < 0 ? null : editWall(runs, i, "mount", mount);
  return list && { ...settings, walls: { ...settings.walls, [run.side]: list } };
}
// Filament picks for the body, the slide-on corner strips and the lid's second-colour pattern.
// Strips default to the body grey, so they only stand out when someone picks a colour for them.
export const RACK_COLORS = { body: "#8e959d", strip: "#8e959d", pattern: "#ff6a13" };

// `stack` is the user's own order, bottom up: `{ id, devices }` shelves and `{ id: "blank", units }` cover
// panels. It sets the counts too. Without it the counts stack heaviest first (rackStack).
// Every level keeps `at`, its index in the stack, so a UI can move or remove it.
export function planRack({ counts = {}, stack = null, fan = true, fanSize = 120, grip = true, columns = "auto", printArea = false, walls = {}, back = DEFAULT_BACK, screws: finish = "silver", magnet: size = "d4" } = {}) {
  const errors = [], warnings = [];
  const entries = stack ?? [];
  const valid = entries.map((entry, i) => {
    const device = DEVICES[entry?.id];
    if (entry?.id === "gap" ? isGapUnits(entry.units) : entry?.id === "blank" ? BLANK_UNITS.includes(entry.units) : device && devicesOk(entry)) return true;
    errors.push(entry?.id === "blank" ? `Blank panel at shelf ${i + 1}: choose ${BLANK_UNITS.join(" or ")}U.` : `Shelf ${i + 1}: unknown device or count.`);
    return false;
  });
  const totals = stack ? Object.fromEntries(DEVICE_IDS.map(id => [id, entries.reduce((sum, entry, i) => sum + (valid[i] && entry.id === id ? entry.devices : 0), 0)])) : counts;
  const count = id => {
    const value = totals[id] ?? 0;
    if (!Number.isInteger(value) || value < 0 || value > DEVICES[id].limit) { errors.push(`${DEVICES[id].name}: enter 0 to ${DEVICES[id].limit}.`); return 0; }
    return value;
  };
  const n = Object.fromEntries(DEVICE_IDS.map(id => [id, count(id)]));
  const levels = (stack ? entries.map((entry, at) => ({ entry, at })).filter((_, i) => valid[i]) : rackStack(n).map((entry, at) => ({ entry, at }))).map(({ entry, at }) => {
    if (entry.id === "gap") return { id: "gap", at, gap: true, units: entry.units, devices: 0, part: null, generated: null, label: `Open ${entry.units}U` };
    if (entry.id === "blank") return { id: "blank", at, blank: true, units: entry.units, mount: entry.mount ?? DEFAULT_MOUNT, devices: 0, part: null, generated: null, label: `Blank panel ${entry.units}U` };
    const device = DEVICES[entry.id];
    const layout = entry.id === "rpi4b" ? piLayout(entry) : null;
    return { id: entry.id, at, units: device.units, devices: entry.devices, part: PI_LAYOUTS[layout]?.file ?? device.tray ?? null, generated: device.generated ?? null,
      ...(layout ? { layout } : {}), label: layout === "plain" ? "Plain Pi tray" : entry.devices > 1 ? `${entry.devices} × ${device.name}` : device.name };
  });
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
    peak: sum(railIds, "peak") + (fan ? fanSpec(fanSize).peak : 0),
    max: sum(railIds, "max") + (fan ? fanSpec(fanSize).max : 0),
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
  // The supply is the heaviest part and carries the mains lead: on top of lighter shelves it makes the
  // rack top-heavy and runs mains past the boards to the passthrough under it.
  const supplyLevel = levels.find(level => level.id === "lrs75"), under = supplyLevel && levels.filter(level => !level.blank && !level.gap && level.z < supplyLevel.z);
  const orderWarning = under?.length ? `The LRS-75-5 supply sits above ${under.length} lighter ${under.length > 1 ? "shelves" : "shelf"}. Put it on the bottom shelf: it is the heaviest part, and its mains lead then stays away from the boards.` : null;
  if (orderWarning) warnings.push(orderWarning);
  if (power.supply) warnings.push("Set the LRS-75-5 V.ADJ trimmer to 5.1–5.2 V under load and use at least 18 AWG for the 5 V trunk.");

  // Front: trays, and a printed cover panel for every blank. Back: the port panel at the supply level.
  const placements = [], generated = new Map();
  const place = (file, side, z, units) => placements.push({ file, side, z, units });
  for (const level of levels) {
    if (level.gap) continue;
    if (level.blank) { place(null, "front", level.z, level.units); Object.assign(placements.at(-1), { shell: "solid", blank: true, at: level.at, mount: level.mount }); }
    else if (level.part) { place(level.part, "front", level.z, level.units); if (level.layout === "plain") placements.at(-1).blanks = "all"; }
    else { generated.set(level.id, (generated.get(level.id) || 0) + 1); place(null, "front", level.z, level.units); placements.at(-1).generated = level.id; }
  }
  back = readBack(back);
  const ports = back.kind === "cables" ? back.cables : 0;
  const sockets = back.kind === "io" && (back.iec !== "none" || back.lan > 0) ? { iec: back.iec, lan: back.lan } : null;
  // One port panel carries every mains and DC lead; put it at the lowest level that needs one.
  const cableLevel = levels.find(level => level.id === "lrs75" || DEVICES[level.id]?.external);
  const resolvedWalls = {};
  if (column) {
    if (cableLevel && ports) { place(null, "back", cableLevel.z, 1); Object.assign(placements.at(-1), { cables: ports, mount: "both", wall: { z: 0, units: height } }); }
    if (cableLevel && sockets) { place(null, "back", cableLevel.z, 1); Object.assign(placements.at(-1), { shell: "solid", io: sockets, mount: "both", wall: { z: 0, units: height } }); }
    const external = levels.filter(level => DEVICES[level.id]?.external).map(level => DEVICES[level.id].name);
    if (cableLevel && !ports && external.length) warnings.push(`No cable passthrough on the back: ${external.join(", ")} need${external.length > 1 ? "" : "s"} its own lead out of the rack.`);
    // Front slots no shelf takes stay open: a cover is the user's pick, a blank in the stack.
    // Each wall's panels fill the spans the port panel leaves; a list that no longer fits (the
    // stack moved the supply) falls back to one panel per span, keeping the first panel's mount.
    for (const side of WALL_SIDES) {
      const taken = placements.filter(entry => entry.side === side).sort((a, b) => a.z - b.z), spans = [];
      let z = 0;
      for (const span of [...taken, { z: height, units: 0 }]) {
        if (span.z - z > 1e-9) spans.push([z, span.z]);
        z = Math.max(z, span.z + span.units);
      }
      const list = walls?.[side];
      const runs = tileWall(spans, list) ?? spans.map(([from, to]) => ({ z: from, units: to - from, mount: list?.[0]?.mount ?? DEFAULT_MOUNT }));
      resolvedWalls[side] = runs.map(({ units, mount }) => ({ units, mount }));
      for (const run of runs) {
        place(null, side, run.z, run.units);
        // The back panel that starts on top of the passthrough carries the cable openings' upper halves.
        const above = side === "back" && ports && cableLevel && Math.abs(run.z - cableLevel.z - 1) < 1e-9;
        Object.assign(placements.at(-1), { shell: "solid", mount: run.mount, wall: { z: 0, units: height }, ...(above ? { ports } : {}) });
      }
    }
  }
  // Microlab 2 README: 4 M3 pairs per screwed U on each side and 8 per cap. A printed panel takes 4
  // at its corners when it hangs on screws, none on magnets.
  // A half-U panel has no U line inside it for a magnet, so it always hangs on its one screw row.
  for (const entry of placements) if (entry.shell && entry.units <= 0.5) entry.mount = "both";
  let screws = column ? CAP_FLANGE_SCREWS : 0;
  if (column) for (const entry of placements) {
    if (entry.shell || entry.cables) screws += entry.mount !== "magnets" ? (entry.units > 0.5 ? 4 : 2) : 0;
    else if (entry.side === "front") screws += 4 * entry.units;
  }
  // One part per stock file, and one more for the plain Pi tray: the same file with every window closed.
  const bom = new Map(), add = key => bom.set(key, (bom.get(key) || 0) + 1);
  for (const entry of placements) if (entry.file) add(`${entry.file}|${entry.blanks ?? ""}`);
  // Every stock wall part is printed with the chamfered corners, so none is printed as downloaded.
  const chamfered = [...bom].map(([key, qty]) => {
    const [file, blanks] = key.split("|"), units = placements.find(entry => entry.file === file).units;
    return blanks ? { id: "pi-tray-plain", file, blanks, qty, chamfer: true, units, name: "Plain Pi tray 0.5U", note: `${file} with its USB and RJ45 windows closed, chamfered corners, print ${printSide(file)}` }
      : { id: `chamfer-${file}`, file, qty, chamfer: true, units, name: file.replace(/-/g, " "), note: `${file}, chamfered corners, print ${printSide(file)}`,
        // v2: the Pi trays dropped the USB skin, which met the jacks; the dual one gained root gussets.
        // v3: the dual one prints face down, with a USB frame and teardrop screw holes.
        ...(file.startsWith("Tray-0.5U-RPi4") ? { version: PI_TRAY_VERSION } : {}) };
  });
  const parts = [];
  const trays = [...generated].map(([id, qty]) => ({ id, qty, name: `${DEVICES[id].name} tray` }));
  const covers = [...generated].filter(([id]) => coverSize(id)).map(([id, qty]) => ({ id: `cover-${id}`, device: id, qty, name: `${DEVICES[id].name} notch cover` }));
  const title = side => side[0].toUpperCase() + side.slice(1);
  const socketName = io => [io.iec !== "none" ? IEC[io.iec] : "", io.lan ? `${io.lan} × LAN` : ""].filter(Boolean).join(", ");
  const shells = placements.filter(entry => entry.shell).map(entry => ({
    id: `shell-${entry.side}-${entry.z}`, side: entry.side, z: entry.z, units: entry.units, mount: entry.mount, ...(entry.at !== undefined ? { at: entry.at } : {}),
    ...(entry.wall ? { wall: entry.wall } : {}), ...(entry.ports ? { ports: entry.ports } : {}), ...(entry.io ? { io: entry.io } : {}), ...(entry.blank ? { blank: true } : {}),
    ...(GRIP.sides.includes(entry.side) && !grip ? { grip: false } : {}),
    name: `${entry.io ? `Back sockets, ${socketName(entry.io)}` : entry.blank ? `Front cover ${entry.units}U` : `${title(entry.side)} panel ${entry.units}U`}${entry.mount === "both" ? "" : `, ${MOUNTS[entry.mount].toLowerCase()}`}`,
  }));
  // A printed panel is printed flat, so its whole face has to land on the bed.
  for (const run of shells) {
    try { checkPrintFit(printArea, SHELL.width, shellFootprint(run), FRAME.panel, run.name); }
    catch (error) { errors.push(error.message); }
  }
  // Every wall screw is countersunk flush into its 4 mm boss (SCREW_SINK), and every screw lands in
  // an M3 nut in the column's trap rather than biting into plastic, so a panel can come off without
  // stripping. The caps' 16 flange screws too: their 4 mm outer wall carries the same sink (CAP_SINK).
  const cablePanel = placements.find(entry => entry.cables);
  const passthrough = cablePanel ? { id: `passthrough-${cablePanel.z}`, z: cablePanel.z, ports: cablePanel.cables, mount: cablePanel.mount, wall: cablePanel.wall,
    name: `Cable passthrough, ${cablePanel.cables} × ${CABLE.width} mm hex` } : null;
  const socketPanel = placements.find(entry => entry.io);
  // Lengths come from JOINTS: a panel screw needs 9.1 mm to clear its nut, a lid or floor screw
  // only has 9 mm before it bottoms on the column. One length cannot do both.
  // One magnet in the shell and one in the column at every pocket the shell carries.
  // Only the plate pockets that face a column pocket get a magnet.
  const step = column ? columnMagnetStep(column.file) : MAGNET.step;
  const magnets = 2 * [...shells, ...(cablePanel ? [{ z: cablePanel.z, units: 1 }] : [])].reduce((sum, run) => sum + 2 * magnetLevels(run.z, run.units, step).length, 0);
  const shown = (SCREW_FINISH[finish] ?? SCREW_FINISH.silver).spec;
  const hardware = [
    ...(screws > CAP_FLANGE_SCREWS ? [{ id: "screw-panel", item: `M3 × ${JOINTS.panel.length} countersunk screw (ISO 10642 / DIN 7991, ${shown}), walls, panels and trays, flush`, qty: screws - CAP_FLANGE_SCREWS }] : []),
    ...(screws ? [{ id: "screw-flange", item: `M3 × ${JOINTS.panel.length} countersunk screw (ISO 10642 / DIN 7991, ${shown}), cap flanges into the columns, flush`, qty: Math.min(screws, CAP_FLANGE_SCREWS) }] : []),
    ...(screws ? [{ id: "nut", item: `M3 hex nut (ISO 4032 / DIN 934)`, qty: screws }] : []),
    ...(generated.has("lrs75") ? [{ id: "screw-psu",
      item: `M3 × ${LRS75_MOUNT.screw} socket head screw (ISO 4762), through the ${LRS75_MOUNT.seat} mm seat, nominal ${(LRS75_MOUNT.screw - LRS75_MOUNT.seat).toFixed(1)} mm into the case (maximum ${LRS75_MOUNT.maxPenetration} mm)`,
      qty: 2 * generated.get("lrs75") }] : []),
    // The lid's corner holes are countersunk (LID_SINK), so its head sits flush like the walls'.
    ...(column ? [{ id: "screw-lid", item: `M3 × ${JOINTS.cap.length} countersunk screw (ISO 10642 / DIN 7991, ${shown}), lid into the caps, flush`, qty: 4 },
      { id: "screw-cap", item: `M3 × ${JOINTS.cap.length} socket head screw (ISO 4762), floor into the caps`, qty: 4 }] : []),
    ...(column ? [{ id: "feet", item: FEET.name, qty: 4 },
      { id: "screw-feet", item: `M4 × ${FEET.screw} socket head screw (ISO 4762), rubber feet`, qty: 4 },
      { id: "nut-feet", item: "M4 hex nut (ISO 4032 / DIN 934), rubber feet", qty: 4 }] : []),
    ...(magnets ? [{ id: "magnet", item: `Ø${magnetSpec(size).d} × ${magnetSpec(size).t} mm disc magnet, printed panels to columns (the only hold on a magnet panel); glue every column magnet with the same pole out and every shell magnet with the other`, qty: magnets }] : []),
    ...(socketPanel?.io.iec === "switched" ? [{ id: "iec", item: "IEC C14 inlet with fuse holder and switch, snap-in, 47 × 27.5 mm cutout in a 1.6 mm panel, back sockets", qty: 1 }] : []),
    ...(socketPanel?.io.iec === "plain" ? [{ id: "iec", item: "IEC C14 inlet, snap-in, 27.5 × 19.5 mm cutout in a 1.6 mm panel, back sockets", qty: 1 }] : []),
    ...(socketPanel?.io.lan ? [{ id: "keystone", item: "RJ45 keystone coupler (Cat 6, snap-in, 14.8 × 16.3 mm cutout), back sockets", qty: socketPanel.io.lan }] : []),
    ...(fan && column ? [{ id: "fan", item: fanSpec(fanSize).name, qty: 1 },
      // The lid's 90° countersink (8.1 mm) takes a DIN 7991 head; 2 mm lid + 27 mm fan at its pads + 3.2 mm nut.
      { id: "screw-fan", item: `M4 × ${JOINTS.fan.length} countersunk screw (DIN 7991, ${shown}), fan through the lid`, qty: 4 },
      { id: "nut-fan", item: "M4 hex nut (ISO 4032 / DIN 934), fan screws", qty: 4 }] : []),
  ];
  // Every part on a vertical edge is printed with the bevelled corner, so none comes from the stock list.
  const corners = [];
  if (column) {
    corners.push({ ...CORNER_COLUMN_PART, file: column.file, name: `Corner column ${column.units}U`, note: `${column.file}, dovetail groove for the corner strip and cap sleeves, print ${CORNER_COLUMN_PART.printPose}` });
    if (column.units === 4 && screws) corners.push({ id: "m3-snap-frame", frame: true, qty: screws,
      name: "M3 snap frame", note: "floorless nut frame for the 4U panel and cap openings, print flat" });
    corners.push({ id: "corner-strip", qty: 4, strip: true, units: column.units, name: `Corner strip ${column.units}U`,
      note: `the bevelled corner, slides down the column's groove before the top cap goes on, print bevel face down${column.units * MICROLAB.unit > 200 ? ", corner to corner on the plate" : ""}` });
    corners.push(...CAPS.map(cap => ({ ...cap,
      note: `${cap.feet ? "M4 nut seats for the feet and " : ""}M3 flange screw holes, print as modelled, ${cap.printPose}` })));
    const lid = { fan, fanSize }, file = lidFile(lid), cut = lidFan(lid);
    corners.push({ id: "corner-lid", file, qty: 1, accent: true, ...(cut ? { fan: cut } : {}),
      name: "Lid", note: `${cut ? `Top-Panel-Slots with a ${cut} mm fan grille and screw holes` : file}, accent inlay in its first 3 layers (assemble both bodies, inlay on the accent filament), print top face down` });
    corners.push({ id: "corner-floor", file: "Top-Panel-Slots", qty: 1, feet: true, name: "Floor", note: "Top-Panel-Slots, bevelled, hex grille across the field, M4 holes for the feet, print top face down" });
  }
  corners.push(...chamfered);
  // The cable notches' lining, in the lid ring's colour.
  // Two per opening under a back shell: the cable panel's lower half and the shell's upper half meet
  // in one hex. Under a stock panel (classic walls) only the cable panel has a notch.
  const halves = shells.some(run => run.ports) ? 2 : 1;
  if (cablePanel) corners.push({ id: "cable-grommet", qty: halves * cablePanel.cables, grommet: true, name: "Cable grommet", note: `${halves > 1 ? "one for each half of every cable opening" : "lines each cable notch"}, squeeze to click in, print flat in the accent colour, flange down` });
  return { levels, counts: n, used, height, size: rackSize(height), orderWarning, column: column?.file ?? null, corners, fan, grip, fanSize: fanSpec(fanSize) === FAN ? 120 : fanSize, walls: resolvedWalls, back, cables: ports, power, warnings, errors, parts, trays, covers, shells, passthrough, hardware, placements };
}

// M3 socket head screw (ISO 4762 / DIN 912), countersunk screw (ISO 10642 / DIN 7991, from the
// seller's table: dk 6 mm, 90°, 2 mm key, thread b 12 mm, its length counted from the top of the
// head) and hex nut (ISO 4032 / DIN 934), nominal sizes.
export const FASTENER = { d: 3, head: 5.5, headHeight: 3, key: 2.5, csink: 6, csinkKey: 2, thread: 12, nutFlats: 5.5, nutHeight: 2.4, pitch: 0.5, lengths: [6, 8, 10, 12] };

// Every screwed joint in the rack, measured by ray casts through the stock STEP files in assembly:
// `grip` is plastic under the head before the thread has to bite. Panel joint: a 4 mm panel (its
// head recess faces the column, so the head sits on the flat outer face), a 0.2 mm gap and the
// column's 2.5 mm wall, then a 5.5 / 6.35 mm hex trap 2.5 mm deep that opens into the hollow
// column, so a longer screw only pokes into air. The cap flange screws stack the same way.
// Cap joint: the 4 mm lid or floor, then a 2.9 mm tapping hole 5 mm into the cap, with solid
// column behind it. Microlab's README asks for M3 x 10 (or 12) for the nut joints.
export const JOINTS = {
  panel: { name: "Panel, tray or cap flange into a column nut", grip: 6.7, nut: true, length: 10, countersunk: true, b: FASTENER.thread,
    layers: [["Panel", 4, FASTENER.d + 0.2], ["Gap", 0.2], ["Column wall", 2.5, FASTENER.d + 0.2]] },
  cap: { name: "Lid or floor into a cap", grip: 4, thread: 5, length: 8,
    layers: [["Lid or floor", 4, FASTENER.d + 0.2], ["Cap", 5, 2.9], ["Column, solid", 3]] },
  // M4 joints, nut and pitch per ISO 4032 / ISO 261. Feet (FEET): up to 5 mm of rubber over the foot's
  // steel disk, the 4 mm floor and the cap's M4 seat, worst case, then the nut; the tip
  // ends in the cap's open space. Fan: the countersunk head flush in the 2 mm lid, then the fan's
  // 27 mm at its pads, then the nut; the tip hangs inside the rack. DIN 7991 M4 (seller's table):
  // dk 8 mm into the lid's 8.1 mm countersink, 2.5 mm key, thread only b 14 mm, so the nut must sit
  // within the last 14 mm.
  feet: { name: "Rubber foot through the floor and cap", size: "M4", grip: 5 + FRAME.panel + FOOT_NUT.seat, nut: true, nutHeight: 3.2, pitch: 0.7, length: 20 },
  fan: { name: "Fan through the lid", size: "M4", grip: 29, nut: true, nutHeight: 3.2, pitch: 0.7, length: 35, countersunk: true, b: 14 },
};

// Does a screw of `length` hold in `joint`? A nut joint wants the whole nut plus one thread past it.
// A tapped joint wants at least one diameter of thread and must not bottom out.
export function screwFit(joint, length) {
  const reach = length - joint.grip, plain = length - (joint.b ?? length);
  // A partly threaded screw: the nut cannot pull tight on the plain shank above the thread.
  if (plain > joint.grip) return { ok: false, reach, note: `thread starts ${(plain - joint.grip).toFixed(1)} mm below the nut, it cannot tighten` };
  if (joint.nut) {
    const nut = joint.nutHeight ?? FASTENER.nutHeight, need = nut + (joint.pitch ?? FASTENER.pitch);
    if (reach <= 0) return { ok: false, reach, note: `ends ${(-reach).toFixed(1)} mm short of the nut` };
    if (reach < nut) return { ok: false, reach, note: `grips ${reach.toFixed(1)} of ${nut} mm of the nut` };
    if (reach < need) return { ok: false, reach, note: `flush with the nut, no thread past it` };
    return { ok: true, reach, note: `${(reach - nut).toFixed(1)} mm past the nut` };
  }
  if (reach > joint.thread) return { ok: false, reach, note: `${(reach - joint.thread).toFixed(1)} mm too long, bottoms on the column` };
  if (reach < FASTENER.d) return { ok: false, reach, note: `only ${reach.toFixed(1)} mm of thread in plastic` };
  return { ok: true, reach, note: `${reach.toFixed(1)} mm of thread in the cap` };
}

// A section through one joint with the screw in it, to scale, head up: the parts it clamps as slabs,
// the nut, and the screw with its hex key socket. Separate bodies, so each can be measured. A
// countersunk joint sinks the head flush into the top layer, so the length runs from the top face.
export function fastenerPlan(jointId, length) {
  const joint = JOINTS[jointId];
  if (!joint) throw new Error(`Unknown joint ${jointId}.`);
  if (joint.size) throw new Error(`The section draws M3 joints only, not ${joint.size}.`);
  if (!(length >= 2 && length <= 40)) throw new Error("Screw length must be 2 to 40 mm.");
  const f = FASTENER, slab = 16, primitives = [], operations = [];
  let z = 0;
  for (const [name, thick, hole] of joint.layers) {
    z -= thick;
    if (name === "Gap") continue;
    const id = name.toLowerCase().replace(/[^a-z]+/g, "-");
    // Half a slab: the cut face runs through the screw axis, so the screw and nut show inside.
    primitives.push({ id, kind: "box", parameters: { w: slab, d: slab / 2, h: thick }, position: [0, slab / 4, z] });
    if (hole && joint.countersunk && z === -thick) {
      const sink = SCREW_SINK.countersinkDiameter, depth = (sink - hole) / 2;
      primitives.push({ id: `${id}-sink`, kind: "cone", parameters: { w: sink, d: sink, h: depth, top: hole / sink }, rotation: [180, 0, 0], position: [0, 0, 0] });
      operations.push({ id: `cut-${id}-sink`, type: "combine", target: id, tool: `${id}-sink`, operation: "cut" });
    }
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
  if (joint.countersunk) {
    const k = (f.csink - f.d) / 2;
    primitives.push({ id: "screw", kind: "cone", parameters: { w: f.csink, d: f.csink, h: k, top: f.d / f.csink }, rotation: [180, 0, 0], position: [0, 0, 0] });
    primitives.push({ id: "screw-socket", kind: "prism", parameters: { w: f.csinkKey * 2 / Math.sqrt(3), d: f.csinkKey, h: k + 1, sides: 6 }, position: [0, 0, -k + 0.3] });
  } else {
    primitives.push({ id: "screw", kind: "cylinder", parameters: { w: f.head, d: f.head, h: f.headHeight }, position: [0, 0, 0] });
    primitives.push({ id: "screw-socket", kind: "prism", parameters: { w: keyCorners, d: f.key, h: f.headHeight / 2 + 1, sides: 6 }, position: [0, 0, f.headHeight / 2] });
  }
  primitives.push({ id: "screw-shank", kind: "cylinder", parameters: { w: f.d, d: f.d, h: length + 0.01 }, position: [0, 0, -length] });
  operations.push({ id: "join-screw-shank", type: "combine", target: "screw", tool: "screw-shank", operation: "join" });
  operations.push({ id: "cut-screw-socket", type: "combine", target: "screw", tool: "screw-socket", operation: "cut" });
  return { name: `M3 × ${length} · ${joint.name}`.slice(0, 80), mode: "advanced", source: source("fastenerPlan"), primitives, operations };
}

// Shopping cost: the plan's hardware plus filament. `prices` maps a row id to a unit price, and
// filament is priced per kg. Rows with no price yet count as 0 and say so with `price: null`.
export function costRows(plan, grams, prices = {}) {
  const rows = plan.hardware.map(entry => ({ id: entry.id, item: entry.item, ...splitItem(entry.item), qty: entry.qty, unit: "pc" }));
  if (grams > 0) rows.unshift({ id: "filament", item: "Filament", name: "Filament", spec: "", use: "every printed part", qty: Math.round(grams) / 1000, unit: "kg" });
  for (const row of rows) {
    const price = Number(prices[row.id]);
    row.price = prices[row.id] !== undefined && prices[row.id] !== "" && price >= 0 ? price : null;
    row.total = (row.price ?? 0) * row.qty;
  }
  return { rows, total: rows.reduce((sum, row) => sum + row.total, 0) };
}

// The parts and shopping lists as table rows: the notes are one sentence each, so they are split at
// their first ", print " (the print pose) and a hardware item at its spec in parentheses and its use.
const poseSplit = note => { const m = /(?:^|, )print (.*)$/.exec(note); return m ? [note.slice(0, m.index), m[1]] : [note, ""]; };
export function partRows(plan) {
  return [
    ...plan.parts.map(part => ({ id: part.file, qty: part.qty, name: part.file.replace(/\.step$/, ""), file: part.file, detail: "", pose: printSide(part.file) ?? "" })),
    ...plan.corners.map(part => { const [detail, pose] = poseSplit(part.note); return { id: part.id, qty: part.qty, name: part.name, detail, pose }; }),
    ...plan.trays.map(tray => ({
      id: tray.id, qty: tray.qty, name: tray.name, detail: "",
      ...(tray.id === "lrs75" ? { pose: "front face down", version: LRS75_TRAY_VERSION } : { pose: "floor down" }),
    })),
    ...plan.covers.map(cover => ({ id: cover.id, qty: cover.qty, name: cover.name, detail: "", pose: "back face down" })),
    ...plan.shells.map(run => ({ id: run.id, qty: 1, name: run.name, detail: "", pose: "skin side down" })),
    ...(plan.passthrough ? [{ id: plan.passthrough.id, qty: 1, name: plan.passthrough.name, detail: "", pose: "outer flat face down" }] : []),
  ].map(row => ({ ...row, name: rackPrintName(row.name, row.version) }));
}
function splitItem(item) {
  const [, name, spec = "", use = ""] = /^([^(,]+?)(?:\s*\(([^)]*)\))?(?:,\s*([\s\S]*))?$/.exec(item);
  return { name, spec, use };
}
// Rows of the same item (one screw for two uses) sit together; the first carries `buy`, the total
// to order, and the others `buy: null`.
export function hardwareRows(plan) {
  const rows = plan.hardware.map(entry => ({ id: entry.id, qty: entry.qty, ...splitItem(entry.item) }));
  const key = row => `${row.name}|${row.spec ?? ""}`, groups = new Map();
  for (const row of rows) groups.set(key(row), [...(groups.get(key(row)) ?? []), row]);
  return [...groups.values()].flatMap(group => group.map((row, i) => ({ ...row, buy: i ? null : group.reduce((sum, r) => sum + r.qty, 0) })));
}

// The shopping list as plain text to paste into an order or a note: one line per item to buy.
export function shoppingText(plan) {
  return hardwareRows(plan).filter(row => row.buy !== null).map(row => `${row.buy} × ${row.name}${row.spec ? ` (${row.spec})` : ""}`).join("\n");
}

// A native plan that imports the starter tray and adds corner stops. The front lip stays
// low so ports on the front edge remain reachable.
// The face plate IS a stock Microlab panel with the device window cut out of it, so it carries the
// same screw bosses, width and thickness as every other panel on the rack. Nothing is measured.
export function trayFacePanels(id) { return shellPanels({ z: 0, units: DEVICES[id].units }); }

// Thin walls are sized to a whole number of extrusion lines, so the slicer lays perimeters that
// meet instead of leaving a sliver it cannot fill. The widths are the ones the JumpStart Bambu
// export sets for the 0.4 mm nozzle (outer wall 0.42, inner walls 0.45). `lines(n)` is a solid
// wall n lines wide with an outer wall on both faces. The slicer preview stays the authority.
export const LINE = { outer: 0.42, inner: 0.45 };
export const lines = n => Math.round((2 * LINE.outer + (n - 2) * LINE.inner) * 100) / 100;
// The tray stops are the tall free-standing walls on the rack, so each gets a 45 degree fillet on
// its outer face where it meets the floor, `GUSSET` mm each way. The inner face stays square:
// the device stands there with only the tray clearance to spare. On the bed it is a slope rising
// off the floor, so it needs no support.
export const GUSSET = lines(4);
// print-design, wall roots: the inner face takes the device's push, so it gets a gusset too, as big
// as the tray clearance allows: `gap` short of it, so the device never touches it, at most `max`.
// Under `min` (a clearance below 0.5 mm) it is left out: too small to strengthen the root.
// At the default TRAY_FIT (0.1 mm per side) the device leaves no room, so the inner faces stay square
// (print-design rule waived: no gap to put it in); the outer side, rail and back gussets still carry the roots.
export const INNER_GUSSET = { max: 1, gap: 0.1, min: 0.4 };
export const innerGusset = clearance => {
  const size = Math.round(Math.min(INNER_GUSSET.max, clearance - INNER_GUSSET.gap) * 1000) / 1000;
  return size >= INNER_GUSSET.min ? size : 0;
};
// The tray stops, 4 lines. A floor extension's rails reach this far onto the stock floor.
export const TRAY_WALL = lines(4), TRAY_SPLICE = 15;

export function trayPlan(id, assetIds, clearance = TRAY_FIT, { prefix = "", offset = [0, 0, 0], chamfer = true, gussets = true } = {}) {
  const asset = file => { const found = assetIds?.[`${file}.step`]; if (!found) throw new Error(`Missing ${file}.step.`); return found; };
  const device = DEVICES[id];
  if (!device?.generated) throw new Error("This device uses a stock Microlab tray.");
  if (!(clearance >= 0 && clearance <= 3)) throw new Error("Clearance must be 0 to 3 mm.");
  const [w, d, h] = device.size, t = STARTER_TRAY, wall = TRAY_WALL, leg = 12, lip = 2.5, sink = 0.6;
  const stop = Math.min(10, h / 2), base = t.floorTop - sink;
  const half = w / 2 + clearance, front = t.front + wall + clearance, back = front + d + clearance;
  if (half + wall > t.floorHalfWidth) throw new Error(`${device.name} is wider than the 1U starter tray floor.`);
  // The back stops' fillet stands behind them, so the floor has to reach past it too.
  const rear = back + wall + (gussets ? GUSSET + sink : 0);
  if (half + wall + (gussets ? GUSSET + sink : 0) > t.floorHalfWidth) throw new Error(`${device.name} is too wide for its stops' fillets on the starter tray floor.`);
  if (rear > t.maxBack) throw new Error(`${device.name} is deeper than the rack interior.`);
  const box = (name, cx, cy, bw, bd, bh) => ({ id: prefix + name, kind: "box", parameters: { w: bw, d: bd, h: bh + sink }, position: [cx + offset[0], cy + offset[1], base + offset[2]] });
  const primitives = [];
  // Devices deeper than the stock floor get a floor extension joined to the starter tray's back edge.
  // A 2.6 mm slab alone would hinge on that seam under the device, so the back side stops grow
  // into rails that start `TRAY_SPLICE` mm forward on the stock floor: slab and rail together are an
  // L section across the seam. The warning still asks for a rear rest for a heavy device.
  const backLeg = rear > t.back ? Math.max(leg, back + wall - (t.back - TRAY_SPLICE)) : leg;
  if (rear > t.back) {
    const extra = rear - t.back;
    primitives.push({ id: `${prefix}floor-extension`, kind: "box", parameters: { w: 2 * (half + wall + (gussets ? GUSSET + sink : 0)), d: extra + 0.2, h: t.floorTop },
      position: [offset[0], t.back + extra / 2 - 0.1 + offset[1], offset[2]] });
  }
  for (const side of [-1, 1]) {
    const name = side > 0 ? "right" : "left", x = side * (half + wall / 2);
    primitives.push(box(`front-side-${name}`, x, front + leg / 2 - wall / 2, wall, leg + wall, stop));
    primitives.push(box(`front-lip-${name}`, side * (half - leg / 2), t.front + wall / 2, leg, wall, lip));
    primitives.push(box(`back-side-${name}`, x, back - backLeg / 2 + wall / 2, wall, backLeg + wall, stop));
    primitives.push(box(`back-stop-${name}`, side * (half - leg / 2), back + wall / 2, leg, wall, stop));
  }
  // A face plate closes the slot the way a stock Microlab tray does: a plate flush with the rack
  // face, with a window the device slides through so its ports stay reachable.
  const plateH = device.units * MICROLAB.unit - 0.05;
  // The window runs out through the plate's top edge, so it has no ceiling to bridge when the tray
  // prints floor down. Above the device it stays open: notchCoverPlan clips in and closes it.
  const window = { w: faceWindowWidth(id, clearance), z: t.floorTop - 0.2 };
  window.h = plateH + 1 - window.z;
  if (!device.closed && window.w > SHELL.width - FACE.frame * 2) throw new Error(`${device.name} is too wide for a face plate.`);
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
  // print-design, wall roots: no BOSS flare on the face plate. The starter tray's own face is 4 mm solid
  // round every screw hole, so the joined panel's bosses are buried and leave no root standing.
  operations.push(...primitives.map(p => ({ id: `join-${p.id}`, type: "combine", target: tray, tool: p.id, operation: "join" })));
  if (gussets) {
    // One gable each, centred on the outer face so its inner half sits inside the wall, copied across:
    // the front side stops, the back side stops (rails on a long tray), and the back stops.
    const sides = `${prefix}side-gusset`, rails = `${prefix}rail-gusset`, backs = `${prefix}back-gusset`;
    // Sunk into the floor like the stops, so no face lies on the floor's top face.
    const fillet = (gid, x, y, length, turned, g = GUSSET) => ({ id: gid, kind: "roof", parameters: { w: 2 * (g + sink), d: length, h: g + sink },
      position: [x + offset[0], y + offset[1], base + offset[2]], ...(turned ? { rotation: [0, 0, 90] } : {}) });
    primitives.push(fillet(sides, -(half + wall), front + leg / 2 - wall / 2, leg + wall), fillet(rails, -(half + wall), back - backLeg / 2 + wall / 2, backLeg + wall),
      fillet(backs, -(half - leg / 2), back + wall, leg, true));
    const pairs = [[sides, 2 * (half + wall)], [rails, 2 * (half + wall)], [backs, 2 * (half - leg / 2)]];
    // The same gables on the inner faces, inside the clearance (INNER_GUSSET). The front lips get
    // none: the face window cuts them away above the floor.
    const gi = innerGusset(clearance);
    if (gi) {
      const inSides = `${prefix}inner-side-gusset`, inRails = `${prefix}inner-rail-gusset`, inBacks = `${prefix}inner-back-gusset`;
      primitives.push(fillet(inSides, -half, front + leg / 2 - wall / 2, leg + wall, false, gi), fillet(inRails, -half, back - backLeg / 2 + wall / 2, backLeg + wall, false, gi),
        fillet(inBacks, -(half - leg / 2), back, leg, true, gi));
      pairs.push([inSides, 2 * half], [inRails, 2 * half], [inBacks, 2 * (half - leg / 2)]);
    }
    for (const [gid, spacing] of pairs) operations.push(
      { id: `${gid}-pair`, type: "pattern", source: gid, mode: "linear", axis: "X", count: 2, spacing },
      { id: `${gid}-set`, type: "group", members: [`${gid}-pair`], operation: "union" },
      { id: `join-${gid}`, type: "combine", target: tray, tool: `${gid}-set`, operation: "join" });
  }
  // A closed face (the supply) keeps the whole plate: the device goes onto the tray before it slides in.
  if (!device.closed) operations.push({ id: `cut-${port.id}`, type: "combine", target: tray, tool: port.id, operation: "cut" });
  // The starter tray's own face holes sit 11.10 mm up, the joined panels' 11.15: the cone goes between.
  const sinks = stockSinks(`${prefix}screw-sinks`, tray, { outer: t.front, units: device.units, first: 11.125, offset });
  primitives.push(sinks.primitive);
  operations.push(...sinks.operations);
  if (!device.closed) primitives.push(port);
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
  const corners = chamfer ? wallChamfer(`${prefix}chamfer`, 0, [0, device.units * MICROLAB.unit], [offset[0], t.front + MICROLAB.footprint / 2 + offset[1], offset[2]]) : null;
  if (corners) operations.push({ id: `cut-${corners.id}`, type: "combine", target: tray, tool: corners.id, operation: "cut" });
  return { name: `Microlab tray · ${device.name}`.slice(0, 80), mode: "advanced", source: source("trayPlan"), primitives, operations, ...(corners ? { sketches: [corners.sketch], features: [corners.feature] } : {}) };
}

export const faceWindowWidth = (id, clearance) => DEVICES[id].size[0] + clearance * 2 + 0.4;

// The tray's face window is open to the top, so above a device shorter than its slot a gap shows up
// to the next shelf. A cover clips into the window over the device, flush with the face and the top.
// The joined stock panel is a 2 mm field (the window) on a 2 mm rim (measured on the rack): behind
// the field, beside the window, is a pocket out to the tray floor's edge, closed at the top by a
// 2 mm rail. At each end of the cover a beam hangs from a top bridge with a barb at its foot: a 45
// degree lead-in at the back and a square catch face at the front, so pushed in from the front the
// beams flex inward and the barbs snap behind the field, and a pull is taken square, not slid off.
// The beams sit behind a `skin` (the face) with a `gap` in front of them, so the face shows no slits;
// the middle of the face is a honeycomb vent like the lid's grille, over the device's top.
// Print it back face down: beam length and its bending both lie in the layers. print-design,
// overhangs: the skin over each beam is a ledge `beam + slot` wide, held along its inner edge and
// under the bridge, `gap` above the beam so a droop does not fuse it; there is no other face for it.
export const COVER = { gap: 0.5, side: 0.2, beam: 1.6, slot: 1.2, bridge: 2, barb: 0.8, barbHeight: 4, catch: 0.2, field: 2, rim: 2, minBeam: 6,
  skin: 1.2, skinGap: 0.6, vent: { width: 4.5, pitch: 5.6, margin: 2.4, clear: 3 } };

// Cover height over a device in its tray, or null when the device leaves no room for the beams.
export function coverSize(id) {
  const device = DEVICES[id], c = COVER;
  if (!device?.generated || device.closed) return null;
  const bottom = STARTER_TRAY.floorTop + device.size[2] + c.gap, top = device.units * MICROLAB.unit - 0.05;
  const height = top - bottom;
  // The barb has to sit in the pocket under the rim's top rail.
  if (height - c.bridge < c.minBeam || bottom + c.barbHeight > top - c.rim) return null;
  return { bottom, top, height };
}

export function notchCoverPlan(id, clearance = TRAY_FIT, { prefix = "", offset = [0, 0, 0] } = {}) {
  const size = coverSize(id);
  if (!size) throw new Error(`${DEVICES[id]?.name ?? id} leaves no gap to cover.`);
  const c = COVER, front = STARTER_TRAY.front, depth = FRAME.panel;
  const outer = faceWindowWidth(id, clearance) / 2 - c.side;
  const at = (x, y, z) => [x + offset[0], y + offset[1], z + offset[2]];
  const cover = `${prefix}cover`;
  const primitives = [{ id: cover, kind: "box", parameters: { w: 2 * outer, d: depth, h: size.height }, position: at(0, front + depth / 2, size.bottom) }];
  const operations = [];
  // One primitive each for both slots, gaps and barbs, copied across: the rack plan's primitive budget is tight.
  const slot = `${prefix}cover-slot`, gap = `${prefix}cover-gap`, barb = `${prefix}cover-barb`, catchFace = `${prefix}cover-catch`;
  const slotX = outer - c.beam - c.slot / 2, behind = front + c.skin, back = front + depth;
  // print-design, snap beams: the slot ends in a full round under the bridge, so the beam's root
  // has a c.slot / 2 radius instead of a square corner that cracks when the beam flexes.
  const slotEnd = `${prefix}cover-slot-end`, endZ = size.bottom + size.height - c.bridge - c.slot / 2;
  const slotD = back + 1 - behind, gapW = c.beam + c.slot + 1;
  primitives.push({ id: slot, kind: "box", parameters: { w: c.slot, d: slotD, h: endZ - size.bottom + 1 }, position: at(-slotX, behind + slotD / 2, size.bottom - 1) });
  primitives.push({ id: slotEnd, kind: "cylinder", parameters: { w: c.slot, d: c.slot, h: slotD }, rotation: [-90, 0, 0], position: at(-slotX, behind, endZ) });
  // The gap between the skin and the beam, from the slot out past the cover's end.
  primitives.push({ id: gap, kind: "box", parameters: { w: gapW, d: c.skinGap, h: endZ - size.bottom + 1 }, position: at(-outer - 1 + gapW / 2, behind + c.skinGap / 2, size.bottom - 1) });
  // The barb: a square turned 45 degrees about the beam's outer face, c.barb out, with its front half
  // cut away, so its catch face stands square c.catch behind the field and its lead-in runs back at 45.
  const s = c.barb * Math.SQRT2, catchY = front + c.field + c.catch;
  primitives.push({ id: barb, kind: "box", parameters: { w: s, d: s, h: c.barbHeight }, rotation: [0, 0, 45], position: at(-outer, catchY, size.bottom) });
  primitives.push({ id: catchFace, kind: "box", parameters: { w: 2 * c.barb + 1, d: c.barb + 1, h: c.barbHeight + 2 }, position: at(-outer, catchY - (c.barb + 1) / 2, size.bottom - 1) });
  const pair = (tool, spacing) => operations.push(
    { id: `${tool}-pair`, type: "pattern", source: tool, mode: "linear", axis: "X", count: 2, spacing },
    { id: `${tool}-set`, type: "group", members: [`${tool}-pair`], operation: "union" });
  for (const [tool, spacing] of [[slot, 2 * slotX], [slotEnd, 2 * slotX], [gap, 2 * (outer + 1) - gapW]]) {
    pair(tool, spacing); operations.push({ id: `cut-${tool}`, type: "combine", target: cover, tool: `${tool}-set`, operation: "cut" });
  }
  pair(barb, 2 * outer); pair(catchFace, 2 * outer);
  operations.push({ id: `cut-${catchFace}`, type: "combine", target: `${barb}-set`, tool: `${catchFace}-set`, operation: "cut" },
    { id: `join-${barb}`, type: "combine", target: cover, tool: `${barb}-set`, operation: "join" });
  // The vent: a honeycomb like the lid's grille (corners across), clear of the beams by vent.clear.
  const v = c.vent, step = v.pitch * Math.sqrt(3) / 2, reachX = outer - c.beam - c.slot - v.clear - v.width / Math.sqrt(3), reachZ = size.height / 2 - v.margin - v.width / 2, points = [];
  for (let i = -Math.floor(reachX / step); i * step <= reachX; i++) for (let j = -Math.ceil(reachZ / v.pitch); j * v.pitch <= reachZ + v.pitch; j++) {
    const a = i * step, b = (j + (Math.abs(i) % 2 ? 0.5 : 0)) * v.pitch;
    if (Math.abs(b) <= reachZ + 1e-9) points.push([a, b]);
  }
  if (points.length) operations.push({ id: `${prefix}cover-vent`, type: "holePattern", target: cover, face: "-y", shape: "hex", width: v.width, layout: { type: "points", points, up: "+z" } });
  return { name: `Microlab notch cover · ${DEVICES[id].name}`.slice(0, 80), mode: "advanced", source: source("notchCoverPlan"), primitives, operations };
}

// Every wall plate (stock panels, trays, shells) has its four face corners cut at 45 degrees, the
// angle of the rack's vertical bevel, instead of the stock R 2 rounding (measured in Panel-1U-Solid.step).
// A 2.5 mm leg clears that arc everywhere (it reaches 2 mm along the diagonal). The cut is square
// to the face, so a plate printed face down only gets a short straight wall on the bed.
export const CHAMFER = 2.5;
// A side shell held by magnets has nothing to pull on, so mid-way along its bottom and top edges it
// has a finger notch through the whole plate: half a flat hex, `width` wide at the edge, `depth` in,
// like the cable notches. A fingertip goes in, hooks behind the plate and peels it off the magnets.
// Cut square to the face, so it prints as vertical walls and leaves the bed face flat; the plate keeps
// its full 4 mm in a lip 6 lines wide round it, like the rim.
// One on each edge, so the shell reads the same either way up and opens from whichever end is free.
// A rack can leave them out (recipe grip: false); a side shell then has a plain edge (run.grip false).
export const GRIP = { width: 18, depth: 9 * Math.sqrt(3) / 2, sides: ["left", "right"] };
// The notch outline at edge height `z`, going `into` the plate (+1 up, -1 down), from `out` past the edge.
function gripNotch(z, into, out) {
  const g = GRIP.width / 2, t = g - GRIP.depth / Math.sqrt(3), deep = z + into * GRIP.depth;
  return [[g, z - into * out], [g, z], [t, deep], [-t, deep], [-g, z], [-g, z - into * out]];
}
// One sketch per wall: a comb outside the plates, a bar under them, and a 45 degree tooth into the
// corners at every plate boundary in `bounds` (rack z). Extruded through the wall's thickness, so a
// whole wall costs one feature and no primitive. `offset` moves the wall the way a plan's own offset does.
function wallChamfer(id, angle, bounds, offset = [0, 0, 0], grip = false) {
  const e = SHELL.width / 2, c = CHAMFER, d = 0.5, z = [...new Set(bounds)].sort((a, b) => a - b), reach = c + d;
  const teeth = side => (side > 0 ? [...z].reverse() : z).flatMap(at => side > 0
    ? [[e + d, at + reach], [e - c, at], [e + d, at - reach]]
    : [[-e - d, at - reach], [-e + c, at], [-e - d, at + reach]]);
  const top = z.at(-1) + reach, out = e + 10, bottom = z[0] - reach - 10;
  // The grip notch rises from the bar under the plates into the lowest one, between the corner teeth.
  const notch = grip ? gripNotch(z[0], 1, reach) : [];
  const points = [[out, bottom], [out, top], ...teeth(1), ...notch, ...teeth(-1), [-out, top], [-out, bottom]];
  return wallSketch(id, angle, points, FRAME.panel / 2, FRAME.panel + 2, offset);
}
// A polygon on a wall, `depth` in from its outer face, extruded `thickness` centred there. Both XZ
// and YZ sketches put b along +Z, and every outline here is symmetric in a, so one polygon serves
// all four walls.
function wallSketch(id, angle, points, depth, thickness, offset = [0, 0, 0]) {
  const [x, y] = turn([0, -MICROLAB.footprint / 2 + depth], angle);
  return { id, sketch: { id: `${id}-profile`, plane: angle % 180 === 0 ? "XZ" : "YZ", origin: [x + offset[0], y + offset[1], offset[2]], profile: { type: "polygon", points } },
    feature: { id, type: "extrude", sketch: `${id}-profile`, mode: "sym", distance: thickness } };
}
// A stock wall part (solid panel or stock tray) with the chamfered corners, front pose, z from 0.
export function chamferedPlan(file, assetIds, units, { blanks = null } = {}) {
  const id = assetIds[`${file}.step`];
  if (!id) throw new Error(`Missing ${file}.step.`);
  const depth = FRAME.depth[file] ?? FRAME.panel, corners = wallChamfer("chamfer", 0, [0, units * MICROLAB.unit]);
  const sinks = stockSinks("screw-sinks", "part", { units });
  // Flipped (PANEL.flip), a solid panel's bosses stand toward the rack off the field's inner face, on the
  // screw grid stockSinks cuts. The dual Pi tray gets the root gussets its stock walls lack (PI_ROOTS).
  const flares = isSolidPanel(file) ? bossFlares("boss-flare", "part", [-PANEL.spanX / 2, -MICROLAB.footprint / 2 + FRAME.panel - BOSS.height, STOCK_HOLES.first], [0, 1, 0],
    [["X", 2, PANEL.spanX], ["Z", Math.round(units / 0.5), PANEL.pitchZ]]) : { primitives: [], operations: [] };
  const blank = blanks ? piBlank("usb-blank") : null;
  // The dual Pi tray prints face down: root gussets for that pose and the floor one, teardrop screw
  // holes, and (holding a Pi) the USB frame. A plain tray's skins already close its windows.
  const pi = file === "Tray-0.5U-RPi4x2", none = { sketches: [], features: [], tools: [] };
  const roots = pi ? piRoots("pi-root") : none, drops = pi ? piTeardrops("pi-teardrop") : null;
  const frame = pi && !blanks ? piUsbFrame("usb-frame") : null;
  const combine = (tool, operation) => ({ id: `${operation}-${tool}`, type: "combine", target: "part", tool, operation });
  return { name: `Microlab ${file} · chamfered${blanks === "all" ? ", plain" : ""}`.slice(0, 80), mode: "advanced", source: source("chamferedPlan"), sketches: [corners.sketch, ...roots.sketches], features: [corners.feature, ...roots.features],
    primitives: [sinks.primitive, ...flares.primitives, ...(blank ? blank.primitives : []), ...(frame ? frame.primitives : []), ...(drops ? drops.primitives : [])],
    operations: [{ id: "part", type: "import", assetId: id, position: [0, -MICROLAB.footprint / 2 + depth / 2, 0], rotation: [0, 0, isSolidPanel(file) ? PANEL.flip : 0] },
      ...flares.operations, ...(blank ? [...blank.operations, { id: "join-usb-blank", type: "combine", target: "part", tool: blank.tool, operation: "join" }] : []),
      ...roots.tools.map(tool => combine(tool, "join")),
      ...(frame ? [...frame.operations, combine(frame.fill, "join"), combine(frame.cut, "cut")] : []),
      ...(drops ? [...drops.operations, combine(drops.tool, "cut")] : []),
      { id: "cut-chamfer", type: "combine", target: "part", tool: corners.id, operation: "cut" }, ...sinks.operations] };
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
// The printed tolerance coupon confirmed that the M3 screw passes through Ø3.2 mm.
export const SCREW_CLEARANCE = 3.2;
export const PANEL = { hole: SCREW_CLEARANCE, recess: { diameter: 7.2, depth: 2 }, pitchZ: 22.25, spanX: 178.6, flip: 180 };
const isSolidPanel = file => /^Panel-[\d.]+U-Solid$/.test(file);

// Hex vents, not round ones. Honest reason: this wall prints flat, so the holes run up the Z axis
// and a circle would not stair-step here either. The hexagon buys a consistent design language, a
// stiffer web between holes, and an opening that still prints clean if a wall is ever stood up,
// where a circle's top arc would need bridging.
// Side wall vents. One honeycomb everywhere, the lid grille's: 8 mm hexes across flats on a 10 mm
// pitch, cut points sideways so the grid runs in columns and every web is the 2 mm the walls print
// solid. The pattern is laid out over the whole wall and each panel keeps the holes that fall whole
// inside it, clear of its rim, so a wall split into several panels still reads as one drawing.
// `triangle`: the field fills a triangle whose base stands at the back and whose point faces the
// rack's front, on both sides (the right wall is mirrored by the pattern's own axis). It keeps the
// top `top` mm of the wall solid under the lid and its fan, so the air the fan draws comes in low,
// past the shelves, instead of straight through the side to the exhaust; the triangle fills the
// rest down to the bottom margin. A hole stays where its centre is inside the triangle (whole hexes
// only would cut its point short) and its hex is whole inside the margins and under the top zone, so
// the field steps in hole by hole and its point reaches 52 mm forward of the middle. A hole with fewer
// than three neighbours (the point and the base corners) would stand alone on thin webs, so those are
// left out until none is. `circle`: the
// field fills a circle in the middle of the wall. `solid`: no vents. `margin` keeps every field 24 mm
// off the wall's edges, clear of the screw bosses and the stacking rims; a pattern takes at most
// `max` points, so a big field is cut as several patterns of the same hex.
export const VENT = { margin: 24, top: 32, max: 200, style: "triangle" };
export const VENT_STYLES = { triangle: "Triangle", circle: "Hex circle", solid: "Solid" };
export const HEX = { pitch: 10, width: 8 };
const HEX_ROW = HEX.pitch * Math.sqrt(3) / 2, HEX_REACH = HEX.width / Math.sqrt(3);
// Distance from a point to a polygon's outline, negative inside.
function signedDistance(poly, [px, py]) {
  let inside = false, d = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j], [bx, by] = poly[i];
    if ((ay > py) !== (by > py) && px < ax + (py - ay) / (by - ay) * (bx - ax)) inside = !inside;
    const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
    d = Math.min(d, Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay)));
  }
  return inside ? -d : d;
}
// Hex centres [across, up] from the middle of a width x height face, kept where `inside` holds.
function hexGrid(width, height, inside) {
  const points = [], cols = Math.ceil(width / HEX_ROW / 2), rows = Math.ceil(height / HEX.pitch / 2) + 1;
  for (let i = -cols; i <= cols; i++) for (let j = -rows; j <= rows; j++) {
    const x = i * HEX_ROW, y = (j + (i % 2 ? 0.5 : 0)) * HEX.pitch;
    if (inside(x, y)) points.push([x, y]);
  }
  return points;
}
// The holes left once every hole with fewer than three neighbours a pitch away is taken out, again until none is.
function alone(points) {
  for (;;) {
    const kept = points.filter(p => points.filter(q => q !== p && Math.hypot(p[0] - q[0], p[1] - q[1]) < HEX.pitch + 1e-6).length >= 3);
    if (kept.length === points.length) return kept;
    points = kept;
  }
}
// Every vent field of a whole width x height wall: [{ width across flats, points }], one hole pattern each.
export function ventFields(width, height, style = VENT.style) {
  const W = width / 2 - VENT.margin, H = height / 2 - VENT.margin;
  let points = [];
  if (style === "triangle") {
    const top = Math.max(-H, height / 2 - VENT.top), mid = (top - H) / 2;
    const tri = [[-W, -H], [W, mid], [-W, top]];
    // The triangle's axis falls between hex rows, so a hole whose mirror about the nearest row
    // line is inside counts as inside too: every column, and so each arrow, stays symmetric.
    const axis = Math.round(mid / (HEX.pitch / 2)) * HEX.pitch / 2, inTri = (x, y) => signedDistance(tri, [x, y]) < 0;
    points = alone(hexGrid(width, height, (x, y) => x - HEX_REACH >= -W && y - HEX.width / 2 >= -H && y + HEX.width / 2 <= top && (inTri(x, y) || inTri(x, 2 * axis - y))));
  } else if (style === "circle") {
    const radius = Math.min(width, height) / 2 - VENT.margin / 2;
    points = hexGrid(width, height, (x, y) => Math.hypot(x, y) + HEX_REACH <= radius);
  }
  const fields = [];
  for (let k = 0; k < points.length; k += VENT.max) fields.push({ width: HEX.width, points: points.slice(k, k + VENT.max) });
  return fields;
}
// The fields of one panel of a wall: the wall's pattern moved into the panel's frame, keeping the
// holes that clear the panel's rim by a web. `wall` is the whole wall's { z, units }.
export function panelVentFields(style, run, wall = run) {
  const h = units => units * MICROLAB.unit - SHELL.gap, shift = (wall.z + wall.units / 2 - run.z - run.units / 2) * MICROLAB.unit;
  const room = h(run.units) / 2 - PLATE.rim - 2;
  return ventFields(SHELL.width, h(wall.units), style)
    .map(field => ({ width: field.width, points: field.points.map(([x, y]) => [x, y + shift]).filter(([, y]) => Math.abs(y) + field.width / 2 <= room) }))
    .filter(field => field.points.length);
}

// World direction the outer face of a shell points once the run is turned onto its side.
const FACE_DIR = { 0: "-y", 90: "+x", 180: "+y", "-90": "-x" };
const FACE_IN = { 0: "+y", 90: "-x", 180: "-y", "-90": "+x" };

// The printed size of one shell, laid flat on the bed. Panels are 44.45 tall on a 44.5 pitch,
// so a run is that much shorter than its slot count. Print it skin side down: the bed face is
// the one that comes out smooth, and on this part that face is the one people see.
// An end that meets a cap grows to `CAP_FIT` short of it: the stock 0.375 mm left the shell loose
// between the caps. `run.wall` says where the wall's top cap is; without it only the floor counts.
// shortcut: CAP_FIT is a guess, not measured on a print; measure it like STRIP.clearance.
export const CAP_FIT = 0.1;
export function shellSpan(run) {
  const slot = z => FRAME.slotBase + z * MICROLAB.unit, grow = FRAME.capGap + 0.025 - CAP_FIT;
  const atTop = run.wall && run.z + run.units > run.wall.z + run.wall.units - 1e-9;
  return [slot(run.z) + 0.025 - (run.z < 1e-9 ? grow : 0), slot(run.z + run.units) - 0.025 + (atTop ? grow : 0)];
}
export function shellFootprint(run) { const [bottom, top] = shellSpan(run); return top - bottom; }

// The shell prints show face down, so its face edges are first layers. A 0.5 mm reveal on all four
// takes off the elephant's foot that would otherwise flare into the column beside it, and leaves
// the thin shadow line that hides a height step between neighbours. Nothing else is cut into that
// face: a groove there is a gap in the first layers under a bridge, and it did not print clean.
export const REVEAL = 0.5;
function faceFinish(prefix, run, angle, at) {
  const half = MICROLAB.footprint / 2, edge = SHELL.width / 2, s = REVEAL * Math.SQRT2;
  const [bottom] = shellSpan(run), h = shellFootprint(run);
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
  operations.push({ id: `${prefix}finish`, type: "group", members, operation: "union" });
  return { primitives, operations, tool: `${prefix}finish` };
}

// Chamfer the revealed outer-face edge where the four corner facets meet the 0.5 mm reveal.
// The 2.5 mm rack-fit chamfer itself stays fixed; this 0.5 mm cut only softens its print-face boundary.
function outerCornerRevealEdges(height) {
  const half = SHELL.width / 2, y = -FRAME.panel / 2;
  const sideX = half - REVEAL, bevelX = half - CHAMFER + REVEAL;
  const bottomZ = CHAMFER - REVEAL, innerZ = REVEAL;
  return [-1, 1].flatMap(sign => [false, true].map(top => {
    const a = [sign * sideX, y, top ? height - bottomZ : bottomZ];
    const b = [sign * bevelX, y, top ? height - innerZ : innerZ];
    const m = a.map((value, i) => (value + b[i]) / 2);
    return { a, b, m, n: [(m[0] + half) / SHELL.width, 0, m[2] / height], t: "LINE" };
  }));
}

// Magnets as a second way to hang a one-piece shell, printed into the same part as the screw holes.
// Each magnet sits in a blind pocket in a 4 mm pad of the plate's inner face, and its mate in a blind
// pocket in the column's 5 mm web, both on the screw line, so the pad lands on the column face to
// face and the two magnets sit almost touching. They sit on the U boundaries: the column web is
// solid there (16 mm between nut traps), and the 6U dual-magnet column keeps its own 8 mm pockets
// at mid-U. `hole` and `depth` are the pocket, not the magnet. hole is measured on the Tolerance
// plate in PETG: 4.2 holds the magnet pressed in, 4.3 lets it fall out. A plate carries one per
// inner half U on each edge. A rack picks one size (`magnet`) for every shell and column.
// shortcut: the Ø6 pocket (6.2 × 2.1) is not measured on a print yet, measure it like the Ø4 one.
export const MAGNETS = {
  d4: { name: "Ø4 × 2", d: 4.05, t: 1.68, hole: 4.22, depth: 1.8, step: 0.5 },
  d6: { name: "Ø6 × 2", d: 6, t: 2, hole: 6.2, depth: 2.1, step: 0.5 },
};
export const MAGNET = MAGNETS.d4;
export const magnetSpec = size => MAGNETS[size] ?? MAGNET;
// Slot numbers (from the rack floor) of the U boundaries strictly inside a run.
export function magnetLevels(z, units, step = MAGNET.step) {
  const levels = [];
  for (let k = Math.floor(z / step + 1e-9) + 1; k * step < z + units - 1e-9; k++) levels.push(k * step);
  return levels;
}
// The 6U dual-magnet column already has 8 mm pockets at mid-U, so it takes ours on whole U lines only.
const columnMagnetStep = file => /dual-magnet/.test(file) ? 1 : MAGNET.step;
// A cylinder (axis +Z) turned to point along a world direction [x, y].
const pointAlong = ([x, y]) => x > 0.5 ? [0, 90, 0] : x < -0.5 ? [0, -90, 0] : y > 0.5 ? [-90, 0, 0] : [90, 0, 0];
// One cylinder per level, as a primitive and one Z pattern, so a row costs one primitive. Levels are evenly spaced.
function magnetRow(id, at, direction, diameter, h, levels) {
  const z = level => FRAME.slotBase + level * MICROLAB.unit;
  const primitives = [{ id, kind: "cylinder", parameters: { w: diameter, d: diameter, h }, position: at(z(levels[0])), rotation: pointAlong(direction) }];
  if (levels.length < 2) return { primitives, operations: [], tool: id };
  // A pattern is several bodies; a combine wants one, so the row is unioned first.
  return { primitives, operations: [{ id: `${id}-row`, type: "pattern", source: id, mode: "linear", axis: "Z", count: levels.length, spacing: (levels[1] - levels[0]) * MICROLAB.unit },
    { id: `${id}-set`, type: "group", members: [`${id}-row`], operation: "union" }], tool: `${id}-set` };
}

// A front filler panel is a 2U shell. Its magnet lines every half U meet the column pockets whether
// it starts on a whole or a half U, so one print fits any 2U gap on any side.
export function panelPlan(assetIds, options = {}) {
  return { ...shellPlan({ side: "front", z: 0, units: 2 }, assetIds, options), name: "Microlab panel 2U · screws or magnets" };
}

// The shell is one solid plate as thick as a stock panel, built from a box: no stock panel inside,
// so no rim grooves or screw recesses are left on the inner face. It hangs on its 4 corner screws
// or on magnets, whose pockets are cut straight into the plate's inner face on both screw lines.
// The plate is a 1.6 mm field (8 layers at 0.2 mm), the way a stock panel is a thin face behind its
// rims: 4 mm only in a rim 6 lines wide round the edge (neighbours butt on it, and it carries the
// corner chamfer) and in a pad round each screw and magnet, 6 lines of wall round the magnet
// pocket, which bears on the column. The pads hang off the side rims, so the recess is one concave
// outline cut into the inner face, a sketch rather than a primitive, and the assembled rack shows
// it too. It prints outer face down with the recess open to the top, every wall vertical. The pads
// sit on the screw line, 89.3 mm out, on the column (81.8 to 101.8 mm out). Set enough top and
// bottom shell layers to make the field solid (4 top + 4 bottom at 0.2 mm), so the webs between the
// vents are solid infill and never leave a gap between perimeters.
export const PLATE = { field: 1.6, rim: lines(6), pad: MAGNET.hole + 2 * lines(6) };
// Recess corner trim for a constant-width rim across the panel's 45-degree outer corner chamfer.
// The line is offset inward by PLATE.rim normal to the chamfer, so the border stays six extrusion lines wide.
export const PLATE_CORNER_RIM_TRIM = Math.max(0, CHAMFER - PLATE.rim * (2 - Math.SQRT2));
const padFor = magnet => magnet.hole + 2 * lines(6);
// The recess outline in wall coordinates: a along the wall (symmetric), b = rack z.
// `bites` keep the full plate round the cable notches: [a, half width, depth from the top edge].
// `low` are the same for the bottom edge.
function recessOutline(bottom, top, pads, bites = [], low = [], pad = PLATE.pad) {
  const e = SHELL.width / 2 - PLATE.rim, lo = bottom + PLATE.rim, hi = top - PLATE.rim, inner = PANEL.spanX / 2 - pad / 2;
  const spans = [];
  for (const z of [...pads].sort((p, q) => p - q)) {
    const span = [Math.max(lo, z - pad / 2), Math.min(hi, z + pad / 2)];
    // Pads closer than a wall's width merge: a slot that narrow would only trap a sliver.
    if (spans.length && span[0] <= spans.at(-1)[1] + lines(4)) spans.at(-1)[1] = span[1]; else spans.push(span);
  }
  // A pad that reaches the top or bottom rim moves that corner in to the pad's inner edge.
  const side = sign => {
    const chain = [];
    for (const [z0, z1] of spans) chain.push(...(z0 <= lo ? [] : [[e, z0]]), [inner, z0 <= lo ? lo : z0], [inner, z1 >= hi ? hi : z1], ...(z1 >= hi ? [] : [[e, z1]]));
    if (!(spans.length && spans[0][0] <= lo)) chain.unshift([e, lo]);
    if (!(spans.length && spans.at(-1)[1] >= hi)) chain.push([e, hi]);
    return chain.map(([a, b]) => [sign * a, b]);
  };
  const lips = [...bites].sort((p, q) => q[0] - p[0]).flatMap(([a, r, deep]) => [[a + r, hi], [a + r, top - deep], [a - r, top - deep], [a - r, hi]]);
  const lows = [...low].sort((p, q) => p[0] - q[0]).flatMap(([a, r, deep]) => [[a - r, lo], [a - r, bottom + deep], [a + r, bottom + deep], [a + r, lo]]);
  const outline = [...side(1), ...lips, ...side(-1).reverse(), ...lows];
  const trim = PLATE_CORNER_RIM_TRIM, near = (a, b) => Math.abs(a - b) < 1e-8;
  if (!trim) return outline;
  // Clip only the four unoccupied pocket corners. Pads/notches that reach an edge keep their existing outline.
  return outline.flatMap(([a, b]) => {
    if (near(a, e) && near(b, lo)) return [[a - trim, b], [a, b + trim]];
    if (near(a, e) && near(b, hi)) return [[a, b - trim], [a - trim, b]];
    if (near(a, -e) && near(b, hi)) return [[a + trim, b], [a, b - trim]];
    if (near(a, -e) && near(b, lo)) return [[a, b + trim], [a + trim, b]];
    return [[a, b]];
  });
}
export function shellPlan(run, assetIds, { prefix = "", offset = [0, 0, 0], angle = 0, magnets = true, recess = true, finish = true, vents = VENT.style, bites = [], chamfer = true, magnet: size } = {}) {
  const magnet = magnetSpec(size);
  if (!(run.units >= 0.5)) throw new Error("A shell run must cover at least 0.5U.");
  // shortcut: the assembled rack (chamfer: false) cuts one chamfer per wall and shows no grip notch;
  // pass each shell's bottom to that wall's chamfer if the rack view must show them.
  const grip = chamfer && GRIP.sides.includes(run.side) && run.grip !== false, gripLip = [0, GRIP.width / 2 + lines(6), GRIP.depth + lines(6)];
  const half = MICROLAB.footprint / 2;
  const slot = z => FRAME.slotBase + z * MICROLAB.unit;
  const at = ([x, y], z) => { const [tx, ty] = turn([x, y], angle); return [tx + offset[0], ty + offset[1], z + offset[2]]; };
  const operations = [], primitives = [], sketches = [], features = [];
  const target = `${prefix}skin`;
  const [bottom, top] = shellSpan(run);
  // As tall as the stock panels it replaces (44.45 per 44.5 slot), so neighbours butt the same way.
  primitives.push({ id: target, kind: "box", parameters: { w: SHELL.width, d: FRAME.panel, h: top - bottom },
    position: at([0, -half + FRAME.panel / 2], bottom), rotation: [0, 0, angle] });
  const up = run.units * MICROLAB.unit / 2 - PANEL.pitchZ / 2, middle = (slot(run.z) + slot(run.z + run.units)) / 2;
  // Face patterns are laid out from the face's middle; an end grown to a cap moves it off the slots' middle.
  const lift = (bottom + top) / 2 - middle;
  if (recess) {
    // From the field's back face to 1 mm past the inner face, so no skin is left on it.
    const pads = [middle - up, middle + up, ...magnetLevels(run.z, run.units).map(slot)];
    const cut = wallSketch(`${prefix}recess`, angle, recessOutline(bottom, top, pads, [...bites, ...(grip ? [gripLip] : [])], [...(run.ports ? cableBites(run.ports) : []), ...(grip ? [gripLip] : [])], padFor(magnet)), PLATE.field + (FRAME.panel - PLATE.field + 1) / 2, FRAME.panel - PLATE.field + 1, offset);
    sketches.push(cut.sketch); features.push(cut.feature);
    operations.push({ id: `cut-${cut.id}`, type: "combine", target, tool: cut.id, operation: "cut" });
  }
  // The magnet pockets are blind holes in the inner 4 mm face, one in the middle of every magnet pad.
  // The rim and the pads are one planar face, so a single hole pattern cuts them all and costs no
  // primitive: the assembled rack shows them too.
  const levels = magnets ? magnetLevels(run.z, run.units) : [];
  if (levels.length) operations.push({ id: `${prefix}magnet-pockets`, type: "holePattern", target, face: FACE_IN[angle],
    layout: { type: "points", points: levels.flatMap(level => [-1, 1].map(side => [side * PANEL.spanX / 2, slot(level) - (bottom + top) / 2])), up: "+z" },
    hole: { diameter: magnet.hole, depth: magnet.depth } });
  if (finish) {
    const face = faceFinish(prefix, run, angle, at);
    primitives.push(...face.primitives);
    operations.push(...face.operations, { id: `cut-${face.tool}`, type: "combine", target, tool: face.tool, operation: "cut" });
  }
  // One pattern instead of a primitive per hole: the plan caps its primitives.
  // A pattern's across axis is up x outward normal: on the left wall that points to the rack front,
  // on the right wall to the back, so the right wall is mirrored and both shark heads face front.
  const mirror = FACE_DIR[angle] === "+x";
  // The back wall over the passthrough carries the upper half of each cable opening.
  if (run.ports) {
    const ports = cablePorts(`${prefix}port`, target, run.ports, angle, offset, slot(run.z));
    primitives.push(...ports.primitives); operations.push(...ports.operations);
  }
  if (run.io) {
    const io = socketCuts(`${prefix}io`, target, run.io, angle, offset, middle);
    primitives.push(...io.primitives); operations.push(...io.operations);
  }
  panelVentFields(run.side === "back" || run.blank ? "solid" : vents, run, run.wall).forEach((field, i) => operations.push({ id: `${prefix}vents${i ? `-${i + 1}` : ""}`,
    type: "holePattern", target, face: FACE_DIR[angle], shape: "hex", width: field.width,
    layout: { type: "points", points: field.points.map(([x, y]) => [mirror ? -x : x, y - lift]), up: "+z" } }));
  // Screws only in the four corners, where the column nuts wait: the outer holes of the lowest and
  // highest stock panel row. The head sits on the flat outer face. A pattern, so the primitive
  // budget is untouched.
  // A magnet panel has none: the magnets alone hold it.
  // A half-U panel has one row, like the stock 0.5U panel: its top and bottom rows are the same line.
  const across = PANEL.spanX / 2, rows = up > 1e-9 ? [-up, up] : [0];
  if (run.mount !== "magnets") operations.push({ id: `${prefix}screw-holes`, type: "holePattern", target, face: FACE_DIR[angle],
    layout: { type: "points", points: rows.flatMap(b => [[-across, b - lift], [across, b - lift]]), up: "+z" }, hole: SCREW_SINK });
  // The assembly passes chamfer: false and cuts every part of a wall with that wall's one chamfer.
  if (!chamfer) return { name: `Microlab panel · ${run.side} ${run.units}U`.slice(0, 80), mode: "advanced", source: source("shellPlan"), primitives, operations, sketches, features };
  const corners = wallChamfer(`${prefix}chamfer`, angle, [bottom, top], offset, grip);
  operations.push({ id: `cut-${corners.id}`, type: "combine", target, tool: corners.id, operation: "cut" });
  sketches.push(corners.sketch); features.push(corners.feature);
  if (recess) operations.push({ id: `${prefix}rim-edge-chamfer`, type: "modifier", target,
    modifier: { type: "chamfer", distance: REVEAL, edges: outerCornerRevealEdges(top - bottom), chain: false } });
  // The chamfer's comb is open over the plates, so the top notch is its own cut.
  if (grip) {
    const cut = wallSketch(`${prefix}grip-top`, angle, gripNotch(top, -1, 1), FRAME.panel / 2, FRAME.panel + 2, offset);
    sketches.push(cut.sketch); features.push(cut.feature);
    operations.push({ id: `cut-${cut.id}`, type: "combine", target, tool: cut.id, operation: "cut" });
  }
  return { name: `Microlab panel · ${run.side} ${run.units}U${run.io ? " sockets" : ""}`.slice(0, 80), mode: "advanced", source: source("shellPlan"), primitives, operations, sketches, features };
}

// Wall screws are M3 countersunk (ISO 10642 / DIN 7991, head 6 mm nominal, 90 degrees), sunk from
// the outer face into the 4 mm boss so the head sits flush. Face down on the bed the cone narrows
// upward at exactly 45 degrees, so it prints without support, and the 6.7 mm mouth leaves the head
// 0.1 mm below the face. Its 1.75 mm depth leaves 2.25 mm of boss under the cone.
export const SCREW_SINK = { kind: "csink", diameter: PANEL.hole, countersinkDiameter: 6.7, countersinkAngle: 90 };
// The stock panels' and trays' screw holes, measured in their STEP files: on x = ±89.3, the first
// 11.15 mm above the part's bottom, then one every half U.
export const STOCK_HOLES = { first: 11.15 };
// A stock part already has its 3.2 mm holes, and a hole pattern only places a hole where the face
// is solid, so its countersinks are cut by a 45 degree cone instead: one cone copied across and up
// (no primitive per hole), from 0.5 mm outside the outer face down past the hole wall, so no face of
// it lies on the part's. `outer` is the part's outer face, in front pose (y), before `angle` and `offset`.
function stockSinks(id, target, { angle = 0, outer = -MICROLAB.footprint / 2, bottom = 0, units, first = STOCK_HOLES.first, offset = [0, 0, 0] }) {
  const rows = Math.round(units / 0.5), along = angle % 180 === 0 ? "X" : "Y", k = along === "X" ? 0 : 1;
  const proud = 0.5, mouth = SCREW_SINK.countersinkDiameter / 2 + proud, tip = PANEL.hole / 2 - 0.3, h = mouth - tip;
  const at = x => { const [tx, ty] = turn([x, outer - proud], angle); return [tx + offset[0], ty + offset[1], bottom + first + offset[2]]; };
  const start = [at(-PANEL.spanX / 2), at(PANEL.spanX / 2)].sort((p, q) => p[k] - q[k])[0];
  const operations = [{ id: `${id}-pair`, type: "pattern", source: id, mode: "linear", axis: along, count: 2, spacing: PANEL.spanX }];
  if (rows > 1) operations.push({ id: `${id}-grid`, type: "pattern", source: `${id}-pair`, mode: "linear", axis: "Z", count: rows, spacing: PANEL.pitchZ });
  operations.push({ id: `${id}-set`, type: "group", members: [rows > 1 ? `${id}-grid` : `${id}-pair`], operation: "union" },
    { id: `cut-${id}`, type: "combine", target, tool: `${id}-set`, operation: "cut" });
  // A cone stands on its base and narrows along its axis, here into the part.
  return { primitive: { id, kind: "cone", parameters: { w: 2 * mouth, d: 2 * mouth, h, top: tip / mouth }, position: start, rotation: pointAlong(turn([0, 1], angle)) }, operations };
}

// The cable grommet: an accent-colour lining for each half of a cable opening (a notch in the cable
// panel or the back shell over it), so the lead bears on a smooth edge and the notch reads as a
// finished part. Printed flat, front `face` flange down: the flange covers the plate `flange` mm round
// the notch, the `web` lines the notch through the 4 mm plate, and a `lip` round the web's whole
// outline, starting right at the plate's back face, clicks it in from behind.
// `fit` per side is line to line: the first test print (X2D, PETG) at the seat fit (0.05) moved in its
// notch, and so did the 0.1 mm the lip then stood off the plate's back face. On the Tolerance plate
// line to line (0) went in but fell out by itself, so the web now presses 0.05 per side. Pressed in, the arms of
// the U bend in the plane of the layers, not across them, so the lip at the bottom of the U goes in last.
// The lip is `steps` rings, each `lip / steps` further out and one 0.2 mm layer shorter at both ends:
// its underside and its lead-in climb 0.2 mm per 0.13 mm out, 56 degrees from the bed (print-design,
// overhangs: within 45 degrees of vertical), with a `flat` between. Rings of hex prisms, not a sketch:
// the test plate holds 12 sketches. One sketch for the band, raised to the web's height, and two hex
// prisms cut it back to the flange outside the web.
// print-design, wall roots: the flange stops flush with the web's inner face, so that side has no
// root at all. The outer root is left square: that corner seats on the notch edge, a gusset would
// hold the flange off the plate, and the web only takes the squeeze, in the layer plane.
export const GROMMET = { flange: 2.5, face: 1.2, web: lines(4), lip: 0.4, steps: 3, rise: 0.2, flat: 0.2, fit: -0.05 };
// The lower half of a corner-up hex `f` across flats, from the right end of its top line round to the left.
const lowerHex = f => { const r = f / Math.sqrt(3); return [[f / 2, 0], [f / 2, -r / 2], [0, -r], [-f / 2, -r / 2], [-f / 2, 0]]; };
const hexBand = (outer, inner) => [...lowerHex(outer), ...lowerHex(inner).reverse()];
const hexCorners = flats => flats * 2 / Math.sqrt(3);
export const grommetLipHeight = () => 2 * GROMMET.steps * GROMMET.rise + GROMMET.flat;
export function grommetPlan(x = 0) {
  const g = GROMMET, W = CABLE.width, outer = W - 2 * g.fit, bore = outer - 2 * g.web;
  const top = g.face + FRAME.panel, lipH = grommetLipHeight();
  // Corner-up hexes like the notch (a prism's w spans its corners): unturned, a corner points along Y.
  const hex = (id, flats, h, z) => ({ id, kind: "prism", parameters: { w: hexCorners(flats), d: hexCorners(flats), h, sides: 6 }, position: [x, 0, z] });
  const primitives = [hex("grommet-trim", W + 2 * g.flange + 2, top + lipH, g.face), hex("grommet-keep", outer, top + lipH + 2, g.face - 1)];
  const operations = [
    { id: "cut-grommet-keep", type: "combine", target: "grommet-trim", tool: "grommet-keep", operation: "cut" },
    { id: "cut-grommet-trim", type: "combine", target: "grommet", tool: "grommet-trim", operation: "cut" }];
  const rings = [];
  for (let k = 1; k <= g.steps; k++) {
    const id = `grommet-lip-${k}`, z = top + (k - 1) * g.rise, h = lipH - 2 * (k - 1) * g.rise;
    primitives.push(hex(id, outer + 2 * g.lip * k / g.steps, h, z), hex(`${id}-core`, outer - 1, h + 2, z - 1));
    operations.push({ id: `cut-${id}-core`, type: "combine", target: id, tool: `${id}-core`, operation: "cut" });
    rings.push(id);
  }
  // The rings are whole hexes; the U is open above y = 0, so their upper half goes.
  primitives.push({ id: "grommet-lip-open", kind: "box", parameters: { w: W + 10, d: W, h: lipH + 2 }, position: [x, W / 2, top - 1] });
  operations.push({ id: "grommet-lip", type: "group", members: rings, operation: "union" },
    { id: "cut-grommet-lip-open", type: "combine", target: "grommet-lip", tool: "grommet-lip-open", operation: "cut" },
    { id: "join-grommet-lip", type: "combine", target: "grommet", tool: "grommet-lip", operation: "join" });
  return { name: "Microlab cable grommet", mode: "advanced", source: source("grommetPlan"),
    sketches: [{ id: "grommet-profile", plane: "XY", origin: [x, 0, 0], profile: { type: "polygon", points: hexBand(W + 2 * g.flange, bore) } }],
    features: [{ id: "grommet", name: "Cable grommet", type: "extrude", sketch: "grommet-profile", distance: top + lipH }],
    primitives, operations };
}

// The cable opening is one hex per port, centred ON the seam between the cable panel and the back
// shell above it: the panel takes its lower half as a notch open upwards, the shell its upper half as
// a notch open downwards. A moulded mains plug will not pass a closed hole; the lead drops into the
// panel's notch and the shell closes over it. Each half gets its own grommet, and the two meet in one
// hex outline. A notch through the 1.6 mm field alone would leave a thin edge for the lead to bear on,
// so both plates keep their full 4 mm in a lip 6 lines wide round every notch, the same as the rim.
const cableAcross = (ports, i) => (i - (ports - 1) / 2) * CABLE.pitch;
const cableBites = ports => Array.from({ length: ports }, (_, i) => [cableAcross(ports, i), CABLE.width / 2 + lines(6), CABLE.width / Math.sqrt(3) + lines(6)]);
// One hexagonal prism per port laid on its side, centred on the plate's mid-plane at height `seam`.
// A prism's w and d span its corners; turned [90, 0, 0] it is corner up and extrudes along -y, so it
// starts depth / 2 past the mid-plane. The wall faces +y or -y (the back), where that is the same cut.
function cablePorts(id, target, ports, angle, offset, seam) {
  const corners = CABLE.width * 2 / Math.sqrt(3), depth = FRAME.panel + 4, [, mid] = turn([0, -MICROLAB.footprint / 2 + FRAME.panel / 2], angle);
  const primitives = [], operations = [];
  for (let i = 0; i < ports; i++) {
    const cut = `${id}-${i + 1}`;
    primitives.push({ id: cut, kind: "prism", parameters: { w: corners, d: corners, h: depth, sides: 6 },
      position: [cableAcross(ports, i) + offset[0], mid + depth / 2 + offset[1], seam + offset[2]], rotation: [90, 0, 0] });
    operations.push({ id: `cut-${cut}`, type: "combine", target, tool: cut, operation: "cut" });
  }
  return { primitives, operations };
}
// The back sockets: snap-in cutouts through the 1U plate's 1.6 mm field, where a snap-in IEC inlet
// and keystone jacks are made to clip (1 to 2 mm panels). The middle sizes of the Back connectors
// coupon (CONNECTOR): the inlet lying on its side, the keystones beside it. Printed outer face
// down, each cutout opens CONNECTOR.relief wider for its first layers against elephant's foot.
// Along the wall (a, back view from outside: inlet left, LAN right), all inside the field between the pads.
export const SOCKETS = { switched: { size: [47, 27.5], at: -40 }, plain: { size: [27.5, 19.5], at: -45 }, keystone: [14.8, 16.3], lan: [35, 57] };
function socketCuts(id, target, io, angle, offset, middle) {
  const half = MICROLAB.footprint / 2, c = CONNECTOR, primitives = [], operations = [], members = [];
  const box = (key, w, h, a, depth, from) => {
    const [x, y] = turn([a, -half + from + depth / 2], angle);
    primitives.push({ id: key, kind: "box", parameters: { w, d: depth, h }, position: [x + offset[0], y + offset[1], middle - h / 2 + offset[2]], rotation: [0, 0, angle] });
    members.push(key);
  };
  const cut = (key, [w, h], a) => { box(key, w, h, a, FRAME.panel + 2, -1); box(`${key}-relief`, w + 2 * c.relief, h + 2 * c.relief, a, c.relief + 1, -1); };
  if (io.iec !== "none") cut(`${id}-iec`, SOCKETS[io.iec].size, SOCKETS[io.iec].at);
  for (let i = 0; i < io.lan; i++) cut(`${id}-lan-${i + 1}`, SOCKETS.keystone, SOCKETS.lan[i]);
  operations.push({ id: `${id}-cuts`, type: "group", members, operation: "union" }, { id: `cut-${id}-cuts`, type: "combine", target, tool: `${id}-cuts`, operation: "cut" });
  return { primitives, operations };
}
// The cable panel: a stock 1U solid panel with a row of hexagonal openings cut straight through,
// so it screws down like any other panel and matches the vents. One opening by default.
export function passthroughPlan(entry, assetIds, { prefix = "", offset = [0, 0, 0], angle = 180, magnets = true, recess = true, finish = true, chamfer = true, magnet } = {}) {
  const ports = entry.ports ?? entry.cables ?? 1;
  if (!(Number.isInteger(ports) && ports >= 1 && ports <= CABLE.max)) throw new Error(`Choose 1 to ${CABLE.max} cable passthroughs.`);
  if (angle !== 180) throw new Error("The cable panel only goes on the back wall.");
  // The same plate as the shells (4 corner screws, magnets, recess, reveal), 1U tall and unvented.
  const plan = shellPlan({ side: "back", z: entry.z, units: 1, mount: entry.mount, wall: entry.wall }, assetIds, { prefix, offset, angle, magnets, recess, finish, chamfer, magnet, bites: cableBites(ports) });
  const cuts = cablePorts(`${prefix}port`, `${prefix}skin`, ports, angle, offset, FRAME.slotBase + (entry.z + 1) * MICROLAB.unit);
  plan.primitives.push(...cuts.primitives); plan.operations.push(...cuts.operations);
  return { ...plan, name: `Microlab cable panel · ${ports} × ${CABLE.width} mm hex notch`.slice(0, 80) };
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
// `edge`: the outer face to chamfer round, { z, up } (the lid's top face up, the floor's bottom face down).
function cornerTrim(id, inset = 0, edge = null) {
  const w = (MICROLAB.footprint - CORNER.bevel - inset * Math.SQRT2) * Math.SQRT2;
  if (edge === null) return { id, kind: "box", parameters: { w, d: w, h: 400 }, position: [0, 0, -10], rotation: [0, 0, 45] };
  // With a chamfered face: the box ends LID_EDGE.clear past that face, so no face lies flush with the
  // part's, and its 45 degree chamfer, grown by the same, meets the face LID_EDGE.chamfer in.
  const e = LID_EDGE.clear;
  return { id, kind: "box", parameters: { w, d: w, h: LID_EDGE.tool, c: LID_EDGE.chamfer + e }, position: [0, 0, edgeToolBase(edge)], rotation: [0, 0, 45] };
}
// Where an edge-chamfer tool box starts so it ends LID_EDGE.clear past the face (above it or below it).
const edgeToolBase = ({ z, up }) => up ? z + LID_EDGE.clear - LID_EDGE.tool : z - LID_EDGE.clear;
// The lid's top edge, all round its bevelled outline, and the floor's bottom edge the same way: a 45
// degree chamfer, so the lid steps in over
// the top cap's square edge instead of ending sharp. Top face down it is also the bed-edge chamfer
// (print-design: 0.4 to 0.6 mm at least against elephant's foot; a 45 degree face prints unsupported).
// It stays inside the accent ring (ACCENT.inset), so the inlay keeps its full width on the flat face.
// The floor prints top face down, so its chamfered bottom edge is the top edge on the plate and slopes
// in like a roof: no overhang.
// `clear`: how far the trim tools stand off the lid's own faces; `tool`: their height.
export const LID_EDGE = { chamfer: 1, clear: 0.5, tool: 100 };
// The accent is a colour inlay in the lid's top face: the lid prints top face down, so the inlay is its
// first `depth` of layers (3 at 0.2 mm), printed in the accent colour by a filament change and flush
// with the face. No groove to bridge, no ring to press in, no fit. It traces the bevelled outline `inset`
// in from the edge, 4 extrusion lines wide, so it prints as solid perimeters; the lid's corner screw
// holes stay 1.7 mm clear of it. Two bodies, the lid cut by the inlay and the inlay itself: in Bambu
// Studio assemble them into one object and give the inlay the second filament.
export const ACCENT = { inset: 1.3, width: lines(4), depth: 0.6 };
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
// The inlay ring for a lid whose top face is at `top`.
const accentInlay = (prefix, top) => ring(`${prefix}accent-inlay`, ACCENT.inset, ACCENT.inset + ACCENT.width, ACCENT.depth, top - ACCENT.depth);
// The inlay's body name: the lid's accent ring, a body of its own beside the lid.
export const INLAY_NAME = "Lid inlay, accent colour";
// The filament colour a generated rack body takes from the recipe's colours (RACK_COLORS): the
// corner strips the strip colour, the lid's accent inlay and the cable grommets the pattern colour,
// device size dummies none (they are not printed), everything else the body colour.
export function rackBodyColor(name, colors) {
  if (/\(size dummy\)$/.test(name)) return null;
  if (/^Corner strip\b/.test(name)) return colors.strip;
  if (name === INLAY_NAME || /^Cable grommet\b/.test(name)) return colors.pattern;
  return colors.body;
}
// The lid and the floor are Top-Panel parts, printed top face down. Each has four screw counterbores,
// 6 mm across and 3 mm deep from the top face, at (±89.55, ±89.55) (measured in the STEP), over a 1 mm
// web with a 3.2 mm hole. Top face down, that web's underside is a ring hanging over the counterbore
// with its inner edge free. A one-layer slot (3.2 x 6 mm, 0.2 mm) cut into the web where it starts
// turns it into bridges: the first layer spans the counterbore beside the slot, the next spans the
// 3.2 mm slot across. The screw head still seats on a flat ring. Only the floor keeps this: the
// lid's corner holes are countersunk instead (LID_SINK).
// Rubber feet: Adam Hall 4903 M4 (soft PVC, 20 x 9 mm, steel washer moulded in, 4 mm hole). Each
// hangs under the floor's 4 mm boss at a counterbore point and an M4 screw runs up from the foot's
// washer through the floor and into a captive M4 nut seated on the cap's plate. The coaxial holes
// clamp the floor to the cap. The 20 mm screw projects into the cap's open space.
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
// The original boss is too narrow for the M4 hex. Grow a shallow taper from the solid plate so the
// wider rim has a continuous root and the nut bears directly on the full thickness of the plate.
function footNutSeats(prefix, target) {
  const { flats, seat, depth, baseZ, baseDiameter, rimDiameter } = FOOT_NUT;
  const boss = `${prefix}foot-nut-boss`, pocket = `${prefix}foot-nut-pocket`, width = hexCorners(flats);
  const primitives = [
    { id: boss, kind: "cone", parameters: { w: baseDiameter, d: baseDiameter, h: seat + depth - baseZ, top: rimDiameter / baseDiameter }, position: [BRIDGE.at, BRIDGE.at, baseZ] },
    { id: pocket, kind: "prism", parameters: { w: width, d: width, h: depth + 1, sides: 6 }, position: [BRIDGE.at, BRIDGE.at, seat], rotation: [0, 0, -15] },
  ];
  const operations = [];
  for (const [id, operation] of [[boss, "join"], [pocket, "cut"]]) operations.push(
    { id: `${id}-ring`, type: "pattern", source: id, mode: "circular", axis: "Z", count: 4, angle: 360, origin: [0, 0, 0] },
    { id: `${id}-set`, type: "group", members: [`${id}-ring`], operation: "union" },
    { id: `${operation}-${id}`, type: "combine", target, tool: `${id}-set`, operation });
  return { primitives, operations };
}
// print-design, wall roots: the stock screw bosses on the Top-Panel lid and floor and on every solid
// panel are 7.2 mm across and stand 2 mm square on a 2 mm field (measured in the STEP files). Each
// gets a 45 degree ring `leg` mm out and up its root. The cone starts `sink` inside the field and ends
// `sink` inside the boss, so none of its faces lies on the part's; a `core` cylinder inside the boss
// wall (the lid's and floor's 6 mm counterbore, the panels' 3.2 mm hole) is taken out of it first, so no hole,
// counterbore, plug or bridge slot changes. Printed boss up, the ring narrows upward at 45 degrees.
export const BOSS = { diameter: 7.2, height: 2, flare: { leg: 1, sink: 0.2, core: 7 } };
// One ring at `start` (the root's centre on the field face) pointing along `dir`, copied by `grid`:
// [[axis, count, spacing], ...] linear patterns, or { ring: origin } for four round the Z axis.
function bossFlares(id, target, start, dir, grid) {
  const { leg, sink, core } = BOSS.flare, r = BOSS.diameter / 2, base = r + leg + sink, back = p => start.map((x, i) => x - dir[i] * p);
  const rotation = dir[2] < -0.5 ? [180, 0, 0] : dir[2] > 0.5 ? [0, 0, 0] : pointAlong(dir);
  const primitives = [
    { id, kind: "cone", parameters: { w: 2 * base, d: 2 * base, h: leg + 2 * sink, top: (r - sink) / base }, position: back(sink), rotation },
    { id: `${id}-core`, kind: "cylinder", parameters: { w: core, d: core, h: leg + 2 * sink + 1 }, position: back(sink + 0.5), rotation }];
  const operations = [{ id: `cut-${id}-core`, type: "combine", target: id, tool: `${id}-core`, operation: "cut" }];
  let last = id;
  if (grid.ring) operations.push({ id: (last = `${id}-ring`), type: "pattern", source: id, mode: "circular", axis: "Z", count: 4, angle: 360, origin: grid.ring });
  else for (const [i, [axis, count, spacing]] of grid.entries()) if (count > 1)
    operations.push({ id: `${id}-grid-${i}`, type: "pattern", source: last, mode: "linear", axis, count, spacing }), last = `${id}-grid-${i}`;
  operations.push({ id: `${id}-set`, type: "group", members: [last], operation: "union" },
    { id: `join-${id}`, type: "combine", target, tool: `${id}-set`, operation: "join" });
  return { primitives, operations };
}
// The lid's four corner screws are countersunk like the walls (SCREW_SINK), not left in the stock
// counterbores: a bridged web hangs on a few lines and broke off in print. A 6.4 mm plug fills each
// 6 mm counterbore from inside the web to 0.1 mm under the top face, then the coupon-verified
// 3.2 mm bore and a 45 degree cone are cut through it.
// Top face down, the cone narrows upward at 45 degrees and the boss under it is solid.
// The stock holes over each column corner (3.2 mm at ±99.5 in the lid and the floor) are filled
// (CORNER_PLUG): no screw goes there since the groove took the column's corner, and the corner strip
// always fills the groove, so no wire runs down it either. The cap's own 2.9 mm holes stay as modelled.
export const LID_SINK = { plug: 6.4, from: 0.5, to: FRAME.panel - 0.1, hole: SCREW_CLEARANCE };
export const CORNER_PLUG = { at: 99.5, diameter: 3.6 };
// The cap's flange screws go through its 4 mm outer wall into the column nuts: two 3.2 mm holes per
// side at ±89.3, `z` up from the cap's open face as modelled (measured in Structure-Cap-v2.step). The
// wall is as thick as a panel, so each gets the walls' 90 degree countersink and its head sits flush.
// No print-design chamfer or fillet: this only cuts cones into an existing wall.
// One hole modifier in the cap's own (as modelled) frame, so the 8 sinks add no bodies: the rack
// assembly sits near the document's body limit. The 3.2 mm hole is drilled again only as deep as the
// wall; the countersink is what it adds.
function capSinks(id, target) {
  const half = MICROLAB.footprint / 2, at = [];
  for (const [nx, ny] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) for (const side of [-1, 1])
    at.push({ p: [nx * half + ny * side * CAP_SINK.at, ny * half - nx * side * CAP_SINK.at, CAP_SINK.z], n: [nx, ny, 0] });
  return { id, type: "modifier", target, modifier: { type: "hole", ...SCREW_SINK, at, through: false, depth: FRAME.panel } };
}
// M3 nuts live in the columns. Cut only the screw passage in the Cap's inner web,
// lined up with the outer countersink. Keep the existing round Ø3.2 profile for screw
// alignment and clearance across the short 3.7 mm web.
function capFlangeBores(prefix, target) {
  const id = `${prefix}cap-flange-bore`, { at, z, boreCentre, boreDepth } = CAP_SINK;
  const primitive = { id, kind: "cylinder", parameters: { w: PANEL.hole, d: PANEL.hole, h: boreDepth },
    position: [-at, boreCentre - boreDepth / 2, z], rotation: [-90, 0, 0] };
  const operations = [
    { id: `${id}-pair`, type: "pattern", source: id, mode: "circular", axis: "Z", count: 2, angle: 90, origin: [boreCentre, boreCentre, 0] },
    { id: `${id}-corner`, type: "group", members: [`${id}-pair`], operation: "union" },
    { id: `${id}-ring`, type: "pattern", source: `${id}-corner`, mode: "circular", axis: "Z", count: 4, angle: 360, origin: [0, 0, 0] },
    { id: `${id}-set`, type: "group", members: [`${id}-ring`], operation: "union" },
    { id: `cut-${id}`, type: "combine", target, tool: `${id}-set`, operation: "cut" },
  ];
  return { primitive, operations };
}
// A fan lid's grille stays inside the fan's frame, `rim` mm short of its edge, as the 120 mm one does
// (59.5 of 60), so every hex opens onto the fan and none onto the frame's corners.
export const FAN_GRILLE = { rim: 0.5 };
export const fanGrilleReach = size => fanSpec(size).size[0] / 2 - FAN_GRILLE.rim;
// The fan's four M4 holes through a cut lid, at its frame's pitch: a 90° countersink from the top face
// for the DIN 7991 head (FAN_SINK.mouth, as the stock 120 mm lid's 8.1 mm), flush like the corner screws.
// Top face down on the bed the countersink widens toward the bed: its cone is the 45° overhang limit.
export const FAN_SINK = { hole: 4.3, mouth: 8.1, proud: 0.5 };
function fanSinks(id, position, size) {
  const at = fanSpec(size).pitch / 2, top = position[2] + FRAME.panel, s = FAN_SINK;
  const mouth = s.mouth / 2 + s.proud, tip = s.hole / 2;
  const ring = source => ({ id: `${source}-ring`, type: "pattern", source, mode: "circular", axis: "Z", count: 4, angle: 360, origin: [position[0], position[1], 0] });
  const primitives = [
    { id: `${id}-hole`, kind: "cylinder", parameters: { w: s.hole, d: s.hole, h: FRAME.panel + 2 }, position: [position[0] + at, position[1] + at, position[2] - 1] },
    { id: `${id}-cone`, kind: "cone", parameters: { w: 2 * mouth, d: 2 * mouth, h: mouth - tip, top: tip / mouth }, position: [position[0] + at, position[1] + at, top + s.proud], rotation: [180, 0, 0] },
  ];
  const operations = [ring(`${id}-hole`), ring(`${id}-cone`), { id: `${id}-cuts`, type: "group", members: [`${id}-hole-ring`, `${id}-cone-ring`], operation: "union" }];
  return { primitives, operations, cuts: `${id}-cuts` };
}
function lidSinks(prefix, bottom) {
  const id = `${prefix}lid-sink`, s = LID_SINK, at = BRIDGE.at, top = bottom + FRAME.panel;
  const proud = 0.5, mouth = SCREW_SINK.countersinkDiameter / 2 + proud, tip = s.hole / 2 - 0.3;
  const ring = source => ({ id: `${source}-ring`, type: "pattern", source, mode: "circular", axis: "Z", count: 4, angle: 360, origin: [0, 0, 0] });
  const primitives = [
    { id: `${id}-plug`, kind: "cylinder", parameters: { w: s.plug, d: s.plug, h: s.to - s.from }, position: [at, at, bottom + s.from] },
    { id: `${id}-hole`, kind: "cylinder", parameters: { w: s.hole, d: s.hole, h: FRAME.panel + 2 }, position: [at, at, bottom - 1] },
    // A cone stands on its base: turned over, it narrows from above the face down into the lid.
    { id: `${id}-cone`, kind: "cone", parameters: { w: 2 * mouth, d: 2 * mouth, h: mouth - tip, top: tip / mouth }, position: [at, at, top + proud], rotation: [180, 0, 0] },
  ];
  const operations = [ring(`${id}-plug`), ring(`${id}-hole`), ring(`${id}-cone`),
    { id: `${id}-plugs`, type: "group", members: [`${id}-plug-ring`], operation: "union" },
    { id: `${id}-cuts`, type: "group", members: [`${id}-hole-ring`, `${id}-cone-ring`], operation: "union" }];
  return { primitives, operations, plugs: `${id}-plugs`, cuts: `${id}-cuts` };
}
// The fan lid's grille as hexes like the walls, not the stock rings and spokes. The stock opening
// (61 mm radius) is filled flush with the 2 mm plate, then one honeycomb is cut back through it,
// kept inside `reach` so the opening keeps a 1.5 mm solid rim. The fill's top fuses into the lid's
// top face, so the pattern finds one flat face. The walls' honeycomb (HEX, 8 mm on 10 mm, the 2 mm
// web) gives the fan its open area, about 6000 mm². Top face down the hexes are through holes.
export const LID_GRILLE = { file: "Top-Panel-Fan-120", fill: 61.5, reach: 59.5, plate: 2, width: HEX.width };
export function lidGrillePoints(reach = LID_GRILLE.reach) {
  const row = HEX_ROW, room = reach - LID_GRILLE.width / Math.sqrt(3), points = [];
  const cols = Math.ceil(room / row), rows = Math.ceil(room / HEX.pitch) + 1;
  for (let i = -cols; i <= cols; i++) for (let j = -rows; j <= rows; j++) {
    const x = i * row, y = (j + (i % 2 ? 0.5 : 0)) * HEX.pitch;
    if (Math.hypot(x, y) <= room) points.push([x, y]);
  }
  return points;
}
// The floor's grille: the stock floor's eleven slots (5.2 mm, x within 86.2, y within 76.2) are filled
// flush with its 2 mm field, then the walls' honeycomb is cut through the whole field. The 4 mm rim
// (96 to 106 mm out) stays whole, every hex keeps a 2 mm web to it, and the corner bosses, where the
// cap screws and the feet go through, keep `corner` mm of plain field round their centres. The field
// carries no load (the columns stand on the bottom cap, the feet screw through the corners), so the
// open area is filament saved and air in from under the rack, toward the lid's fan.
export const FLOOR_GRILLE = { slots: [86.2, 76.2], field: 96, corner: 15 };
export function floorGrillePoints() {
  const room = FLOOR_GRILLE.field - 2 - HEX_REACH, c = BRIDGE.at;
  const keep = (x, y) => Math.abs(x) <= room && Math.abs(y) + HEX.width / 2 <= FLOOR_GRILLE.field - 2
    && Math.hypot(Math.abs(x) - c, Math.abs(y) - c) > FLOOR_GRILLE.corner;
  return hexGrid(2 * FLOOR_GRILLE.field, 2 * FLOOR_GRILLE.field, keep);
}
// A stock part trimmed to the bevelled corners, placed in rack coordinates. The lid (accent) gets
// countersunk corner screws, so it needs no bridges.
export function bevelledPlan(file, assetIds, { prefix = "", position = [0, 0, 0], rotation = [0, 0, 0], accent = false, feet = false, fan = 0 } = {}) {
  const id = assetIds[`${file}.step`];
  if (!id) throw new Error(`Missing ${file}.step.`);
  const target = `${prefix}part`, trim = `${prefix}corner-trim`;
  const cap = file === CAP_FILE;
  const operations = [{ id: target, type: "import", assetId: id, position: cap ? [0, 0, 0] : position, rotation: cap ? [0, 0, 0] : rotation }];
  // The outer face whose edge is chamfered round (LID_EDGE): the lid's top face, and the floor's
  // bottom face, the one under the rack. Floor and lid then frame the rack the same way.
  const outer = accent ? { z: position[2] + FRAME.panel, up: true } : feet && isTopPanel(file) ? { z: position[2], up: false } : null;
  const primitives = CORNER.bevel > 0 ? [cornerTrim(trim, 0, outer)] : [];
  if (CORNER.bevel > 0) operations.push({ id: `trim-${trim}`, type: "combine", target, tool: trim, operation: "intersect" });
  if (outer !== null) {
    // The four straight sides: a square box the same clearance outside them, chamfered to meet the
    // same line on that face (2 × clear: it stands off the side and the face).
    const e = LID_EDGE.clear, edge = `${prefix}edge-trim`, size = MICROLAB.footprint + 2 * e;
    primitives.push({ id: edge, kind: "box", parameters: { w: size, d: size, h: LID_EDGE.tool, c: LID_EDGE.chamfer + 2 * e }, position: [position[0], position[1], edgeToolBase(outer)] });
    operations.push({ id: `trim-${edge}`, type: "combine", target, tool: edge, operation: "intersect" });
  }
  if (isTopPanel(file)) {
    const plug = `${prefix}corner-plug`;
    primitives.push({ id: plug, kind: "cylinder", parameters: { w: CORNER_PLUG.diameter, d: CORNER_PLUG.diameter, h: FRAME.panel }, position: [position[0] + CORNER_PLUG.at, position[1] + CORNER_PLUG.at, position[2]] });
    operations.push({ id: `${plug}-ring`, type: "pattern", source: plug, mode: "circular", axis: "Z", count: 4, angle: 360, origin: [position[0], position[1], 0] },
      { id: `${plug}-set`, type: "group", members: [`${plug}-ring`], operation: "union" },
      { id: `join-${plug}`, type: "combine", target, tool: `${plug}-set`, operation: "join" });
    // The four corner bosses hang under the 2 mm field: top face down, they stand up off it.
    const flares = bossFlares(`${prefix}boss-flare`, target, [position[0] + BRIDGE.at, position[1] + BRIDGE.at, position[2] + BOSS.height], [0, 0, -1], { ring: [position[0], position[1], 0] });
    primitives.push(...flares.primitives); operations.push(...flares.operations);
  }
  if (accent) {
    // The accent is the ring round the lid's edge alone, cut from the lid and kept as the inlay. (Hex
    // scales across the top were dropped: they only made the print harder.)
    const inlay = accentInlay(prefix, position[2] + FRAME.panel);
    primitives.push(...inlay.primitives);
    operations.push(...inlay.operations);
    primitives[primitives.findIndex(p => p.id === inlay.id)].name = INLAY_NAME;
    operations.push({ id: `cut-${prefix}accent`, type: "combine", target, tool: inlay.id, operation: "cut", keepTool: true });
    const sinks = lidSinks(prefix, position[2]);
    primitives.push(...sinks.primitives);
    operations.push(...sinks.operations, { id: `join-${sinks.plugs}`, type: "combine", target, tool: sinks.plugs, operation: "join" },
      { id: `cut-${sinks.cuts}`, type: "combine", target, tool: sinks.cuts, operation: "cut" });
    if (file === LID_GRILLE.file) {
      const fill = `${prefix}grille-fill`;
      primitives.push({ id: fill, kind: "cylinder", parameters: { w: 2 * LID_GRILLE.fill, d: 2 * LID_GRILLE.fill, h: LID_GRILLE.plate },
        position: [position[0], position[1], position[2] + FRAME.panel - LID_GRILLE.plate] });
      operations.push({ id: `join-${fill}`, type: "combine", target, tool: fill, operation: "join" },
        { id: `${prefix}grille`, type: "holePattern", target, face: "+z", shape: "hex", width: LID_GRILLE.width, layout: { type: "points", points: lidGrillePoints(), up: "+y" } });
    } else if (fan) {
      // Another fan size in the slotted top: its slots filled flush with the 2 mm field, as the floor's
      // are, then the same honeycomb cut back inside the fan's frame and its four countersunk M4 holes.
      const fill = `${prefix}grille-fill`, [sx, sy] = FLOOR_GRILLE.slots, points = lidGrillePoints(fanGrilleReach(fan));
      primitives.push({ id: fill, kind: "box", parameters: { w: 2 * sx + 1, d: 2 * sy + 1, h: LID_GRILLE.plate },
        position: [position[0], position[1], position[2] + FRAME.panel - LID_GRILLE.plate] });
      operations.push({ id: `join-${fill}`, type: "combine", target, tool: fill, operation: "join" });
      for (let k = 0; k * VENT.max < points.length; k++) operations.push({ id: `${prefix}grille${k ? `-${k + 1}` : ""}`, type: "holePattern", target, face: "+z", shape: "hex", width: LID_GRILLE.width,
        layout: { type: "points", points: points.slice(k * VENT.max, (k + 1) * VENT.max), up: "+y" } });
      const holes = fanSinks(`${prefix}fan-sink`, position, fan);
      primitives.push(...holes.primitives);
      operations.push(...holes.operations, { id: `cut-${holes.cuts}`, type: "combine", target, tool: holes.cuts, operation: "cut" });
    }
  }
  if (cap) {
    operations.push(capSinks(`${prefix}cap-sinks`, target));
    const bores = capFlangeBores(prefix, target);
    primitives.push(bores.primitive);
    operations.push(...bores.operations);
  }
  if (feet) {
    if (cap) {
      const seats = footNutSeats(prefix, target);
      primitives.push(...seats.primitives);
      operations.push(...seats.operations);
    }
    // Through the floor's web or the cap's plate and boss; nothing else of either part stands there.
    const holes = feetTool(prefix, (cap ? 0 : position[2]) - 1, 10);
    primitives.push(holes.primitive);
    operations.push(...holes.operations, { id: `cut-${holes.tool}`, type: "combine", target, tool: holes.tool, operation: "cut" });
  }
  if (feet && isTopPanel(file)) {
    const fill = `${prefix}floor-fill`, [sx, sy] = FLOOR_GRILLE.slots, points = floorGrillePoints();
    primitives.push({ id: fill, kind: "box", parameters: { w: 2 * sx + 1, d: 2 * sy + 1, h: LID_GRILLE.plate },
      position: [position[0], position[1], position[2] + FRAME.panel - LID_GRILLE.plate] });
    operations.push({ id: `join-${fill}`, type: "combine", target, tool: fill, operation: "join" });
    for (let k = 0; k * VENT.max < points.length; k++) operations.push({ id: `${prefix}floor-grille${k ? `-${k + 1}` : ""}`, type: "holePattern", target, face: "+z", shape: "hex", width: HEX.width,
      layout: { type: "points", points: points.slice(k * VENT.max, (k + 1) * VENT.max), up: "+y" } });
  }
  if (!accent && isTopPanel(file)) {
    const bridge = bridgeTool(prefix, [position[2]]);
    primitives.push(bridge.primitive);
    operations.push(...bridge.operations, { id: `cut-${bridge.tool}`, type: "combine", target, tool: bridge.tool, operation: "cut" });
  }
  if (cap && (position.some(Boolean) || rotation.some(Boolean))) {
    operations.push({ id: `${prefix}place-cap`, type: "transform", target, position, rotation, relative: false });
  }
  return { name: `Microlab ${file} · bevelled${accent ? ", accent groove" : ""}`.slice(0, 80), mode: "advanced", source: source("bevelledPlan"), primitives, operations };
}
// No key in the strip groove: the cap's face already holds the strip, the sockets align the cap, and
// four keys at the slide fit on top of the seat-fit sleeves would over-constrain it for a less accurate
// printer.
// Two fits per side for printed parts that go into each other, per filament, read off the Dovetail
// fit gauge: `slide`, the tightest groove its key slides into on the first try, sizes the corner strip,
// which slides the column's whole length; `seat`, the tightest it can be pressed into, sizes the column
// sleeves, 19 mm in a cap and put together once. `measured` stays false until a gauge printed in it says so.
export const MATERIALS = {
  // Sliding fit (corner strip in the column groove, lid accent): 0.2 mm in total, 0.1 mm per side,
  // confirmed by the user on printed parts (2026-12-07). The first dovetail gauge pointed lower (PETG
  // 0.05 to 0.075, PLA 0.05 per side); the seat fits keep those gauge values.
  petg: { name: "PETG", slide: 0.1, seat: 0.05, measured: true },
  pla: { name: "PLA", slide: 0.1, seat: 0.05, measured: true },
  plaPlus: { name: "PLA+", slide: 0.1, seat: 0.1, measured: false },
};
// ponytail: one material for the whole module, set before building plans; pass it into each plan
// instead if two materials ever have to build side by side.
export const PRINT = { material: "petg" };
export function printFit(kind = "slide") {
  const material = MATERIALS[PRINT.material];
  if (!material) throw new Error(`Unknown material ${PRINT.material}.`);
  return material[kind];
}
// The corner fill as its own strip, so its bevel can print face down on the bed while the column
// prints upright. It slides down a dovetail groove in the column's solid 5 x 5 mm outer corner and
// the caps hold it at both ends. Sizes follow the 3d-model print rules for the X2D, 0.4 mm, PLA:
// the material's fit per side (MATERIALS, read off the Dovetail fit gauge), a 2.0 mm neck (free-standing tab minimum), and at least 1.1 mm
// of column wall beside the groove. `u` runs from the column's outer corner along the diagonal into
// it, `v` across. The neck runs to `neckDepth`, flares to the head by `flareDepth` (about 32 degrees
// from vertical when the strip prints bevel down) and stops at `depth`. `headGrowth` narrows the groove's
// head against overprinting. It was 0.6 from one measurement (4.00 for 3.40), but that drew the head
// 2.5 mm wide for a 3.0 mm key, so nothing could slide in. Back at 0: measure the printed groove before
// compensating again.
// `play`: extra per side on the printed strip only, the groove keeps `clearance`. At 0.1 mm per side
// in all the 4U strip would not go into a printed column (2026-12-08); 0.3 per side, 0.6 mm in all.
export const STRIP = { get clearance() { return printFit(); }, play: 0.2, headGrowth: 0, neck: 2, head: 3, neckDepth: 2.8, flareDepth: 3.6, depth: 4.6 };
const COLUMN_FACE = -(FRAME.columnCentre + 10); // the column's outer faces, -101.8 for the (-X, -Y) corner
// Dovetail outline in rack XY for the (-X, -Y) corner, every edge moved out by `grow`: a true
// offset, so the slanted flanks keep the full clearance too, not just the flats.
// `at` places a (u, v) point, by default on the (-X, -Y) column's corner diagonal; the offset is
// taken after it, which is the same thing because `at` keeps distances.
const cornerAt = (u, v) => [COLUMN_FACE + (u + v) * Math.SQRT1_2, COLUMN_FACE + (u - v) * Math.SQRT1_2];
function dovetail(grow, start, head = STRIP.head, at = cornerAt) {
  const s = STRIP, n = s.neck / 2, h = head / 2;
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
// One rack's corner strip, `units` high, from the bottom cap's top face to the top cap, laid bevel face
// down on the bed as the fit test prints it. Longer than 240 mm (the 6U's 267.7) it also turns 45
// degrees about Z, corner to corner on the X2D's 256 mm plate.
export function cornerStripPrintPlan(units) {
  const bottom = FRAME.capHeight, length = FRAME.slotBase + units * MICROLAB.unit + FRAME.capGap - bottom;
  const plan = cornerStripPlan({ bottom, length, clearance: STRIP.clearance + STRIP.play });
  const move = (position, rotation = [0, 0, 0]) => ({ id: `place-strip-${plan.operations.length}`, type: "transform", target: "strip", position, rotation, relative: true });
  plan.operations = [];
  // Bevel face down, as in calibrationPlan: a quarter turn about Z, then about X, then onto the bed.
  plan.operations.push(move([0, 0, 0], [0, 0, 45]));
  plan.operations.push(move([0, 0, 0], [90, 0, 0]));
  plan.operations.push(move([0, bottom + length / 2, (MICROLAB.footprint - CORNER.bevel) / 2 * Math.SQRT2]));
  if (length > 240) plan.operations.push(move([0, 0, 0], [0, 0, 45]));
  return { ...plan, name: `Microlab corner strip · ${units}U, bevel down`, source: source("cornerStripPrintPlan") };
}
// A 30 mm fit test: a slice of the real column with the groove cut, and a strip of the same length,
// both in rack pose. Print the column slice upright and the strip bevel face down, then slide them.
// `offsets` place the three test strips around the material's fit, per side: the tighter, the shorter.
export const COUPON = { length: 30, bottom: 80, offsets: [-0.05, 0, 0.05] };
// `length` mm of the real column from `bottom` up, in rack pose, with the dovetail groove cut.
function columnSlice(prefix, asset, bottom, length) {
  const centre = -FRAME.columnCentre;
  return {
    sketches: [{ id: `${prefix}groove-profile`, plane: "XY", origin: [0, 0, bottom - 1], profile: { type: "polygon", points: dovetail(STRIP.clearance, -2, STRIP.head - STRIP.headGrowth) } }],
    features: [{ id: `${prefix}groove`, type: "extrude", sketch: `${prefix}groove-profile`, distance: length + 2 }],
    primitives: [{ id: `${prefix}window`, kind: "box", parameters: { w: 24, d: 24, h: length }, position: [centre, centre, bottom] }],
    operations: [
      { id: `${prefix}column`, type: "import", assetId: asset, position: [centre, centre, FRAME.columnBase] },
      { id: `keep-${prefix}window`, type: "combine", target: `${prefix}column`, tool: `${prefix}window`, operation: "intersect" },
      { id: `cut-${prefix}groove`, type: "combine", target: `${prefix}column`, tool: `${prefix}groove`, operation: "cut" },
    ],
  };
}
export function cornerCouponPlan(assetIds, file = COLUMN_4U_FILE) {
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
// `crest`: the groove's two lips end in a knife edge at the roof, its mouth wall upright and the outer
// face at 45 degrees, so their top mm is narrower than a 0.4 mm nozzle lays a line. The bed box also
// cuts them level `crest` mm under the roof corner: the mouth is 2.2 mm wide, so each lip keeps a 1.0 mm
// top, two lines (print-design: walls of whole lines). The dovetail flares from 2.2 mm under the corner,
// so the cut leaves it whole, and the corner strip's 6.9 mm bevel covers the 4.4 mm of lips.
// `bottom` and `length`: the coupon's slice, 16 mm round the seat at 80.725 mm, its 11.15 mm mouth with
// 2.4 mm of wall to each cut end: nothing but the seats, the groove and the feet are being tested.
export const LYING = { bottom: 72.725, length: 16, foot: 4.4, crest: 2.1 };
// Roof up, a rack point (x, y) of the (-X, -Y) column sits (x + y) / -root 2 high. A level cut at
// height Z crosses a leg end (x = face + 20, inner face y = face + 5) over root 2 (root 2 Z + 2 face + 25).
const footHeight = (foot = LYING.foot) => (-(2 * COLUMN_FACE + 25) + foot * Math.SQRT1_2) * Math.SQRT1_2;
// Over the feet, the roof corner (face, face) stands -root 2 face - footHeight high; the lips are cut `crest` under it.
export const crestHeight = (foot = LYING.foot) => -Math.SQRT2 * COLUMN_FACE - footHeight(foot) - LYING.crest;
// The whole column in that pose, as the lying test print lays its slice: its layers then run along
// the column, so a rack pushed sideways bends the column along its layers, not across them
// (print-design: load along the layers). Longer than 240 mm (the 6U) it also turns 45 degrees about
// Z to lie corner to corner on the 256 mm plate.
export function columnPrintPlan(file, assetIds, { prefix = "", mounted = false, magnet } = {}) {
  const column = MICROLAB.columns.find(entry => `${entry.file}.step` === file || entry.file === file);
  const plan = columnPlan(file, assetIds, { prefix, panelTraps: !column.snapSeats, capTrapEnds: [], magnet });
  const target = `${prefix}column`, bed = `${prefix}column-bed`, centre = FRAME.columnBase + column.length / 2;
  if (column.snapSeats) {
    const seats = columnSnapSeats(prefix, target, assetIds[M3_SNAP_SEAT_FILE]);
    plan.primitives.push(...seats.primitives);
    plan.operations.push(...seats.operations);
  }
  const move = (position, rotation = [0, 0, 0]) => ({ id: `${prefix}place-column-${plan.operations.length}`, type: "transform", target, position, rotation, relative: true });
  plan.operations.push(move([0, 0, 0], [0, 0, 45]));
  plan.operations.push(move([0, 0, 0], [-90, 0, 0]));
  plan.operations.push(move([0, -centre, -footHeight()]));
  plan.primitives.push({ id: bed, kind: "box", parameters: { w: 40, d: column.length + 2, h: crestHeight() }, position: [0, 0, 0] });
  plan.operations.push({ id: `keep-${bed}`, type: "combine", target, tool: bed, operation: "intersect" });
  if (mounted) {
    plan.operations.push(move([0, centre, footHeight()]));
    plan.operations.push(move([0, 0, 0], [90, 0, 0]));
    plan.operations.push(move([0, 0, 0], [0, 0, -45]));
  }
  else if (column.length > 240) plan.operations.push(move([0, 0, 0], [0, 0, 45]));
  return { ...plan, name: rackPrintName(plan.name), source: source("columnPrintPlan") };
}

export function minirackPartPlan(part, assetIds, placement = {}) {
  const plan = part.column
    ? columnPrintPlan(part.file, assetIds, placement)
    : bevelledPlan(part.file, assetIds, { ...placement, feet: part.feet });
  return { ...plan, name: rackPrintName(part.id) };
}

export function m3SnapFramePlan() {
  const profile = (id, z, width, height, radius) => ({ id, plane: "XY", origin: [0, 0, z], profile: { type: "roundedRect", width, height, radius } });
  const sketches = [profile("frame-bed", 0, 7.4, 9.4, 0.7), profile("frame-wall", 0.45, 8.2, 10.2, 1.1),
    profile("frame-top", 2.55, 8.2, 10.2, 1.1),
    { id: "frame-nut", plane: "XY", origin: [0, 0, -0.4], profile: { type: "regularPolygon", sides: 6, acrossFlats: NUT_TRAP.flats, rotation: 30 } },
    { id: "frame-rib", plane: "YZ", origin: [-3, 0, 0], profile: { type: "polygon", points: [[4.8, 0.5], [5.1, 0.5], [5.3, 0.88], [5.31, 1], [5.27, 1.11], [5.1, 1.41], [4.8, 1.41]] } },
    // Both ramps keep the retention bump printable and let the nut pass in either direction.
    { id: "frame-nut-retainer", plane: "XZ", origin: [0, 1.1, 0], profile: { type: "polygon", points: [[3.05, 1.1], [2.85, 1.1], [2.55, 1.65], [2.55, 1.87], [2.85, 2.38], [3.05, 2.38]] } }];
  const features = [{ id: "frame", name: "M3 floorless snap frame", type: "loft", sections: ["frame-bed", "frame-wall", "frame-top"], ruled: true },
    { id: "hex-tool", type: "extrude", sketch: "frame-nut", distance: 3.8 },
    { id: "retainer", type: "extrude", sketch: "frame-nut-retainer", distance: 2.2 },
    ...["rib-a", "rib-b"].map(id => ({ id, type: "extrude", sketch: "frame-rib", distance: 6 }))];
  const operations = [{ id: "cut-hex", type: "combine", target: "frame", tool: "hex-tool", operation: "cut" },
    { id: "flip-rib", type: "transform", target: "rib-b", rotation: [0, 0, 180], relative: true },
    ...["rib-a", "rib-b", "retainer"].map(tool => ({ id: `join-${tool}`, type: "combine", target: "frame", tool, operation: "join" }))];
  return { name: "m3-snap-frame-v1", mode: "advanced", source: source("m3SnapFramePlan"), sketches, features, operations };
}

// Test prints, laid out on one plate in the pose each piece prints in, so they can go to the
// printer as they are. `corner`: the corner fit test, column slice upright and strip bevel face
// down. `nut`: a slice of the column wall around one screw hole and its hex trap, printed upright
// like the column (the trap's corner points up, so it needs no support), and a 4 mm plate with the
// panel's 3.2 mm hole, to try the real M3 x 10 screw, plate, wall and nut stack.
export const CALIBRATION = {
  fit: { name: "Dovetail fit gauge", note: "an 8 mm bar with 7 dovetail grooves, 0.05 to 0.20 mm per side in 0.025 steps, tightest at the notched end, and one 12 mm key printed like the strip: the tightest groove the key slides through is STRIP.clearance. About 3 g" },
  corner: { name: "Corner strip fit", note: "30 mm column slice and three strips: 25 mm = the material's fit less 0.05, 30 mm = the fit, 35 mm = the fit plus 0.05 mm per side" },
  joint: { name: "Column joint", note: "the 4U column's bottom 50 mm, the cap socket and a 30 mm strip. Add one M3 snap frame to check the seat fit, strip fit and M3 × 10 screw. About 25 g" },
  lying: { name: "Column lying, roof up", note: "16 mm of the 4U column round one seat row, in its print pose, the groove lips cut level. Check the strip groove, and that both M3 snap seats print their 45 degree ceiling clean and take an M3 snap frame with its nut." },
  lyingTurned: { name: "Column lying, seats turned", note: "the lying slice with both M3 snap seats a quarter turn about the bore, on narrow feet: an 8.4 mm bridge on the STEP's own entry ramp instead of the 10.2 mm one on the 0.6 mm lead-in. Print it beside the lying slice and compare the mouth edge nearest the corner, that an M3 snap frame goes in turned with its nut, and how the mouth's far edge, 0.2 mm over the bed, comes out." },
  feet: { name: "Rubber foot mount", note: "one foot point of the floor and the bottom cap, 4.5 mm holes and the M4 nut seat: fit the foot, M4 × 20 screw and nut" },
  nut: { name: "Nut trap and screw", note: "column wall with one hex trap and a 4 mm panel plate: M3 nut and M3 × 10" },
  lid: { name: "Lid accent inlay", note: "a 40 mm corner of the lid, top face down as the lid prints, with its countersunk corner screw and the accent ring in its first 3 layers: assemble the two bodies in the slicer, give the inlay the accent filament, and check the edge is clean and the colour covers. About 7 g" },
  tolerance: { name: "Tolerance plate", note: "one 4 mm plate for every fit not measured yet, each size engraved beside it: magnet pockets 4.1 to 4.5, M3 nut traps 5.5 to 5.9 across flats, M3 holes 3.2 to 3.5 and M4 holes 4.3 and 4.5, and the cable notch with a grommet printed beside it. Tell which size fits best in each row. About 20 g" },
  connector: { name: "Back connector cutouts", note: "a 1.6 mm plate like the cable panel's field, outer face down: the IEC C14 inlet with switch and fuse lying on its side in 46.5 × 27, 47 × 27.5 and 47.5 × 28 mm cutouts, and an RJ45 keystone in 14.5 × 16, 14.8 × 16.3 and 15.1 × 16.6 mm. Snap each in from the outer face: which one clicks and holds without play? If none takes the inlet, measure its body behind the flange. About 20 g" },
  magnet: { name: "Magnet pockets", note: "a plate (shell side, pockets up) and a 5 mm wall (column side, pockets sideways), each with 4.1, 4.2, 4.3, 4.4 and 4.5 mm pockets 1.8 mm deep, smallest at the notched end: the tightest one the magnet still goes into" },
};
// The material fit gauge: the corner strip's dovetail without the column, so it costs a few grams and
// no STEP. The grooves stand upright like the column's, with its head compensation; the key stands
// on a 2 mm base with its head up, so its flanks overhang about 32 degrees as the strip's do.
export const FIT_GAUGE = { fits: [0.05, 0.075, 0.1, 0.125, 0.15, 0.175, 0.2], pitch: 7, height: 8, depth: 8, key: 12, base: 2, baseWidth: 8 };
export function fitGaugePlan(x = 0) {
  const g = FIT_GAUGE, w = g.pitch * g.fits.length + 4, face = -g.depth / 2, n = g.baseWidth / 2;
  // One comb-shaped cutter for all the grooves (a plan takes 12 sketches at most): each groove's
  // outline in turn, joined 2 mm outside the bar's face, where the cutter meets nothing.
  const comb = g.fits.flatMap((fit, i) => dovetail(fit, -2, STRIP.head - STRIP.headGrowth, (u, v) => [x + 2 + g.pitch * (i + 0.5) + v, face + u]));
  comb.push([x + w + 1, face - 3], [x - 1, face - 3]);
  const sketches = [{ id: "fit-grooves-profile", plane: "XY", origin: [0, 0, -1], profile: { type: "polygon", points: comb } }];
  const features = [{ id: "fit-grooves", name: "Grooves, 0.05 to 0.20 mm", type: "extrude", sketch: "fit-grooves-profile", distance: g.height + 2 }];
  const operations = [{ id: "cut-fit-grooves", type: "combine", target: "fit-bar", tool: "fit-grooves", operation: "cut" }];
  const primitives = [
    { id: "fit-bar", name: "Dovetail fit gauge, 0.05 to 0.20 mm", kind: "box", parameters: { w, d: g.depth, h: g.height }, position: [x + w / 2, 0, 0] },
    { id: "fit-bar-notch", kind: "box", parameters: { w: 3, d: 3, h: g.height + 2 }, position: [x, g.depth / 2, -1], rotation: [0, 0, 45] },
  ];
  operations.push({ id: "cut-fit-bar-notch", type: "combine", target: "fit-bar", tool: "fit-bar-notch", operation: "cut" });
  // The key's outline in the XZ plane, u up from the base's top, closed through the base.
  const kx = x + w + 4 + n, at = (u, v) => [kx + v, g.base + u], key = dovetail(0, 0, STRIP.head, at);
  sketches.push({ id: "fit-key-profile", plane: "XZ", origin: [0, 0, 0], profile: { type: "polygon", points: [...key, at(0, n), at(-g.base, n), at(-g.base, -n), at(0, -n)] } });
  features.push({ id: "fit-key", name: "Fit gauge key", type: "extrude", sketch: "fit-key-profile", mode: "sym", distance: g.key });
  return { width: kx + n - x, sketches, features, primitives, operations };
}
// The Lid accent inlay set: how much of the lid's corner it keeps.
export const LID_COUPON = { size: 40 };
// The test sets that need no column and take rows of their own under the others.
const THIRD_ROW = ["lid", "connector"];
// The Tolerance plate: every fit the rack still takes from a starting value, on one 4 mm plate (the
// panels' thickness), printed flat, each size engraved under its feature. Rows from the top: magnet
// pockets (MAGNET.hole), open upward as in a shell; M3 nut traps (NUT_TRAP.flats), as deep as the
// column's; M3 screw holes (SCREW_CLEARANCE) and M4 foot holes (FEET.hole), through. At the right end the
// cable notch, cut from the top edge as in the cable panel, with a grommet printed beside the plate.
export const TOLERANCE = { get magnets() { return MAGNET_FITS; }, nuts: [5.5, 5.6, 5.7, 5.8, 5.9], holes: [3.2, 3.3, 3.4, 3.5, 4.3, 4.5],
  // print-design, engraving: 0.6 mm deep, but 3.5 mm tall, not 5: a four-character size at 5 mm would
  // run into its neighbour at the 13 mm pitch. Ironing the top surface keeps them readable.
  pitch: 13, rows: [14, 1, -12], label: { size: 3.5, depth: 0.6, below: 6 }, size: [110, 41], top: 19 };
function tolerancePlan(x, y = 0) {
  const t = TOLERANCE, h = FRAME.panel, [W, D] = t.size, left = x - W / 2 + 7, col = i => left + i * t.pitch;
  const cx = x, cy = y + t.top - D / 2, primitives = [{ id: "tolerance-plate", name: "Tolerance plate", kind: "box", parameters: { w: W, d: D, h }, position: [cx + 0, cy, 0] }];
  const tools = [];
  const add = (id, part) => { primitives.push({ id, ...part }); tools.push(id); };
  const label = (id, text, px, py) => add(`${id}-label`, { kind: "text", parameters: { text, size: t.label.size, h: 1 }, position: [px, py - t.label.below, h - t.label.depth] });
  t.magnets.forEach((d, i) => { add(`tolerance-magnet-${i + 1}`, { kind: "cylinder", parameters: { w: d, d, h: MAGNET.depth + 1 }, position: [col(i), y + t.rows[0], h - MAGNET.depth] }); label(`tolerance-magnet-${i + 1}`, String(d), col(i), y + t.rows[0]); });
  t.nuts.forEach((f, i) => { const c = f * 2 / Math.sqrt(3);
    add(`tolerance-nut-${i + 1}`, { kind: "prism", parameters: { w: c, d: c, h: NUT_TRAP.depth + 1, sides: 6 }, position: [col(i), y + t.rows[1], h - NUT_TRAP.depth] }); label(`tolerance-nut-${i + 1}`, f.toFixed(1), col(i), y + t.rows[1]); });
  t.holes.forEach((d, i) => { add(`tolerance-hole-${i + 1}`, { kind: "cylinder", parameters: { w: d, d, h: h + 2 }, position: [col(i), y + t.rows[2], -1] }); label(`tolerance-hole-${i + 1}`, d.toFixed(1), col(i), y + t.rows[2]); });
  // The cable notch: a corner-up hex centred on the plate's top edge (unturned, a corner points along Y).
  const notchX = x + W / 2 - 19, corners = CABLE.width * 2 / Math.sqrt(3);
  add("tolerance-notch", { kind: "prism", parameters: { w: corners, d: corners, h: h + 2, sides: 6 }, position: [notchX, y + t.top, -1] });
  const grommet = grommetPlan(x + W / 2 + 6 + CABLE.width / 2 + GROMMET.flange);
  // The grommet is drawn at y 0 with its open side up; move it level with the plate's top edge.
  const operations = [{ id: "tolerance-cuts", type: "group", members: tools, operation: "union" },
    { id: "cut-tolerance-cuts", type: "combine", target: "tolerance-plate", tool: "tolerance-cuts", operation: "cut" }, ...grommet.operations,
    { id: "place-tolerance-grommet", type: "transform", target: "grommet", position: [0, y + t.top, 0], rotation: [0, 0, 0], relative: true }];
  return { bodies: ["tolerance-plate", "grommet"], sketches: grommet.sketches, features: grommet.features, primitives: [...primitives, ...grommet.primitives], operations,
    width: W + 12 + CABLE.width + 2 * GROMMET.flange };
}
// The Back connector coupon: cutouts for an IEC C14 inlet with switch and fuse and for RJ45
// keystones, in the cable panel's 1.6 mm field (PLATE.field), the panel thickness their snap
// latches are made for. Nothing is measured: the C14 sizes bracket the usual 47 × 27.5 mm snap-in
// cutout, lying on its side (standing, the module is taller than the 1U panel), and the keystone
// ones the standard 14.5 × 16 mm. One column per size step, the inlet above the keystone. A rim 6
// lines wide (PLATE.rim) rises to the panel's 4 mm round the edge to keep the plate flat; it takes
// no load, so it stands without a root gusset. Printed outer face down like the shells, so each
// flange seats on the bed face: print-design, bed edges, wants a 45 degree chamfer there, but a box
// cannot taper, so each cutout opens `relief` wider for its first `relief` mm instead.
export const CONNECTOR = { c14: [[46.5, 27], [47, 27.5], [47.5, 28]], keystone: [[14.5, 16], [14.8, 16.3], [15.1, 16.6]],
  pitch: 54, size: [170, 78], relief: 0.4, label: { size: 5, depth: 0.6 } };
function connectorCouponPlan(x, top) {
  const c = CONNECTOR, [W, D] = c.size, cx = x + W / 2, cy = top - D / 2, h = FRAME.panel, f = PLATE.field;
  const primitives = [{ id: "connector-plate", name: "Back connector cutouts", kind: "box", parameters: { w: W, d: D, h }, position: [cx, cy, 0] },
    { id: "connector-field", kind: "box", parameters: { w: W - 2 * PLATE.rim, d: D - 2 * PLATE.rim, h }, position: [cx, cy, f] }];
  const tools = ["connector-field"], add = (id, part) => { primitives.push({ id, ...part }); tools.push(id); };
  const cut = (id, [w, d], px, py, text) => {
    add(id, { kind: "box", parameters: { w, d, h: h + 2 }, position: [px, py, -1] });
    add(`${id}-relief`, { kind: "box", parameters: { w: w + 2 * c.relief, d: d + 2 * c.relief, h: c.relief + 1 }, position: [px, py, -1] });
    add(`${id}-label`, { kind: "text", parameters: { text, size: c.label.size, h: 1 }, position: [px, py - d / 2 - c.label.size / 2 - 2, f - c.label.depth] });
  };
  const size = ([w, d]) => `${w}x${d}`; // "×" is not in every engraving font
  c.c14.forEach((s, i) => cut(`connector-c14-${i + 1}`, s, cx + (i - 1) * c.pitch, cy + D / 2 - PLATE.rim - 4 - s[1] / 2, size(s)));
  c.keystone.forEach((s, i) => cut(`connector-keystone-${i + 1}`, s, cx + (i - 1) * c.pitch, cy - 15, size(s)));
  return { primitives, operations: [{ id: "connector-cuts", type: "group", members: tools, operation: "union" },
    { id: "cut-connector-cuts", type: "combine", target: "connector-plate", tool: "connector-cuts", operation: "cut" }] };
}
// The Column joint test set: how much of the column it keeps, and its strip's length.
export const JOINT = { length: 50, strip: 30 };
// Pocket sizes the magnet coupon tries, around MAGNET.hole, smallest first.
export const MAGNET_FITS = [-0.2, -0.1, 0, 0.1, 0.2].map(step => Math.round((MAGNET.hole + step) * 100) / 100);
const HOLE_ROW = FRAME.slotBase + PANEL.pitchZ / 2;
const CALIBRATION_ROW = 45; // mm between the plate's two rows // centre of the first panel screw row
// The back connector coupon is a print of its own: the other tests already fill most of one plan's
// primitives, so "all" leaves it out, and with too many others it asks to be printed alone.
export function calibrationPlan(assetIds, ids = Object.keys(CALIBRATION).filter(id => !["connector", "lyingTurned"].includes(id)), file = COLUMN_4U_FILE) {
  const asset = assetIds[`${file}.step`];
  if (!asset && ids.some(id => !["fit", "lid", "tolerance", "connector"].includes(id))) throw new Error(`Missing ${file}.step.`);
  if (!ids.length || ids.some(id => !CALIBRATION[id])) throw new Error("Choose at least one test print.");
  const centre = -FRAME.columnCentre, plan = { name: "Microlab test prints", mode: "advanced", sketches: [], features: [], primitives: [], operations: [] };
  const move = (target, position, rotation = [0, 0, 0], relative = true) => plan.operations.push({ id: `place-${target}-${plan.operations.length}`, type: "transform", target, position, rotation, relative });
  let x = 0;
  if (ids.includes("fit")) {
    const gauge = fitGaugePlan(x);
    for (const key of ["sketches", "features", "primitives", "operations"]) plan[key].push(...gauge[key]);
    x += gauge.width + 10;
  }

  if (ids.includes("tolerance")) {
    // A row of its own under the others, as wide as the plate and its grommet.
    // The connector coupon runs deeper than a row: it takes the next one too.
    const rows = (ids.some(id => !THIRD_ROW.includes(id) && id !== "tolerance") ? 2 : 0) + (ids.some(id => THIRD_ROW.includes(id)) ? 1 : 0) + (ids.includes("connector") ? 1 : 0);
    const set = tolerancePlan(TOLERANCE.size[0] / 2, -rows * CALIBRATION_ROW - (rows ? TOLERANCE.top : 0));
    for (const key of ["sketches", "features", "primitives", "operations"]) plan[key].push(...set[key]);
  }
  if (ids.includes("lid")) {
    // A 40 mm corner of the lid as it prints, with its inlay, on a row of its own: both bodies cut off
    // square and turned top face down together (a half turn about X takes (x, y, z) to (x, -y, -z)).
    const c = LID_COUPON, corner = MICROLAB.footprint / 2 - c.size / 2;
    const lid = bevelledPlan(LID_GRILLE.file, assetIds, { prefix: "lid-", accent: true });
    const row = ids.some(id => !THIRD_ROW.includes(id)) ? -2 * CALIBRATION_ROW : 0;
    const x0 = c.size / 2;
    // The fan grille is in the middle of the lid, outside the corner: its hole pattern would find no face.
    plan.primitives.push(...lid.primitives);
    plan.operations.push(...lid.operations.filter(op => op.type !== "holePattern"));
    plan.primitives.push({ id: "lid-window", kind: "box", parameters: { w: c.size, d: c.size, h: FRAME.panel + 2 }, position: [corner, corner, -1] });
    plan.operations.push({ id: "keep-lid-inlay-window", type: "combine", target: "lid-accent-inlay", tool: "lid-window", operation: "intersect", keepTool: true },
      { id: "keep-lid-window", type: "combine", target: "lid-part", tool: "lid-window", operation: "intersect" });
    for (const target of ["lid-part", "lid-accent-inlay"]) {
      move(target, [0, 0, 0], [180, 0, 0]);
      move(target, [x0 - corner, row - c.size / 2 + corner, FRAME.panel]);
    }
  }

  if (ids.includes("connector")) {
    // On the lid's row, after the lid corner when both print, its top edge level with the lid's.
    const row = ids.some(id => !THIRD_ROW.includes(id)) ? -2 * CALIBRATION_ROW : 0;
    const set = connectorCouponPlan(ids.includes("lid") ? LID_COUPON.size + 10 : 0, row);
    plan.primitives.push(...set.primitives); plan.operations.push(...set.operations);
  }
  if (ids.includes("corner")) {
    const coupon = cornerCouponPlan(assetIds, file);
    for (const key of ["sketches", "features", "primitives", "operations"]) plan[key].push(...coupon[key]);
    move("coupon-column", [-centre + x, -centre, -COUPON.bottom]);
    // Three fits against the same groove, told apart by length: the tighter, the shorter.
    for (const [fit, offset] of COUPON.offsets.map((step, i) => [Math.round((STRIP.clearance + step) * 1000) / 1000, i])) {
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
  // `lyingTurned`: the same slice with each seat a quarter turn about its bore (SEAT_TURNED).
  for (const [id, p, turned] of [["lying", "lying-", false], ["lyingTurned", "turned-", true]]) {
    if (!ids.includes(id)) continue;
    const length = LYING.length, slice = columnSlice(p, asset, LYING.bottom, length), foot = turned ? SEAT_TURNED.foot : LYING.foot;
    for (const key of ["sketches", "features", "primitives", "operations"]) plan[key].push(...slice[key]);
    // The 4U column's real snap seats, one on each leg at the third panel row (80.7 mm, the middle of
    // the slice), so the seat's 45 degree ceiling prints as the column prints it.
    if (file === COLUMN_4U_FILE) {
      const seats = columnSnapSeats(p, `${p}column`, assetIds[M3_SNAP_SEAT_FILE], [["coupon", M3_FIRST_PANEL_ROW + 2 * PANEL.pitchZ, 1]], { turned });
      plan.primitives.push(...seats.primitives);
      plan.operations.push(...seats.operations);
    }
    // Roof up: a quarter turn about Z points the corner along -Y, a quarter turn back about X points it up
    // and lays the column's length along Y. Then the foot plane drops to the bed and is cut level.
    move(`${p}column`, [0, 0, 0], [0, 0, 45]);
    move(`${p}column`, [0, 0, 0], [-90, 0, 0]);
    move(`${p}column`, [x + 15, -(LYING.bottom + length / 2), -footHeight(foot)]);
    plan.primitives.push({ id: `${p}bed`, kind: "box", parameters: { w: 40, d: length + 2, h: crestHeight(foot) }, position: [x + 15, 0, 0] });
    plan.operations.push({ id: `keep-${p}bed`, type: "combine", target: `${p}column`, tool: `${p}bed`, operation: "intersect" });
    x += 40;
  }
  if (ids.includes("nut")) {
    // The wall along X between the corner and the column's open end, around the hole at x = -89.3.
    const hole = -PANEL.spanX / 2, w = 15, h = 18;
    plan.primitives.push({ id: "nut-window", kind: "box", parameters: { w, d: 6, h }, position: [hole, COLUMN_FACE + 2.9, HOLE_ROW - h / 2] });
    plan.operations.push(
      { id: "nut-column", type: "import", assetId: asset, position: [centre, centre, FRAME.columnBase] },
      { id: "keep-nut-window", type: "combine", target: "nut-column", tool: "nut-window", operation: "intersect" });
    const trap = trapCut("nut-trap", "nut-column", { normal: "-y", z: HOLE_ROW });
    plan.primitives.push(...trap.primitives);
    plan.operations.splice(plan.operations.length - 1, 0, ...trap.operations);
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
    // Fit the rubber foot, M4 x 20 and nut through both to check the screw length.
    const part = file => { const id = assetIds[`${file}.step`]; if (!id) throw new Error(`Missing ${file}.step.`); return id; };
    const at = BRIDGE.at, size = 26, holes = feetTool("feet-", -1, 10), bridge = bridgeTool("feet-", [0]);
    const seats = footNutSeats("feet-", "feet-cap");
    plan.primitives.push(holes.primitive, bridge.primitive, ...seats.primitives,
      { id: "feet-floor-window", kind: "box", parameters: { w: size, d: size, h: FRAME.panel }, position: [at, at, 0] },
      { id: "feet-cap-window", kind: "box", parameters: { w: size, d: size, h: 8 }, position: [at, at, 0] });
    plan.operations.push(
      { id: "feet-floor", type: "import", assetId: part("Top-Panel-Slots") },
      { id: "feet-cap", type: "import", assetId: part(CAP_FILE) },
      ...seats.operations, ...holes.operations, ...bridge.operations,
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
  if (ids.includes("joint")) {
    const capAsset = assetIds[`${CAP_FILE}.step`];
    if (!capAsset) throw new Error(`Missing ${CAP_FILE}.step.`);
    // The real joints at a fraction of the parts: the printed column (sleeve, groove, traps) kept from its
    // foot up `JOINT.length` mm, upright; the cap kept around that corner's socket, as it prints; and a
    // short corner strip, bevel face down.
    // This upright coupon measures the seat. The lying coupon checks the relief in the print pose.
    const prefix = "joint-", column = columnPlan(file, assetIds, { prefix, capTrapEnds: [], panelTraps: file !== COLUMN_4U_FILE, roof: false }), corner = -FRAME.columnCentre, w = 32;
    for (const key of ["sketches", "features", "primitives", "operations"]) plan[key].push(...column[key]);
    if (file === COLUMN_4U_FILE) {
      const seats = columnSnapSeats(prefix, "joint-column", assetIds[M3_SNAP_SEAT_FILE], [["coupon", CAP_SINK.z, 2, M3_FIRST_PANEL_ROW - CAP_SINK.z]]);
      plan.primitives.push(...seats.primitives);
      plan.operations.push(...seats.operations);
    }
    plan.primitives.push({ id: "joint-column-window", kind: "box", parameters: { w, d: w, h: JOINT.length }, position: [corner, corner, FRAME.columnBase] },
      { id: "joint-cap-window", kind: "box", parameters: { w, d: w, h: FRAME.capHeight + 2 }, position: [corner, corner, -1] });
    plan.operations.push({ id: "keep-joint-column-window", type: "combine", target: "joint-column", tool: "joint-column-window", operation: "intersect" },
      { id: "joint-cap", type: "import", assetId: capAsset });
    const bores = capFlangeBores("joint-", "joint-cap");
    plan.primitives.push(bores.primitive);
    plan.operations.push(...bores.operations,
      { id: "keep-joint-cap-window", type: "combine", target: "joint-cap", tool: "joint-cap-window", operation: "intersect" });
    move("joint-column", [x + 12 - corner, -corner, -FRAME.columnBase]);
    move("joint-cap", [x + 42 - corner, -corner, 0]);
    // The corner test's 30 mm strip at the slide fit is the same strip; with both, the plate keeps to 12 sketches.
    if (!ids.includes("corner")) {
      const strip = cornerStripPlan({ prefix: "joint-", bottom: COUPON.bottom, length: JOINT.strip });
      plan.sketches.push(...strip.sketches); plan.features.push(...strip.features);
      move("joint-strip", [0, 0, 0], [0, 0, 45]);
      move("joint-strip", [0, 0, 0], [90, 0, 0]);
      move("joint-strip", [x + 68, COUPON.bottom + JOINT.strip / 2, (MICROLAB.footprint - CORNER.bevel) / 2 * Math.SQRT2]);
    }
    x += 84;
  }
  if (ids.includes("magnet")) {
    // Both halves of the joint as printed: the shell's pockets open upward into its 4 mm plate with
    // 2.2 mm under them, the column's run sideways into a 5 mm web. A sideways hole prints tighter than an
    // upright one, so the two pieces can pick different sizes. The notched corner marks the smallest.
    const pitch = 8, w = pitch * MAGNET_FITS.length + 4, floor = SHELL.skin + 0.2, plateH = floor + MAGNET.depth, web = 5, wallH = 12;
    const cx = x + w / 2, wallY = 15, pocketAt = i => cx + (i - (MAGNET_FITS.length - 1) / 2) * pitch;
    plan.primitives.push(
      { id: "magnet-plate", name: "Magnet pockets, shell side", kind: "box", parameters: { w, d: 12, h: plateH }, position: [cx, 0, 0] },
      { id: "magnet-wall", name: "Magnet pockets, column side", kind: "box", parameters: { w, d: web, h: wallH }, position: [cx, wallY, 0] });
    const cutBoth = (id, position, rotation) => plan.operations.push(
      { id: `cut-plate-${id}`, type: "combine", target: "magnet-plate", tool: id, operation: "cut", keepTool: true },
      { id: `place-wall-${id}`, type: "transform", target: id, position, rotation, relative: false },
      { id: `cut-wall-${id}`, type: "combine", target: "magnet-wall", tool: id, operation: "cut" });
    MAGNET_FITS.forEach((d, i) => {
      const id = `magnet-pocket-test-${i + 1}`;
      plan.primitives.push({ id, kind: "cylinder", parameters: { w: d, d, h: MAGNET.depth + 1 }, position: [pocketAt(i), 0, floor] });
      cutBoth(id, [pocketAt(i), wallY - web / 2 - 1, wallH / 2], pointAlong([0, 1]));
    });
    plan.primitives.push({ id: "magnet-test-notch", kind: "box", parameters: { w: 3, d: 3, h: wallH + 2 }, position: [x, -6, -1], rotation: [0, 0, 45] });
    cutBoth("magnet-test-notch", [x, wallY - web / 2, -1], [0, 0, 45]);
  }
  if (secondRow > 0) {
    const row = { feet: ["feet-floor", "feet-cap"], nut: ["nut-column", "nut-plate"], joint: ["joint-column", "joint-cap", ...(ids.includes("corner") ? [] : ["joint-strip"])], magnet: ["magnet-plate", "magnet-wall"] };
    for (const target of Object.entries(row).filter(([id]) => ids.includes(id)).flatMap(([, targets]) => targets)) move(target, [-secondRow, -CALIBRATION_ROW, 0]);
  }
  if (ids.includes("connector") && plan.primitives.length > MCP_PRIMITIVES) throw new Error(`${CALIBRATION.connector.name}: print them with fewer other tests, ${plan.primitives.length} shapes is over the ${MCP_PRIMITIVES} one plate takes.`);
  return plan;
}
// The column's M3 nut traps are 5.5 mm across flats. Keep 0.2 mm total clearance (0.1 per side); the
// former 0.4 mm total starting clearance proved too loose in the printed fit check. The 4U lies on its
// leg ends; its roof relief crosses the flat that faces up in that pose.
// Measured in Structure-Col-4U.step: wall 2.5 mm from the outer face, then the
// trap 2.5 mm deep into the hollow, on the screw lines, one every half U from 11.125 mm above the slot base.
export const NUT_TRAP = { flats: FASTENER.nutFlats + 0.2, wall: 2.5, depth: 2.5 };
// The rotations that point a prism's extrusion along a world direction with a corner straight up
// (the kernel turns about Z, then Y, then X).
const CORNER_UP = { "-y": [90, 0, 0], "+y": [-90, 0, 0], "-x": [0, -90, 90], "+x": [0, 90, 90] };
const directionName = ([x, y]) => x > 0.5 ? "+x" : x < -0.5 ? "-x" : y > 0.5 ? "+y" : "-y";
// A trap cutter for the (-X, -Y) column's wall facing `normal`, turned to `angle`, `rows` high from z.
function trapCut(id, target, { angle = 0, normal, z, rows = 1, roof = false }) {
  const corner = NUT_TRAP.flats * 2 / Math.sqrt(3), start = COLUMN_FACE + NUT_TRAP.wall + NUT_TRAP.depth + 1, line = -PANEL.spanX / 2;
  const [x, y] = turn(normal === "-y" ? [line, start] : [start, line], angle);
  const axis = turn(normal === "-y" ? [0, -1] : [-1, 0], angle);
  const rotation = CORNER_UP[directionName(axis)];
  const primitives = [{ id, kind: "prism", parameters: { w: corner, d: corner, h: NUT_TRAP.depth + 1, sides: 6 }, position: [x, y, z], rotation }];
  if (roof) {
    // Both nut axes sit at 45° to the bed. The relief gives the flat roof two 45° flanks in
    // the nut plane (30° from vertical on the bed), leaving the lower seating flats intact.
    const up = turn(normal === "-y" ? [-1, 0] : [0, -1], angle);
    const half = corner / 4 + 0.2, offset = NUT_TRAP.flats / 2 - 0.1 + half / 3;
    const yaw = up[0] + up[1] < 0 ? 90 : -90;
    primitives.push({ id: `${id}-roof`, kind: "prism", parameters: { w: 4 * half / Math.sqrt(3), d: 4 * half / 3, h: NUT_TRAP.depth + 1, sides: 3 },
      position: [x + up[0] * offset, y + up[1] * offset, z], rotation: [rotation[0], rotation[1], rotation[2] + yaw] });
  }
  const operations = primitives.flatMap(({ id: cutter }) => {
    const row = `${cutter}-row`;
    return rows === 1 ? [{ id: `cut-${cutter}`, type: "combine", target, tool: cutter, operation: "cut" }] : [
      { id: row, type: "pattern", source: cutter, mode: "linear", axis: "Z", count: rows, spacing: PANEL.pitchZ },
      { id: `${cutter}-set`, type: "group", members: [row], operation: "union" },
      { id: `cut-${cutter}`, type: "combine", target, tool: `${cutter}-set`, operation: "cut" },
    ];
  });
  return { primitives, operations };
}
// Where a column stands in a cap. Measured in Structure-Cap-v2.step against both columns: the socket is
// the column's outline grown `gap` mm on every side, which let the column rock. Each column carries a
// sleeve, a skin gap - seat thick on the faces the cap holds it by, outside and inside, so each side
// keeps the material's seat fit: the outer faces of both 4U legs and the inner faces beside their nut
// traps; on the 6U, whose second leg runs across the far end, the outer and inner face of its long leg
// and its end (its corner end keeps the stock gap). The skin runs `depth` mm in from each end, short of
// the 19.75 mm socket, leaving the stock gap as a lead-in, 2 mm off the rounded corner, 1.8 mm off the
// cap screw holes and 3.2 mm off the nut traps behind them.
// `chamfer`: the bottom edge of every held face is cut 45 degrees, a lead-in for the 0.05 mm seat fit.
// It was there against elephant's foot when the column printed upright; it now prints lying (columnPrintPlan).
// Pocket, entry ramps, two retention grooves and Ø3.2 bore are one STEP cutter shared by both workflows.
// Its import base is the start of the bore. The seat floor is 2.55 mm behind the inner wall.
// The STEP pocket's mouth on the inner face: 8.4 mm across the leg, 11.15 mm along the column with its
// entry ramps. The lead-in runs only the 10.2 mm the frame is wide (`length`), centred: that is the
// shortest the bridge over the mouth's corner-side edge can be, since the frame passes under it
// (print-design: about 10 mm, anchored at both ends). Beyond it, at each end, the edge keeps its ridge
// for the ramps' 0.475 mm (`taper`), which grows off the end wall beside it and carries the bridge's
// ends. The lead-in fades into that edge over the taper instead of ending in a flat step face, a
// sliver no printer lays: its tool is one box, `tool` mm square and the mouth's 11.15 mm long, turned
// so one face lies on the 45 degree lead-in plane, with every edge chamfered `taper`. The end chamfers
// slope the lead-in out over its last 0.475 mm; the long edges' chamfers fall in the air beyond the
// corner wedge (the face stays more than the wedge's 0.42 mm half width either side of it).
// Turning the seat a quarter turn would make the bridge 8.4 mm, but the 11 mm mouth then reaches the
// feet the lying column stands on.
const SEAT_MOUTH = { half: 4.2, length: 10.2, lead: 0.6, taper: 0.475, tool: 1.9 };
const M3_CAP_SPAN =FRAME.slotBase + 4 * MICROLAB.unit + FRAME.capGap + FRAME.capHeight - 2 * CAP_SINK.z;
// SEAT_TURNED: the seat a quarter turn about its bore, a trial against SEAT_MOUTH. The mouth's corner-side
// edge is then its 8.4 mm side, so the bridge over it is 8.4 mm, not 10.2, and it already carries the
// STEP's 0.475 mm entry ramp, a 45 degree lead-in of its own, so no lead box is cut. The mouth's 11.15 mm
// now runs across the leg to 83.7, where the leg end's 2 mm round starts (83.8): no wall is left between
// mouth and foot. A 4.4 mm foot would cut 1.1 mm of inner face away and open the mouth to the bed, so the
// feet are cut `foot` mm (about 2.6 mm of flat on the round, short of the inner face): the mouth's far
// edge then stands about 0.2 mm over the bed.
// `fill`: the across-leg width of the filled wall the turned cutter sits in.
export const SEAT_TURNED = { foot: 2.6, fill: 12.2 };
function columnSnapSeats(prefix, target, assetId, rows = [["panel", M3_FIRST_PANEL_ROW, 8, PANEL.pitchZ], ["cap", CAP_SINK.z, 2, M3_CAP_SPAN]], { turned = false } = {}) {
  if (!assetId) throw new Error(`Missing ${M3_SNAP_SEAT_FILE}.`);
  const primitives = [], operations = [], line = -PANEL.spanX / 2;
  const fillCentre = COLUMN_FACE + 2.5, toolStart = COLUMN_FACE - 1;
  // A pattern takes two or more; a single seat combines as it is.
  const row = (id, operation, count, spacing) => count === 1 ? operations.push({ id: `${operation}-${id}`, type: "combine", target, tool: id, operation }) : operations.push(
    { id: `${id}-row`, type: "pattern", source: id, mode: "linear", axis: "Z", count, spacing },
    { id: `${id}-set`, type: "group", members: [`${id}-row`], operation: "union" },
    { id: `${operation}-${id}`, type: "combine", target, tool: `${id}-set`, operation });
  for (const [zone, first, count, spacing] of rows) {
    for (const [side, fillAt, cutAt, w, d, rotation] of [
      // A plan's rotation turns about Z first, so +90 on Z turns the cutter about its own bore.
      ["y", [line, fillCentre], [line, toolStart], turned ? SEAT_TURNED.fill : 9, 5, [-90, 0, turned ? 90 : 0]],
      ["x", [fillCentre, line], [toolStart, line], 5, turned ? SEAT_TURNED.fill : 9, [0, 90, turned ? 0 : -90]],
    ]) {
      const fill = `${prefix}${zone}-snap-fill-${side}`, seat = `${prefix}${zone}-snap-seat-${side}`;
      primitives.push({ id: fill, kind: "box", parameters: { w, d, h: 8.5 }, position: [...fillAt, first - 4.25] });
      row(fill, "join", count, spacing);
      operations.push({ id: seat, type: "import", assetId, position: [...cutAt, first], rotation });
      row(seat, "cut", count, spacing);
      if (turned) continue;
      // The lying column turns the mouth's edge nearest the corner into a downward ridge: the pocket wall
      // and the inner face both face down, so its first layer bridges the mouth in mid air.
      // A 0.6 mm chamfer there takes that bridge, so any sag lands in the lead-in, not on the held wall.
      const lead = `${prefix}${zone}-snap-lead-${side}`, edge = [line - SEAT_MOUTH.half, COLUMN_FACE + 5];
      // The box's centre sits off the lead-in plane, on the air side, by half the box.
      const { lead: l, tool, taper } = SEAT_MOUTH, out = tool / 2 * Math.SQRT1_2, long = SEAT_MOUTH.length + 2 * taper;
      const centre = [edge[0] - l / 2 + out, edge[1] - l / 2 + out];
      primitives.push({ id: lead, kind: "box", parameters: { w: tool, d: tool, h: long, c: taper }, position: [...(side === "y" ? centre : [...centre].reverse()), first - long / 2], rotation: [0, 0, 45] });
      row(lead, "cut", count, spacing);
    }
  }
  return { primitives, operations };
}
function sleeveFaces({ sleeve, hole }, t) {
  const f = COLUMN_FACE, end = f + 20, inner = f + 5;
  // [x0, x1, y0, y1] in rack XY for the (-X, -Y) corner, along the leg on X: its outer face on the longer
  // side of the screw hole (the 6U's rounds off 1.7 mm short of its end), and a window of its inner face
  // between the other leg and the nut trap. The 4U's leg on Y mirrors them.
  const [x0, x1] = [[f + 2, hole - 1.8], [hole + 1.8, sleeve === "l" ? end : end - 1.7]].reduce((a, b) => b[1] - b[0] > a[1] - a[0] ? b : a);
  const [w0, w1] = sleeve === "l" ? [inner + 0.5, hole - 3.2] : [hole + 3.2, end - 5.5];
  const faces = [[x0, x1, f - t, f], [w0, w1, inner, inner + t]];
  if (sleeve === "l") return [...faces, ...faces.map(([a, b, c, d]) => [c, d, a, b])];
  return [...faces, [end, end + t, f + 1, f + 4.5]];
}
export function columnSleeve(column, target, { prefix = "", angle = 0 } = {}) {
  const t = Math.round((SOCKET.gap - printFit("seat")) * 1000) / 1000;
  const primitives = [], operations = [];
  const bottomSkin = column.units === 4 ? (SOCKET.bottom4U - 5) / 2 : t;
  for (const [band, z, thickness] of [["bottom", FRAME.columnBase, bottomSkin], ["top", FRAME.columnBase + column.length - SOCKET.depth, t]])
    if (thickness > 0) sleeveFaces(column, thickness).forEach(([x0, x1, y0, y1], i) => {
      const id = `${prefix}sleeve-${band}-${i + 1}`;
      primitives.push({ id, kind: "box", parameters: { w: x1 - x0, d: y1 - y0, h: SOCKET.depth }, position: [...turn([(x0 + x1) / 2, (y0 + y1) / 2], angle), z], rotation: [0, 0, angle] });
      operations.push({ id: `join-${id}`, type: "combine", target, tool: id, operation: "join" });
    });
  // A 45 degree roof along the middle of each held face's skin, at the bottom end: half a skin wider
  // than the chamfer, so the skin's outer face and the column face behind it both lose `chamfer` mm.
  const skin = Math.max(bottomSkin, 0), a = SOCKET.chamfer + skin / 2;
  sleeveFaces(column, skin).forEach(([x0, x1, y0, y1], i) => {
    const id = `${prefix}seat-chamfer-${i + 1}`, alongX = x1 - x0 > y1 - y0;
    primitives.push({ id, kind: "roof", parameters: { w: 2 * a, d: alongX ? x1 - x0 : y1 - y0, h: a },
      position: [...turn([(x0 + x1) / 2, (y0 + y1) / 2], angle), FRAME.columnBase], rotation: [0, 0, angle + (alongX ? 90 : 0)] });
    operations.push({ id: `cut-${id}`, type: "combine", target, tool: id, operation: "cut" });
  });
  return { primitives, operations };
}
// The groove the corner strip slides down, the column's whole length, so the strip goes in from the
// top before the top cap. Inside the caps the corner carries no load: the socket holds the column by
// its faces and the screws, and one profile end to end prints the same lying, roof up.
function stripGroove(id, column, angle = 0) {
  const bottom = FRAME.columnBase, points = dovetail(STRIP.clearance, -2, STRIP.head - STRIP.headGrowth).map(point => turn(point, angle));
  return { sketch: { id: `${id}-profile`, plane: "XY", origin: [0, 0, bottom - 1], profile: { type: "polygon", points } },
    feature: { id, name: "Corner strip groove", type: "extrude", sketch: `${id}-profile`, distance: FRAME.columnBase + column.length - bottom + 2 } };
}
// `corner`: "groove" cuts the strip groove, "fill" fills the corner solid (the column as it stood before
// the strip), "none" leaves the stock corner for a plan that cuts the groove itself.
export function columnPlan(file, assetIds, { prefix = "", angle = 0, magnets = true, traps = true, panelTraps = true, sleeve = true, corner = "groove", capTrapEnds = ["bottom", "top"], roof = true, magnet } = {}) {
  const column = MICROLAB.columns.find(entry => `${entry.file}.step` === file || entry.file === file);
  if (!column) throw new Error(`Unknown column ${file}.`);
  const id = assetIds[`${column.file}.step`];
  if (!id) throw new Error(`Missing ${column.file}.step.`);
  const half = MICROLAB.footprint / 2, size = CORNER.fill;
  const bottom = FRAME.capHeight, top = FRAME.slotBase + column.units * MICROLAB.unit + FRAME.capGap, h = top - bottom;
  const at = ([x, y], z) => [...turn([x, y], angle), z];
  const target = `${prefix}column`, fill = `${prefix}corner-fill`, trim = `${prefix}corner-trim`;
  const primitives = [], sketches = [], features = [];
  const operations = [{ id: target, type: "import", assetId: id, position: at([-FRAME.columnCentre, -FRAME.columnCentre], FRAME.columnBase), rotation: [0, 0, angle] }];
  if (corner === "groove") {
    const groove = stripGroove(`${prefix}strip-groove`, column, angle);
    sketches.push(groove.sketch); features.push(groove.feature);
    operations.push({ id: `cut-${groove.feature.id}`, type: "combine", target, tool: groove.feature.id, operation: "cut" });
  } else if (corner === "fill") {
    primitives.push({ id: fill, kind: "box", parameters: { w: size, d: size, h }, position: at([-half + size / 2, -half + size / 2], bottom), rotation: [0, 0, angle] });
    operations.push({ id: `${prefix}join-corner-fill`, type: "combine", target, tool: fill, operation: "join" });
  }
  if (sleeve) {
    const skin = columnSleeve(column, target, { prefix, angle });
    primitives.push(...skin.primitives); operations.push(...skin.operations);
  }
  if (corner === "fill" && CORNER.bevel > 0) {
    primitives.push(cornerTrim(trim));
    operations.push({ id: `trim-${trim}`, type: "combine", target, tool: trim, operation: "intersect" });
  }
  // The column half of each shell magnet, on both outer faces: every inner U boundary, so a shell
  // finds its mate wherever its run starts. The pocket starts 1 mm proud of the face.
  const levels = magnets ? magnetLevels(0, column.units, columnMagnetStep(column.file)) : [];
  if (levels.length) {
    const line = -PANEL.spanX / 2, start = COLUMN_FACE - 1;
    for (const [i, [spot, direction]] of [[[line, start], [0, 1]], [[start, line], [1, 0]]].entries()) {
      const pocket = magnetRow(`${prefix}magnet-pocket-${i + 1}`, z => at(spot, z), turn(direction, angle), magnetSpec(magnet).hole, magnetSpec(magnet).depth + 1, levels);
      primitives.push(...pocket.primitives);
      operations.push(...pocket.operations, { id: `cut-${pocket.tool}`, type: "combine", target, tool: pocket.tool, operation: "cut" });
    }
  }
  // Legacy 4U coupons can recut the pockets at the Cap's flange screw rows.
  if (traps) for (const normal of ["-y", "-x"]) {
    if (panelTraps) {
      const cut = trapCut(`${prefix}nut-trap-${normal}`, target, { angle, normal, z: HOLE_ROW, rows: column.units * 2, roof: roof && column.sleeve === "l" });
      primitives.push(...cut.primitives); operations.push(...cut.operations);
    }
    // The 6U's cap screw holes sit elsewhere (MICROLAB.columns `hole`): its stock traps stay. Hidden
    // in the caps like the sleeve, so a plan without the sleeve (the rack assembly) skips them too.
    if (sleeve && column.hole === -PANEL.spanX / 2) for (const end of capTrapEnds) {
      const z = end === "bottom" ? CAP_SINK.z : top + FRAME.capHeight - CAP_SINK.z;
      const capCut = trapCut(`${prefix}cap-trap-${end}${normal}`, target, { angle, normal, z, roof });
      primitives.push(...capCut.primitives); operations.push(...capCut.operations);
    }
  }
  return { name: `Microlab corner column · ${column.units}U${corner === "groove" ? ", strip groove" : ""}`, mode: "advanced", source: source("columnPlan"), sketches, features, primitives, operations };
}
// Every part that reaches a vertical rack edge, where it sits, and how many to print.
function edgeParts(plan) {
  const top = FRAME.slotBase + plan.height * MICROLAB.unit + FRAME.capGap + FRAME.capHeight;
  const lid = lidFile(plan);
  return [
    ...CAPS.map(cap => ({ ...cap, position: [0, 0, cap.top ? top : 0], rotation: [cap.top ? 180 : 0, 0, 0] })),
    { file: lid, position: [0, 0, top], accent: true, fan: lidFan(plan) },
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
export const PI_TRAY_VERSION = 3;
export const PI_TRAY = { standoff: 4.2, holes: [49, 58], boardX: 45.88, boardY: [-102.38, -17.38] };
// The stock Pi tray's face has three windows per board, measured in the tray's front pose: the two
// USB stacks open to the top (x -72.55 to -57.35 and -54.35 to -39.5 for the left board, from 6 mm up)
// and the Ethernet jack, closed above (-36.5 to -19.8, 5.5 to 19.7 mm); the right board's are 91.8 mm
// over. Trays that hold a Pi keep every window open: the official Raspberry Pi 4 STEP puts the USB
// jacks 3.6 (USB 3) and 3.99 mm (USB 2) past the board edge, out to y -106.37, 0.37 mm proud of the
// face, so no skin fits in a USB window without moving the board (measured 2026-12-15, 41.6 and
// 19.1 mm3 of overlap with a 2-line skin). The RJ45 ends at -105.63, inside the face.
// The windows, measured on the stock faces in the editor's kernel: each board's two USB stacks
// (`x`, open to the top edge) and its RJ45 (`rj45`, a closed window). The single tray's board sits
// `single` mm right of the dual tray's left one (its USB at -26.5 to 6.5, RJ45 at 9.5 to 26).
export const PI_BLANK = { x: [-72.55, -39.5], z: [6, 22.2], rj45: { x: [-36.6, -19.9], z: [5.45, 19.66] }, pitch: 91.8, single: 46, face: -106, skin: lines(2) };
// The stock dual Pi tray stands its walls square on a 2 mm floor (top z 2, measured in the editor):
// the 1.6 mm face, inner side at y -104.4, and four 1.8 mm triangular fins that rise from it along
// the outer edges of the board arms, each flush with its arm on one side. print-design wants a root
// on every loaded side, so each gets a 45° gusset of 1 mm legs: the face along its whole span, each
// fin on its arm side from the face back to y -44, where the fin's sloped top comes down to 3 mm.
// The tray prints front face down (a smooth face), so the fins also stand on the face: each gets the
// same gusset up its face junction on the arm side, from the floor to the top (`top`). Their other side
// meets solid stock beside the face. The face–floor gusset is the floor's root in that pose too.
// The single tray (Tray-0.5U-RPi4) is not measured yet and keeps its stock roots.
export const PI_ROOTS = { floor: 2, leg: 1, face: -104.4, span: 97, fins: [[-76.9, 1], [-14.9, -1], [14.9, 1], [76.9, -1]], finEnd: -44, top: 22.2 };
function piRoots(id) {
  const r = PI_ROOTS, lo = r.floor - 0.1, hi = r.floor + r.leg + 0.1, sketches = [], features = [];
  // The face's gusset in YZ, run along X; 0.1 mm into the face and floor so the union is solid.
  sketches.push({ id: `${id}-face-profile`, plane: "YZ", origin: [-r.span, 0, 0], profile: { type: "polygon", points: [[r.face - 0.1, lo], [r.face + r.leg + 0.1, lo], [r.face - 0.1, hi]] } });
  features.push({ id: `${id}-face`, type: "extrude", sketch: `${id}-face-profile`, mode: "one", distance: 2 * r.span });
  // Each fin's gussets on its arm side (`side`): on the floor in XZ, run from finEnd to the face (XZ
  // extrudes along -Y), and up the face in XY, run from the floor to the top.
  r.fins.forEach(([x, side], i) => {
    const out = x + side * (r.leg + 0.1), inside = x - side * 0.1;
    sketches.push({ id: `${id}-fin-${i + 1}-profile`, plane: "XZ", origin: [0, r.finEnd, 0], profile: { type: "polygon", points: [[inside, lo], [out, lo], [inside, hi]] } });
    features.push({ id: `${id}-fin-${i + 1}`, type: "extrude", sketch: `${id}-fin-${i + 1}-profile`, mode: "one", distance: r.finEnd - r.face + 0.1 });
    sketches.push({ id: `${id}-fin-${i + 1}-face-profile`, plane: "XY", origin: [0, 0, lo], profile: { type: "polygon", points: [[inside, r.face - 0.1], [out, r.face - 0.1], [inside, r.face + r.leg + 0.1]] } });
    features.push({ id: `${id}-fin-${i + 1}-face`, type: "extrude", sketch: `${id}-fin-${i + 1}-face-profile`, mode: "one", distance: r.top - lo });
  });
  return { sketches, features, tools: features.map(f => f.id) };
}
// The standoffs' 2.4 mm screw holes (measured) run along Z, so face down they print horizontal: each
// gets a teardrop cap toward +Y, up in that pose, inside its 1.8 mm tube wall: a square of the hole's
// radius turned 45°, one corner on the hole's centre and the opposite one r·√2 above it.
export const PI_HOLES = { d: 2.4, x: [-70.4, -21.4, 21.4, 70.4], y: [-78.9, -20.9], depth: 4.2 };
function piTeardrops(id) {
  const r = PI_HOLES.d / 2, primitives = PI_HOLES.x.flatMap((x, i) => PI_HOLES.y.map((y, j) => ({ id: `${id}-${i + 1}-${j + 1}`, kind: "box",
    parameters: { w: r, d: r, h: PI_HOLES.depth + 0.2 }, position: [x, y + r * Math.SQRT1_2, -0.1], rotation: [0, 0, 45] })));
  return { primitives, operations: [{ id: `${id}-set`, type: "group", members: primitives.map(p => p.id), operation: "union" }], tool: `${id}-set` };
}
// The USB frame (left board; the right one is PI_BLANK.pitch over). The stock USB windows run out
// through the top; a filler closes each one in the face (y -106 to -104.4, z 6 to the top), then:
//  - the opening is the jack's shell plus `fit` a side, through the face, up to `lintel`. The shell
//    tops out at 21.3 (official RPi4 STEP) and the tray at 22.2, so the bar over it is 0.8 mm: below
//    print-design's 1.0 mm, waived because the 0.5U slot has no more room. Face down it prints in the
//    first layers. The USB 2 opening also clears the jack's 5.65 mm bottom the stock window met.
//  - the front `snap` mm is a pocket the jack's mouth springs (wider and lower than its shell) open
//    into once the board is pushed home, plus `fit`: their back edges catch on the step. There is no
//    room for one above, so the top springs press on the bar.
// Measured on the Pi in its tray pose: `shell` x and bottom, `mouth` x and bottom (front 0.5 mm).
export const PI_USB_FRAME = { face: [-106, -104.4], fill: [6, 22.2], lintel: 21.4, fit: 0.1, snap: 0.6, jacks: [
  { name: "usb2", window: [-72.55, -57.35], shell: [-71.53, -58.23, 5.65], mouth: [-71.68, -58.08, 6.62] },
  { name: "usb3", window: [-54.35, -39.5], shell: [-53.43, -40.33, 7.08], mouth: [-54.13, -39.63, 6.38] },
] };
function piUsbFrame(id) {
  const f = PI_USB_FRAME, primitives = [], operations = [];
  const box = (name, [x0, x1], [y0, y1], [z0, z1]) => {
    primitives.push({ id: name, kind: "box", parameters: { w: x1 - x0, d: y1 - y0, h: z1 - z0 }, position: [(x0 + x1) / 2, (y0 + y1) / 2, z0] });
    operations.push({ id: `${name}-pair`, type: "pattern", source: name, mode: "linear", axis: "X", count: 2, spacing: PI_BLANK.pitch });
    return `${name}-pair`;
  };
  const fills = [], cuts = [];
  for (const j of f.jacks) {
    const [sx0, sx1, sz] = j.shell, [mx0, mx1, mz] = j.mouth;
    fills.push(box(`${id}-${j.name}-fill`, j.window, f.face, f.fill));
    cuts.push(box(`${id}-${j.name}-opening`, [sx0 - f.fit, sx1 + f.fit], [f.face[0] - 0.1, f.face[1] + 0.1], [sz - f.fit, f.lintel]));
    cuts.push(box(`${id}-${j.name}-snap`, [Math.min(sx0, mx0) - f.fit, Math.max(sx1, mx1) + f.fit], [f.face[0] - 0.1, f.face[0] + f.snap], [Math.min(sz, mz) - f.fit, f.lintel]));
  }
  operations.push({ id: `${id}-fills`, type: "group", members: fills, operation: "union" }, { id: `${id}-cuts`, type: "group", members: cuts, operation: "union" });
  return { primitives, operations, fill: `${id}-fills`, cut: `${id}-cuts` };
}
// The skins a plain Pi tray (no boards) gets, as one tool in its front pose moved by `offset`: both
// boards' USB and RJ45 windows, flush with the face's outer side (y -106). 2 extrusion lines: print-design
// asks 1.0 mm for a wall held on its edges, these are held on three (USB) or four (RJ45) and carry nothing.
function piBlank(id, offset = [0, 0, 0]) {
  const b = PI_BLANK, primitives = [], members = [], operations = [];
  const skin = (name, [x0, x1], [z0, z1]) => {
    primitives.push({ id: name, kind: "box", parameters: { w: x1 - x0 + 0.1, d: b.skin, h: z1 - z0 + 0.1 }, position: [(x0 + x1) / 2 + offset[0], b.face + b.skin / 2 + offset[1], z0 - 0.05 + offset[2]] });
    operations.push({ id: `${name}-pair`, type: "pattern", source: name, mode: "linear", axis: "X", count: 2, spacing: b.pitch });
    members.push(`${name}-pair`);
  };
  skin(id, b.x, b.z);
  skin(`${id}-rj45`, b.rj45.x, b.rj45.z);
  operations.push({ id: `${id}-set`, type: "group", members, operation: "union" });
  return { primitives, operations, tool: `${id}-set` };
}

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
export const DEVICE_HOLES = {
  rpi4b: { diameter: 2.7, across: 49, rows: [85 / 2 - 3.5, 85 / 2 - 3.5 - 58] },
  lrs75: { diameter: 3, depth: 3, rows: [{ x: -99 / 2 + 20.5, y: -97 / 2 + 45.5, spacing: 55 }], flange: { diameter: 3.5, x: -99 / 2 + 4.5, y: -97 / 2 + 91.5 } },
  fan: { diameter: 4.3, pitch: 105 },
};
// Each device as a box of its datasheet size, where it sits in the rack, so a fit can be checked
// by eye and measured: generated trays put it on the floor against the front stops, the dual Pi
// tray on its standoffs, the fan under the lid's grille. Boxes, not models: ports and heat sinks
// are not drawn, but the screw holes are. `room` is how many primitives the rest of the plan left.
export function deviceDummies(plan, clearance = TRAY_FIT, room = Infinity) {
  const primitives = [], operations = [], half = MICROLAB.footprint / 2;
  const slot = z => FRAME.slotBase + z * MICROLAB.unit;
  const box = (id, name, [w, d, h], [x, y, z]) => primitives.push({ id, name, kind: "box", parameters: { w, d, h }, position: [x, y, z] });
  // A hole up from the box's bottom face: through when `depth` is missing. With `spacing`, a pair along X.
  const hole = (target, id, [x, y, bottom], diameter, h, spacing, axis = "X") => {
    primitives.push({ id, kind: "cylinder", parameters: { w: diameter, d: diameter, h: h + 1 }, position: [x, y, bottom - 1] });
    let tool = id;
    if (spacing) {
      operations.push({ id: `${id}-pair`, type: "pattern", source: id, mode: "linear", axis, count: 2, spacing },
        { id: `${id}-set`, type: "group", members: [`${id}-pair`], operation: "union" });
      tool = `${id}-set`;
    }
    operations.push({ id: `cut-${tool}`, type: "combine", target, tool, operation: "cut" });
  };
  let n = 0;
  for (const level of plan.levels) {
    if (level.blank || level.gap) continue;
    const device = DEVICES[level.id], name = `${device.name} (size dummy)`;
    if (level.id === "lrs75") {
      // The final tray turns the supply to face the rear. These locations match
      // its two underside seats and the rear corner flange.
      const id = `device-${++n}`, front = -half, bottom = slot(level.z) + LRS75_MOUNT.seat;
      const [width, depth, height] = device.size;
      box(id, name, [depth, width, height], [0, front + 55.2, bottom]);
      hole(id, `${id}-hole-1`, [-3, front + 29.2, bottom], 3, 3, 55, "Y");
      hole(id, `${id}-flange`, [43, front + 100.2, bottom], 3.5, 3);
    } else if (level.generated) {
      const front = STARTER_TRAY.front + TRAY_WALL + clearance;
      const centre = [0, -half + 52 + front + device.size[1] / 2], bottom = slot(level.z) + STARTER_TRAY.floorTop, id = `device-${++n}`;
      box(id, name, device.size, [...centre, bottom]);
      const holes = DEVICE_HOLES[level.id];
      if (holes) {
        holes.rows.forEach((row, i) => hole(id, `${id}-hole-${i + 1}`, [centre[0] + row.x, centre[1] + row.y, bottom], holes.diameter, holes.depth, row.spacing));
        if (holes.flange) hole(id, `${id}-flange`, [centre[0] + holes.flange.x, centre[1] + holes.flange.y, bottom], holes.flange.diameter, holes.depth);
      }
    } else if (level.id === "rpi4b" && level.devices > 0) {
      // The single tray's board sits PI_BLANK.single right of the dual tray's left one.
      const [w, d, h] = device.size, y = (PI_TRAY.boardY[0] + PI_TRAY.boardY[1]) / 2, x0 = -PI_TRAY.boardX + (level.layout === "centre" ? PI_BLANK.single : 0);
      // Long side front to back: the box is 56.5 wide and 85.6 deep.
      const id = `device-${++n}`, bottom = slot(level.z) + PI_TRAY.standoff, holes = DEVICE_HOLES.rpi4b;
      box(id, name, [d, w, h], [x0, y, bottom]);
      // Cut before the pair pattern below, so the second board copies the holes.
      holes.rows.forEach((along, i) => hole(id, `${id}-hole-${i + 1}`, [x0 - holes.across / 2, y + along, bottom], holes.diameter, h, holes.across));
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
    const spec = fanSpec(plan.fanSize), { diameter } = DEVICE_HOLES.fan, pitch = spec.pitch;
    box("device-fan", `${spec.name} (size dummy)`, spec.size, [0, 0, grille - spec.size[2]]);
    for (const [i, y] of [-pitch / 2, pitch / 2].entries()) hole("device-fan", `device-fan-hole-${i + 1}`, [-pitch / 2, y, grille - spec.size[2]], diameter, spec.size[2], pitch);
  }
  return primitives.length <= room ? { primitives, operations } : { primitives: [], operations: [], skipped: primitives.length };
}

export function rackAssemblyPlan(plan, assetIds, clearance = TRAY_FIT, { devices = false, vents = VENT.style, magnet } = {}) {
  if (plan.errors.length || !plan.column) throw new Error(plan.errors[0] || "Choose columns first.");
  const asset = file => { const id = assetIds[`${file}.step`]; if (!id) throw new Error(`Missing ${file}.step.`); return id; };
  const operations = [], primitives = [], sketches = [], features = [];
  const instances = [];
  let n = 0;
  const put = (file, position, rotation = [0, 0, 0]) => operations.push({ id: `part-${++n}`, type: "import", assetId: asset(file), position, rotation });
  // Every part on a wall, trays and printed panels, shares that wall's one corner chamfer.
  const walls = {}, wall = (entry, target) => { const w = walls[entry.side] ||= { targets: [], bounds: [] };
    if (target) w.targets.push(target);
    // A shell end grown to a cap moves its corner; seams keep the slot line, so neighbours share one tooth.
    const [low, high] = entry.shell || entry.cables ? shellSpan(entry) : [Infinity, -Infinity];
    w.bounds.push(Math.min(low, slot(entry.z)), Math.max(high, slot(entry.z + entry.units))); };
  const take = built => { primitives.push(...built.primitives); operations.push(...built.operations); sketches.push(...built.sketches ?? []); features.push(...built.features ?? []); };
  const slot = z => FRAME.slotBase + z * MICROLAB.unit;
  const half = MICROLAB.footprint / 2, top = slot(plan.height) + FRAME.capGap;
  const covers = [];
  let cableRun = null, backShell = null;
  for (const part of edgeParts(plan)) {
    const placement = { prefix: `edge-${++n}-`, position: part.position, rotation: part.rotation };
    take(part.id ? minirackPartPlan(part, assetIds, placement)
      : bevelledPlan(part.file, assetIds, { ...placement, accent: part.accent, feet: part.feet, fan: part.fan }));
  }

  // Every corner has the same pockets, traps and strip groove in its own local frame.
  const prefix = `column-${++n}-`, definitionBodyId = `${prefix}column`;
  const columnPlanBody = minirackPartPlan({ ...CORNER_COLUMN_PART, file: plan.column }, assetIds, { prefix, mounted: true, magnet });
  take(columnPlanBody);
  const [columnX, columnY, columnZ] = columnPlanBody.operations[0].position;
  const columnName = plan.column.replace(/\.step$/i, "");
  for (const angle of [90, 180, -90]) {
    instances.push({ id: `column-${++n}-column`, type: "addInstance", definitionBodyId, name: columnName,
      position: [...turn([columnX, columnY], angle), columnZ], rotation: [0, 0, angle] });
  }
  const strip = cornerStripPlan({ prefix: "corner-", length: top - FRAME.capHeight });
  sketches.push(...strip.sketches); features.push(...strip.features);
  operations.push({ id: "corner-strips", type: "pattern", source: "corner-strip", mode: "circular", axis: "Z", count: 4, angle: 360, origin: [0, 0, 0] });
  // One plan holds MCP_PLAN_LIMITS.sketches sketches: the column's and strip's and one chamfer per wall first, then a
  // panel's inner recess while the budget lasts (a panel past it shows its plain plate here; built
  // alone, as it prints, it always has its recess).
  let recesses = MCP_PLAN_LIMITS.sketches - sketches.length - new Set(plan.placements.map(entry => entry.side)).size;
  const recess = () => recesses-- > 0;
  const piTrays = new Map();   // one body per Pi tray variant (file and skins); its other shelves are instances
  for (const entry of plan.placements) {
    const angle = SIDES[entry.side];
    if (entry.generated === "lrs75") {
      // The final STEP has its root tapers and the rack corner cuts built in.
      // The importer centers the face in XY, so restore the lower edge when mounted.
      operations.push({ id: `tray-${++n}-tray`, type: "import", assetId: asset(LRS75_TRAY_FILE.replace(/\.step$/, "")),
        position: [0, -half, slot(entry.z) + LRS75_TRAY_HALF_HEIGHT], rotation: [-90, 0, 0] });
      continue;
    }
    if (entry.generated) {
      take(trayPlan(entry.generated, assetIds, clearance, { prefix: `tray-${++n}-`, offset: [0, -half + 52, slot(entry.z)], chamfer: false }));
      wall(entry, `tray-${n}-tray`);
      if (coverSize(entry.generated)) covers.push(notchCoverPlan(entry.generated, clearance, { prefix: `tray-${n}-`, offset: [0, -half + 52, slot(entry.z)] }));
      continue;
    }
    if (entry.cables) {
      take(passthroughPlan(entry, assetIds, { prefix: `cables-${++n}-`, angle, magnet, chamfer: false, recess: recess() }));
      wall(entry, `cables-${n}-skin`);
      cableRun = { prefix: `cables-${n}-`, ports: entry.cables, seam: slot(entry.z + 1), angle };
      continue;
    }
    if (entry.shell) {
      take(shellPlan(entry, assetIds, { prefix: `shell-${++n}-`, angle, vents, magnet, chamfer: false, recess: recess() }));
      wall(entry, `shell-${n}-skin`);
      if (entry.ports) backShell = `shell-${n}-`;
      continue;
    }
    const depth = FRAME.depth[entry.file] ?? FRAME.panel;
    const position = [...turn([0, -half + depth / 2], angle), slot(entry.z)];
    const rotation = [0, 0, angle + (isSolidPanel(entry.file) ? PANEL.flip : 0)];
    const blanks = entry.blanks, variant = `${entry.file}|${blanks}`, piTray = entry.file?.startsWith("Tray-0.5U-RPi4");
    if (piTray && piTrays.has(variant)) {
      // Include this shelf's seam in the shared wall cutter for its neighbours.
      wall(entry);
      instances.push({ id: `part-${++n}`, type: "addInstance", definitionBodyId: piTrays.get(variant), name: entry.file, position, rotation });
      continue;
    }
    put(entry.file, position, rotation);
    wall(entry, `part-${n}`);
    // Pi trays only ever sit on the front, unturned.
    if (piTray) piTrays.set(variant, `part-${n}`);
    if (blanks) {
      const blank = piBlank(`part-${n}-usb-blank`, [0, 0, slot(entry.z)]);
      primitives.push(...blank.primitives);
      operations.push(...blank.operations, { id: `join-part-${n}-usb-blank`, type: "combine", target: `part-${n}`, tool: blank.tool, operation: "join" });
    }
    const sinks = stockSinks(`part-${n}-screw-sinks`, `part-${n}`, { angle, bottom: slot(entry.z), units: entry.units });
    primitives.push(sinks.primitive);
    operations.push(...sinks.operations);
  }
  for (const [side, { targets, bounds }] of Object.entries(walls)) {
    const corners = wallChamfer(`wall-${side}-chamfer`, SIDES[side], bounds);
    sketches.push(corners.sketch); features.push(corners.feature);
    operations.push(...targets.map((target, i) => ({ id: `cut-${corners.id}-${i + 1}`, type: "combine", target, tool: corners.id, operation: "cut", ...(i < targets.length - 1 ? { keepTool: true } : {}) })));
  }
  if (cableRun) {
    // Each cable opening's prism cuts the cable panel and then, kept, the back shell over it, so the
    // two halves cost one primitive; the shell's own copy goes. The freed one shows the grommets, both
    // halves as one hex ring on the outer face (their webs and lips stay in the part previews).
    const { prefix, ports, seam, angle } = cableRun, g = GROMMET;
    if (backShell) {
      const own = new Set(Array.from({ length: ports }, (_, i) => `${backShell}port-${i + 1}`));
      for (let k = primitives.length - 1; k >= 0; k--) if (own.has(primitives[k].id)) primitives.splice(k, 1);
      for (let k = operations.length - 1; k >= 0; k--) if (own.has(operations[k].tool) && operations[k].type === "combine") operations.splice(k, 1);
      for (let i = 1; i <= ports; i++) {
        const tool = `${prefix}port-${i}`, first = operations.find(op => op.type === "combine" && op.tool === tool);
        first.keepTool = true;
        operations.push({ id: `cut-${backShell}${tool}`, type: "combine", target: `${backShell}skin`, tool, operation: "cut" });
      }
    }
    const [, face] = turn([0, -half], angle), out = Math.sign(face);
    for (let i = 0; i < ports; i++) {
      const id = `${prefix}grommet-${i + 1}`, x = cableAcross(ports, i);
      const hex = (key, flats, h, from) => ({ id: key, kind: "prism", parameters: { w: hexCorners(flats), d: hexCorners(flats), h, sides: 6 }, position: [x, face + out * from, seam], rotation: [90, 0, 0] });
      // Turned [90, 0, 0] a prism runs along -y from its position: start it on the far side of its span.
      primitives.push({ ...hex(id, CABLE.width + 2 * g.flange, g.face, out > 0 ? g.face : 0), name: "Cable grommet" },
        hex(`${id}-bore`, CABLE.width - 2 * g.fit - 2 * g.web, g.face + 2, out > 0 ? g.face + 1 : 1));
      operations.push({ id: `cut-${id}-bore`, type: "combine", target: id, tool: `${id}-bore`, operation: "cut" });
    }
  }
  const shared = shareCornerTrim(primitives, operations);
  // The notch covers are separate parts that clip on afterwards.
  for (const cover of covers) if (shared.primitives.length + cover.primitives.length <= MCP_PRIMITIVES) {
    shared.primitives.push(...cover.primitives); shared.operations.push(...cover.operations);
  }
  if (devices) {
    const dummies = deviceDummies(plan, clearance, MCP_PRIMITIVES - shared.primitives.length);
    shared.primitives.push(...dummies.primitives); shared.operations.push(...dummies.operations);
  }
  shared.operations.push(...instances);
  return { name: rackPrintName(`Microlab rack · ${plan.used}U of ${plan.height}U`), mode: "advanced", source: source("rackAssemblyPlan"), sketches, features, ...shared };
}

// Most parts are trimmed by the same diamond, so the assembly keeps one per distinct shape and reuses
// it: each use but the last keeps the tool. Only identical trims are shared; one that differs (the
// lid's, which carries its top chamfer) stays its own, so every part in the rack is exactly the part
// its builder makes alone.
function shareCornerTrim(primitives, operations) {
  const trims = primitives.filter(p => p.id.endsWith("corner-trim"));
  const shape = p => JSON.stringify([p.kind, p.parameters, p.position, p.rotation]);
  const sharedFor = new Map(), keep = new Set();
  for (const trim of trims) { const key = shape(trim); if (!keep.has(sharedFor.get(key))) { sharedFor.set(key, trim.id); keep.add(trim.id); } }
  const toolFor = new Map(trims.map(trim => [trim.id, sharedFor.get(shape(trim))]));
  if (keep.size === trims.length) return { primitives, operations };
  const uses = new Map();
  for (const op of operations) if (op.type === "combine" && toolFor.has(op.tool)) uses.set(toolFor.get(op.tool), op);
  return {
    primitives: primitives.filter(p => !toolFor.has(p.id) || keep.has(p.id)),
    operations: operations.map(op => op.type === "combine" && toolFor.has(op.tool)
      ? { ...op, tool: toolFor.get(op.tool), ...(uses.get(toolFor.get(op.tool)) === op ? {} : { keepTool: true }) } : op),
  };
}

export function assemblyFiles(plan) {
  const files = new Set([`${CAP_FILE}.step`, ...columnFiles(plan.column), `${lidFile(plan)}.step`, "Top-Panel-Slots.step"]);
  for (const entry of plan.placements) {
    if (entry.cables) continue;
    else if (entry.generated === "lrs75") files.add(LRS75_TRAY_FILE);
    else if (entry.generated) { files.add(STARTER_TRAY.file); for (const panel of trayFacePanels(entry.generated)) files.add(`${panel.file}.step`); }
    else if (entry.shell) continue;
    else files.add(`${entry.file}.step`);
  }
  return [...files];
}

export function columnFiles(file) {
  return [`${file}.step`, ...(COLUMNS.find(column => column.file === file)?.snapSeats ? [M3_SNAP_SEAT_FILE] : [])];
}
