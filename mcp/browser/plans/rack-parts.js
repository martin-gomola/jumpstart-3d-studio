// Every part of a planned rack, by the id the Mini rack panel copies for an agent, and how to build
// each one alone in its print pose. The panel and the MCP tool jumpstart_preview_minirack_part both
// resolve ids here, against the same plan, so an id always names the part this rack prints (a 6U
// rack's column, not the 4U catalog one). Plain module: the caller fetches the STEP assets.
import { STARTER_TRAY, bevelledPlan, chamferedPlan, columnFiles, columnPrintPlan, cornerStripPrintPlan, grommetPlan, m3SnapFramePlan, m4SnapFramePlan,
  minirackPartPlan, notchCoverPlan, panelPlan, passthroughPlan, rackPrintName, shellPlan, trayFacePanels, trayPlan } from "../../shared/minirack.js";
import { CAP_FILE, M4_SNAP_FRAME, MINIRACK_PARTS } from "../../shared/minirack-structure.js";

const structure = part => part.column || part.strip || part.file === CAP_FILE || part.id === "corner-lid" || part.id === "corner-floor";
const accessories = part => part.frame || part.grommet;

// The parts in the panel's groups. Each row: ref (the copied id), name, qty, note, optional, and what
// to build (kind plus the plan entry it comes from).
export function rackPartGroups(plan) {
  const corner = part => ({ ref: part.id, name: part.name, qty: part.qty, note: part.note, optional: !!part.optional, kind: "corner", part });
  return [
    { title: "Structure", rows: plan.corners.filter(structure).map(corner) },
    { title: "Device trays", rows: [
      ...plan.trays.map(tray => ({ ref: `tray-${tray.id}`, name: tray.name, qty: tray.qty, note: "print floor down", kind: "tray", part: tray, fits: true })),
      ...plan.covers.map(cover => ({ ref: cover.id, name: cover.name, qty: cover.qty, note: "clips into the device tray, print back face down", kind: "cover", part: cover, fits: true })),
    ] },
    { title: "Panels and shells", rows: [
      ...plan.shells.map(run => ({ ref: run.id, name: run.name, qty: 1, note: "print outer face down", kind: "shell", part: run })),
      ...(plan.passthrough ? [{ ref: plan.passthrough.id, name: plan.passthrough.name, qty: 1, note: "print outer face down", kind: "passthrough", part: plan.passthrough }] : []),
      ...plan.corners.filter(part => !structure(part) && !accessories(part)).map(corner),
    ] },
    { title: "Accessories", rows: [...plan.corners.filter(accessories), M4_SNAP_FRAME].map(corner) },
  ].filter(group => group.rows.length);
}
export const rackPartRows = plan => rackPartGroups(plan).flatMap(group => group.rows);

const catalog = part => MINIRACK_PARTS.find(entry => entry.id === part.id && entry.file === part.file);
// The STEP and STL files a row's plan imports.
export function rackPartFiles(row) {
  const part = row.part;
  if (row.kind === "tray") return [STARTER_TRAY.file, ...trayFacePanels(part.id).map(panel => `${panel.file}.step`)];
  if (row.kind !== "corner") return [];
  if (catalog(part)) return part.column ? columnFiles(part.file) : [`${part.file}.step`];
  if (part.asset) return [part.asset];
  if (part.grommet || part.panel || part.strip || part.frame) return [];
  return part.column ? columnFiles(part.file) : [`${part.file}.step`];
}
// The row's part alone, in its print pose. ids maps each file of rackPartFiles to its asset id;
// clearance (per side) and vents are the rack's own.
export function rackPartPlan(row, ids, { clearance, vents }) {
  const part = row.part;
  const plan = row.kind === "tray" ? trayPlan(part.id, ids, clearance)
    : row.kind === "cover" ? notchCoverPlan(part.device, clearance)
    : row.kind === "shell" ? shellPlan(part, {}, { vents })
    : row.kind === "passthrough" ? passthroughPlan(part, {})
    : catalog(part) ? minirackPartPlan(part, ids)
    : part.id === M4_SNAP_FRAME.id ? m4SnapFramePlan(ids[part.asset]) : part.frame ? m3SnapFramePlan() : part.grommet ? grommetPlan()
    : part.strip ? cornerStripPrintPlan(part.units) : part.panel ? panelPlan(ids, { vents })
    : part.chamfer ? chamferedPlan(part.file, ids, part.units) : part.column ? columnPrintPlan(`${part.file}.step`, ids)
    : bevelledPlan(part.file, ids, { accent: part.accent, feet: part.feet });
  return { ...plan, name: rackPrintName(row.ref) };
}
