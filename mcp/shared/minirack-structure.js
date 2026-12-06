// MiniRack structural parts. The catalog and assembly share these part definitions.
// The column dimensions and hole positions are measured from the source STEP files.
export const COLUMN_4U_FILE = "Structure-Col-4U";
export const COLUMNS = [
  { file: COLUMN_4U_FILE, units: 4, length: 218.2, hole: -89.3, sleeve: "l", snapSeats: true },
  { file: "Structure-Col-6U-dual-magnet", units: 6, length: 307.2, hole: -94.3, sleeve: "end", snapSeats: false },
];

export const CAP_FILE = "Structure-Cap-v2";
export const CAPS = [
  { id: "corner-cap", file: CAP_FILE, name: "Bottom cap", feet: true },
  { id: "corner-cap-top", file: CAP_FILE, name: "Top cap", top: true },
];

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
