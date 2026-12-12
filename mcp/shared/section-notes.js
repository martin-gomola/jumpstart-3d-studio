export const SECTION_NOTE_KINDS = ["arrow", "line", "highlight", "text"];
export const SECTION_NOTE_MAX_TEXT = 240;

export const sectionAxes = axis => axis === "X" ? [2, 1, 0] : axis === "Y" ? [0, 2, 1] : [0, 1, 2];
const round = value => Math.round(value * 1000) / 1000 || 0;

export function sectionBoard(section) {
  const [u, v] = sectionAxes(section.axis);
  const project = point => [point[u], -point[v]];
  const lines = section.segments.map(segment => segment.map(project));
  const frame = section.bounds ? [[project(section.bounds.min), project(section.bounds.max)]] : lines;
  if (!frame.length) return null;
  const low = [Infinity, Infinity], high = [-Infinity, -Infinity];
  for (const segment of frame) for (const point of segment) for (let i = 0; i < 2; i++) {
    low[i] = Math.min(low[i], point[i]);
    high[i] = Math.max(high[i], point[i]);
  }
  const margin = Math.max(0.1, Math.max(high[0] - low[0], high[1] - low[1]) * 0.08);
  const viewBox = [low[0] - margin, low[1] - margin, high[0] - low[0] + 2 * margin, high[1] - low[1] + 2 * margin];
  return { lines, viewBox, project };
}

export function normalizeSectionNote(section, input) {
  const board = sectionBoard(section);
  if (!board || !SECTION_NOTE_KINDS.includes(input?.kind)) throw new Error("Choose a note tool and a visible drawing.");
  const { kind, points } = input;
  const text = typeof input.text === "string" ? input.text.trim() : "";
  if (kind === "text" && (!text || text.length > SECTION_NOTE_MAX_TEXT)) throw new Error("Enter a note of 1–240 characters.");
  if (text.length > SECTION_NOTE_MAX_TEXT) throw new Error("Note intent must be 240 characters or fewer.");
  const [minX, minY, width, height] = board.viewBox;
  if (!Array.isArray(points) || points.length !== (kind === "text" ? 1 : 2) ||
      !points.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) &&
        p[0] >= minX && p[0] <= minX + width && p[1] >= minY && p[1] <= minY + height)) {
    throw new Error("Place the note inside the section.");
  }
  if (points.length === 2) {
    const [a, b] = points;
    const dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]);
    if (kind === "highlight" ? Math.min(dx, dy) < 0.1 : Math.hypot(dx, dy) < 0.1) throw new Error("Drag further to mark an area or direction.");
  }
  const [u, v, normal] = sectionAxes(section.axis);
  return { kind, points: points.map(([x, y]) => {
    const point = [0, 0, 0];
    point[u] = round(x); point[v] = round(-y); point[normal] = section.offset;
    return point;
  }), ...(text ? { text } : {}) };
}
