const definitionTypes = new Set(["prim", "extrude", "revolve", "loft", "sweep", "pipe", "coil", "step"]);

export function isComponentDefinition(body) {
  return !!body && !body.hole && definitionTypes.has(body.node?.t);
}

// Before deleting bodies, hand each deleted definition's geometry to its first
// surviving linked instance and relink the other survivors to it, so deleting a
// definition never orphans its instances. Mutates document.bodies.
export function promoteOrphanedInstances(document, deletedIds) {
  const gone = new Set(deletedIds);
  for (const definition of document.bodies) {
    if (!gone.has(definition.id) || !isComponentDefinition(definition)) continue;
    const survivors = document.bodies.filter(body =>
      !gone.has(body.id) && body.node?.t === "instance" && body.node.definitionBodyId === definition.id);
    if (!survivors.length) continue;
    // A surviving mirror follows the definition in world space; the heir sits
    // elsewhere, so leave the link in place and let the delete be refused.
    if (document.bodies.some(body => !gone.has(body.id) && body.node?.srcBody === definition.id)) continue;
    const [heir, ...rest] = survivors;
    heir.node = JSON.parse(JSON.stringify(definition.node));
    for (const body of rest) body.node.definitionBodyId = heir.id;
  }
}

export function componentLinkError(document, previous) {
  const bodies = new Map(document.bodies.map(body => [body.id, body]));
  const before = new Map((previous?.bodies || []).map(body => [body.id, body]));
  for (const body of previous?.bodies || []) {
    if (body.node?.t !== "instance") continue;
    const next = bodies.get(body.id);
    const definition = before.get(body.node.definitionBodyId);
    const heir = before.get(next?.node?.definitionBodyId);
    const promoted = next && definition && !bodies.has(definition.id) && (
      JSON.stringify(next.node) === JSON.stringify(definition.node) ||
      heir?.node?.t === "instance" && heir.node.definitionBodyId === definition.id);
    if (next && !promoted && (next.node?.t !== "instance" || next.node.definitionBodyId !== body.node.definitionBodyId)) {
      return `Edit the definition of "${body.name}" to change its geometry.`;
    }
    if (!next && document.joints?.some(joint => joint.body === body.id || joint.parent === body.id)) {
      return `Remove the joints attached to "${body.name}" before deleting it.`;
    }
  }
  function nestedInstance(node) {
    return node && (node.t === "instance" || bodies.get(node.srcBody)?.node?.t === "instance" ||
      nestedInstance(node.src) || node.children?.some(child => nestedInstance(child.node)) ||
      node.mods?.some(mod => nestedInstance(mod.tool)));
  }
  for (const body of bodies.values()) {
    const node = body.node;
    if (node?.t !== "instance") {
      if (nestedInstance(node)) return "Linked instances cannot be nested, grouped, or used in a Boolean. Edit the definition instead.";
      continue;
    }
    if (!isComponentDefinition(bodies.get(node.definitionBodyId))) {
      return `The definition for "${body.name}" must remain a native or STEP solid body.`;
    }
    if (body.hole || node.mods?.length || Object.keys(node).some(key => !["t", "definitionBodyId", "mods"].includes(key))) {
      return `Edit the definition of "${body.name}" to change its geometry.`;
    }
  }
}
