import { sectionAxes } from "./section-notes.js";

const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&apos;" })[char]);
const fmt = value => Number(value.toFixed(3));

function projectedSilhouette(mesh, axes) {
  const [u, v, depth] = axes, { vertices, triangles } = mesh;
  const edges = new Map();
  for (let i = 0; i < triangles.length; i += 3) {
    const ids = [triangles[i], triangles[i + 1], triangles[i + 2]];
    const p = ids.map(id => [vertices[id * 3], vertices[id * 3 + 1], vertices[id * 3 + 2]]);
    const a = p[1].map((x, j) => x - p[0][j]), b = p[2].map((x, j) => x - p[0][j]);
    const normal = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const front = normal[depth] > 1e-9;
    for (const [ia, ib] of [[0, 1], [1, 2], [2, 0]]) {
      const first = ids[ia], second = ids[ib], key = first < second ? `${first}:${second}` : `${second}:${first}`;
      const entry = edges.get(key) ?? { a: p[ia], b: p[ib], fronts: [] };
      entry.fronts.push(front); edges.set(key, entry);
    }
  }
  return [...edges.values()].filter(edge => edge.fronts.length === 1 || edge.fronts.includes(true) && edge.fronts.includes(false))
    .map(({ a, b }) => [[a[u], -a[v]], [b[u], -b[v]]]);
}

export function sectionNotesSvg(mesh, view, notes, { width = 1280, height = 900 } = {}) {
  const axes = sectionAxes(view.axis), [u, v] = axes;
  const project = point => [point[u], -point[v]];
  const segments = view.kind === "section"
    ? (view.segments ?? []).map(segment => segment.map(project))
    : projectedSilhouette(mesh, axes);
  const min = project(view.bounds.min), max = project(view.bounds.max);
  let low = [Math.min(min[0], max[0]), Math.min(min[1], max[1])];
  let high = [Math.max(min[0], max[0]), Math.max(min[1], max[1])];
  for (const note of notes) for (const point of note.localPoints ?? note.points ?? []) {
    const p = project(point);
    low = low.map((value, i) => Math.min(value, p[i]));
    high = high.map((value, i) => Math.max(value, p[i]));
  }
  const span = Math.max(high[0] - low[0], high[1] - low[1], 1);
  const margin = span * 0.1;
  low = low.map(value => value - margin); high = high.map(value => value + margin);
  const scale = Math.min((width - 100) / (high[0] - low[0]), (height - 110) / (high[1] - low[1]));
  const ox = (width - (high[0] - low[0]) * scale) / 2 - low[0] * scale;
  const oy = (height - (high[1] - low[1]) * scale) / 2 - low[1] * scale;
  const px = point => [fmt(point[0] * scale + ox), fmt(point[1] * scale + oy)];
  const path = segments.map(([a, b]) => {
    const [x1, y1] = px(a), [x2, y2] = px(b);
    return `M${x1} ${y1}L${x2} ${y2}`;
  }).join("");
  const marks = notes.map(note => {
    const points = (note.localPoints ?? note.points ?? []).map(point => px(project(point)));
    if (!points.length) return "";
    const [a, b = a] = points, label = `#${note.noteId}${note.text ? ` · ${note.text}` : ""}`;
    if (note.kind === "highlight") return `<g><rect x="${Math.min(a[0], b[0])}" y="${Math.min(a[1], b[1])}" width="${Math.max(1, Math.abs(b[0] - a[0]))}" height="${Math.max(1, Math.abs(b[1] - a[1]))}" fill="#c4663e" fill-opacity=".16" stroke="#a94c2b" stroke-width="2"/><text x="${b[0] + 8}" y="${b[1] - 8}">${esc(label)}</text></g>`;
    if (note.kind === "text") return `<g><circle cx="${a[0]}" cy="${a[1]}" r="5"/><text x="${a[0] + 9}" y="${a[1] - 9}">${esc(note.text ?? label)}</text></g>`;
    let arrow = "";
    if (note.kind === "arrow") {
      const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy), head = Math.min(12, length * 0.35);
      if (length > 0) {
        const ux = dx / length, uy = dy / length;
        arrow = `<path d="M${b[0]} ${b[1]}l${fmt(-head * (ux - uy * 0.45))} ${fmt(-head * (uy + ux * 0.45))}l${fmt(-head * uy * 0.9)} ${fmt(head * ux * 0.9)}Z"/>`;
      }
    }
    return `<g><path d="M${a[0]} ${a[1]}L${b[0]} ${b[1]}"/>${arrow}<text x="${b[0] + 8}" y="${b[1] - 8}">${esc(label)}</text></g>`;
  }).join("");
  const title = `${view.label} · ${view.axis} = ${fmt(view.offset)} mm`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#fff"/><text x="32" y="38" class="title">${esc(title)}</text><path class="edge" d="${path}"/><g class="mark">${marks}</g><text x="32" y="${height - 24}" class="footer">${notes.length} saved mark${notes.length === 1 ? "" : "s"} · body-local mm</text><style>.title{font:600 19px sans-serif;fill:#20262c}.footer{font:14px sans-serif;fill:#505b64}.edge{fill:none;stroke:#30383e;stroke-width:1.6;stroke-linecap:round}.mark{fill:#a94c2b;stroke:#a94c2b;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}.mark text{font:600 14px sans-serif;fill:#7f3219;stroke:#fff;stroke-width:4;paint-order:stroke;stroke-linejoin:round}</style></svg>`;
}
