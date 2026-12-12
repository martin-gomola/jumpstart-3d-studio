import { sectionTriangleMesh } from "./geometry.js";
import { normalizeSectionNote, SECTION_NOTE_MAX_TEXT, sectionAxes } from "./section-notes.js";

export const MODEL_NOTE_AXES = [
  { axis: "Y", label: "Front" }, { axis: "X", label: "Left" }, { axis: "Z", label: "Top" },
];
export const SURFACE_NOTE_VIEW = { id: "view-3d", label: "3D view", kind: "3d" };
export function surfaceNoteText(text) {
  const value = typeof text === "string" ? text.trim() : "";
  if (!value || value.length > SECTION_NOTE_MAX_TEXT) throw new Error("Enter a note of 1–240 characters.");
  return value;
}

// Reconstruct the picked point on the checked mesh, in body-local millimetres.
export function surfaceNoteLocation(mesh, input) {
  const { kind, faceIndex, weights } = input ?? {};
  if (kind !== "arrow" && kind !== "text") throw new Error("Choose Arrow or Text.");
  const text = kind === "text" ? surfaceNoteText(input.text)
    : typeof input.text === "string" && input.text.trim() ? surfaceNoteText(input.text) : "";
  if (!Number.isSafeInteger(faceIndex) || faceIndex < 0 || faceIndex >= mesh.triangles.length / 3 ||
      !Array.isArray(weights) || weights.length !== 3 ||
      !weights.every(weight => Number.isFinite(weight) && weight >= -1e-8 && weight <= 1 + 1e-8) ||
      Math.abs(weights.reduce((sum, weight) => sum + weight, 0) - 1) > 1e-8) {
    throw new Error("Pick a point on the visible surface.");
  }
  const vertices = Array.from(mesh.triangles.slice(faceIndex * 3, faceIndex * 3 + 3));
  const anchor = [0, 1, 2].map(axis => {
    const position = vertices.reduce((sum, index, i) => sum + mesh.vertices[index * 3 + axis] * weights[i], 0);
    return Math.round(position * 1000) / 1000 || 0;
  });
  return { kind, ...(text ? { text } : {}), points: [anchor], anchor, anchorKind: "surface" };
}

export function modelNoteView(mesh, kind, axis, offset) {
  const settings = MODEL_NOTE_AXES.find(view => view.axis === axis);
  if (!settings || (kind !== "view" && kind !== "section")) throw new Error("Choose a supported view or section.");
  const normal = sectionAxes(axis)[2];
  const { bounds } = mesh;
  const min = bounds.min[normal], max = bounds.max[normal];
  const depth = kind === "section" ? offset : (min + max) / 2;
  if (!Number.isFinite(depth) || depth < min || depth > max) throw new Error("The section is outside this body.");
  const label = `${settings.label} ${kind}`;
  const cut = kind === "section" ? sectionTriangleMesh(mesh, { axis, offset: depth, tolerance: 0.0001 }) : null;
  if (cut && !cut.segments.length) throw new Error("This section does not intersect the selected body.");
  return { id: `${kind}-${axis}`, label, kind, axis, offset: depth, bounds, segments: cut?.segments ?? [] };
}

// Intersect the orthographic ray with the same local triangles used to draw the body.
export function noteSurfacePoint(mesh, axis, point) {
  const [u, v, depth] = sectionAxes(axis);
  const { vertices, triangles } = mesh;
  const sign = axis === "Z" ? 1 : -1;
  let best;
  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i] * 3, b = triangles[i + 1] * 3, c = triangles[i + 2] * 3;
    const bu = vertices[b + u] - vertices[a + u], bv = vertices[b + v] - vertices[a + v];
    const cu = vertices[c + u] - vertices[a + u], cv = vertices[c + v] - vertices[a + v];
    const determinant = bu * cv - bv * cu;
    if (Math.abs(determinant) < 1e-10) continue;
    const du = point[u] - vertices[a + u], dv = point[v] - vertices[a + v];
    const s = (du * cv - dv * cu) / determinant, t = (bu * dv - bv * du) / determinant;
    if (s < -1e-8 || t < -1e-8 || s + t > 1 + 1e-8) continue;
    const hit = vertices[a + depth] + s * (vertices[b + depth] - vertices[a + depth]) + t * (vertices[c + depth] - vertices[a + depth]);
    if (best === undefined || sign * hit > sign * best) best = hit;
  }
  if (best === undefined) return null;
  const hit = point.slice();
  hit[depth] = best;
  return hit;
}

export function modelNoteLocation(mesh, view, input) {
  const note = normalizeSectionNote(view, input);
  if (view.kind === "section") return { ...note, anchorKind: "section-plane" };
  const [a, b = a] = note.points, depth = sectionAxes(view.axis)[2];
  const target = note.kind === "highlight" ? a.map((value, i) => (value + b[i]) / 2) : b;
  const surface = noteSurfacePoint(mesh, view.axis, target);
  const points = surface ? note.points.map(point => point.map((value, i) => i === depth ? surface[i] : value)) : note.points;
  return { ...note, points, ...(surface ? { anchor: surface } : {}), anchorKind: surface ? "surface" : "view-plane" };
}

export function notePointInWorld(matrix, point) {
  return [0, 1, 2].map(i => matrix[i] * point[0] + matrix[4 + i] * point[1] + matrix[8 + i] * point[2] + matrix[12 + i]);
}
