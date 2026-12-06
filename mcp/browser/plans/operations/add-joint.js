import { fail, number, pair, strictObject, text, triple } from "../plan-input.js";

export const advanced = true;

export function normalize(operation, label, { type, id }) {
  strictObject(operation, label, ["type", "id", "name", "bodyId", "parentBodyId", "origin", "axis", "limits"]);
  const axis = triple(operation.axis, `${label}.axis`);
  const length = Math.hypot(...axis);
  if (length < 1e-9) fail(`${label}.axis must be nonzero`);
  let limits;
  if (operation.limits !== undefined) {
    limits = pair(operation.limits, `${label}.limits`);
    limits.forEach((value, i) => number(value, `${label}.limits[${i}]`, { min: -360, max: 360 }));
    if (limits[0] >= limits[1]) fail(`${label}.limits must be in increasing order`);
  }
  return {
    type, id, name: text(operation.name, `${label}.name`, id),
    bodyId: text(operation.bodyId, `${label}.bodyId`),
    parentBodyId: operation.parentBodyId === undefined ? null : text(operation.parentBodyId, `${label}.parentBodyId`),
    origin: triple(operation.origin, `${label}.origin`), axis: axis.map(value => value / length), limits,
  };
}

export function build(operation, { doc, idFactory }) {
  const { bodyId, parentBodyId, origin, axis, limits } = operation;
  const joints = doc.joints ??= [];
  const bodies = new Map(doc.bodies.map(body => [body.id, body]));
  for (const id of [bodyId, parentBodyId].filter(Boolean)) {
    if (!bodies.has(id) || bodies.get(id).hole) fail(`Joint endpoint ${id} must be an existing solid body`);
  }
  const byBody = new Map(joints.map(joint => [joint.body, joint]));
  if (byBody.has(bodyId)) fail(`Body ${bodyId} already has a driving joint`);
  const seen = new Set([bodyId]);
  for (let id = parentBodyId; id; id = byBody.get(id)?.parent) {
    if (seen.has(id)) fail(`Joint ${operation.id} would create or attach to a joint cycle`);
    if (!bodies.has(id)) fail(`Joint parent chain references missing body ${id}`);
    seen.add(id);
  }
  joints.push({
    id: idFactory("j"), name: operation.name, seq: ++doc.seq, type: "revolute",
    body: bodyId, parent: parentBodyId, o: origin, d: axis, limited: !!limits,
    min: limits?.[0] ?? -180, max: limits?.[1] ?? 180,
  });
}

export function jointSummary({ id, name, type, body, parent, o, d, limited, min, max }) {
  return { id, name, type, bodyId: body, parentBodyId: parent ?? null, origin: o, axis: d, limits: limited ? [min, max] : null };
}

export function assertJointEndpointsPreserved(before, after) {
  const previous = new Map(before.bodies.map(body => [body.id, body]));
  const next = new Map(after.bodies.map(body => [body.id, body]));
  for (const joint of before.joints || []) {
    for (const id of [joint.body, joint.parent]) {
      if (!previous.has(id)) continue;
      const body = next.get(id);
      if (!body || body.hole !== previous.get(id).hole || JSON.stringify(body.m) !== JSON.stringify(previous.get(id).m)) {
        fail(`Body ${id} is an endpoint of joint "${joint.name}". Remove the joint in the editor before moving or replacing the body.`);
      }
    }
  }
}
