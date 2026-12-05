const add = (a, b) => a.map((value, i) => value + b[i]);
const sub = (a, b) => a.map((value, i) => value - b[i]);
const scale = (a, k) => a.map((value) => value * k);
const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const length = (a) => Math.hypot(...a);
const unit = (a) => scale(a, 1 / (length(a) || 1));
const round = (value) => Math.round(value * 1e4) / 1e4 || 0;
const point = (matrix, p) => [0, 1, 2].map((r) => matrix[r] * p[0] + matrix[4 + r] * p[1] + matrix[8 + r] * p[2] + matrix[12 + r]);
const vector = (matrix, p) => unit([0, 1, 2].map((r) => matrix[r] * p[0] + matrix[4 + r] * p[1] + matrix[8 + r] * p[2]));
const dirs = { "+x": [1, 0, 0], "-x": [-1, 0, 0], "+y": [0, 1, 0], "-y": [0, -1, 0], "+z": [0, 0, 1], "-z": [0, 0, -1] };

function projectedFace(data, face, angle) {
  const [start, count] = data.faceGroups[face];
  const triangles = data.triangles, vertices = data.vertices, info = data.faceInfo[face];
  const position = (index) => [vertices[index * 3], vertices[index * 3 + 1], vertices[index * 3 + 2]];
  const key = (p) => p.map((value) => Math.round(value * 1e6)).join(",");
  const edgeMap = new Map(), tris = [], lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  const n = unit(info.n), c = info.c;
  for (let i = start; i + 2 < start + count; i += 3) {
    const tri = [position(triangles[i]), position(triangles[i + 1]), position(triangles[i + 2])];
    if (tri.some((p) => !p.every(Number.isFinite))) continue;
    tris.push(tri);
    for (let j = 0; j < 3; j++) {
      const a = tri[j], b = tri[(j + 1) % 3], ka = key(a), kb = key(b), id = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const edge = edgeMap.get(id);
      if (edge) edge.count++;
      else edgeMap.set(id, { a, b, count: 1 });
    }
  }
  const edges = [...edgeMap.values()].filter((edge) => edge.count === 1);
  if (!tris.length || !edges.length) throw new Error("The selected face has no usable boundary");

  const baseX = Math.abs(n[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0];
  let U0 = unit(sub(baseX, scale(n, dot(baseX, n))));
  const inPlane = (d) => sub(d, scale(n, dot(d, n)));
  const longest = Math.max(...edges.map(({ a, b }) => length(inPlane(sub(b, a)))));
  if (longest >= 0.1 * length([0, 1, 2].map((i) => Math.max(...tris.flatMap((tri) => tri.map((p) => p[i]))) - Math.min(...tris.flatMap((tri) => tri.map((p) => p[i])))))) {
    let best = null, parallel = -1;
    for (const { a, b } of edges) {
      const d = inPlane(sub(b, a)), l = length(d);
      if (l < longest - 1e-3) continue;
      const score = Math.abs(dot(unit(d), U0));
      if (score > parallel) { parallel = score; best = d; }
    }
    if (best) U0 = unit(best);
  }
  const reference = unit(sub(baseX, scale(n, dot(baseX, n))));
  const along = dot(U0, reference);
  if (along < -1e-9 || (Math.abs(along) <= 1e-9 && dot(U0, cross(n, reference)) < 0)) U0 = scale(U0, -1);
  const V0 = cross(n, U0);
  const th = angle * Math.PI / 180, cs = Math.cos(th), sn = Math.sin(th);
  const U = add(scale(U0, cs), scale(V0, sn)), V = cross(n, U);
  const uv = (p) => { const d = sub(p, c); return [dot(d, U), dot(d, V)]; };
  const tri2 = tris.map((tri) => tri.map(uv));
  const edge2 = edges.map(({ a, b }) => [uv(a), uv(b)]);
  for (const tri of tri2) for (const [u, v] of tri) { lo[0] = Math.min(lo[0], u); hi[0] = Math.max(hi[0], u); lo[1] = Math.min(lo[1], v); hi[1] = Math.max(hi[1], v); }
  const cu = (lo[0] + hi[0]) / 2, cv = (lo[1] + hi[1]) / 2;
  const inside = (x, y) => tri2.some((tri) => {
    const [[x0, y0], [x1, y1], [x2, y2]] = tri;
    const den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
    if (Math.abs(den) < 1e-12) return false;
    const a = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / den;
    const b = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / den;
    return a >= -1e-9 && b >= -1e-9 && 1 - a - b >= -1e-9;
  });
  const edgeDistance = (x, y) => Math.min(...edge2.map(([[ax, ay], [bx, by]]) => {
    const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(ax + dx * t - x, ay + dy * t - y);
  }));
  return {
    n, c, U, V, width: hi[0] - lo[0], depth: hi[1] - lo[1],
    toPoint: (a, b) => [0, 1, 2].map((i) => round(c[i] + U[i] * (cu + a) + V[i] * (cv + b))),
    toOffset: (p) => { const d = sub(p, c); return [dot(d, U) - cu, dot(d, V) - cv]; },
    fits: (a, b, radius) => {
      const x = cu + a, y = cv + b;
      return x >= lo[0] - 1e-4 && x <= hi[0] + 1e-4 && y >= lo[1] - 1e-4 && y <= hi[1] + 1e-4 && inside(x, y) && edgeDistance(x, y) >= radius - 1e-4;
    },
  };
}

// Every flat face facing `direction` at the body's far side in that direction, largest first. A
// groove that encloses a field (a trim frame) leaves several there; the caller picks among them.
function findFaces(body, data, direction) {
  const d = dirs[direction];
  const found = [];
  for (let i = 0; i < data.faceInfo.length; i++) {
    const info = data.faceInfo[i];
    if (!info || info.t !== "PLANE" || !info.n || !info.c) continue;
    const normal = vector(body.m, info.n);
    if (dot(normal, d) < Math.cos(Math.PI / 180)) continue;
    found.push({ index: i, far: dot(point(body.m, info.c), d) });
  }
  if (!found.length) throw new Error(`Body ${body.id} has no flat face facing ${direction}`);
  const far = Math.max(...found.map((entry) => entry.far));
  const tied = found.filter((entry) => entry.far >= far - 0.01);
  const area = (face) => {
    const [start, count] = data.faceGroups[face], triangles = data.triangles, vertices = data.vertices;
    const at = (index) => [vertices[index * 3], vertices[index * 3 + 1], vertices[index * 3 + 2]];
    let sum = 0;
    for (let i = start; i + 2 < start + count; i += 3) {
      const [a, b, c] = [at(triangles[i]), at(triangles[i + 1]), at(triangles[i + 2])];
      sum += length(cross(sub(b, a), sub(c, a))) / 2;
    }
    return sum;
  };
  return tied.sort((a, b) => area(b.index) - area(a.index)).map((entry) => entry.index);
}

function outerRadius(hole) {
  if (hole.kind === "tapped") return hole.diameter / 2 + 0.5413 * hole.pitch + 2 * Math.min(Math.abs(hole.clearance), 0.3 * hole.pitch);
  return Math.max(hole.diameter, hole.kind === "cbore" ? hole.counterboreDiameter : 0, hole.kind === "csink" ? hole.countersinkDiameter : 0) / 2;
}

function shapeRadius(shape) {
  if (shape.type === "square") return shape.width / Math.SQRT2;
  if (shape.type === "hex") return shape.width / Math.sqrt(3);
  return shape.length / 2;
}

function spotsOnFace(frame, layout, radius) {
  const candidates = [];
  let total, px, py;
  if (layout.type === "grid") {
    const columns = layout.stagger ? layout.cols : layout.cols;
    const rowCount = layout.stagger ? Math.ceil(layout.rows / 2) * columns + Math.floor(layout.rows / 2) * Math.max(0, columns - 1) : columns * layout.rows;
    total = rowCount;
    const pitchX = Array.isArray(layout.pitch) ? layout.pitch[0] : layout.pitch;
    const pitchY = Array.isArray(layout.pitch) ? layout.pitch[1] : layout.pitch;
    px = pitchX ?? (layout.cols > 1 ? (frame.width - 2 * (layout.margin + radius)) / (layout.cols - 1) : 0);
    py = pitchY ?? (layout.rows > 1 ? (frame.depth - 2 * (layout.margin + radius)) / (layout.rows - 1) : 0);
    const impossible = px < 0 || py < 0;
    if (!impossible) for (let row = 0; row < layout.rows; row++) {
      const count = layout.stagger && row % 2 ? Math.max(0, layout.cols - 1) : layout.cols;
      for (let col = 0; col < count; col++) candidates.push([(col - (count - 1) / 2) * px, (row - (layout.rows - 1) / 2) * py]);
    }
    if (layout.cols > 1 && px < 2 * radius - 1e-9 || layout.rows > 1 && py < 2 * radius - 1e-9) throw new Error("Hole pattern pitch is smaller than the hole diameter");
    if (impossible) candidates.length = 0;
  } else if (layout.type === "points") {
    total = layout.points.length;
    // With `up`, b runs along that world direction and a across it (up × normal), whichever way the
    // face frame happens to lie: the frame takes U from the longest mesh edge, which is not stable.
    const B = layout.upLocal || null, A = B ? cross(B, frame.n) : null;
    if (B && length(A) < 0.5) throw new Error("Hole pattern up direction must lie in the face");
    candidates.push(...layout.points.map(([a, b]) => {
      if (!B) return [a, b];
      const w = [0, 1, 2].map((i) => a * A[i] + b * B[i]);
      return [dot(w, frame.U), dot(w, frame.V)];
    }));
    // No pitch to check, so check every pair: overlapping outlines would merge into one cut.
    for (let i = 0; i < candidates.length; i++) for (let j = i + 1; j < candidates.length; j++) {
      if (Math.hypot(candidates[i][0] - candidates[j][0], candidates[i][1] - candidates[j][1]) < 2 * radius - 1e-9) throw new Error("Hole pattern points overlap; space them at least a hole width apart");
    }
  } else {
    total = layout.count;
    const [cx, cy] = layout.center ? frame.toOffset(layout.center) : [0, 0];
    for (let i = 0; i < layout.count; i++) {
      const angle = (layout.start + i * 360 / layout.count) * Math.PI / 180;
      candidates.push([cx + layout.radius * Math.cos(angle), cy + layout.radius * Math.sin(angle)]);
    }
    if (2 * layout.radius * Math.sin(Math.PI / layout.count) < 2 * radius - 1e-9) throw new Error("Holes on this circle would overlap; use a larger radius or fewer holes");
  }
  const positions = candidates.filter(([a, b]) => frame.fits(a, b, radius + layout.margin)).map(([a, b]) => ({ p: frame.toPoint(a, b), n: frame.n.slice() }));
  if (!positions.length) throw new Error("No holes fit on the selected face with this layout and margin");
  const limits = { simple: 200, cbore: 130, csink: 130, tapped: 8 };
  if (positions.length > limits[layout.kind]) throw new Error(`Too many ${layout.kind} holes (${positions.length}; limit ${limits[layout.kind]})`);
  return { positions, total, dropped: total - positions.length, pitch: [px, py] };
}

export function buildHolePattern(body, data, pattern) {
  const shape = pattern.shape || { type: "round" };
  const hole = pattern.hole;
  const radius = shape.type === "round" ? outerRadius(hole) : shapeRadius(shape);
  // `up` is a world direction; the face frame lives in the body's own coordinates.
  const m = body.m, upLocal = pattern.layout.up && unit([0, 4, 8].map((k) => dot([m[k], m[k + 1], m[k + 2]], dirs[pattern.layout.up])));
  // Of the faces level at the far side, the one that takes the most holes; the largest on a tie.
  let face, frame, layout, failure;
  for (const index of findFaces(body, data, pattern.face)) {
    try {
      const candidate = projectedFace(data, index, pattern.layout.type === "grid" ? pattern.layout.angle : 0);
      const spots = spotsOnFace(candidate, { ...pattern.layout, upLocal, kind: hole?.kind || "simple" }, radius);
      if (!layout || spots.positions.length > layout.positions.length) [face, frame, layout] = [index, candidate, spots];
    } catch (error) {
      // Only "none fit here" moves on to the next face; any other error is the pattern's own.
      if (!/^No holes fit/.test(error.message)) throw error;
      failure ??= error;
    }
  }
  if (!layout) throw failure;
  if (shape.type !== "round") return buildShapedPattern(data, pattern, frame, face, layout, shape);
  const tapped = hole.kind === "tapped";
  return {
    mod: {
      id: pattern.featureId, seq: pattern.seq, t: "hole",
      kind: tapped ? "simple" : hole.kind,
      dia: hole.diameter, through: hole.depth === undefined, depth: hole.depth ?? 10,
      cbDia: hole.counterboreDiameter, cbDepth: hole.counterboreDepth,
      csDia: hole.countersinkDiameter, csAngle: hole.countersinkAngle,
      size: "", tapped, pitch: tapped ? hole.pitch : 0, clear: tapped ? hole.clearance : 0,
      tip: hole.depth !== undefined && hole.tip,
      at: layout.positions,
    },
    faceIndex: face, holes: layout.positions.length, dropped: layout.dropped, total: layout.total,
    fittedPitch: layout.pitch,
  };
}

function buildShapedPattern(data, pattern, frame, face, layout, shape) {
  const sketchId = pattern.sketchId || `sketch-${pattern.featureId}`;
  let pointIndex = 0, entityIndex = 0;
  const pointId = () => `${sketchId}-p${pointIndex++}`;
  const entityId = () => `${sketchId}-e${entityIndex++}`;
  let sketch;
  const point = (xy) => {
    const id = pointId();
    sketch.pts.push({ id, x: xy[0], y: xy[1] });
    return id;
  };
  sketch = {
    id: sketchId,
    name: `${pattern.id} profiles`.slice(0, 80),
    seq: pattern.seq,
    plane: { o: frame.toPoint(0, 0).map((value, i) => value + frame.n[i] * 0.01), x: frame.U.slice(), n: frame.n.slice() },
    pts: [], ents: [], hidden: true,
  };
  const profileRefs = [];
  const at = (center, xy, angle = 0) => [
    center[0] + xy[0] * Math.cos(angle) - xy[1] * Math.sin(angle),
    center[1] + xy[0] * Math.sin(angle) + xy[1] * Math.cos(angle),
  ];
  const line = (a, b, center, angle = 0) => sketch.ents.push({ id: entityId(), t: "line", a: point(at(center, a, angle)), b: point(at(center, b, angle)) });
  const arc = (arcCenter, a, b, center, angle = 0) => sketch.ents.push({ id: entityId(), t: "arc", c: point(at(center, arcCenter, angle)), a: point(at(center, a, angle)), b: point(at(center, b, angle)) });
  const polygon = (center, vertices) => {
    const ids = vertices.map((xy) => point([xy[0] + center[0], xy[1] + center[1]]));
    const edges = [];
    for (let i = 0; i < ids.length; i++) {
      const id = entityId();
      sketch.ents.push({ id, t: "line", a: ids[i], b: ids[(i + 1) % ids.length] });
      edges.push(id);
    }
    profileRefs.push({ key: edges.sort().join(","), pt: center });
  };
  const half = shape.width / 2;
  for (const position of layout.positions) {
    const center = frame.toOffset(position.p);
    const start = sketch.ents.length;
    if (shape.type === "square") polygon(center, [[-half, -half], [half, -half], [half, half], [-half, half]]);
    else if (shape.type === "hex") {
      const radius = shape.width / Math.sqrt(3);
      polygon(center, Array.from({ length: 6 }, (_, i) => {
        const angle = i * Math.PI / 3;
        return [radius * Math.cos(angle), radius * Math.sin(angle)];
      }));
    } else {
      const radius = half, centerOffset = (shape.length - shape.width) / 2;
      const circleCenter = pattern.layout.type === "circle" ? frame.toOffset(pattern.layout.center || frame.toPoint(0, 0)) : [0, 0];
      const angle = pattern.layout.type === "circle" ? Math.atan2(center[1] - circleCenter[1], center[0] - circleCenter[0]) : 0;
      line([centerOffset, radius], [-centerOffset, radius], center, angle);
      arc([-centerOffset, 0], [-centerOffset, radius], [-centerOffset - radius, 0], center, angle);
      arc([-centerOffset, 0], [-centerOffset - radius, 0], [-centerOffset, -radius], center, angle);
      line([-centerOffset, -radius], [centerOffset, -radius], center, angle);
      arc([centerOffset, 0], [centerOffset, -radius], [centerOffset + radius, 0], center, angle);
      arc([centerOffset, 0], [centerOffset + radius, 0], [centerOffset, radius], center, angle);
      const edges = sketch.ents.slice(start).map((entity) => entity.id).sort();
      profileRefs.push({ key: edges.join(","), pt: center });
    }
  }
  const projections = [];
  for (let i = 0; i < data.vertices.length; i += 3) projections.push(dot(frame.n, [data.vertices[i], data.vertices[i + 1], data.vertices[i + 2]]));
  const lo = Math.min(...projections), hi = Math.max(...projections), faceProjection = dot(frame.n, frame.c);
  const inward = faceProjection - lo < hi - faceProjection ? 1 : -1;
  const depth = shape.depth ?? (inward > 0 ? hi - faceProjection : faceProjection - lo) + 0.02;
  return {
    shape: shape.type, sketch,
    tool: { t: "extrude", sketch: sketch.id, profiles: profileRefs, dist: inward * (depth + 0.02), mode: "one", dist2: 0, mods: [] },
    faceIndex: face, holes: layout.positions.length, dropped: layout.dropped, total: layout.total,
    fittedPitch: layout.pitch,
  };
}
