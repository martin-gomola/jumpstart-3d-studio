export function fingerprint(value) {
  const json = JSON.stringify(value);
  let first = 0x811c9dc5, second = 0x9e3779b9;
  for (let i = 0; i < json.length; i++) {
    const code = json.charCodeAt(i);
    first = Math.imul(first ^ code, 0x01000193);
    second = Math.imul(second ^ (code + i), 0x85ebca6b);
  }
  return `${json.length}-${(first >>> 0).toString(16)}-${(second >>> 0).toString(16)}`;
}

export function designRevision(document) {
  // Exclude only top-level name (label), ver (save counter), _updated (storage timestamp).
  const { name, ver, _updated, ...design } = document;
  return fingerprint(design);
}

export function resolveBodyIds(entries, bodies) {
  if (!Array.isArray(entries) || !entries.length || entries.length > 128) throw new Error("bodyIds must contain 1 through 128 entries");
  const resolved = new Set();
  for (const entry of entries) {
    if (typeof entry !== "string" || !entry.length || entry.length > 120) throw new Error("bodyIds entries must be strings of 1 through 120 characters");
    const exact = bodies.find(body => body.id === entry);
    const matches = exact ? [exact] : bodies.filter(body => body.name === entry || (entry.length >= 6 && body.id.startsWith(entry)));
    if (!matches.length) throw new Error(`bodyIds entry ${JSON.stringify(entry)} is unknown`);
    if (matches.length > 1) throw new Error(`bodyIds entry ${JSON.stringify(entry)} is ambiguous with ${matches.length} matches`);
    if (resolved.has(matches[0].id)) throw new Error(`bodyIds entry ${JSON.stringify(entry)} is duplicate (${matches[0].id})`);
    resolved.add(matches[0].id);
  }
  return [...resolved];
}

const shortList = (values) => `${values.slice(0, 5).join("; ")}${values.length > 5 ? `; and ${values.length - 5} more` : ""}`;
const shortValue = value => {
  const text = JSON.stringify(value);
  return text?.length > 240 ? `${text.slice(0, 237)}...` : text;
};

export function acceptanceFailure(acceptance) {
  const failures = (acceptance.checks || []).filter(check => check.pass !== true).map(check => {
    const pair = acceptance.pairs?.find(pair => pair.id === check.pairId);
    const body = check.bodyId || check.target || (pair ? `${pair.a}, ${pair.b}` : check.pairId && `pair ${check.pairId}`);
    const required = check.expected ?? check.maximumChangedVolume;
    return `${check.id || check.kind || "check"}${body ? ` (${body})` : ""}` +
      `${check.measured !== undefined ? `: measured ${shortValue(check.measured)}` : ""}` +
      `${required !== undefined ? `; required ${shortValue(required)}` : ""}` +
      `${check.tolerance !== undefined ? ` (tolerance ${check.tolerance})` : ""}` +
      `${check.error ? `: ${check.error}` : ""}`;
  });
  return `Preview requirements did not pass${failures.length ? `: ${shortList(failures)}` : " (no passing checks)"}`;
}

const meshDefects = [["degenerateTriangles", "degenerate triangles"], ["boundaryEdges", "boundary edges"],
  ["nonManifoldEdges", "non-manifold edges"], ["inconsistentWindingEdges", "inconsistent winding edges"]];

export function applyMeshValidationSkip(body) {
  if (body.hole === true) return "hole";
  if (body.role === "reference" || body.role === "hardware") return body.role;
  if (body.node?.t === "mesh" && !body.node.mods?.length) return "imported-mesh";
}

export function evaluateBodyMeshValidation(entry, bodyId, acceptance) {
  if (!entry) return { valid: false, error: "Mesh validation result is missing" };
  const components = acceptance?.checks?.find(check => check.kind === "components" && check.bodyId === bodyId &&
    check.pass === true && check.expected === entry.disconnectedComponents && check.expected > 1);
  const valid = !entry.error && entry.triangleCount > 0 &&
    meshDefects.every(([key]) => Number.isFinite(entry[key]) && entry[key] === 0) &&
    (entry.disconnectedComponents === 1 || !!components);
  return { ...entry, valid, ...(valid && components ? { allowedComponents: components.expected } : {}) };
}

export function evaluateApplyMeshValidation(compiled, geometries, inspectGeometry, acceptance) {
  const candidates = new Set([...(compiled.createdBodyIds || []), ...(compiled.affectedBodyIds || [])]);
  const visible = new Map(compiled.document.bodies.filter(body => body.hidden !== true).map(body => [body.id, body]));
  const bodies = {};
  for (const bodyId of candidates) {
    if (!visible.has(bodyId)) continue;
    const skipped = applyMeshValidationSkip(visible.get(bodyId));
    const geometry = geometries.get(bodyId);
    let entry;
    if (!geometry?.mesh) {
      entry = { valid: false, error: "Preview geometry is missing for candidate body" };
    } else {
      try { entry = inspectGeometry(geometry.mesh, {}).meshValidation; }
      catch (error) { entry = { valid: false, error: error.message }; }
    }
    bodies[bodyId] = skipped ? { ...entry, valid: true, skipped } : evaluateBodyMeshValidation(entry, bodyId, acceptance);
  }
  return { source: "tessellation of the applied native document, built during preview",
    valid: Object.values(bodies).every(entry => entry.valid === true), bodies };
}

export function applyMeshValidationError(meshValidation) {
  if (meshValidation.valid) return null;
  const failures = Object.entries(meshValidation.bodies).filter(([, entry]) => entry.valid !== true).map(([bodyId, entry]) => {
    const defects = [];
    if (entry.error) defects.push(entry.error);
    else {
      if (!(entry.triangleCount > 0)) defects.push("empty mesh (no triangles)");
      for (const [key, label] of meshDefects) {
        if (!Number.isFinite(entry[key]) || entry[key] !== 0) defects.push(`${label}: ${entry[key] ?? "missing"}`);
      }
      if (entry.disconnectedComponents !== 1 && entry.allowedComponents !== entry.disconnectedComponents) {
        const componentsOnly = !defects.length && entry.disconnectedComponents > 1;
        defects.push(`disconnected components: ${entry.disconnectedComponents}`);
        if (componentsOnly) defects.push(`if intentional, declare requirements.bodies[].checks with { kind: "components", expected: ${entry.disconnectedComponents} } and preview again`);
      }
    }
    return `${bodyId}: ${defects.join(", ") || "mesh validation failed"}`;
  });
  return new Error(`Preview mesh validation failed: ${failures.join("; ")}; correct the model and preview again before applying`);
}

export function validateSummary(summary) {
  if (summary !== undefined && typeof summary !== "boolean") throw new Error("summary must be a boolean");
}

export function validateApply(apply) {
  if (apply !== undefined && typeof apply !== "boolean") throw new Error("apply must be a boolean");
}

// preview_* with apply: true. applyModel runs the revision, acceptance and mesh gates; any failure
// throws before the document changes.
export function commitPreview(result, applyModel) {
  if (!result.valid) throw new Error(`Preview did not pass, so nothing was applied: ${(result.errors || []).map((entry) => entry.error).filter(Boolean).join("; ") || "invalid preview"}`);
  const applied = applyModel(result.previewId);
  return Object.assign(result, { applied: true, revision: applied.revision, bodyIds: applied.bodyIds, featureBodyIds: applied.featureBodyIds, meshValidation: applied.meshValidation,
    ...(applied.jointChanges ? { jointChanges: applied.jointChanges } : {}) });
}

export function summarizePreview(result) {
  const { images, imageDataUrl, imageData, ...summary } = result;
  const meshArrays = new Set(["vertices", "triangles", "normals", "positions", "indices", "uvs"]);
  const withoutMeshArrays = value => {
    if (Array.isArray(value)) return value.map(withoutMeshArrays);
    if (!value || typeof value !== "object" || ArrayBuffer.isView(value)) return value;
    return Object.fromEntries(Object.entries(value)
      .filter(([key, child]) => !meshArrays.has(key) || (!Array.isArray(child) && !ArrayBuffer.isView(child)))
      .map(([key, child]) => [key, withoutMeshArrays(child)]));
  };
  if (Array.isArray(result.bodies)) summary.bodies = result.bodies.map(({ geometrySelectors, featureTree, ...body }) => withoutMeshArrays(body));
  if (result.mesh) summary.mesh = withoutMeshArrays(result.mesh);
  return summary;
}

function bodyGeometry(body, document, resolveNode, assetSignatures) {
  try {
    const node = resolveNode(body.node, document), assets = Object.create(null);
    JSON.stringify(node, (key, value) => {
      if (key === "asset" && typeof value === "string") assets[value] = assetSignatures.get(value);
      return value;
    });
    return fingerprint({ node, matrix: body.m, assets });
  } catch {
    // An unresolved dependency cannot establish safe independence from another edit.
    return fingerprint({ body, document });
  }
}

export function previewTouchedBodies(action, params, document, selected, previousIds = [], previousLayouts = new Map()) {
  const known = new Set([...document.bodies.map(body => body.id), ...previousIds]);
  const touched = new Set();
  // Only reference fields, never names, parameter expressions or shortened operation references.
  const referenceKeys = new Set(["bodyId", "bodyIds", "replaceBodyIds", "target", "targetBodyIds", "definitionBodyId", "referenceBodyId", "parentBodyId", "srcBody", "source", "tool", "members", "a", "b", "preserveBodyIds"]);
  const visit = value => {
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) {
      if (referenceKeys.has(key)) for (const ref of [child].flat()) if (typeof ref === "string" && known.has(ref)) touched.add(ref);
      if (child && typeof child === "object") visit(child);
    }
  };
  visit(params);
  for (const operation of params.plan?.operations || []) {
    // normalizeDrawerLayout defaults layoutId to the operation id.
    const layoutId = operation?.layoutId ?? (operation?.type === "drawerLayout" ? operation.id : undefined);
    if (typeof layoutId !== "string") continue;
    for (const body of document.bodies) if (body.mcpDrawerLayout?.layoutId === layoutId) touched.add(body.id);
    for (const [id, previousLayoutId] of previousLayouts) if (previousLayoutId === layoutId) touched.add(id);
  }
  if (params.viewportSelectionId && selected?.bodyId) touched.add(selected.bodyId);
  if (action === "preview_parameters") {
    const model = document.mcpModels?.find(model => model.id === params.modelId);
    for (const id of model?.bodyIds || []) touched.add(id);
    visit(model?.template);
  }
  if (params.recipe?.id) visit(document.builderRecipes?.find(recipe => recipe.id === params.recipe.id)?.parts);
  if (params.requirements?.bodyCount !== undefined) for (const id of known) touched.add(id);
  if (["preview_native_parameters", "preview_new_document"].includes(action)) for (const id of known) touched.add(id);
  // Definitions and live mirrors are read transitively, even when only their instance is targeted.
  for (const id of touched) visit(document.bodies.find(body => body.id === id)?.node);
  return [...touched];
}

export function createRevisionHistory(resolveNode, limit = 20) {
  const revisions = new Map();
  const neverRebase = new Set(["preview_new_document", "preview_native_parameters", "preview_parameters", "preview_minirack_part"]);
  function remember(document) {
    const revision = designRevision(document);
    if (!revisions.has(revision)) {
      const assets = new Map(Object.entries(document.assets || {}).map(([id, asset]) => [id, fingerprint(asset)]));
      const { bodies, name, ver, _updated, ...context } = document;
      revisions.set(revision, { documentId: document.id,
        context: fingerprint(context),
        bodies: new Map(document.bodies.map(body => [body.id, bodyGeometry(body, document, resolveNode, assets)])),
        states: new Map(document.bodies.map(body => [body.id, fingerprint(body)])),
        layouts: new Map(document.bodies.filter(body => body.mcpDrawerLayout).map(body => [body.id, body.mcpDrawerLayout.layoutId])),
      });
      if (revisions.size > limit) revisions.delete(revisions.keys().next().value);
    }
    return revision;
  }
  function check(expected, document, preview) {
    const old = revisions.get(expected);
    const current = remember(document);
    if (expected === undefined || expected === current) return;
    const now = revisions.get(current);
    const changed = old ? [...new Set([...old.bodies.keys(), ...now.bodies.keys()])].filter(id => old.bodies.get(id) !== now.bodies.get(id) || old.states.get(id) !== now.states.get(id)) : [];
    if (preview && old && !neverRebase.has(preview.action) && old.documentId === now.documentId && old.context === now.context) {
      const touched = previewTouchedBodies(preview.action, preview.params, document, preview.selected, [...old.bodies.keys()], old.layouts);
      if (touched.every(id => old.bodies.has(id) && old.bodies.get(id) === now.bodies.get(id) && old.states.get(id) === now.states.get(id))) return { from: expected, to: current, changedBodyIds: changed };
    }
    const details = old ? changed.map(id => `${id} (${!old.bodies.has(id) ? "added" : !now.bodies.has(id) ? "removed" : "changed"})`) : [];
    throw new Error(`The document changed; read it again before continuing. Current revision: ${current}${details.length ? `. Bodies: ${shortList(details)}` : ""}`);
  }
  return { remember, check };
}
