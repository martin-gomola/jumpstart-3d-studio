const definitionTypes = new Set(["prim", "extrude", "revolve", "loft", "sweep", "pipe", "coil", "step"]);

export function isComponentDefinition(body) {
  return !!body && !body.hole && definitionTypes.has(body.node?.t);
}

export function componentLinkError(document, previous) {
  const bodies = new Map(document.bodies.map(body => [body.id, body]));
  for (const body of previous?.bodies || []) {
    if (body.node?.t !== "instance") continue;
    const next = bodies.get(body.id);
    if (next && (next.node?.t !== "instance" || next.node.definitionBodyId !== body.node.definitionBodyId)) {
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
