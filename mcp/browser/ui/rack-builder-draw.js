// The Rack builder's drawings, ported from design/minirack-mockup.html: SVG strings in millimetres
// for the front, sides, back and lid, and CSS boxes for the 3D view. Plain functions, no DOM: the
// page puts the strings into its own containers. What is drawn comes from planRack: `shelves` from
// its levels, the walls from its placements, so the picture and the generated parts agree.
import { DEVICES, SOCKETS, TRAY_FIT, faceWindowWidth, panelVentFields, ventFields } from "../../shared/minirack.js";

export const U = 44.5;

// Shelf names and notes as the builder words them, and the shelves a plan's levels make.
export const SHORT = { lrs75: "Mean Well LRS-75-5", flexMini: "UniFi Flex Mini", macMiniM4: "Mac Mini M4", zboxCI325: "Zotac ZBOX CI325 nano" };
export const KIND = { rpi4b: "pi", flexMini: "flex", lrs75: "psu", blank: "blank" };
export const NOTE = { psu: "closed face", flex: "window and vent cover", pi: "stock tray", device: "generated tray" };
const nameOf = (id, devices) => id === "rpi4b" ? `${devices} × Raspberry Pi 4` : id === "blank" ? "Blank panel" : SHORT[id] ?? DEVICES[id].name;
export const units = u => `${u}U`;

// The rack's shelves bottom up, as the drawings and the inspector use them; open gaps and a short
// stack's top are free slots, and a gap keeps `at`, its place in the stack.
const freeSlot = (z, u, at) => ({ kind: "free", ...(at !== undefined ? { at } : {}), z, units: u, name: `${units(u)} free`, note: "click to fill" });
export function shelvesOf(plan, height) {
  const list = plan.levels.map(level => {
    if (level.gap) return freeSlot(level.z, level.units, level.at);
    const kind = KIND[level.id] ?? "device";
    return { at: level.at, id: level.id, kind, z: level.z, units: level.units, devices: level.devices, mount: level.mount, name: nameOf(level.id, level.devices),
      note: kind === "blank" ? units(level.units) : `${units(level.units)} · ${NOTE[kind]}` };
  });
  const top = plan.levels.reduce((z, level) => Math.max(z, level.z + level.units), 0);
  if (top < height) list.push(freeSlot(top, height - top));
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
const screw = (x, yy) => `<circle cx="${x}" cy="${yy}" r="3.35" fill="var(--print-2)"/><circle cx="${x}" cy="${yy}" r="2.7" fill="var(--screw, var(--metal))" stroke="var(--edge)" stroke-width=".3"/>${hex(x, yy, 1.5, true)}`;

// Side vents from minirack.js, hexes points sideways. Wall y runs up; the drawing's y runs down, and +x is the rack's front edge.
const hexes = (fields, cx, cy) => fields.flatMap(field => field.points.map(([x, v]) => hex(cx + x, cy - v, field.width, true))).join("");
// The swatch on a vent pattern button: one 4U side wall's field.
export const ventSwatch = style => r(-99.8, -88.6, 199.6, 177.3, "var(--print)", 'rx="3"') + hexes(ventFields(199.6, 177.3, style), 0, 0);
const CABLE = { width: 22, pitch: 32, grommet: { flange: 2.5, web: 1.74, fit: -0.05 } };

// Lid-v1 (rack part corner-lid), ported from minirack.js: bevelledPlan, lidGrillePoints, accentInlay.
const LID = { bevel: 4.9, accentInset: 1.3, accentWidth: 1.74, grilleReach: 59.5, grilleFill: 61.5, grilleHex: 8, grillePitch: 10,
  cornerScrew: 89.55, sink: 6.7, fan: { pitch: 105, sink: 8.1 } };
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
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    out += screw(sx * LID.cornerScrew, sy * LID.cornerScrew);
    if (fan) out += `<circle cx="${sx * LID.fan.pitch / 2}" cy="${sy * LID.fan.pitch / 2}" r="${LID.fan.sink / 2}" fill="var(--print-2)"/><circle cx="${sx * LID.fan.pitch / 2}" cy="${sy * LID.fan.pitch / 2}" r="3.4" fill="var(--screw, var(--metal))" stroke="var(--edge)" stroke-width=".3"/>${hex(sx * LID.fan.pitch / 2, sy * LID.fan.pitch / 2, 2, true)}`;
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
    if (entry.kind === "pi") return piTray(z0, entry.devices ?? 2);
    if (entry.kind === "flex") return flexTray(z0);
    if (entry.kind === "device") return deviceTray(z0, entry);
    if (entry.kind === "free") return "";                       // open: the rack's interior shows
    // A blank: a printed cover panel.
    return shell(z0, entry.units, () => "", entry.mount);
  }
  // A printed panel, screwed at its top and bottom pads unless it hangs on magnets alone.
  const shell = (z0, units, inner = () => "", mount = "both") => {
    const h = units * U - .05, top = y(z0 + units * U - .025);
    let out = r(-99.8, top, 199.6, h, "var(--print)", 'rx=".6" stroke="var(--edge)" stroke-width=".35"') + inner(top, h);
    if (mount !== "magnets") for (const z of [...new Set([z0 + PITCH / 2, z0 + units * U - PITCH / 2])]) for (const x of [-HOLE_X, HOLE_X]) out += screw(x, y(z));
    return out;
  };
  const sidePlacements = side => placements.filter(entry => entry.side === side);
  function sideWall(side) {
    return sidePlacements(side).map(e => e.shell
      ? shell(e.z * U, e.units, (top, h) => hexes(panelVentFields(view.vents, e, e.wall), 0, top + h / 2), e.mount)
      : panel(e.z * U, e.units)).join("");
  }
  // The back as planRack lays it out: the port panel (cable notches on its top seam, lined with a
  // grommet in the accent colour, or the inlet and keystone sockets) and solid printed panels over the rest.
  function backWall() {
    let out = "", notches = "";
    for (const e of sidePlacements("back")) {
      if (e.cables) {
        out += shell(e.z * U, e.units, () => "", e.mount);
        const g = CABLE.grommet, outer = CABLE.width - 2 * g.fit, seam = y((e.z + e.units) * U);
        for (let i = 0; i < e.cables; i++) {
          const x = (i - (e.cables - 1) / 2) * CABLE.pitch;
          notches += hex(x, seam, outer + 2 * g.flange, false).replace("var(--cavity)", "var(--pattern)") + hex(x, seam, outer - 2 * g.web, false);
        }
      } else if (e.io) out += shell(e.z * U, e.units, (top, h) => {
        const mid = top + h / 2, cut = ([w, d], x) => r(x - w / 2, mid - d / 2, w, d, "var(--cavity)", 'rx=".6"');
        return (e.io.iec !== "none" ? cut(SOCKETS[e.io.iec].size, SOCKETS[e.io.iec].at) : "") + SOCKETS.lan.slice(0, e.io.lan).map(x => cut(SOCKETS.keystone, x)).join("");
      }, e.mount);
      else if (e.shell) out += shell(e.z * U, e.units, () => "", e.mount);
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
      `<path d="M -106 ${PLATE} V 1 L -105 0 H 105 L 106 1 V ${PLATE} Z" fill="var(--print-2)"/>`, `<path d="M -106 ${HEIGHT - PLATE} V ${HEIGHT - 1} L -105 ${HEIGHT} H 105 L 106 ${HEIGHT - 1} V ${HEIGHT - PLATE} Z" fill="var(--print-2)"/>`,   // the lid and the floor, their outer edges chamfered 1 mm (minirack.js LID_EDGE)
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

  // The Mini rack panel's parts (view.pick maps a region to a part id, rack-parts.js rackPartAt): a
  // transparent hit area per part, drawn top-most, and a blue outline around the picked one.
  function pickAreas(kind) {
    const areas = [];
    const add = (region, x, yy, w, h) => { const ref = view.pick(region); if (ref) areas.push({ ref, x, yy, w, h }); };
    add("lid", -106, 0, 212, PLATE);
    add("cap-top", -106, TOP - GAP - CAP, 212, CAP);
    const slots = kind === "front" ? shelves.map(entry => ({ type: "shelf", entry })) : sidePlacements(kind).map(entry => ({ type: "wall", side: kind, entry }));
    for (const region of slots) add(region, -100, y((region.entry.z + region.entry.units) * U), 200, region.entry.units * U);
    for (const x of [-106, 100]) add("corner", x, TOP, 6, SLOTS);
    add("cap-bottom", -106, BOTTOM + GAP, 212, CAP);
    add("floor", -106, HEIGHT - PLATE, 212, PLATE);
    return areas.map(a => r(a.x, a.yy, a.w, a.h, "transparent", `class="pick" data-part="${a.ref}"`)).join("")
      + areas.filter(a => a.ref === view.picked).map(a => r(a.x - .8, a.yy - .8, a.w + 1.6, a.h + 1.6, "none", 'class="picked" rx="1.5" stroke="var(--blue)" stroke-width="1.4"')).join("");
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
      if (view.pick) return `<svg viewBox="${VB.join(" ")}" role="img" aria-label="Rack ${kind} view">${frame(body)}${pickAreas(kind)}</svg>`;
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
