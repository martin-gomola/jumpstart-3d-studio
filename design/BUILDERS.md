# Builders: design decisions

Status: agreed direction, not built. Mockup: [minirack-mockup.html](minirack-mockup.html).

Builders are guided UIs (rack at `/rack`, Gridfinity bins at `/bins`) that create printable kits.
They use the JumpStart engine for geometry and hand the result to the CAD editor (`/`) for
optional refinement and export to Bambu. Same origin, same server, same documents.

## One rule: the recipe is the source, geometry is derived

| Fact | Owner | Everyone else |
|---|---|---|
| Part dimensions (hole grid, cut-outs, windows) | domain core: `mcp/shared/minirack.js`, `mcp/shared/gridfinity-*` | reads, never copies |
| Recipe (stack, side panels, vents, mounting, cables) | a recipe node in the JumpStart document, with the core version | builder, MCP and editor read and write it there |
| Material fits, printer area | one user profile | the recipe refers to it by id |
| Generated geometry | nobody: recipe + core version, rebuilt on demand | never edited as a source |
| CAD edits | the document, marked user-owned | builders do not touch them |

Today the recipe has no owner: the rack stack is React state in `rack-workspace.jsx`, material,
prices and print area are `localStorage` keys. Moving them into the document is step one.

## Ownership: detach on edit

Built in `mcp/browser/plans/builder-recipes.js` (step one). A recipe record in
`document.builderRecipes` is `{ id, builder, core, recipe, parts: [{ bodyId, shape }] }`.

- **Ownership is the record's part list, never a tag on the body.** A body copied in the editor
  therefore never claims to be generated.
- **Editing detaches, by fingerprint.** `shape` is the body's feature tree plus the sketches it
  uses. When it no longer matches, the part is detached. Because this is detected rather than
  hooked into one edit path, UI edits, MCP edits and every future path behave the same, and undoing
  an edit makes the part owned again. Renaming, moving, colouring or hiding changes no shape.
- **partKey is stable (step two, with rebuild).** It will come from the recipe entry's own id (for
  example the shelf entry), never from its position, so reordering shelves moves parts instead of
  rebuilding all of them.
- **Rebuild touches owned parts only.** Per partKey: unchanged is skipped, changed is replaced,
  detached is left alone and listed as "Edited in CAD" with **Reset to generated** (replaces the
  part; undoable) and **Keep**.
- **Removed from the recipe.** An owned part is deleted. A detached part stays and is flagged
  "No longer in the recipe"; the builder never deletes user work.
- **MCP.** Builder tools follow the same rule: they refuse to regenerate a detached part unless
  the call asks to reset it.

## Risks and guards

1. Recipe outside the document: move it in, drop the `localStorage` copies.
2. Rebuild overwrites CAD edits: detach on edit, above.
3. Silent version drift: the recipe stores the core version; a mismatch shows what changes and
   waits for an explicit **Update parts**.
4. Preview and CAD disagree: the builder's views draw from the same placement list as the
   build plan; one test compares preview bounds with the kernel output.
5. MCP and UI diverge: both call `planRack(recipe)` (true today; keep it).
6. Builder and editor write the same document: every write passes `expectedRevision`.
7. Author STEP updates change measurements: `mcp/tests/minirack.test.mjs` pins them.
8. Bare constants: name the 42 mm Gridfinity cell once in `mcp/shared` (five files use the literal).

## Order

1. Recipe node in the document, owner tags on generated bodies, detach in the apply path.
2. React builder shell at `/rack` drawing from `minirack.js`; hand off through the document.
3. Move the Gridfinity UI onto the same shell at `/bins`.
4. Headless engine in a worker the builder starts, so it runs without an editor tab.
