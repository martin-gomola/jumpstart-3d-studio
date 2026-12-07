// The Rack builder's drawings, ported from design/minirack-mockup.html: SVG strings in millimetres
// for the front, sides, back and lid, and CSS boxes for the 3D view. Plain functions, no DOM: the
// page puts the strings into its own containers. What is drawn comes from planRack: `shelves` from
// its levels, the walls from its placements, so the picture and the generated parts agree.
import { DEVICES, TRAY_FIT, faceWindowWidth } from "../../shared/minirack.js";

export const U = 44.5;

// Shelf names and notes as the builder words them, and the shelves a plan's levels make.
export const SHORT = { lrs75: "Mean Well LRS-75-5", flexMini: "UniFi Flex Mini", macMiniM4: "Mac Mini M4", zboxCI325: "Zotac ZBOX CI325 nano" };
export const KIND = { rpi4b: "pi", flexMini: "flex", lrs75: "psu", blank: "blank" };
export const NOTE = { psu: "closed face", flex: "window and vent cover", pi: "stock tray", device: "generated tray" };
const nameOf = (id, devices) => id === "rpi4b" ? `${devices} × Raspberry Pi 4` : id === "blank" ? "Blank panel" : SHORT[id] ?? DEVICES[id].name;
export const units = u => `${u}U`;

// The rack's shelves bottom up, as the drawings and the inspector use them; a short stack ends in a free slot.
export function shelvesOf(plan, height) {
  const list = plan.levels.map(level => {
    const kind = KIND[level.id] ?? "device";
    return { at: level.at, id: level.id, kind, z: level.z, units: level.units, devices: level.devices, name: nameOf(level.id, level.devices),
      note: kind === "blank" ? units(level.units) : `${units(level.units)} · ${NOTE[kind]}` };
  });
  const top = plan.levels.reduce((z, level) => Math.max(z, level.z + level.units), 0);
  if (top < height) list.push({ kind: "free", z: top, units: height - top, name: `${units(height - top)} free`, note: "click to fill" });
  return list;
}

const PITCH = 22.25, HOLE_X = 89.3, FIRST = 11.15;            // slot pitch, screw grid
const CAP = 24.8, GAP = 0.35, PLATE = 4, FEET = 9;             // caps, lid and floor plates, feet
const SLOT_BASE = 25.15;                                       // minirack.js FRAME.slotBase

// Height in mm of a rack with `units` slots, as drawn: plate, cap, gap, slots, gap, cap, plate.
export const rackHeightMm = units => 2 * (PLATE + CAP + GAP) + units * U;

const r = (x, yy, w, h, fill, extra = "") => `<rect x="${x}" y="${yy}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;
const hex = (cx, cy, flats, sideways) => {
  const R = flats / Math.sqrt(3), pts = sideways
    ? [[R, 0], [R / 2, flats / 2], [-R / 2, flats / 2], [-R, 0], [-R / 2, -flats / 2], [R / 2, -flats / 2]]
    : [[0, R], [flats / 2, R / 2], [flats / 2, -R / 2], [0, -R], [-flats / 2, -R / 2], [-flats / 2, R / 2]];
  return `<polygon points="${pts.map(([a, b]) => `${(cx + a).toFixed(2)},${(cy + b).toFixed(2)}`).join(" ")}" fill="var(--cavity)"/>`;
};
// Countersunk M3 head in a 6.7 mm sink.
const screw = (x, yy) => `<circle cx="${x}" cy="${yy}" r="3.35" fill="var(--print-2)"/><circle cx="${x}" cy="${yy}" r="2.7" fill="var(--metal)" stroke="var(--edge)" stroke-width=".3"/>${hex(x, yy, 1.5, true)}`;

// Side vents, ported from minirack.js ventFields: honeycomb, rosette, and hex camo with its shark head.
const VENT = { width: 10, pitch: 14, margin: 24, corner: 2 };
function honeycomb(W, H) {
  const row = VENT.pitch * Math.sqrt(3) / 2, reach = VENT.width / Math.sqrt(3), room = s => s - 2 * (VENT.margin + reach);
  const cols = Math.floor(room(W) / VENT.pitch) + 1; let rows = Math.floor(room(H) / row) + 1; if (rows % 2 === 0) rows--;
  const corner = Math.min(VENT.corner, (rows - 1) / 2), pts = [];
  for (let j = 0; j < rows; j++) { const n = j % 2 ? cols - 1 : cols, drop = Math.max(0, corner - Math.min(j, rows - 1 - j));
    for (let i = drop; i < n - drop; i++) pts.push([(i - (n - 1) / 2) * VENT.pitch, (j - (rows - 1) / 2) * row, VENT.width]); }
  return pts;
}
function rosette(W, H) {
  const pitch = 8.5, row = pitch * Math.sqrt(3) / 2, reach = 6 / Math.sqrt(3), radius = Math.min(W, H) / 2 - VENT.margin / 2, wedge = Math.PI / 4, pts = [];
  for (let j = -12; j <= 12; j++) for (let i = -12; i <= 12; i++) {
    const x = (i + (j % 2 ? 0.5 : 0)) * pitch, yy = j * row, d = Math.hypot(x, yy);
    if (d < 2 * pitch || d + reach > radius) continue;
    const a = (Math.atan2(yy, x) + 2 * Math.PI) % (2 * Math.PI), k = Math.floor(a / wedge), off = a - k * wedge;
    if (k % 2 || d * Math.sin(Math.min(off, wedge - off)) < reach + 1) continue;
    pts.push([x, yy, 6]);
  }
  return pts;
}
const SHARK = [[-1, .5], [-.3, .75], [.4, .62], [.85, .42], [1, .25], [.8, .12], [.3, .02], [-.05, -.08], [.3, -.22], [.75, -.45], [.82, -.58], [.45, -.78], [-.3, -.82], [-1, -.7]];
const MOUTH = [[1.05, .25], [-.05, -.08], [.86, -.58]];
function dist(poly, [px, py]) {
  let inside = false, d = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j], [bx, by] = poly[i];
    if ((ay > py) !== (by > py) && px < ax + (py - ay) / (by - ay) * (bx - ax)) inside = !inside;
    const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
    d = Math.min(d, Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay)));
  }
  return inside ? -d : d;
}
function camo(W, H) {
  const sizes = [2.5, 4.5, 6.5, 8], row = 10 * Math.sqrt(3) / 2, winW = W - 2 * VENT.margin, winH = H - 2 * VENT.margin;
  const s = .85 * Math.min(winW / 2, winH / 1.6), sc = p => p.map(([a, b]) => [a * s, b * s]), head = sc(SHARK), mouth = sc(MOUTH);
  const eye = [.42 * s, .32 * s], g = Math.round(-.3 * s / row), gills = [g, g - 2, g - 4].map(i => i * row), shark = winH >= 80, pts = [];
  const field = (x, yy) => (Math.sin(x / 23 + 1.3) + Math.sin(yy / 17 - .4) + Math.sin((x + yy) / 31 + 2.1) + Math.sin((x - 1.7 * yy) / 41)) / 8 + .5;
  for (let i = -15; i <= 15; i++) for (let j = -15; j <= 15; j++) {
    const x = i * row, yy = (j + (i % 2 ? .5 : 0)) * 10;
    if (Math.abs(x) > winW / 2 || Math.abs(yy) > winH / 2) continue;
    const n = field(x, yy); let k = n > .6 ? 2 : n > .45 ? 1 : 0;
    if (shark) {
      const d = dist(head, [x, yy]);
      if (Math.hypot(x - eye[0], yy - eye[1]) < .16 * s || (gills.some(q => Math.abs(x - q) < 1) && Math.abs(yy) < .38 * s)) k = 0;
      else if (dist(mouth, [x, yy]) < 0) k = d < 7 ? 1 : 0;
      else k = d < -4 ? 4 : d < 2 ? 3 : k;
    }
    if (k) pts.push([x, yy, sizes[k - 1], true]);
  }
  return pts;
}
const PATTERNS = { camo, honeycomb, rosette };
// Wall y runs up; the drawing's y runs down, and +x is the rack's front edge.
const vents = (style, W, H, cx, cy) => PATTERNS[style](W, H).map(([x, v, f, side]) => hex(cx + x, cy - v, f, side)).join("");
// The swatch on a vent pattern button: one side wall's field.
export const ventSwatch = style => r(-99.8, -88.6, 199.6, 177.3, "var(--print)", 'rx="3"') + vents(style, 199.6, 177.3, 0, 0);

// The back shell's "bubbles" vents (minirack.js bubbleFields).
const BUBBLES = { streams: 16, sizes: [2.5, 3.5, 4.5, 5.5, 6.5], gap: 2, wobble: 2, rise: .8, start: 14 };
function bubbles(W, H) {
  const b = BUBBLES, corner = s => s * 2 / Math.sqrt(3), hash = n => (Math.sin(n * 12.9898) * 43758.5453) % 1;
  const ax = W / 2 - VENT.margin, az = H / 2 - VENT.margin, holes = [], pitch = 2 * ax / b.streams;
  for (let i = 0; i < b.streams; i++) {
    const base = -ax + pitch * (i + .5), phase = 6.3 * Math.abs(hash(i + 1));
    let v = -az + b.start * Math.abs(hash(i + 7)), k = 0;
    for (;;) {
      const t = Math.max(0, (v + az) / (2 * az)), size = b.sizes[Math.min(b.sizes.length - 1, Math.floor(t * b.sizes.length))];
      const x = base + b.wobble * Math.sin(.9 * k + phase);
      if (v + size / 2 > az) break;
      if (Math.abs(x) + size / Math.sqrt(3) <= ax && v - size / 2 >= -az && holes.every(([hx, hy, hs]) => Math.hypot(x - hx, v - hy) >= corner(size) / 2 + corner(hs) / 2 + b.gap)) holes.push([x, v, size]);
      v += corner(size) + b.gap + b.rise * (1 + Math.abs(hash(31 * i + k)));
      k++;
    }
  }
  return holes;
}
const CABLE = { width: 22, pitch: 32, grommet: { flange: 2.5, web: 1.74, fit: -0.05 } };

// Lid-v1 (rack part corner-lid), ported from minirack.js: bevelledPlan, lidGrillePoints, accentInlay, scalePoints.
const LID = { bevel: 4.9, accentInset: 1.3, accentWidth: 1.74, grilleReach: 59.5, grilleFill: 61.5, grilleHex: 8, grillePitch: 10,
  scales: { pitch: 11, sizes: [8, 6.5, 5, 3.5], web: 1.29, gap: 2, lane: 1 }, cornerScrew: 89.55, sink: 6.7, fan: { pitch: 105, sink: 8.1 }, wire: [99.5, 3.2] };
function lidOutline(inset) {
  const h = 106 - inset, c = 212 - LID.bevel - inset * Math.SQRT2, k = c - h;
  return [[k, h], [h, k], [h, -k], [k, -h], [-k, -h], [-h, -k], [-h, k], [-k, h]].map(p => p.map(v => v.toFixed(2)).join(",")).join(" ");
}
function grillePoints() {
  const row = LID.grillePitch * Math.sqrt(3) / 2, room = LID.grilleReach - LID.grilleHex / Math.sqrt(3), pts = [];
  for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) {
    const x = i * row, v = (j + (i % 2 ? .5 : 0)) * LID.grillePitch;
    if (Math.hypot(x, v) <= room) pts.push([x, v]);
  }
  return pts;
}
function scalePoints() {
  const c = LID.scales, row = c.pitch * Math.sqrt(3) / 2, rim = LID.grilleFill + c.gap, edge = 106 - LID.accentInset - LID.accentWidth - c.gap;
  const sink = LID.sink / 2 + .5 + c.gap, far = Math.hypot(edge, edge), pts = [];
  for (let j = 0; j * row <= edge; j++) for (let i = 0; i * c.pitch <= edge + c.pitch; i++) {
    const x = (i + (j % 2 ? .5 : 0)) * c.pitch, v = j * row, d = Math.hypot(x, v);
    if (d < rim) continue;
    const w = c.sizes[Math.min(c.sizes.length - 1, Math.floor((d - rim) / (far - rim) * c.sizes.length))], across = w / 2, up = w / Math.sqrt(3);
    if (d - up < rim || x - across < c.lane || v - up < c.lane || x + across > edge || v + up > edge) continue;
    if (Math.hypot(x - LID.cornerScrew, v - LID.cornerScrew) < sink + up) continue;
    if (Math.hypot(x - LID.wire[0], v - LID.wire[0]) < LID.wire[1] / 2 + c.gap + up) continue;
    if (Math.hypot(x - LID.fan.pitch / 2, v - LID.fan.pitch / 2) < LID.fan.sink / 2 + c.gap + up) continue;
    pts.push([x, v, w]);
  }
  return pts.filter(([x, v, w], i) => pts.every(([u, q, z], j) => i === j || Math.hypot(x - u, v - q) >= (w + z) / Math.sqrt(3) + c.web - 1e-9));
}
// The lid from above. With the fan: the 120 mm grille (through hexes) showing the fan under it.
// Without: the stock slotted top (Top-Panel-Slots), drawn as its plate.
function lidTop(fan) {
  let out = `<polygon points="${lidOutline(0)}" fill="var(--print)" stroke="var(--edge)" stroke-width=".4"/>`;
  if (fan) {
    const holes = grillePoints().map(([x, v]) => hex(x, v, LID.grilleHex, true)).join("");
    const blades = Array.from({ length: 7 }, (_, k) => `<path d="M 0 -20 C 24 -26 46 -18 57 -4 C 40 -12 22 -10 8 -2 Z" fill="#4a4a4e" transform="rotate(${k * 360 / 7})"/>`).join("");
    out = `<defs><clipPath id="lid-grille">${holes}</clipPath></defs>` + out
      + `<g clip-path="url(#lid-grille)"><rect x="-62" y="-62" width="124" height="124" fill="var(--cavity)"/>${blades}<circle r="20" fill="#3a3a3c"/></g>`;
  } else {
    for (let k = -6; k <= 6; k++) out += r(-60, k * 12 - 2.5, 120, 5, "var(--cavity)", 'rx="2.5"');
  }
  out += `<path d="M ${lidOutline(LID.accentInset)} Z M ${lidOutline(LID.accentInset + LID.accentWidth)} Z" fill="var(--pattern)" fill-rule="evenodd"/>`;
  if (fan) {
    const scales = scalePoints();
    for (let k = 0; k < 4; k++) out += `<g transform="rotate(${k * 90})">${scales.map(([x, v, w]) => hex(x, v, w, false)).join("")}</g>`.replaceAll("var(--cavity)", "var(--pattern)");
  }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    out += screw(sx * LID.cornerScrew, sy * LID.cornerScrew);
    if (fan) out += `<circle cx="${sx * LID.fan.pitch / 2}" cy="${sy * LID.fan.pitch / 2}" r="${LID.fan.sink / 2}" fill="var(--print-2)"/><circle cx="${sx * LID.fan.pitch / 2}" cy="${sy * LID.fan.pitch / 2}" r="3.4" fill="var(--metal)" stroke="var(--edge)" stroke-width=".3"/>${hex(sx * LID.fan.pitch / 2, sy * LID.fan.pitch / 2, 2, true)}`;
    out += `<circle cx="${sx * LID.wire[0]}" cy="${sy * LID.wire[0]}" r="${LID.wire[1] / 2}" fill="var(--cavity)"/>`;
  }
  return out;
}

const PICTO = {
  left: '<path class="lit" d="M3 7 10 11v8l-7-4z" fill="currentColor"/>', right: '<path class="lit" d="M10 11l7-4v8l-7 4z" fill="currentColor"/>',
  back: '<path class="lit" d="M3 7 10 3l7 4v1.5L10 4.6 3 8.5z" fill="currentColor"/><path d="M10 3v8" stroke="currentColor" stroke-dasharray="1.5 1.5"/>',
  lid: '<path class="lit" d="M3 7 10 3l7 4-7 4z" fill="currentColor"/>',
};
export const pictogram = k => `<svg viewBox="0 0 20 22" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"><path d="M3 7 10 3l7 4v8l-7 4-7-4z M3 7l7 4 7-4 M10 11v8"/>${PICTO[k]}</svg>`;

// Everything that depends on the rack: its height in U, its shelves (bottom up, a free slot last
// when the stack is short) and planRack's placements. `view` holds shell, vents, mount, fan, the
// selected and single-shelf indexes and the 3D wall toggles.
export function rackDrawing({ height, shelves, placements, view }) {
  const SLOTS = height * U, TOP = PLATE + CAP + GAP, BOTTOM = TOP + SLOTS;
  const fit = view.clearance ?? TRAY_FIT;                      // the rack's own tray fit, per side, as CAD builds it
  const HEIGHT = rackHeightMm(height), VB = [-108, -3, 216, HEIGHT + FEET + 6];
  const y = z => BOTTOM - z;                                   // slot z (mm above slot 0) to drawing y
  const TOP_Z = HEIGHT - PLATE, RACK_H = HEIGHT;               // 3D frame, minirack.js: Z 0 under the bottom cap
  const screwRows = (z0, units) => Array.from({ length: Math.round(units / 0.5) }, (_, k) => [-HOLE_X, HOLE_X].map(x => screw(x, y(z0 + FIRST + k * PITCH))).join("")).join("");
  // A stock panel face: 199.8 wide, 0.05 short of its slots so neighbours butt.
  const panel = (z0, units, inner = "") => r(-100, y(z0 + units * U - 0.05), 199.8, units * U - 0.05, "var(--print)", 'rx=".6" stroke="var(--edge)" stroke-width=".35"') + inner + screwRows(z0, units);

  function piTray(z0, devices = 2) {
    // Cut-outs of Tray-0.5U-RPi4x2.step, measured on its front face: two USB stacks open to the top, then the RJ45.
    const top = y(z0 + PITCH - 0.05);
    let out = "";
    for (const [a, b] of [[-72.65, -57.45], [-54.45, -39.6], [19.15, 34.35], [37.35, 52.2]]) {
      out += r(a, top, b - a, y(z0 + 5.95) - top, "var(--cavity)");
      if (a < 0 || devices > 1) for (const k of [0, 1]) out += r(a + 1.05, y(z0 + 6.6 + (k + 1) * 6.9), b - a - 2.1, 5.9, "var(--metal)", 'rx=".4"') + r(a + 2.6, y(z0 + 6.6 + (k + 1) * 6.9) + 3.4, b - a - 5.2, 1.6, "var(--cavity)");
    }
    for (const [a, b] of [[-36.6, -19.9], [55.2, 71.9]]) {
      out += r(a, y(z0 + 19.66), b - a, 14.21, "var(--cavity)", 'rx=".5"');
      if (a < 0 || devices > 1) out += r(a + 1, y(z0 + 18.6), b - a - 2, 12.4, "var(--metal)", 'rx=".5"') + r(a + 3, y(z0 + 15.6), b - a - 6, 8, "var(--cavity)", 'rx=".4"');
    }
    return panel(z0, 0.5, out);
  }
  function flexTray(z0) {
    // Generated tray: the device window (107.16 + 2 × the fit + 0.4) runs out of the top edge,
    // and a clip-in notch cover closes it from 0.5 mm above the device to the top.
    const w = faceWindowWidth("flexMini", fit), coverBottom = 2.6 + 21.17 + 0.5, topZ = U - 0.05;
    let out = r(-w / 2, y(z0 + coverBottom), w, coverBottom - 2.4, "var(--cavity)");
    out += r(-53.58, y(z0 + 2.6 + 21.17), 107.16, 21.17, "var(--device)", 'rx="2.2"');
    for (let i = 0; i < 5; i++) { const x = -44 + i * 15.6; out += r(x, y(z0 + 19.5), 13, 11.5, "var(--metal)", 'rx=".6"') + r(x + 2.2, y(z0 + 16.2), 8.6, 6.5, "var(--cavity)", 'rx=".4"'); }
    out += `<circle cx="42" cy="${y(z0 + 13.5)}" r="1" fill="var(--green)"/>`;
    const cw = w - 0.4;
    out += r(-cw / 2, y(z0 + topZ), cw, topZ - coverBottom, "var(--print)", 'stroke="var(--edge)" stroke-width=".35"');
    for (let row = 0; row < 2; row++) for (let x = -cw / 2 + 5.4 + (row ? 2.8 : 0); x < cw / 2 - 5; x += 5.6) out += hex(x, y(z0 + coverBottom + 6.6 + row * 4.85 + 2.4), 4.5, false);
    return panel(z0, 1, out);
  }
  // Any other generated tray (Mac Mini, ZBOX): the device's face in its window, standing on the 2.6 mm floor.
  function deviceTray(z0, entry) {
    const [w, , h] = DEVICES[entry.id].size, win = faceWindowWidth(entry.id, fit);
    const out = r(-win / 2, y(z0 + Math.min(entry.units * U - 3, 2.6 + h + 1)), win, Math.min(entry.units * U - 5.6, h + 1), "var(--cavity)")
      + r(-w / 2, y(z0 + 2.6 + h), w, h, "var(--device)", 'rx="3"') + `<circle cx="${w / 2 - 8}" cy="${y(z0 + 2.6 + h / 2)}" r="1" fill="var(--green)"/>`;
    return panel(z0, entry.units, out);
  }
  function shellFront(entry) {
    const z0 = entry.z * U;
    if (entry.kind === "free") return "";
    if (entry.kind === "pi") return piTray(z0, entry.devices ?? 2);
    if (entry.kind === "flex") return flexTray(z0);
    if (entry.kind === "device") return deviceTray(z0, entry);
    return panel(z0, entry.units);
  }
  // A one-piece shell, screwed at its top and bottom pads only when the walls use screws.
  const shell = (z0, units, inner = "") => {
    const h = units * U - .05, top = y(z0 + units * U - .025);
    let out = r(-99.8, top, 199.6, h, "var(--print)", 'rx=".6" stroke="var(--edge)" stroke-width=".35"') + inner(top, h);
    if (view.mount === "screws") for (const z of [z0 + PITCH / 2, z0 + units * U - PITCH / 2]) for (const x of [-HOLE_X, HOLE_X]) out += screw(x, y(z));
    return out;
  };
  const sidePlacements = side => placements.filter(entry => entry.side === side);
  function sideWall(side) {
    return sidePlacements(side).map(e => e.shell
      ? shell(e.z * U, e.units, (top, h) => vents(view.vents, 199.6, e.units * U - 0.7, 0, top + h / 2))
      : panel(e.z * U, e.units)).join("");
  }
  // The back as planRack lays it out: the cable panel, a shell (bubbles vents) or stock panels over
  // the rest, and one 22 mm hex notch per cable on the seam, lined with a grommet in the accent colour.
  function backWall() {
    let out = "", notches = "";
    for (const e of sidePlacements("back")) {
      if (e.cables) {
        out += shell(e.z * U, e.units, () => "");
        const g = CABLE.grommet, outer = CABLE.width - 2 * g.fit, seam = y((e.z + e.units) * U);
        for (let i = 0; i < e.cables; i++) {
          const x = (i - (e.cables - 1) / 2) * CABLE.pitch;
          notches += hex(x, seam, outer + 2 * g.flange, false).replace("var(--cavity)", "var(--pattern)") + hex(x, seam, outer - 2 * g.web, false);
        }
      } else if (e.shell) out += shell(e.z * U, e.units, (top, h) => bubbles(199.6, e.units * U - .7).map(([x, v, f]) => hex(x, top + h / 2 - v, f, false)).join(""));
      else out += panel(e.z * U, e.units);
    }
    return out + notches;
  }
  function frame(body, feet = true) {
    const cap = yy => r(-106, yy, 212, CAP, "var(--print)", 'rx="1.2" stroke="var(--edge)" stroke-width=".35"') + screw(-HOLE_X, yy + CAP / 2) + screw(HOLE_X, yy + CAP / 2);
    return [
      ...(feet ? [-86, 86] : []).map(x => r(x - 10, HEIGHT - .5, 20, FEET + .5, "#2c2c2e", 'rx="2"')),
      r(-100, TOP, 200, SLOTS, "var(--cavity)"),                                       // the rack interior
      ...[-1, 1].map(s => r(s > 0 ? 81.8 : -101.8, TOP, 20, SLOTS, "var(--print-2)")), // corner columns
      ...[-1, 1].map(s => r(s > 0 ? 100.2 : -106, TOP, 5.8, SLOTS, "var(--strip)", 'stroke="var(--edge)" stroke-width=".35"')), // slide-on corner strips
      cap(TOP - GAP - CAP), cap(BOTTOM + GAP),
      `<path d="M -106 ${PLATE} V 1 L -105 0 H 105 L 106 1 V ${PLATE} Z" fill="var(--print-2)"/>`, r(-106, HEIGHT - PLATE, 212, PLATE, "var(--print-2)", 'rx="1.5"'),   // the lid, its top edge chamfered 1 mm (minirack.js LID_EDGE)
      body,
    ].join("");
  }
  const face = (cls, viewBox, inner) => `<div class="face ${cls}"><svg viewBox="${viewBox}" preserveAspectRatio="none">${inner}</svg></div>`;
  const outline = entry => r(-101.5, y((entry.z + entry.units) * U) - 1, 203, entry.units * U + 1.9, "none", 'rx="2" stroke="var(--blue)" stroke-width="1.4"');

  // ---- 3D: CSS boxes placed in rack millimetres (front face at Y = -106).
  function box(x, yc, z, w, d, h, fill, s, dev = false) {
    const W = w * s, D = d * s, Hh = h * s, mix = (k, to = "black") => `color-mix(in srgb, ${fill} ${k}%, ${to})`;
    const f = (ww, hh, t, c) => `<i style="width:${ww.toFixed(1)}px;height:${hh.toFixed(1)}px;left:${(-ww / 2).toFixed(1)}px;top:${(-hh / 2).toFixed(1)}px;transform:${t};background:${c}"></i>`;
    const cy = (TOP_Z - (z + h / 2) - RACK_H / 2) * s;
    return `<div class="box3d${dev ? " dev" : ""}" style="transform:translate3d(${(x * s).toFixed(1)}px,${cy.toFixed(1)}px,${(-yc * s).toFixed(1)}px)">`
      + f(W, Hh, `translateZ(${D / 2}px)`, fill) + f(W, Hh, `rotateY(180deg) translateZ(${D / 2}px)`, mix(78))
      + f(D, Hh, `rotateY(90deg) translateZ(${W / 2}px)`, mix(86)) + f(D, Hh, `rotateY(-90deg) translateZ(${W / 2}px)`, mix(86))
      + f(W, D, `rotateX(90deg) translateZ(${Hh / 2}px)`, mix(88, "white")) + f(W, D, `rotateX(-90deg) translateZ(${Hh / 2}px)`, mix(70)) + `</div>`;
  }
  // What sits behind one shelf's face: its tray floor and the device on it (datasheet sizes from DEVICES).
  function shelfInside(e, s) {
    const base = SLOT_BASE + e.z * U, front = -106 + 4;   // the face plate is 4 mm
    if (e.kind === "pi") {
      let out = box(0, -106 + 91.1 / 2, base, 199.8, 91.1, 2.6, "var(--print-2)", s);
      // Pi 4 boards, USB and Ethernet edge to the face, on their 2.5 mm standoffs.
      for (const x of [-46, 45.5].slice(0, e.devices ?? 2))
        out += box(x, front + 85.6 / 2, base + 5, 56.5, 85.6, 1.6, "var(--pcb)", s, true) + box(x, front + 11, base + 6.6, 53, 21, 15.6, "var(--port)", s, true);
      return out;
    }
    if (e.kind === "flex" || e.kind === "psu" || e.kind === "device") {
      const [w, d, h] = DEVICES[e.id].size, fill = { flex: "var(--flex)", psu: "var(--psu)", device: "var(--device)" }[e.kind];
      return box(0, -106 + 104 / 2, base, 199.8, 104, 2.6, "var(--print-2)", s) + box(0, front + .6 + d / 2, base + 2.6, w, d, h, fill, s, true);
    }
    return "";
  }
  const columnHeight = SLOTS + 40.2, capTop = SLOT_BASE + SLOTS + 0.4;
  function interior(s) {
    let out = box(0, 0, -4, 212, 212, 4, "var(--print-2)", s);                                           // floor
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) out += box(sx * 91.875, sy * 91.875, 5, 20.15, 20.15, columnHeight, "var(--print)", s);   // corner columns
    for (const e of shelves) out += shelfInside(e, s);
    // The fan is screwed to the lid, so hiding the lid takes it along and opens the top shelf to view.
    if (view.fan && view.show.lid) out += box(0, 0, capTop, 120, 120, 25, "var(--fan)", s, true);
    // A hidden wall takes its cap bands with it, so the caps stay readable as bars.
    const bars = { left: [-104, 0, 4, 212], right: [104, 0, 4, 212], back: [0, 104, 212, 4] };
    for (const [side, [x, yc, w, d]] of Object.entries(bars)) if (!view.show[side])
      out += box(x, yc, 0, w, d, 24.75, "var(--print)", s) + box(x, yc, capTop, w, d, 24.75, "var(--print)", s);
    return out;
  }
  function soloScene(e, s) {
    const plateTop = y((e.z + e.units) * U), h = e.units * U, cyShelf = (TOP_Z - (SLOT_BASE + (e.z + e.units / 2) * U) - RACK_H / 2) * s;
    const plate = `<div class="box3d" style="transform:translate3d(0px,${cyShelf.toFixed(1)}px,${(106 * s).toFixed(1)}px)"><i style="width:${(212 * s).toFixed(1)}px;height:${(h * s).toFixed(1)}px;left:${(-106 * s).toFixed(1)}px;top:${(-h * s / 2).toFixed(1)}px;box-shadow:none;background:none">`
      + `<svg viewBox="-106 ${plateTop.toFixed(2)} 212 ${h.toFixed(2)}">${shellFront(e)}</svg></i></div>`;
    return `<div class="box3d" style="transform:translateY(${(-cyShelf).toFixed(1)}px)">${plate}${shelfInside(e, s)}</div>`;
  }

  return {
    HEIGHT,
    // Percent from the top of the 2D drawing for a slot height z (in mm), for the labels beside it.
    pct: v => `${((y(v) - VB[1]) / VB[3] * 100).toFixed(2)}%`,
    // The 2D view: front, left, right (the left mirrored, as printed) or back, all to scale.
    flat(kind) {
      const sel = shelves[view.sel];
      let body = kind === "front" ? shelves.map(shellFront).join("") : kind === "back" ? backWall()
        : kind === "right" ? `<g transform="scale(-1 1)">${sideWall("right")}</g>` : sideWall("left");
      if (kind === "front") {
        // A transparent hit area per shelf: click to select it (an empty slot shows a dashed outline).
        body += shelves.map((e, i) => r(-100, y((e.z + e.units) * U), 200, e.units * U, "transparent", `class="hit${e.kind === "free" ? " free" : ""}" data-slot="${i}"`)).join("");
        if (sel) body += outline(sel);
      }
      return `<svg viewBox="${VB.join(" ")}" role="img" aria-label="Rack ${kind} view">${frame(body)}</svg>`;
    },
    // The 3D cube: five faces of the same drawings plus the interior, or one shelf on its own.
    cube(s) {
      const tall = `-106 0 212 ${HEIGHT}`, sel = shelves[view.sel]?.kind === "free" ? null : shelves[view.sel];
      const shown = view.show, solo = shelves[view.solo];
      const body = solo ? soloScene(solo, s)
        : face("f", tall, frame(shelves.map(shellFront).join("") + (sel ? outline(sel) : ""), false))
          + (shown.left ? face("l", tall, frame(sideWall("left"), false)) : "") + (shown.right ? face("r", tall, frame(sideWall("right"), false)) : "")
          + (shown.back ? face("b", tall, frame(backWall(), false)) : "") + (shown.lid ? face("t", "-106 -106 212 212", lidTop(view.fan)) : "") + interior(s);
      return `<div class="scene${solo ? " solo" : ""}" style="--rx:${view.rx}deg;--ry:${view.ry}deg;--h:${HEIGHT}"><div class="cube">${body}</div></div>`;
    },
  };
}
