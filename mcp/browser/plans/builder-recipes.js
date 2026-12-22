// Builder recipes: the one source of truth for what a builder (the rack planner today, the bin
// builder next) made in a document. design/BUILDERS.md has the rules.
//
// A recipe record lives in document.builderRecipes and owns the bodies it lists. Ownership is
// only that list, never a tag on the body, so a body copied in the editor never claims to be
// generated. Each part keeps a fingerprint of its shape: the body's feature tree and the sketches
// it uses. A part whose fingerprint no longer matches was edited in CAD and is detached; the
// builder leaves it alone. Renaming, moving, colouring or hiding a part changes no shape, so it
// stays owned, and undoing an edit restores the fingerprint, so the part is owned again.

export const BUILDERS = ["rack"];
export const MAX_RECIPES = 16;
const MAX_RECIPE_BYTES = 16 * 1024;
const RECIPE_ID = /^recipe-[a-zA-Z0-9-]{1,64}$/;

// Validates what a page sends; the recipe body itself is the builder's own business, kept as plain JSON.
export function normalizeRecipe(input, core) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("A recipe must be an object");
  if (!BUILDERS.includes(input.builder)) throw new Error(`Unknown builder: ${input.builder}`);
  if (!input.recipe || typeof input.recipe !== "object" || Array.isArray(input.recipe)) throw new Error("A recipe needs its settings object");
  if (typeof core !== "string" || !core) throw new Error("A recipe needs the core version that built it");
  const recipe = JSON.parse(JSON.stringify(input.recipe));
  if (JSON.stringify(recipe).length > MAX_RECIPE_BYTES) throw new Error("The recipe is larger than 16 KB");
  if (input.id !== undefined && !RECIPE_ID.test(input.id)) throw new Error("Recipe ids look like recipe-<letters, digits, hyphens>");
  return { id: input.id ?? `recipe-${globalThis.crypto.randomUUID()}`, builder: input.builder, core, recipe };
}

function sketchIds(node, found = new Set()) {
  JSON.stringify(node, (key, value) => {
    if (key === "sketch" && typeof value === "string") found.add(value);
    return value;
  });
  return found;
}

// What has to stay the same for a part to still be the generated one.
export function shapeFingerprint(document, bodyId) {
  const body = document.bodies.find((entry) => entry.id === bodyId);
  if (!body) return null;
  const sketches = [...sketchIds(body.node)].sort().map((id) => document.sketches.find((entry) => entry.id === id) ?? null);
  return JSON.stringify([body.node, sketches], (key, value) => (key === "_key" ? undefined : value));
}

// Which generated part a body is: its generated name and position, taken when it is made and kept in
// the record, so renaming or moving it later changes nothing. Repeats get #2, #3 in plan order.
// ponytail: keyed by position, so a shelf that moves gets a fresh part and an edited copy of the old
// one is listed as no longer in the recipe; key on the recipe entry's id if that matters.
export function partKeys(document, bodyIds) {
  const seen = new Map();
  return bodyIds.map((bodyId) => {
    const body = document.bodies.find((entry) => entry.id === bodyId);
    const base = `${body.name}@${[12, 13, 14].map((i) => +(body.m?.[i] ?? 0).toFixed(1)).join(",")}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n > 1 ? `${base}#${n}` : base;
  });
}

// Stores the recipe and takes ownership of bodyIds. A recipe with the same id is replaced. kept are
// parts carried over from a rebuild as they were (edited in CAD), with their old fingerprints. keys
// are the bodies' generated part keys when a rebuild already worked them out (mergeRebuild): after a
// rebuild a body wears the user's name and position, so its key must not be read from it again.
export function attachRecipe(document, recipe, bodyIds, kept = [], keys = null) {
  const others = (document.builderRecipes || []).filter((entry) => entry.id !== recipe.id);
  if (others.length >= MAX_RECIPES) throw new Error(`At most ${MAX_RECIPES} builder recipes are kept in one document`);
  const missing = bodyIds.find((bodyId) => !document.bodies.some((entry) => entry.id === bodyId));
  if (missing) throw new Error(`Body ${missing} is not in the document`);
  if (keys && keys.length !== bodyIds.length) throw new Error("Part keys must match the bodies one to one");
  const generated = keys ?? partKeys(document, bodyIds);
  const parts = bodyIds.map((bodyId, i) => ({ bodyId, key: generated[i], shape: shapeFingerprint(document, bodyId) }));
  document.builderRecipes = [...others, { ...structuredClone(recipe), parts: [...parts, ...structuredClone(kept)] }];
  return document;
}

// Removes the sketches only the given bodies used.
function dropSketchesOf(document, bodies) {
  const used = new Set();
  for (const body of document.bodies) sketchIds(body.node, used);
  const gone = new Set();
  for (const body of bodies) sketchIds(body.node, gone);
  document.sketches = document.sketches.filter((sketch) => !gone.has(sketch.id) || used.has(sketch.id));
}

// Rebuilding a recipe, step 1 of 2: the document without the parts the builder still owns (and the
// edited ones the user asked to reset), ready for the new plan to be compiled into it.
export function prepareRebuild(document, recipeId, reset = []) {
  const record = (document.builderRecipes || []).find((entry) => entry.id === recipeId);
  if (!record) throw new Error("This document has no builder recipe with that id");
  if (!Array.isArray(reset)) throw new Error("reset must list body ids");
  const status = new Map(recipeStatus(document).find((entry) => entry.id === recipeId).parts.map((part) => [part.bodyId, part.status]));
  if (reset.some((bodyId) => status.get(bodyId) !== "detached")) throw new Error("Only parts edited in CAD can be reset to generated");
  const replace = record.parts.filter((part) => status.get(part.bodyId) === "owned" || reset.includes(part.bodyId));
  const kept = record.parts.filter((part) => status.get(part.bodyId) === "detached" && !reset.includes(part.bodyId));
  const gone = new Set(replace.map((part) => part.bodyId));
  const next = structuredClone(document);
  const removed = next.bodies.filter((body) => gone.has(body.id));
  next.bodies = next.bodies.filter((body) => !gone.has(body.id));
  dropSketchesOf(next, removed);
  next.mcpModels = (next.mcpModels || []).filter((model) => !model.bodyIds.some((bodyId) => gone.has(bodyId)));
  const replaced = new Map(replace.filter((part) => part.key).map((part) => [part.key, removed.find((body) => body.id === part.bodyId)]).filter(([, body]) => body));
  return { document: next, replaced, kept };
}

// Step 2 of 2, on the compiled plan (it sets compiled.partKeys, for attachRecipe): a new part that matches a replaced one takes over its body id and
// what the user set on it (name, colour, visibility, role, position); one that matches a kept, edited
// part is dropped, and references to it point at the kept body. Returns the kept parts for the record,
// each marked removed when the new plan no longer makes it.
// keepColor false: the recipe sets the colours (a rack's filament picks), so the old body's colour is not
// carried over.
export function mergeRebuild(compiled, { replaced, kept }, { keepColor = true } = {}) {
  const doc = compiled.document, keys = partKeys(doc, compiled.createdBodyIds);
  const keptByKey = new Map(kept.filter((part) => part.key).map((part) => [part.key, part]));
  const remap = new Map(), dropped = new Set();
  compiled.createdBodyIds.forEach((bodyId, i) => {
    const keep = keptByKey.get(keys[i]), old = replaced.get(keys[i]);
    if (keep) { remap.set(bodyId, keep.bodyId); dropped.add(bodyId); return; }
    if (!old) return;
    const body = doc.bodies.find((entry) => entry.id === bodyId);
    remap.set(bodyId, old.id);
    body.id = old.id;
    for (const field of keepColor ? ["name", "color", "hidden", "role", "m"] : ["name", "hidden", "role", "m"]) if (old[field] !== undefined) body[field] = structuredClone(old[field]);
  });
  const droppedBodies = doc.bodies.filter((body) => dropped.has(body.id));
  doc.bodies = doc.bodies.filter((body) => !dropped.has(body.id));
  dropSketchesOf(doc, droppedBodies);
  const rewrite = (value) => value === undefined ? value : JSON.parse(JSON.stringify(value, (key, entry) => (typeof entry === "string" && remap.has(entry) ? remap.get(entry) : entry)));
  for (const body of doc.bodies) body.node = rewrite(body.node);
  doc.joints = rewrite(doc.joints);
  // Hole and feature patterns are added after the bodies build; they follow the new ids, and a
  // dropped body's patterns go with it (the kept body already has its own).
  for (const key of ["pendingHolePatterns", "pendingFeaturePatterns", "pendingModifiers"]) if (compiled[key])
    compiled[key] = rewrite(compiled[key].filter((pattern) => !dropped.has(pattern.bodyId)));
  // The builder record owns these parts; a plan record for the same bodies would claim them twice.
  doc.mcpModels = (doc.mcpModels || []).filter((model) => model.id !== compiled.modelId);
  const live = (ids) => ids.map((bodyId) => remap.get(bodyId) ?? bodyId).filter((bodyId) => !kept.some((part) => part.bodyId === bodyId));
  // Each part keeps the key its generated body had, read before the user's name and position went on.
  const owned = compiled.createdBodyIds.map((bodyId, i) => [bodyId, keys[i]]).filter(([bodyId]) => !dropped.has(bodyId));
  compiled.createdBodyIds = owned.map(([bodyId]) => remap.get(bodyId) ?? bodyId);
  compiled.partKeys = owned.map(([, key]) => key);
  compiled.affectedBodyIds = live(compiled.affectedBodyIds || []);
  for (const [feature, ids] of Object.entries(compiled.featureBodyIds || {})) compiled.featureBodyIds[feature] = Array.isArray(ids) ? ids.map((id) => remap.get(id) ?? id) : remap.get(ids) ?? ids;
  const made = new Set(keys);
  return kept.map((part) => ({ ...part, removed: !made.has(part.key) }));
}

// Every recipe with the state of each part: owned, detached (edited in CAD) or deleted; removed marks
// an edited part a rebuild kept although the recipe no longer makes it.
export function recipeStatus(document) {
  return (document.builderRecipes || []).map(({ parts, ...recipe }) => ({
    ...structuredClone(recipe),
    parts: parts.map(({ bodyId, shape, removed }) => {
      const now = shapeFingerprint(document, bodyId);
      return { bodyId, status: now === null ? "deleted" : now === shape ? "owned" : "detached", ...(removed ? { removed: true } : {}) };
    }),
  }));
}

// The newest recipe a builder saved here, for opening the builder on this document.
export function latestRecipe(document, builder) {
  return (document.builderRecipes || []).filter((entry) => entry.builder === builder).at(-1) ?? null;
}
