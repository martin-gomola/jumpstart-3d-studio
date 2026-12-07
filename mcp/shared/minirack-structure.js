// MiniRack structural parts. The catalog and assembly share these part definitions.
// The column dimensions and hole positions are measured from the source STEP files.
export const COLUMN_4U_FILE = "Structure-Col-4U";
export const COLUMNS = [
  { file: COLUMN_4U_FILE, units: 4, length: 218.2, hole: -89.3, sleeve: "l", snapSeats: true },
  { file: "Structure-Col-6U-dual-magnet", units: 6, length: 307.2, hole: -94.3, sleeve: "end", snapSeats: false },
];
export const CORNER_COLUMN_PART = {
  id: "corner-column", file: COLUMN_4U_FILE, name: "Corner column 4U", qty: 4, column: true,
  printPose: "lying on both edge flats, groove up",
};

export const CAP_FILE = "Structure-Cap-v2";
export const CAPS = [
  { id: "corner-cap", name: "Bottom cap", feet: true },
  { id: "corner-cap-top", name: "Top cap", top: true },
].map(cap => ({ ...cap, file: CAP_FILE, qty: 1, printPose: "wide face down" }));

export const MINIRACK_PARTS = [CORNER_COLUMN_PART, ...CAPS];
export const rackPrintName = name => `${name}-v1`;
export const minirackPartInfo = ({ id, name, qty, printPose }) => ({ id, name: rackPrintName(name), qty, printPose });

export const M3_SNAP_SEAT_FILE = "m3-snap-seat-tool-v1.step";
// Keep the verified test geometry and flat print pose from the original STL export.
export const M4_SNAP_FRAME = {
  id: "m4-snap-frame", name: "M4 snap frame", asset: "m4-snap-frame-v1.stl", optional: true,
  note: "floorless frame with two snap rails and an M4 nut retainer, print flat",
};
export const M3_FIRST_PANEL_ROW = 36.225;
export const CAP_SINK = { z: 15, at: 89.3, boreCentre: -95.75, boreDepth: 8 };
export const FOOT_NUT = { flats: 7.2, seat: 3.05, depth: 3.4, baseZ: 0.2, baseDiameter: 10.4, rimDiameter: 11.4 };

// 45° lead-in on the held faces and the measured 4U fit in the already printed Cap.
export const SOCKET = { gap: 0.2, depth: 19, chamfer: 0.5, bottom4U: 5.25 };
