// Rough filament and time estimate for FDM parts, from each body's solid volume and surface area.
// ponytail: no slicing. Walls and top/bottom are a solid skin of SHELL mm over the surface, the rest
// prints at the infill fraction, and time is printed volume over an average flow. Expect about ±25 %
// against a slicer; tune `flow` to match one sliced plate.

export const MATERIALS = {
  PLA: 1.24,
  PETG: 1.27,
  ABS: 1.04,
  ASA: 1.07,
  TPU: 1.21,
};

const SHELL = 0.8; // mm: 2 walls of 0.42 mm, and 4 to 5 top/bottom layers spread over the surface
const FILAMENT_AREA = Math.PI * 0.875 ** 2; // mm², 1.75 mm filament

export function meshArea(vertices, triangles) {
  let area = 0;
  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i] * 3, b = triangles[i + 1] * 3, c = triangles[i + 2] * 3;
    const ux = vertices[b] - vertices[a], uy = vertices[b + 1] - vertices[a + 1], uz = vertices[b + 2] - vertices[a + 2];
    const vx = vertices[c] - vertices[a], vy = vertices[c + 1] - vertices[a + 1], vz = vertices[c + 2] - vertices[a + 2];
    area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return area;
}

// parts: [{ volume mm³, area mm² }]. flow: average mm³/s including travel and small-layer slowdowns.
export function estimatePrint(parts, { material = "PLA", infill = 0.15, flow = 10 } = {}) {
  let printed = 0;
  for (const { volume, area } of parts) {
    const v = Math.abs(volume) || 0;
    const skin = Math.min(v, (area || 0) * SHELL);
    printed += skin + (v - skin) * infill;
  }
  return {
    printed, // mm³ of plastic
    grams: (printed / 1000) * (MATERIALS[material] ?? MATERIALS.PLA),
    meters: printed / FILAMENT_AREA / 1000,
    seconds: printed / flow,
  };
}
