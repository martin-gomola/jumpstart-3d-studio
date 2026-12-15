// Every part of a planned rack, by the id the Mini rack panel copies for an agent, and how to build
// each one alone in its print pose. The panel and the MCP tool jumpstart_preview_minirack_part both
// resolve ids here, against the same plan, so an id always names the part this rack prints (a 6U
// rack's column, not the 4U catalog one). Plain module: the caller fetches the STEP assets.
import { LRS75_TRAY_FILE, LRS75_TRAY_VERSION, STARTER_TRAY, bevelledPlan, chamferedPlan, columnFiles, columnPrintPlan, cornerStripPrintPlan, grommetPlan, m3SnapFramePlan,
  minirackPartPlan, notchCoverPlan, panelPlan, passthroughPlan, rackPrintName, shellPlan, trayFacePanels, trayPlan } from "../../shared/minirack.js";
import { CAP_FILE, MINIRACK_PARTS } from "../../shared/minirack-structure.js";

export const STARTING_POINTS = [
  { id: "frame-0.5u", file: "Tray-0.5U-Template-Starter", units: 0.5, chamfer: true, qty: 1, optional: true, name: "Empty frame 0.5U", note: "the stock 0.5U face plate with nothing cut, chamfered corners, print outer face down" },
  { id: "frame-1u", file: "Tray-1U-Template-Starter-2", units: 1, chamfer: true, qty: 1, optional: true, name: "Empty frame 1U", note: "the stock 1U tray, face and floor with nothing cut, chamfered corners, print floor down" },
];
const structure = part => part.column || part.strip || part.file === CAP_FILE || part.id === "corner-lid" || part.id === "corner-floor";
const accessories = part => part.frame || part.grommet;
const trayPart = part => part.file?.startsWith("Tray-") || part.name?.toLowerCase().includes("tray");

// The parts in the panel's groups. Each row: ref (the copied id), name, qty, note, optional, and what
// to build (kind plus the plan entry it comes from).
export function rackPartGroups(plan) {
  const corner = part => ({ ref: part.id, name: part.name, qty: part.qty, note: part.note, optional: !!part.optional, kind: "corner", part, ...(part.version ? { version: part.version } : {}) });
  return [
    { title: "Structure", rows: plan.corners.filter(structure).map(corner) },
    { title: "Trays", rows: [
      ...plan.trays.map(tray => {
        const standard = { ref: `tray-${tray.id}`, name: tray.name, qty: tray.qty, note: "print floor down", kind: "tray", part: tray, fits: true };
        if (tray.id !== "lrs75") return standard;
        return { ...standard, note: "print the front face on the bed", kind: "lrs75", fits: false, version: LRS75_TRAY_VERSION };
      }),
      ...plan.covers.map(cover => ({ ref: cover.id, name: cover.name, qty: cover.qty, note: "clips into the device tray, print back face down", kind: "cover", part: cover, fits: true })),
      ...plan.corners.filter(part => !structure(part) && !accessories(part) && trayPart(part)).map(corner),
    ] },
    { title: "Panels", rows: [
      ...plan.shells.map(run => ({ ref: run.id, name: run.name, qty: 1, note: "print outer face down", kind: "shell", part: run })),
      ...(plan.passthrough ? [{ ref: plan.passthrough.id, name: plan.passthrough.name, qty: 1, note: "print outer face down", kind: "passthrough", part: plan.passthrough }] : []),
      ...plan.corners.filter(part => !structure(part) && !accessories(part) && !trayPart(part)).map(corner),
    ] },
    { title: "Accessories", rows: plan.corners.filter(accessories).map(corner) },
    // Empty stock frames, chamfered and countersunk like the rack's own trays: a start for a part of
    // one's own, edited in CAD. In every rack, whatever it holds.
    { title: "Starting points", rows: STARTING_POINTS.map(corner) },
  ].filter(group => group.rows.length);
}
export const rackPartRows = plan => rackPartGroups(plan).flatMap(group => group.rows);
export const rackPartTitle = (row, name = row.name) => rackPrintName(name, row.version);

// The part a region of the Mini rack drawing shows (rack-builder-draw.js `view.pick`), or null. A
// region is { type: "shelf", entry } for a front shelf, { type: "wall", side, entry } for a placement
// on a side or the back, or one of "lid", "floor", "cap-top", "cap-bottom", "corner".
export function rackPartAt(plan, region) {
  const rows = rackPartRows(plan), has = ref => rows.some(row => row.ref === ref) ? ref : null;
  const byFile = file => rows.find(row => row.kind === "corner" && row.part.file === file && !row.part.blanks && !row.part.optional)?.ref ?? null;
  const shellAt = (side, z) => plan.shells.find(run => run.side === side && run.z === z)?.id ?? null;
  const fixed = { lid: "corner-lid", floor: "corner-floor", "cap-top": "corner-cap-top", "cap-bottom": "corner-cap", corner: "corner-column" };
  if (typeof region === "string") return has(fixed[region]);
  const { entry } = region;
  if (region.type === "shelf") {
    if (entry.kind === "free") return null;
    if (entry.kind === "pi") return entry.layout === "plain" ? has("pi-tray-plain") : byFile(entry.layout === "centre" ? "Tray-0.5U-RPi4" : PI_TRAY_FILE);
    if (entry.kind === "blank") return shellAt("front", entry.z);
    return has(`tray-${entry.id}`);
  }
  if (entry.cables) return plan.passthrough?.id ?? null;
  if (entry.shell || entry.io) return shellAt(region.side, entry.z) ?? plan.passthrough?.id ?? null;
  return entry.file ? byFile(entry.file) : null;
}
const PI_TRAY_FILE = "Tray-0.5U-RPi4x2";

// The rack parts on the plate: part id to the ids of the bodies the panel's Add put there. A part
// added alone is built by rackPartPlan, whose plan name every body it makes keeps (body.mcpSource).
export function platedParts(document, plan) {
  const plated = new Map();
  for (const row of rackPartRows(plan)) {
    const ids = document.bodies.filter(body => body.mcpSource?.plan === rackPartTitle(row, row.ref)).map(body => body.id);
    if (ids.length) plated.set(row.ref, ids);
  }
  return plated;
}

const catalog = part => MINIRACK_PARTS.find(entry => entry.id === part.id && entry.file === part.file);
// The STEP and STL files a row's plan imports.
export function rackPartFiles(row) {
  const part = row.part;
  if (row.kind === "lrs75") return [LRS75_TRAY_FILE];
  if (row.kind === "tray") return [STARTER_TRAY.file, ...trayFacePanels(part.id).map(panel => `${panel.file}.step`)];
  if (row.kind !== "corner") return [];
  if (catalog(part)) return part.column ? columnFiles(part.file) : [`${part.file}.step`];
  if (part.grommet || part.panel || part.strip || part.frame) return [];
  return part.column ? columnFiles(part.file) : [`${part.file}.step`];
}
// The row's part alone, in its print pose. ids maps each file of rackPartFiles to its asset id;
// clearance (per side), vents and magnet size are the rack's own.
export function rackPartPlan(row, ids, { clearance, vents, magnet }) {
  const part = row.part;
  if (row.kind === "lrs75") {
    // The exported CAD solid has the arm-root tapers and bed-side screw chamfers
    // built in. Import in its authored print orientation.
    return { name: rackPartTitle(row, row.ref), operations: [{ id: row.ref, type: "import", assetId: ids[LRS75_TRAY_FILE] }] };
  }
  const plan = row.kind === "tray" ? trayPlan(part.id, ids, clearance)
    : row.kind === "cover" ? notchCoverPlan(part.device, clearance)
    : row.kind === "shell" ? shellPlan(part, {}, { vents, magnet })
    : row.kind === "passthrough" ? passthroughPlan(part, {}, { magnet })
    : catalog(part) ? minirackPartPlan(part, ids, part.column ? { magnet } : {})
    : part.frame ? m3SnapFramePlan() : part.grommet ? grommetPlan()
    : part.strip ? cornerStripPrintPlan(part.units) : part.panel ? panelPlan(ids, { vents, magnet })
    : part.chamfer ? chamferedPlan(part.file, ids, part.units, part.blanks ? { blanks: part.blanks } : {}) : part.column ? columnPrintPlan(`${part.file}.step`, ids, { magnet })
    : bevelledPlan(part.file, ids, { accent: part.accent, feet: part.feet, fan: part.fan });
  return { ...plan, name: rackPartTitle(row, row.ref) };
}
