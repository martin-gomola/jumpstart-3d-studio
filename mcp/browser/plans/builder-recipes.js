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

// Stores the recipe and takes ownership of bodyIds. A recipe with the same id is replaced.
export function attachRecipe(document, recipe, bodyIds) {
  const others = (document.builderRecipes || []).filter((entry) => entry.id !== recipe.id);
  if (others.length >= MAX_RECIPES) throw new Error(`At most ${MAX_RECIPES} builder recipes are kept in one document`);
  const parts = bodyIds.map((bodyId) => {
    const shape = shapeFingerprint(document, bodyId);
    if (shape === null) throw new Error(`Body ${bodyId} is not in the document`);
    return { bodyId, shape };
  });
  document.builderRecipes = [...others, { ...structuredClone(recipe), parts }];
  return document;
}

// Every recipe with the state of each part: owned, detached (edited in CAD) or deleted.
export function recipeStatus(document) {
  return (document.builderRecipes || []).map(({ parts, ...recipe }) => ({
    ...structuredClone(recipe),
    parts: parts.map(({ bodyId, shape }) => {
      const now = shapeFingerprint(document, bodyId);
      return { bodyId, status: now === null ? "deleted" : now === shape ? "owned" : "detached" };
    }),
  }));
}

// The newest recipe a builder saved here, for opening the builder on this document.
export function latestRecipe(document, builder) {
  return (document.builderRecipes || []).filter((entry) => entry.builder === builder).at(-1) ?? null;
}
