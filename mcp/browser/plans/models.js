import { buildModelPlan, normalizeModelPlan } from "./model-plan.js";
import { resolveParametricPlan } from "../../shared/parameters.js";

const copy = (value) => structuredClone(value);
const generatedId = (prefix) => `${prefix}${globalThis.crypto.randomUUID()}`;
const state = (doc, ids, key) => JSON.stringify(doc[key].filter((entry) => ids.includes(entry.id)), (name, value) => ["_key", "cmdPreview", "cutPreview"].includes(name) ? undefined : value);

export function refreshMcpModelBodyState(document, modelId) {
  const model = document.mcpModels?.find((entry) => entry.id === modelId);
  if (!model) return;
  model.bodyState = state(document, model.bodyIds, "bodies");
  const sketchIds = new Set(model.sketchIds || []);
  for (const body of document.bodies.filter((entry) => model.bodyIds.includes(entry.id))) {
    JSON.stringify(body.node, (key, value) => {
      if (key === "sketch" && typeof value === "string") sketchIds.add(value);
      return value;
    });
  }
  model.sketchIds = [...sketchIds];
  model.sketchState = state(document, model.sketchIds, "sketches");
}

// True when the model's bodies, sketches or planes changed outside its parameter plan.
export function mcpModelEdited(document, model) {
  return state(document, model.bodyIds, "bodies") !== model.bodyState || state(document, model.sketchIds || [], "sketches") !== model.sketchState || state(document, model.planeIds || [], "planes") !== model.planeState;
}

// Each body a plan creates remembers the plan, the plan entry that made it and, when given, the code
// that generated the plan, so a later reader can go back to the generator instead of the mesh.
function stampSource(compiled, plan) {
  const created = new Set(compiled.createdBodyIds);
  for (const [ref, ids] of Object.entries(compiled.featureBodyIds || {})) {
    for (const id of [ids].flat()) {
      const body = created.has(id) && compiled.document.bodies.find((entry) => entry.id === id);
      if (body && !body.mcpSource) body.mcpSource = { plan: plan.name, ref, ...(plan.source ? { generator: plan.source } : {}) };
    }
  }
}

export function compileMcpModel(document, rawPlan, replaceBodyIds = [], options = {}) {
  const { modelId: requestedId, ...template } = rawPlan;
  if (template.parameters && template.operations?.some(operation => operation.type === "addJoint")) {
    throw new Error("Add joints separately from named parameter plans");
  }
  if (template.parameters && template.operations?.some(operation => operation.type === "addInstance")) {
    throw new Error("Place instances separately from named parameter plans");
  }
  const resolved = resolveParametricPlan(template, options.values || {});
  const previous = options.previous;
  if (previous) {
    if (mcpModelEdited(document, previous)) {
      throw new Error("The model was edited outside its saved parameter plan; reconcile native edits before regenerating parameters");
    }
    replaceBodyIds = previous.bodyIds;
  }
  const modelId = previous?.id || requestedId || generatedId("model-");
  if (template.parameters && (typeof modelId !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(modelId))) throw new Error("modelId must contain 1 to 80 letters, digits, underscores, or hyphens");
  if (!previous && template.parameters && document.mcpModels?.some((model) => model.id === modelId)) throw new Error("modelId already exists; revise its parameters instead");
  const input = copy(document);
  if (previous) {
    // A parametric record owns its sketches and planes. Reject external dependencies.
    const unrelated = input.bodies.filter((body) => !previous.bodyIds.includes(body.id));
    for (const entry of [...previous.sketchIds, ...previous.planeIds, ...previous.bodyIds]) {
      if (unrelated.some((body) => JSON.stringify(body.node).includes(JSON.stringify(entry)))) throw new Error("Another body depends on this model; parameter regeneration would invalidate it");
    }
    input.planes = input.planes.filter((plane) => !previous.planeIds.includes(plane.id));
    input.sketches = input.sketches.filter((sketch) => !previous.sketchIds.includes(sketch.id));
  }
  // A plan without a mode keeps the editor's mode: an edit never drops advanced to beginner.
  const plan = normalizeModelPlan(resolved.plan, input.bodies.map((body) => body.id), input.mode || options.mode);
  if (template.parameters && plan.operations.some((operation) => operation.type === "mirror" && input.bodies.some((body) => body.id === operation.source))) {
    throw new Error("Named parameter models must own the bodies they mirror; external body dependencies require a separate plan");
  }
  const compiled = buildModelPlan(input, plan, undefined, replaceBodyIds, true);
  stampSource(compiled, plan);
  const pendingTargets = new Set([...(compiled.pendingModifiers || []), ...(compiled.pendingHolePatterns || []), ...(compiled.pendingFeaturePatterns || [])].map((entry) => entry.bodyId));
  const changedExisting = input.bodies.filter((body) => !replaceBodyIds.includes(body.id) && (pendingTargets.has(body.id) || state(input, [body.id], "bodies") !== state(compiled.document, [body.id], "bodies")));
  if (changedExisting.some((body) => body.locked)) throw new Error("Unlock every affected body before editing it");
  if (template.parameters) {
    if (changedExisting.length) throw new Error("Named parameter models must own their bodies; external body edits require a separate plan");
    if ((input.mcpModels?.length || 0) >= 16 && !previous) throw new Error("At most 16 saved parameter models are supported");
    // Keep final body identities stable for existing selections and references.
    if (previous) {
      const remap = new Map();
      for (const [feature, ids] of Object.entries(compiled.featureBodyIds)) {
        const old = previous.featureBodyIds[feature];
        if (typeof ids === "string" && typeof old === "string" && previous.bodyIds.includes(old) && compiled.createdBodyIds.includes(ids)) remap.set(ids, old);
        else if (Array.isArray(ids) && Array.isArray(old)) {
          for (let i = 0; i < Math.min(ids.length, old.length); i++) {
            if (previous.bodyIds.includes(old[i]) && compiled.createdBodyIds.includes(ids[i])) remap.set(ids[i], old[i]);
          }
        }
      }
      for (const body of compiled.document.bodies) if (remap.has(body.id)) body.id = remap.get(body.id);
      for (const body of compiled.document.bodies.filter(body => previous.bodyIds.includes(body.id))) {
        const original = document.bodies.find(entry => entry.id === body.id);
        if (original?.role !== undefined) body.role = original.role;
      }
      for (const pattern of [...(compiled.pendingHolePatterns || []), ...(compiled.pendingModifiers || [])]) pattern.bodyId = remap.get(pattern.bodyId) || pattern.bodyId;
      for (const key of ["createdBodyIds", "affectedBodyIds"]) compiled[key] = compiled[key].map((id) => remap.get(id) || id);
      for (const [feature, ids] of Object.entries(compiled.featureBodyIds)) compiled.featureBodyIds[feature] = Array.isArray(ids) ? ids.map((id) => remap.get(id) || id) : remap.get(ids) || ids;
    }
    const sketchIds = compiled.document.sketches.filter((entry) => !input.sketches.some((old) => old.id === entry.id)).map((entry) => entry.id);
    const planeIds = compiled.document.planes.filter((entry) => !input.planes.some((old) => old.id === entry.id)).map((entry) => entry.id);
    const record = {
      id: modelId, version: 1, template: resolved.template, parameters: resolved.parameters,
      bodyIds: compiled.createdBodyIds, sketchIds, planeIds, featureBodyIds: compiled.featureBodyIds,
      bodyState: state(compiled.document, compiled.createdBodyIds, "bodies"),
      sketchState: state(compiled.document, sketchIds, "sketches"), planeState: state(compiled.document, planeIds, "planes"),
    };
    if (previous?.designContext) {
      record.designContext = copy(previous.designContext);
      for (const [name, dimension] of Object.entries(record.designContext.dimensionSources || {})) {
        dimension.value = resolved.parameters[name]?.value ?? dimension.value;
        if (Object.hasOwn(options.values || {}, name)) dimension.source = "supplied";
      }
      if (Object.hasOwn(options.values || {}, "wall")) record.designContext.assumptions = record.designContext.assumptions.filter(value => value !== "Wall thickness defaults to 5 mm.");
      compiled.designContext = copy(record.designContext);
    }
    compiled.document.mcpModels = (compiled.document.mcpModels || []).filter((model) => model.id !== modelId && !model.bodyIds.some((id) => replaceBodyIds.includes(id)));
    compiled.document.mcpModels.push(record);
    compiled.modelId = modelId;
    compiled.parameters = resolved.parameters;
    compiled.diff = {
      parameters: Object.entries(resolved.parameters).filter(([name, value]) => JSON.stringify(previous?.parameters?.[name]) !== JSON.stringify(value)).map(([name, value]) => ({ name, before: previous?.parameters?.[name] ?? null, after: value })),
      features: ["primitives", "sketches", "features", "operations", "planes"].flatMap((kind) => {
        const before = previous ? resolveParametricPlan(previous.template).plan[kind] || [] : [];
        const after = resolved.plan[kind] || [];
        return [...new Set([...before, ...after].map((entry) => entry.id))].flatMap((id) => {
          const a = before.find((entry) => entry.id === id), b = after.find((entry) => entry.id === id);
          return JSON.stringify(a) === JSON.stringify(b) ? [] : [{ kind, id, change: !a ? "added" : !b ? "removed" : "changed" }];
        });
      }),
    };
  } else {
    const withoutRole = body => {
      if (!body) return null;
      const { role, ...rest } = body;
      return JSON.stringify(rest);
    };
    const onlyRoleChanges = new Set(input.bodies.filter(body => compiled.affectedBodyIds.includes(body.id) && withoutRole(body) === withoutRole(compiled.document.bodies.find(entry => entry.id === body.id))).map(body => body.id));
    compiled.document.mcpModels = (compiled.document.mcpModels || []).filter((model) => {
      if (model.bodyIds.some(id => onlyRoleChanges.has(id)) && (
        state(input, model.bodyIds, "bodies") !== model.bodyState ||
        state(input, model.sketchIds, "sketches") !== model.sketchState ||
        state(input, model.planeIds, "planes") !== model.planeState
      )) return false;
      return !model.bodyIds.some((id) => replaceBodyIds.includes(id) || compiled.affectedBodyIds.includes(id) && !onlyRoleChanges.has(id) || !compiled.document.bodies.some((body) => body.id === id));
    });
    for (const model of compiled.document.mcpModels) {
      if (model.bodyIds.some(id => onlyRoleChanges.has(id))) refreshMcpModelBodyState(compiled.document, model.id);
    }
  }
  return { ...compiled, plan };
}

export function reviseMcpParameters(document, modelId, values) {
  const previous = document.mcpModels?.find((model) => model.id === modelId);
  if (!previous || previous.version !== 1) throw new Error("Unknown or unsupported saved parameter model");
  return compileMcpModel(document, previous.template, [], { previous, values });
}
