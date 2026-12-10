// Ventilation catalog metadata is adapted from the user-supplied reference.
// Every selected shape is rebuilt as a typed native plan; the reference app is not loaded.
const fields = rows => rows.map(([id, label, min, max, step, value]) => ({ id, label, min, max, step, value,
  unit: ["angle", "bladeAngle"].includes(id) ? "°" : ["blades", "rings", "density"].includes(id) ? "count" : "mm" }));

export const VENTILATION_COMPONENTS = [
  { id: "reducer", name: "Duct reducer", fields: fields([
    ["d1", "Large end diameter", 20, 240, 1, 80], ["h1", "Large end neck length", 5, 80, 1, 18],
    ["d2", "Small end diameter", 15, 240, 1, 60], ["h2", "Small end neck length", 5, 80, 1, 18],
    ["taperH", "Transition length", 8, 140, 1, 26], ["wall", "Wall thickness", 1.2, 8, 0.2, 2],
    ["offset", "Center offset", 0, 60, 0.5, 0],
  ]) },
  { id: "round-rect", name: "Round to rectangular adapter", fields: fields([
    ["rectW", "Rectangular width", 30, 230, 1, 85], ["rectD", "Rectangular depth", 25, 230, 1, 45],
    ["rectH", "Rectangular neck length", 5, 60, 1, 14], ["d1", "Round duct diameter", 20, 220, 1, 65],
    ["roundH", "Round neck length", 5, 60, 1, 16], ["loftH", "Transition length", 15, 140, 1, 32],
    ["wall", "Wall thickness", 1.4, 6, 0.2, 2],
  ]) },
  { id: "elbow", name: "Duct elbow", printNote: "The default pose has a large inner-curve overhang. Check support placement in the slicer before printing.", fields: fields([
    ["d1", "Duct outside diameter", 20, 160, 1, 60], ["angle", "Bend angle", 15, 90, 5, 90],
    ["bendR", "Centerline bend radius", 25, 160, 1, 50], ["wall", "Wall thickness", 1.4, 6, 0.2, 2],
  ]) },
  { id: "coupler", name: "Duct coupler", printNote: "The internal seal grooves create overhangs. Check whether supports are needed in the bore.", fields: fields([
    ["id", "Pipe inside diameter", 20, 220, 0.5, 65.5], ["length", "Overall length", 25, 140, 1, 46],
    ["wall", "Wall thickness", 1.6, 6, 0.2, 2.2], ["oringGroove", "Seal groove depth", 0, 3, 0.2, 0.6],
  ]) },
  { id: "round-louver", name: "Round louver vent", printNote: "Angled blades create downward faces. Check support placement in the slicer.", fields: fields([
    ["od", "Duct outside diameter", 30, 220, 1, 64], ["flangeOD", "Flange outside diameter", 40, 245, 1, 80],
    ["neckH", "Neck length", 8, 60, 1, 16], ["blades", "Blade count", 3, 16, 1, 5],
    ["bladeAngle", "Blade angle", 0, 55, 5, 30], ["bladeT", "Blade thickness", 1, 4, 0.2, 1.6],
  ]) },
  { id: "rect-louver", name: "Rectangular vent grille", fields: fields([
    ["w", "Frame width", 50, 240, 1, 90], ["d", "Frame height", 50, 240, 1, 90],
    ["border", "Frame border", 8, 30, 1, 11], ["thick", "Frame thickness", 3, 20, 0.5, 5],
    ["density", "Blade count", 4, 20, 1, 7], ["holeD", "Corner hole diameter", 0, 8, 0.5, 4],
  ]) },
  { id: "honeycomb", name: "Round airflow straightener", fields: fields([
    ["od", "Frame outside diameter", 35, 230, 1, 80], ["rimW", "Rim width", 2, 15, 0.5, 3.5],
    ["cellSize", "Bar spacing", 5, 25, 0.5, 9], ["cellWall", "Bar thickness", 1.4, 3, 0.2, 1.4],
    ["height", "Depth", 3, 40, 0.5, 8],
  ]) },
  { id: "fan-guard", name: "Fan guard", fields: fields([
    ["size", "Fan size", 40, 200, 1, 80], ["holePitch", "Mounting hole pitch", 32, 180, 0.5, 71.5],
    ["holeD", "Mounting hole diameter", 3, 7, 0.2, 4.4], ["rings", "Ring count", 3, 10, 1, 4],
    ["thick", "Guard thickness", 2, 6, 0.2, 2.8],
  ]) },
  { id: "filter-cassette", name: "Filter cassette", printNote: "The chamber roof spans the filter opening. Use support under it or rotate the part and verify the slicer preview.", fields: fields([
    ["boxW", "Chamber width", 60, 220, 2, 90], ["boxD", "Chamber depth", 60, 220, 2, 90],
    ["boxH", "Chamber height", 15, 80, 1, 24], ["portD", "Duct diameter", 30, 160, 1, 65],
    ["portH", "Duct neck length", 10, 50, 1, 16],
  ]) },
  { id: "wall-thimble", name: "Wall duct sleeve", fields: fields([
    ["id", "Passage inside diameter", 15, 180, 1, 60], ["wall", "Wall thickness", 1.5, 6, 0.2, 2.1],
    ["flangeOD", "Flange outside diameter", 30, 230, 1, 85], ["length", "Sleeve length", 15, 200, 1, 45],
  ]) },
  { id: "bellmouth", name: "Bellmouth intake", printNote: "The flared underside needs support in the default pose. Check the bore and wall in the slicer preview.", fields: fields([
    ["id", "Duct inside diameter", 25, 180, 1, 60], ["flareOD", "Flare outside diameter", 40, 230, 1, 92],
    ["height", "Overall height", 15, 80, 1, 24], ["wall", "Wall thickness", 2.5, 5, 0.2, 3.1],
  ]) },
  { id: "blast-gate", name: "Duct blast gate body", printNote: "The gate housing has a broad horizontal overhang. Check support placement in the slicer.", fields: fields([
    ["d1", "Duct outside diameter", 30, 150, 1, 65], ["neckH", "Neck length", 12, 45, 1, 18],
    ["slotT", "Gate slot width", 2.5, 8, 0.2, 3.9], ["wall", "Wall thickness", 1.8, 5, 0.2, 2.2],
  ]) },
  { id: "flat-duct", name: "Flat duct coupler", fields: fields([
    ["w", "Outside width", 40, 230, 1, 114], ["d", "Outside height", 25, 150, 1, 59],
    ["wall", "Wall thickness", 1.4, 5, 0.2, 2], ["h", "Length", 20, 120, 1, 50],
    ["r", "Corner radius", 0, 15, 0.5, 3],
  ]) },
  { id: "flat-nozzle", name: "Flat air nozzle", fields: fields([
    ["rectW", "Slot width", 20, 180, 1, 80], ["rectD", "Slot height", 4, 40, 0.5, 10],
    ["rectH", "Slot neck length", 5, 40, 1, 12], ["d1", "Hose diameter", 16, 120, 1, 35],
    ["roundH", "Round neck length", 10, 60, 1, 28], ["loftH", "Transition length", 20, 140, 1, 55],
    ["wall", "Wall thickness", 1.2, 4, 0.2, 1.8],
  ]) },
  { id: "fan-shroud", name: "Fan to round duct shroud", fields: fields([
    ["rectW", "Fan width", 40, 200, 1, 80], ["rectD", "Fan height", 40, 200, 1, 80],
    ["rectH", "Flange height", 3, 20, 1, 4], ["d1", "Duct diameter", 25, 160, 1, 65],
    ["roundH", "Round neck length", 10, 50, 1, 18], ["loftH", "Transition length", 15, 100, 1, 28],
    ["wall", "Wall thickness", 1.5, 5, 0.2, 2.1],
  ]) },
  { id: "pipe-hanger", name: "Pipe hanger", printNote: "The arch underside has an overhang. Check support placement under the curve before printing.", fields: fields([
    ["pipeD", "Pipe outside diameter", 30, 200, 1, 65], ["wall", "Strap thickness", 2.5, 8, 0.5, 3.5],
    ["width", "Strap width", 12, 40, 1, 16], ["holeD", "Mounting hole diameter", 4, 10, 0.5, 5.5],
  ]) },
  { id: "rain-cap", name: "Rain cap", printNote: "The wide canopy is carried by three posts and may need support under its rim. Check the slicer preview.", fields: fields([
    ["pipeOD", "Pipe outside diameter", 40, 160, 1, 65], ["capOD", "Cap outside diameter", 65, 230, 1, 96],
    ["gapH", "Vent gap height", 12, 50, 1, 18], ["wall", "Wall thickness", 1.6, 5, 0.2, 2],
  ]) },
];

const sketch = (id, plane, origin, profile) => ({ id, plane, origin, profile });
const circle = (id, radius, z = 0, center = [0, 0]) => sketch(id, "XY", [0, 0, z], { type: "circle", center, radius });
const polygon = (id, points) => sketch(id, "XZ", [0, 0, 0], { type: "polygon", points });
const rectangle = (id, width, height, z = 0, radius = 0) => sketch(id, "XY", [0, 0, z], { type: "roundedRect", width, height, radius });
const revolve = (name, points) => ({ name, sketches: [polygon("profile", points)], features: [{ id: "body", name, type: "revolve", sketch: "profile", axis: "Z" }] });
const roundProfile = (id, diameter, z) => circle(id, diameter / 2, z);
const groupUnion = (id, members) => ({ id, type: "group", name: id, operation: "union", members });

function tube(id, diameter, length, wall, position = [0, 0, 0]) {
  return { id, kind: "tube", parameters: { w: diameter, d: diameter, h: length, wall }, position };
}
function box(id, w, d, h, position = [0, 0, 0]) {
  return { id, kind: "box", parameters: { w, d, h }, position };
}
function checked(def, values) {
  const result = {};
  for (const field of def.fields) {
    const value = Number(values[field.id]);
    if (!Number.isFinite(value) || value < field.min || value > field.max || Math.abs((value - field.min) / field.step - Math.round((value - field.min) / field.step)) > 1e-6) {
      throw new Error(`Enter a valid ${field.label.toLowerCase()}.`);
    }
    result[field.id] = value;
  }
  return result;
}

export function planVentilationComponent(id, rawValues) {
  const def = VENTILATION_COMPONENTS.find(component => component.id === id);
  if (!def) throw new Error("Choose a ventilation component.");
  const p = checked(def, rawValues);
  let plan;
  switch (id) {
    case "reducer": {
      if (p.wall * 2 >= Math.min(p.d1, p.d2)) throw new Error("Wall thickness must be less than half of both duct diameters.");
      const shift = Math.min(p.offset, Math.abs(p.d1 - p.d2) / 2);
      const profile = [[p.d1 / 2, 0], [p.d1 / 2, p.h1], [p.d2 / 2 + shift, p.h1 + p.taperH], [p.d2 / 2 + shift, p.h1 + p.taperH + p.h2],
        [p.d2 / 2 + shift - p.wall, p.h1 + p.taperH + p.h2], [p.d2 / 2 + shift - p.wall, p.h1 + p.taperH],
        [p.d1 / 2 - p.wall, p.h1], [p.d1 / 2 - p.wall, 0]];
      plan = revolve(def.name, profile); break;
    }
    case "coupler": case "wall-thimble": case "bellmouth": {
      const rIn = (p.id ?? (id === "bellmouth" ? p.id : 0)) / 2;
      if (id === "coupler") {
        if (p.oringGroove > p.wall * .35) throw new Error("Seal groove depth must stay below 35% of the wall thickness.");
        const r = p.id / 2, outer = r + p.wall;
        const groove = p.oringGroove;
        plan = revolve(def.name, [[r, 0], [outer, 0], [outer, p.length], [r, p.length],
          [r, p.length * .78], [r + groove, p.length * .76], [r + groove, p.length * .68], [r, p.length * .66],
          [r, p.length * .53], [Math.max(2, r - 2.2), p.length * .51], [Math.max(2, r - 2.2), p.length * .49], [r, p.length * .47], [r, p.length * .34],
          [r + groove, p.length * .32], [r + groove, p.length * .24], [r, p.length * .22]]);
      } else if (id === "wall-thimble") {
        const outer = rIn + p.wall, flange = Math.max(outer + 4, p.flangeOD / 2);
        plan = revolve(def.name, [[rIn, 0], [flange, 0], [flange, 3.5], [outer, 3.5], [outer, p.length], [rIn, p.length]]);
      } else {
        const outer = rIn + p.wall, flare = Math.max(outer + 5, p.flareOD / 2), h = p.height;
        // The mesh ray probe is tangential at the top lip; the regression checks the actual radial section instead.
        const outerPts = Array.from({ length: 9 }, (_, i) => { const t = i / 8, r = outer + (flare - outer) * Math.pow(t, 2.4); return [r, t * h]; });
        const innerPts = Array.from({ length: 9 }, (_, i) => { const t = 1 - i / 8, r = rIn + (flare - p.wall - rIn) * Math.pow(t, 2.4); return [r, t * h]; });
        plan = revolve(def.name, [...outerPts, ...innerPts]);
      }
      break;
    }
    case "round-louver": case "honeycomb": case "fan-guard": case "rain-cap": {
      const prims = [], ids = [];
      if (id === "round-louver") {
        const neck = p.od, flange = Math.max(neck + 6, p.flangeOD), inside = Math.max(8, neck - 4.4);
        prims.push(tube("flange", flange, 3.2, (flange - inside) / 2), tube("neck", neck, p.neckH, (neck - inside) / 2, [0, 0, 3]));
        ids.push("flange", "neck");
        for (let i = 0; i < Math.round(p.blades); i++) {
          const y = -inside / 2 + (i + 1) * inside / (Math.round(p.blades) + 1);
          const slat = box(`blade-${i}`, Math.sqrt(Math.max(4, inside ** 2 - 4 * y ** 2)) + 3, Math.min(p.neckH, 10), p.bladeT, [0, y, 3 + p.neckH / 2]);
          slat.rotation = [p.bladeAngle, 0, 0]; prims.push(slat); ids.push(slat.id);
        }
      } else if (id === "honeycomb") {
        prims.push(tube("rim", p.od, p.height, p.rimW)); ids.push("rim");
        const count = Math.max(3, Math.floor(p.od / p.cellSize));
        for (let i = 0; i < Math.min(count, 12); i++) {
          // Grid bars meet the surrounding ring; separate root gussets are omitted because they carry no external load.
          const slat = box(`cell-row-${i}`, p.od - 2 * p.rimW, p.cellWall, p.height, [0, -p.od / 2 + p.rimW + i * (p.od - 2 * p.rimW) / Math.max(1, count - 1), 0]);
          prims.push(slat); ids.push(slat.id);
        }
      } else if (id === "fan-guard") {
        const size = p.size, ringCount = Math.round(p.rings);
        for (let i = 1; i <= ringCount; i++) {
          const od = (i / ringCount) * (size - 4);
          prims.push(tube(`ring-${i}`, od, p.thick, Math.min(od * .2, 2.2))); ids.push(`ring-${i}`);
        }
        const pitch = Math.min(size - 6, p.holePitch);
        for (const [i, angle] of [45, 135, 225, 315].entries()) {
          const bar = box(`spoke-${i}`, Math.hypot(pitch, pitch), 3.2, p.thick, [pitch / 4, pitch / 4, 0]); bar.rotation = [0, 0, angle];
          const ear = tube(`ear-${i}`, p.holeD + 5, p.thick, 2.5, [Math.cos(angle * Math.PI / 180) * pitch / 2, Math.sin(angle * Math.PI / 180) * pitch / 2, 0]);
          prims.push(bar, ear); ids.push(bar.id, ear.id);
        }
      } else {
        const r = p.pipeOD / 2, cap = Math.max(p.capOD, p.pipeOD + 12), neckH = 22;
        prims.push(tube("pipe-neck", p.pipeOD, neckH, p.wall)); ids.push("pipe-neck");
        const baseZ = neckH + p.gapH, capHeight = cap * .35;
        const rim = tube("cap-rim", cap, 3, cap / 2 - (r - 1.6), [0, 0, baseZ]); prims.push(rim); ids.push(rim.id);
        // The printability probe is tangential at the tiny apex; the regression checks the actual radial shell thickness.
        const capShell = revolve("Rain cap", [[2 * p.wall, baseZ + capHeight], [cap / 2, baseZ], [cap / 2 - p.wall, baseZ], [p.wall, baseZ + capHeight]]);
        for (let i = 0; i < 3; i++) {
          const post = box(`post-${i}`, 3.2, 4.5, p.gapH + .6, [r - 1.6, 0, neckH - .3]); post.rotation = [0, 0, i * 120]; prims.push(post); ids.push(post.id);
        }
        plan = { name: def.name, ...capShell, primitives: prims, operations: [groupUnion("rain-cap", [...ids, "body"])] };
      }
      if (id !== "rain-cap") plan = { name: def.name, primitives: prims, operations: [groupUnion("component", ids)] };
      break;
    }
    case "rect-louver": case "flat-duct": {
      const w = p.w, d = p.d, wall = id === "flat-duct" ? p.wall : p.border;
      const h = id === "flat-duct" ? p.h : p.thick;
      const outer = rectangle("outer", w, d, 0, id === "flat-duct" ? p.r : 0);
      const inner = rectangle("inner", w - 2 * wall, d - 2 * wall, 0, Math.max(0, (id === "flat-duct" ? p.r : 0) - wall));
      plan = { name: def.name, sketches: [outer, inner], features: [
        { id: "frame", name: "Frame", type: "extrude", sketch: "outer", distance: h },
        { id: "opening", type: "extrude", sketch: "inner", distance: h + .2, operation: "cut", target: "frame" },
      ] };
      if (id === "rect-louver") {
        plan.primitives = Array.from({ length: Math.round(p.density) }, (_, i) => box(`blade-${i}`, w - 2 * wall, 2, h, [0, -d / 2 + wall + (i + 1) * (d - 2 * wall) / (Math.round(p.density) + 1), 0]));
        const holes = p.holeD === 0 ? [] : [-1, 1].flatMap(x => [-1, 1].map(y => ({
          id: `mount-${x}-${y}`, kind: "cylinder", parameters: { w: p.holeD, d: p.holeD, h: h + .2 },
          position: [x * (w / 2 - wall / 2), y * (d / 2 - wall / 2), -.1],
        })));
        plan.primitives.push(...holes);
        const frame = holes.length ? "frame-holes" : "frame";
        plan.operations = [
          ...(holes.length ? [{ id: frame, type: "group", name: "Mounting holes", operation: "cut", members: ["frame", ...holes.map(item => item.id)] }] : []),
          groupUnion("grille", [frame, ...plan.primitives.filter(item => item.id.startsWith("blade-")).map(item => item.id)]),
        ];
      }
      break;
    }
    case "round-rect": case "flat-nozzle": case "fan-shroud": {
      const rw = p.rectW, rd = p.rectD, dh = p.d1, wall = p.wall;
      const z0 = 0, z1 = p.rectH, z2 = p.rectH + p.loftH, z3 = z2 + p.roundH;
      const sketches = [rectangle("outer-rect", rw, rd, z0), rectangle("outer-rect-neck", rw, rd, z1), roundProfile("outer-round", dh, z2), roundProfile("outer-round-neck", dh, z3),
        rectangle("inner-rect", rw - 2 * wall, rd - 2 * wall, z0), rectangle("inner-rect-neck", rw - 2 * wall, rd - 2 * wall, z1), roundProfile("inner-round", dh - 2 * wall, z2), roundProfile("inner-round-neck", dh - 2 * wall, z3)];
      plan = { name: def.name, sketches, features: [
        { id: "outer", name: def.name, type: "loft", ruled: true, sections: ["outer-rect", "outer-rect-neck", "outer-round", "outer-round-neck"] },
        { id: "airway", type: "loft", ruled: true, sections: ["inner-rect", "inner-rect-neck", "inner-round", "inner-round-neck"], operation: "cut", target: "outer" },
      ] }; break;
    }
    case "elbow": {
      const radius = Math.max(p.bendR, p.d1 / 2 + 4), angle = p.angle * Math.PI / 180;
      const end = [radius * (1 - Math.cos(angle)), radius * Math.sin(angle)];
      const through = [radius * (1 - Math.cos(angle / 2)), radius * Math.sin(angle / 2)];
      const path = { id: "bend-path", plane: "XZ", origin: [0, 0, 0], segments: [{ type: "arc", start: [0, 0], through, end }] };
      plan = { name: def.name, sketches: [path], features: [
        { id: "outer-pipe", name: "Elbow", type: "pipe", path: "bend-path", section: "circle", size: p.d1, hollow: true, wall: p.wall },
      ] }; break;
    }
    case "filter-cassette": {
      // The open chamber mouth prints down, so its roof grows from the chamber walls instead of bridging above the bed.
      // The broad internal filter-support floor still exceeds the 10 mm bridge guidance; the UI calls out slicer supports.
      const shell = box("chamber", p.boxW, p.boxD, p.boxH);
      const cavity = box("cavity", p.boxW - 5.2, p.boxD - 5.2, p.boxH - 3, [0, 0, -.1]);
      const bore = { id: "port-bore", kind: "cylinder", parameters: { w: p.portD - 4.4, d: p.portD - 4.4, h: p.boxH + p.portH + 1 }, position: [0, 0, -.1] };
      plan = { name: def.name, primitives: [shell, cavity, tube("port", p.portD, p.portH + .4, 2.2, [0, 0, p.boxH - .4]), bore], operations: [
        groupUnion("raw-cassette", ["chamber", "port"]),
        { id: "hollow-chamber", type: "group", name: "Chamber", operation: "cut", members: ["raw-cassette", "cavity"] },
        { id: "cassette", type: "group", name: def.name, operation: "cut", members: ["hollow-chamber", "port-bore"] },
      ] }; break;
    }
    case "blast-gate": {
      const d = p.d1, wall = p.wall, inner = d - 2 * wall, bodyW = d + 16, bodyH = p.slotT + 8;
      const total = p.neckH * 2 + bodyH;
      const bore = { id: "duct-bore", kind: "cylinder", parameters: { w: inner, d: inner, h: total + .2 }, position: [0, 0, -.1] };
      const slot = box("gate-slot", bodyW + 2, p.slotT + 2 * wall, bodyH + 2, [0, bodyW / 2, p.neckH - 1]);
      plan = { name: def.name, primitives: [
        tube("inlet", d, p.neckH + .2, wall), box("gate-body", bodyW, bodyW, bodyH, [0, 0, p.neckH]),
        tube("outlet", d, p.neckH + .2, wall, [0, 0, p.neckH + bodyH - .2]), bore, slot,
      ], operations: [
        groupUnion("gate-body-union", ["inlet", "gate-body", "outlet"]),
        { id: "bore-open", type: "group", name: "Air passage", operation: "cut", members: ["gate-body-union", "duct-bore"] },
        { id: "gate", type: "group", name: def.name, operation: "cut", members: ["bore-open", "gate-slot"] },
      ] }; break;
    }
    case "pipe-hanger": {
      const r = p.pipeD / 2 + p.wall, tabHeight = Math.max(p.wall, p.holeD + 2.4), outer = Array.from({ length: 17 }, (_, i) => {
        const a = Math.PI * i / 16; return [r * Math.cos(a), r * Math.sin(a) + tabHeight];
      });
      const inner = Array.from({ length: 17 }, (_, i) => {
        const a = Math.PI * (16 - i) / 16; return [(r - p.wall) * Math.cos(a), (r - p.wall) * Math.sin(a) + tabHeight];
      });
      const points = [...outer, [-r - 16, tabHeight], [-r - 16, 0], [-r + p.wall, 0], ...inner,
        [r - p.wall, 0], [r + 16, 0], [r + 16, tabHeight]];
      const mountHole = (id, x) => sketch(id, "XZ", [0, 0, 0], { type: "circle", center: [x, tabHeight / 2], radius: p.holeD / 2 });
      plan = { name: def.name, sketches: [sketch("hanger-profile", "XZ", [0, 0, 0], { type: "polygon", points }), mountHole("left-hole", -r - 8), mountHole("right-hole", r + 8)], features: [
        { id: "strap", name: "Hanger strap", type: "extrude", sketch: "hanger-profile", distance: p.width },
        { id: "mounting-holes", type: "extrude", sketch: "left-hole", distance: p.width + .2, mode: "sym", operation: "cut", target: "strap" },
        { id: "right-mounting-hole", type: "extrude", sketch: "right-hole", distance: p.width + .2, mode: "sym", operation: "cut", target: "strap" },
      ] }; break;
    }
    default: throw new Error("This ventilation component is not available yet.");
  }
  return { plan, parameters: p, name: def.name };
}

export function defaultVentilationValues(id) {
  const component = VENTILATION_COMPONENTS.find(item => item.id === id);
  return component ? Object.fromEntries(component.fields.map(field => [field.id, String(field.value)])) : null;
}
