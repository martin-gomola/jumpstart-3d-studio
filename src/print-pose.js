import { rankPrintOrientations } from "../mcp/shared/geometry.js";

const AXIS_FACES = [[[0, 0, -1], "Bottom (−Z)"], [[0, 0, 1], "Top (+Z)"], [[1, 0, 0], "+X side"], [[-1, 0, 0], "−X side"], [[0, 1, 0], "+Y side"], [[0, -1, 0], "−Y side"]];

// Names the face that would lie on the bed when `down` (world direction) points at it.
export function bedFaceLabel(down) {
  const axis = AXIS_FACES.find(([d]) => d.every((v, i) => Math.abs(v - down[i]) < 1e-6));
  return axis ? axis[1] : `Flat face (${down.map(v => v.toFixed(2)).join(", ")})`;
}

// Best print poses for one world-space mesh, best first, plus the pose as placed.
export function printPoses(mesh, limit = 3) {
  const { candidates, limitations } = rankPrintOrientations(mesh);
  const row = (candidate, rank) => ({ rank, face: bedFaceLabel(candidate.down), current: candidate.current,
    overhangArea: candidate.overhangArea, bedContactArea: candidate.bedContactArea, height: candidate.height });
  const rows = candidates.map((candidate, index) => row(candidate, index + 1));
  const best = rows.slice(0, limit);
  const current = rows.find(entry => entry.current);
  return { poses: current && !best.includes(current) ? [...best, current] : best, note: limitations[0] };
}
