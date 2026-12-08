# Builders: design decisions

Status: step one built; the rest is agreed direction. Mockup: [minirack-mockup.html](minirack-mockup.html).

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
- **partKey (built, step two).** Each part records the generated name and position of its body
  when it is made (`partKeys` in `builder-recipes.js`), so renaming or moving it later changes
  nothing. Known limit: the key follows position, so a shelf that moves gets a fresh part, and an
  edited copy of the old one is listed as "No longer in the recipe". Keying on the recipe entry's
  own id fixes that if it matters.
- **Rebuild touches owned parts only (built).** Applying a recipe that is already in the document
  rebuilds it: `prepareRebuild` takes the owned parts out, the plan compiles as usual, and
  `mergeRebuild` gives each new part with a known key the old body id and what the user set on it
  (name, colour, visibility, role, position). A detached part is kept and the new copy dropped;
  instances and hole patterns follow the remapped ids. The rack panel lists detached parts with
  **Reset to generated** (one apply, undoable); leaving it off keeps them.
- **Removed from the recipe.** An owned part is deleted. A detached part stays, flagged "No longer
  in the recipe", with **Delete on update**; the builder never deletes user work unasked.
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

## Connecting the builder to the core

What exists today: the rack panel is React inside the editor page. It calls `planRack(recipe)`
from `mcp/shared/minirack.js` directly, and builds geometry through `request("preview_model")`,
which is the editor bridge (`initMcp(app)` in `editor-bridge.js`) running the kernel worker of
that same tab. The bridge needs the whole editor `app`, so geometry cannot be built without an
editor page today.

The builder therefore splits along that line:

| Layer | Runs where | Needs the kernel |
|---|---|---|
| Domain core: `planRack`, stack edits, `placements`, `power`, `parts`, `hardware` | `/rack` page, editor, MCP server (one module) | no |
| Builder UI: stack, options, 2D and 3D views, power, parts list | `/rack` page | no |
| Geometry: plans to bodies, fits, export | the editor page (step 4: a worker the builder starts) | yes |

Rules that follow:

- **The builder draws from `planRack`, never from its own copy.** The mockup ported placement,
  power and part counting by hand to stay offline; the React builder deletes those ports and reads
  `plan.placements`, `plan.power`, `partRows(plan)` and `hardwareRows(plan)`. Anything the views
  need that the plan lacks (face cut-outs, vent layout per wall) is added to `minirack.js` once,
  so the editor, MCP and the builder see the same numbers (risk 4 and 5).
- **Configuring never touches geometry.** Every click recomputes `planRack` in a few milliseconds.
  The kernel is only involved when parts are built: Open in CAD, Export, Send to Bambu.
- **The page.** `mcp/browser/ui/rack-builder-page.jsx`, built by `build.mjs` as its own entry the
  way `ar-share-page.jsx` already is, served at `/rack` by `serveStatic`. It loads React and
  `minirack.js` only, not the editor bundle, and works offline from the same origin.

### Hand-off to the editor

Same origin, so the two pages share browser storage; no new server endpoint is needed.

1. **Open in CAD.** The builder writes `{ handoffId, builder, core, recipe, documentId? }` to an
   IndexedDB store `jumpstart3d-builders` and navigates to `/?builder=rack&handoff=<id>`.
2. The editor boots, reads and deletes the hand-off, and runs the path the rack panel runs today:
   `rackAssemblyPlan`, `preview_model` with the recipe, `apply_model`. `attachRecipe` records the
   parts. Export and Bambu stay where they are (`export_model`, `/slicer-handoff`).
3. **Back to the builder.** A document with a rack recipe shows **Edit in Rack builder**, which
   writes the recipe and the document id as a hand-off and opens `/rack?handoff=<id>`.
4. **Return.** The builder sends the edited recipe back the same way with `documentId` and the
   revision it started from. The editor rebuilds owned parts only (step two); detached parts are
   listed, never replaced silently. If the document moved on in between, the rebuild still only
   touches parts whose fingerprints are unchanged, so nothing edited in CAD is lost.

**Look.** The page follows [minirack-mockup.html](minirack-mockup.html), not the editor: its CSS is
the mockup's (`rack-builder.css`), and its drawings are the mockup's ported to
`rack-builder-draw.js`, fed by `planRack` (shelves from `levels`, walls from `placements`). The
mockup's own data code (power, part counts) is not ported; the page reads them from the plan. The
three colours reach CAD: generated parts take them by role on every apply (`rackBodyColor`). Side
panel mounting is saved in the recipe but not generated yet; the builder says so.

Built in step three (`mcp/browser/builder-handoff.js`, `rack-builder-page.jsx`, `rack-builder-draw.js`):
the page at `/rack`, **Open in CAD** / **Back to CAD**, the editor's **Rack builder** button, and
`readRackRecipe` in `minirack.js` validating settings on both sides. Both pages navigate in the
same tab, so one editor tab holds the document. Not built yet: telling another editor tab that is
open on the same document (a `BroadcastChannel`); today that tab keeps its older copy.

### Who does what

- **Rack builder (`/rack`)**: what goes in the rack and how it looks: devices, shelves, walls,
  vents, cables, colours.
- **Editor, Maker workspace, Mini rack**: the parts: each one on its own for a closer look or an
  agent's edit, the whole rack into the document (add or update), parts edited in CAD, tray fit and
  test prints. It has no stack editor; **Edit in Rack builder** hands the settings over.
- **Look**: the Maker workspace uses the Rack builder's style. `templates.css` remaps the editor's
  colour variables inside `.ai-setup-panel` and reshapes its controls; high contrast is left as it was.

**Binding (built).** A hand-off carries the design id, the rack's recipe id and that recipe as it was
when the builder opened (`base`). The editor opens that design if another one is open, and the panel
says when the design is missing, when its rack changed meanwhile (`base` differs) or when the
settings are for another rack, before anything is previewed. The record and the address keep the
id until the receiving page has taken the settings (`readHandoff`, then `finishHandoff`), so a
reload in between reads it again. The builder keeps where its tab came from in `sessionStorage`
and one draft per design in `localStorage`.

### MCP

MCP keeps calling `planRack` on the server for planning and the editor bridge for geometry. A
builder recipe tool (`preview_rack` with the recipe) is added only with step two, so an agent and
the builder produce the same document record.

### What is deferred, and when it is needed

- A headless kernel in the builder (step 4): only when Export must work without opening the
  editor. It needs the bridge split from `app`, the largest change here.
- Server-side documents: not needed while documents live in the browser.

## Order

1. Recipe node in the document, owner tags on generated bodies, detach in the apply path. Done.
2. Stable partKey and rebuild of owned parts in the editor, with Reset to generated. Done.
3. React builder page at `/rack` drawing from `planRack`; IndexedDB hand-off both ways. Done.
4. Move the Gridfinity UI onto the same shell at `/bins`.
5. Headless engine in a worker the builder starts, so it runs without an editor tab.
