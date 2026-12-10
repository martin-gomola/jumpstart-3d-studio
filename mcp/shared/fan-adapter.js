// Square-frame Noctua NF-A8, NF-A9, NF-A12x25 and NF-A14 mounting patterns.
export const FAN_ADAPTER_PRESETS = [
  { size: 80, pitch: 71.5 },
  { size: 92, pitch: 82.5 },
  { size: 120, pitch: 105 },
  { size: 140, pitch: 124.5 },
];
export const HOSE_DIAMETER = { min: 25, max: 160, step: 0.1 };

const FLANGE = 4;
const WALL = 2.4;
const ROOT = 1; // 45° gusset at the wall-to-flange joint, which takes hose bending loads.
const BED_CHAMFER = 0.5; // Flange perimeter, air inlet and screw holes mate with the fan.
const HOLE_RADIUS = 2.2;
const HOSE_CLEARANCE = 0.2; // Per side, until fit is measured on the actual hose.
const NECK = 18;
const LEAD_IN = 0.6;
const MAX_SLOPE = 0.8; // Radial travel per mm of height, with the flange flat on the bed.

export function planFanAdapter(size, hoseDiameter) {
  const preset = FAN_ADAPTER_PRESETS.find(fan => fan.size === size);
  if (!preset) throw new Error("Choose a supported square fan size.");
  if (!Number.isFinite(hoseDiameter) || hoseDiameter < HOSE_DIAMETER.min || hoseDiameter > HOSE_DIAMETER.max ||
      Math.abs(hoseDiameter * 10 - Math.round(hoseDiameter * 10)) > 1e-7) {
    throw new Error("Enter a hose inside diameter from 25 to 160 mm in 0.1 mm steps.");
  }
  const inlet = size / 2 - 5; // Leaves flange width for the gusset around the air passage.
  const spigot = hoseDiameter / 2 - HOSE_CLEARANCE;
  const outlet = spigot - WALL;
  const rootZ = FLANGE + ROOT;
  const neckZ = rootZ + Math.max(18, Math.ceil(Math.abs(outlet - inlet) / MAX_SLOPE));
  const height = neckZ + NECK;
  const outside = [
    [inlet + WALL + ROOT, FLANGE], [inlet + WALL, rootZ],
    [spigot, neckZ], [spigot, height - LEAD_IN], [spigot - LEAD_IN, height],
  ];
  const inside = [[inlet + BED_CHAMFER, 0], [inlet, BED_CHAMFER], [inlet, rootZ], [outlet, neckZ], [outlet, height]];
  const points = [-1, 1].flatMap(x => [-1, 1].map(y => [x * preset.pitch / 2, y * preset.pitch / 2]));
  const holeSections = [[-0.1, HOLE_RADIUS + BED_CHAMFER + 0.1], [BED_CHAMFER, HOLE_RADIUS], [FLANGE + 0.1, HOLE_RADIUS]]
    .map(([z, radius], i) => ({
      id: `mount-${i}`, plane: "XY", origin: [0, 0, z], profile: { type: "circle", center: points[0], radius },
    }));
  const square = (id, z, width) => ({
    id, plane: "XY", origin: [0, 0, z],
    profile: { type: "roundedRect", width, height: width, radius: 0 },
  });
  const profile = (id, points) => ({ id, plane: "XZ", origin: [0, 0, 0], profile: { type: "polygon", points } });
  const name = `${size} mm fan to Ø${hoseDiameter} mm hose`;
  const plan = {
    name,
    sketches: [
      square("flange-bottom", 0, size - 2 * BED_CHAMFER),
      square("flange-bevel", BED_CHAMFER, size),
      square("flange-top", FLANGE, size),
      profile("transition-profile", [[0, FLANGE - 0.1], [outside[0][0], FLANGE - 0.1], ...outside, [0, height]]),
      profile("airway-profile", [[0, -0.1], [inlet + BED_CHAMFER, -0.1], ...inside, [outlet, height + 0.1], [0, height + 0.1]]),
      ...holeSections,
    ],
    features: [
      { id: "adapter", name, type: "loft", ruled: true, sections: ["flange-bottom", "flange-bevel", "flange-top"] },
      { id: "transition", type: "revolve", sketch: "transition-profile", operation: "join", target: "adapter" },
      { id: "airway", type: "revolve", sketch: "airway-profile", operation: "cut", target: "adapter" },
      { id: "mounting-holes", type: "loft", ruled: true, sections: holeSections.map(section => section.id),
        operation: "cut", target: "adapter", pattern: { axis: "Z", count: 4 } },
    ],
  };
  return {
    plan, size, pitch: preset.pitch, points, holeRadius: HOLE_RADIUS, height, flange: FLANGE,
    bedChamfer: BED_CHAMFER, inlet, spigot, inside, outside, footprint: Math.max(size, spigot * 2),
  };
}
