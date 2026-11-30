# AI workspace

The Maker workspace supports measured drawer layouts, standalone Gridfinity
parts, printer setup, and AI client connection. Its design belongs to this
workspace; the CAD editor's ribbon and manual-tool composition are not its visual
template. Start each task with its essential decisions and keep the plan or live
model prominent. Group less frequent options by the physical change they make.
Show only copy that clarifies a constraint, a result, an error, or recovery.

Use `mcp/tokens/ai-status.json` as the AI workspace's visual token owner. It may
use a different layout and density from the CAD editor while preserving readable
theme contrast, keyboard focus, and clear selected/disabled/error states. Let task
content and available space determine panel width, grouping, and scroll behavior;
do not enforce a fixed column size or copy the editor's control density. Keep the
canvas flexible on wide screens. On narrow screens, keep primary controls close
to the plan or model and keep the main action reachable without covering focused content.

Create and AI connection remain separate. Create opens by default, and no AI
connection is required to use the local generators. The current task stays clear
in the header; changing tasks must not resize or shift the workspace. Keep Back to
editor, Escape, and selecting a CAD mode as reliable exit paths. Covered CAD
regions stay inert until exit; preserve their prior inert state, scene, document,
and project Save shortcut. Workspace keys must not trigger hidden CAD edits.

Disclosure rows use full-row pointer targets, a trailing chevron, and distinct
open/hover/focus states. Inputs use the stronger neutral boundary on a recessed
surface. Hover feedback requires a hover-capable pointer and preserves selected
states. Press feedback uses scale 0.96 over 150 ms ease-out only without reduced
motion; grid dragging and rapid steppers stay static. Contain overlay scrolling.

AI shares the mode control with Beginner, Advanced, Chisel and Architect. Its label stays AI; connection/activity details remain in its accessible
name, tooltip and Connection tab. Opening the workspace highlights AI without
changing the document's CAD mode. Closing it restores that mode's highlight;
choosing a CAD mode closes the AI workspace.

## Drawer-first interaction

- Keep AI connection separate from Create. Show only the selected AI client’s
  setup instructions. Gridfinity is a named generator section,
  with Drawer layout as its workflow. Printer & settings is a
  secondary action. Future unrelated generators
  belong beside Gridfinity, not inside its drawer or part controls.
- Keep Drawer layout, Standalone bin, and Printer & settings as the three Gridfinity
  tasks. Drawer layout switches between the placement grid and 3D preview.
  Standalone bin keeps editing, preview and addition in one view. Both share
  inspector grouping and status feedback. Printer settings remain a setup task.
- Keep bin dimensions, compartment counts and positions, open sides, stacking rim,
  wall/floor thickness and magnets in the same order and use the same field labels
  wherever a bin is edited. A native upright baseplate can provide a placement grid
  in its own cell coordinates. Add to document remains an explicit, single undoable
  edit; adding a bin to a drawer draft remains a separate action. The editor's
  Gridfinity part dialog also supports inserts and baseplates.
- Keep bin geometry options available in all three entry points: dimensions, stackable rim,
  compartment counts and divider positions, open sides and flush joins, floor and wall
  thickness, and magnet pockets. Each entry point uses its own placement controls.
- Allow an empty bin arrangement to preview/apply matching baseplates and optional
  spacers. Label it Baseplates only, explain that bins are optional, and reject
  output with neither bins nor baseplates.
- Gridfinity Settings exposes maximum drawer-bin width/depth in cells and shows
  their millimetre footprint. Defaults remain 4 by 4; validated native generation
  supports up to 6 by 6. Persist limits with the drawer, remember browser defaults
  for new drafts, and reject reductions that exceed existing bins without resizing them.
  Keep geometry/time/memory budgets separate from user preferences.
- Printer settings expose editable XY/Z nozzle envelopes and an explicit reserve
  per bed edge. Tile baseplates to the usable area within native limits, trying
  90-degree rotation to reduce tile count. Show required bed rotation without
  moving the drawer assembly. Check measured preview bounds and refresh fit
  after native edits. Keep per-part fit distinct from print-bed packing or physical
  printability. Preserve legacy tiling when no printer is configured.
- Keep New drawer beside the drawer heading, including for unsaved drafts. It clears
  draft bins, measurements and preview in one undoable action, focuses width, and
  leaves already applied CAD bodies unchanged.
- Offer optional corner spacers beside measured spare space. Generate separate,
  flat-bottom native parts outside the centered grid, with adjustable clearance,
  height and contact legs. Show their count and test-fit guidance. Do not silently
  produce thin walls or certify drawer-corner shape, friction or printed fit.
- Ask for inside width, depth, and usable height in millimetres. Derive the 42 mm grid
  and show spare space per side. Example measurements must be explicitly chosen and labelled.
- Draw and move bins directly on the grid, with keyboard and stepper alternatives.
  Reject overlap and out-of-bounds placement; keep the previous valid arrangement.
- Reveal the selected bin's name, footprint, height and Stackable rim option initially.
  Keep compartment counts in the settings panel. New divider positions start evenly
  spaced; show a top-down editor with draggable, keyboard-operable
  handles and explicit millimetre fields measured from the left/front inside walls.
  Keep infrequent construction settings under a named disclosure. Show physical
  millimetres alongside cells.
- Activating a bin opens its editor beside the preview on wide screens and
  beneath a pinned preview on narrow screens. Keep its
  Rotate/Duplicate/Remove actions within that editor and keep the drawer
  measurements available in the drawer settings.
- Let the task set the balance between controls and work area. Put controls beside
  the canvas on wide screens; show the plan or model before settings on narrow
  screens. Avoid competing nested scroll areas. Keep document actions in a stable
  footer and preserve the drawer's Design / 3D preview switch near the canvas.
  Standalone bin keeps optional baseplate placement below the preview and Add bin to
  document in the preview toolbar. Keep
  the last valid model visible during rebuilding, label it while out of date,
  and highlight the scoop wall on the plan and the rendered geometry.
  Edit compartment layout opens the selected drawer bin on the canvas with the
  same drag handles, arrow keys and millimetre fields as Standalone bin.
- Keep width and depth in cells and body height in 7 mm steps. The drawer
  inspector offers steppers and presets. Standalone bin offers direct entry.
  Each dimension field shows its resulting millimetres on that field, including
  stacking-rim height, so the total stays with the control that changes it.
- Open all three dimension fields during setup. After setup, show their values
  in a compact disclosure in the settings panel.
- Keep draft undo separate from native document undo. Planner navigation must not
  trigger editing shortcuts on CAD objects behind the panel.
- Keep layout and 3D review in the same workspace. Geometry is generated by typed
  native plans, inspected, then explicitly applied as one recoverable edit.
- Let users orbit and zoom the drawer's cached 3D proposal without changing its
  geometry or the editor camera. Provide keyboard controls, Top view and Reset view.
  Retain the stale-preview/apply guards and dispose replaced or cancelled viewers.
- Preserve other document bodies. Regenerating a saved layout must reject native
  edits, missing parts, locks or external dependencies that regeneration would discard.
- Applied layouts belong to the native project and survive save/reopen. Do not
  imply an unapplied draft is already saved in the project.
- Keep magnet pockets optional and off by default. Show pocket dimensions, not
  ambiguous magnet diameters, and account for the magnetic carrier's added height
  in drawer-fit checks. Place these controls under construction settings.

## Pictograms and control width

Size control groups to their labels and decisions instead of a shared fixed column.
Keep the working canvas flexible. Use the editor's SVG pictograms only where they
help distinguish navigation or spatial actions; retain text labels and accessible
names, hide decorative icons from assistive technology, and inherit theme/state
colors. Keep icon boxes aligned. Numeric entry and height choices remain text
controls.

## Beginner controls and review

- Start drawer setup with one measurement panel and a diagram beside it.
  Focusing a measurement highlights its dimension. Offer the sample beside
  the fields. Open the placement grid once the measurements are valid.
  Fit the grid to the available canvas and keep Add bin and Fill gaps nearby.
- Keep the control column's action footer outside its scrolling content. Selecting
  a bin reveals its settings without moving the canvas; keyboard focus must remain
  visible as the inspector scrolls.
- The Gridfinity part dialog starts with Bin. Use a compact illustrated type selector, footprint
  steppers, physical-height presets and an exact height disclosure. Put wall/floor
  thickness and magnets under Construction & magnets, and compartment/stacking
  options in their own disclosure. Inserts retain measured cutouts, with Position
  & fit and reference evidence disclosed separately.
- A proportional SVG sizing sketch updates while editing. It is a guide, not an
  inspected model. Both part and drawer native previews support orbit, zoom,
  Top view and Reset view. Keep explicit preview, geometry inspection and apply.
- Check single-part measured preview bounds against the saved printer area before
  allowing apply. A printer envelope check does not certify physical printed fit.
- Printer setup pairs editable controls with a proportional build-area diagram.
  Preserve browser preferences, per-drawer limits and print-fit metadata.

## Open-sided bins for long items

- Offer Finger scoop in all three bin editors with levels 0 (off), 1 (standard)
  and 2 (steep). It adds a full-width rounded ramp along a chosen closed wall
  to lift small items from the floor. It follows drawer bin rotation,
  adapts to compartment depth and leaves the outside dimensions and feet intact.
  Opening the wall that carries it clears the scoop. Show it in the 3D preview.

- Offer left, right, front and back openings on bins. Keep the entire floor and
  protected Gridfinity base, and cut the matching stacking rim at the opening.
  Inserts and baseplates do not accept wall openings.
- Keep the option in the selected bin inspector and the single-part bin options.
  Keep it collapsed until needed, and reveal configured openings on selection.
  Use labeled pressed buttons with explicit Open/Closed state and a small side
  diagram. Dashed bin edges and a shared legend show openings on the plan;
  the selected-bin disclosure, tooltip and accessible name identify the sides.
- Front is the lower edge of the plan (-Y); back is +Y. Rotate openings with the
  footprint. Duplicate preserves them; draft undo and document save/reopen retain
  them. Switching to an insert clears incompatible openings.
- Adjacent bins remain independent printable parts. Match the two facing openings
  and align them on a baseplate; a seam remains and no mechanical join is added.
  Keep printer checks per part, including newly generated preview bounds.
- Validate removed walls and rims with real native geometry, retained lower-base
  overlap, connected meshes, and a long-item envelope crossing the seam. Physical
  fit and the actual item's width/clearance remain user measurements.

## Reference adaptation

The interaction reference is `andymai/gridfinity-layout-tool`, snapshot
`6753e8b28706d008c86755dacb3fe8643b2ac358`. Observed mechanisms: draw-to-create
footprints, a selected-bin inspector, and drawer-fit margins. We independently
implemented those ideas for our native document and MCP architecture; no AGPL
implementation, branding, palette or typography was copied. See `SOURCES.md`.

The reference also includes layers, categories, sharing, print estimates and
many advanced controls. Our drawer flow keeps those outside its first-use path.

## Verification

Exercise measurements, drawing, pointer cancel, moving, keyboard resize,
collision recovery, gap filling, height fit, undo, preview staleness, apply,
save/reopen and safe regeneration. Inspect real screenshots in supported themes
and at representative desktop sizes. Treat physical printed fit as unverified.

The AI mode entry was checked open/closed at 1280, 1440 and 1920 px in light,
dark and high contrast: aligned button bounds and zero live top-bar axe violations.
Keyboard opening, Escape/focus return and returning to Advanced have browser coverage.
The kit's mobile-first gate still flags the existing whole-editor base toolbar.
The panel gate harness bundles the production UI modules and original theme CSS.
It derives the kit’s semantic contrast pairs from those actual theme definitions;
no separate palette is maintained. Run `node mcp/tests/run-ai-panel-gates.mjs` for
the panel gates, and `npm test` for native geometry and transaction coverage.

## Imported manual tools

The 2.7.4 source adaptation adds Architect alongside the existing manual modes;
AI remains a separate workspace entry. Shared `tool-choice` controls expose
combobox/listbox semantics, explicit selected and disabled states, typeahead,
arrows, Home/End, Escape and commit with Enter/Space. Native option nodes are
hidden metadata, not visible platform selects. Theme and sizing primitives come
from `mcp/tokens/ai-status.json`; `src/tool-ui.css` shares the host CSS variables.

On phones, the model view precedes the settings and parts list. Desktop tools
expand the canvas between readable, scrollable control regions. Keep material,
terrain and mesh colour choices as object data; interface accents follow the
host theme. Manual tool lifecycles own their drafts. Leave Architect or close
CAM, Voxel and CosForge before applying MCP mutations.

Keep the original document, workers and native CAD controllers while the maker workspace is ported.


## Drawer orientation

The measurement fields include a neutral **Swap width & depth** action. It rotates
an entire drawer draft 90 degrees clockwise, keeping usable height unchanged.
Bin positions, dimensions, dividers, open sides and directional size limits rotate
together. IDs and other construction options stay intact. The action works before
height is entered for an empty drawer, preserves existing bins, creates one local
undo step and invalidates the previous preview. Applying the rotated model still
requires a new inspected preview and explicit Add to document.

Undo/Redo preserve focus across measurement and inspector reordering. If the
previous control disappears, focus moves to an available layout history action.


## Drawer stacking rims

Selected storage bins expose **Stackable rim** directly below height. Use the
existing native lip geometry and height validation, with local undo and preview
invalidation. The note reports the extra 4.4 mm and actual bin height; the complete
stack must still be checked against the drawer. Opening all sides removes every
rim, which the note states explicitly. Insert blanks do not expose this option.

## Flush joins for open-sided bins

Open sides includes **Close gaps on open sides** in both drawer and single-part
creation. Preserve the standard rounded geometry by default for existing models.
The opt-in mode squares only corners touching an opening and extends each open
edge by 0.25 mm to the cell boundary, straight down to the foot tops at Z=4.75
mm. Remove the rounded ledge previously retained between that plane and Z=7.
Enable on both neighbours. Keep the feet below Z=4.75 unchanged; preserve rounded
closed corners, magnet placement, dividers, stacking and layout ownership. Report actual
enlarged dimensions and enforce their printer envelope. Clearing the last open
side clears and disables the option. Preview changes remain explicit and undoable.

## Preview dimension summary

Group each measured axis label with its value in a compact definition-list pair.
Use Width (X), Depth (Y) and Height (Z), with stronger tabular numbers. Keep the
summary at its intrinsic width and let pairs wrap on narrow screens or enlarged
text. Preserve the numeric value and its millimetre unit together.

## AI workspace hierarchy

The workspace opens on a creation task. Each task owns one main work area,
the controls needed to change it, and one primary action for the current state.
Printer settings and AI connection are separate tasks.

| Task | Main work area | Primary action |
| --- | --- | --- |
| Standalone bin | Bin preview with switchable 2D plan and 3D model | Add bin to document |
| Drawer layout | One preview with a measurement diagram, 2D grid or 3D review | Add bin in 2D, Add or Update layout after 3D review |
| Printer settings | Build envelope and usable area | Save settings |
| AI connection | Connection state and the selected client's configuration | Copy setup command |

AI connection places live status above the client picker. Show one setup
command or configuration at a time with its copy action. Keep local install
steps and geometry context accessible below the client setup.

Switching sections keeps drafts for the current document and reuses any valid
drawer preview. Selecting Create again returns to the workflow controls, even
after scrolling on a narrow screen.

Printer settings keeps the print area fields and bin limits in one panel. Its
preview shows the usable area after edge reserve, the baseplate tile size, and
the maximum bin footprint. The panel scrolls beside the preview on wide screens.
On narrow screens the preview stays pinned while the fields scroll past it.

Standalone bin uses a single preview with 2D and 3D views beside an
independently scrollable settings sidebar, matching Drawer layout and Printer
settings. The 2D view edits divider positions and the 3D view displays the
generated model. The preview toolbar shows the view switch and Add bin to
document. The sidebar groups Dimensions (with each field's millimetre result),
Compartments, Construction & magnets, and Access and placement into visual
cards; on narrow screens the preview stays pinned while the settings scroll
below it.

Drawer layout uses the same preview and toolbar. Add bin and Fill gaps stay
above the preview. The 3D switch builds or
reopens a review. Group the sidebar into distinct visual cards: Selected bin
(when selected), Drawer (with New drawer in the header and compact dimensions
after setup), Baseplates & spacers (all baseplate, clip, spacer, and baseplate
magnet controls together), Bin defaults, and Saved drawer layouts, without
nesting disclosures inside disclosures. The sidebar scrolls independently of
the preview on wide screens and can be collapsed with a toolbar Hide/Show
settings toggle (hidden during initial drawer setup and on narrow screens, and
automatically reopened when opening a bin editor or validating settings); on
narrow screens the preview stays pinned while the user scrolls through settings.

There is no screenshot-composition contract. Build around the active task: keep
dimensions and compartments easy to scan, reveal access and construction options
in clearly named groups, and place fit/geometry feedback beside the result it
describes. Remove step-by-step copy when visible controls already communicate the
next action. Keep units, actual constraints, errors, and recovery instructions.

The task layout adapts to the available container. On wide views, controls and
plan/model review sit side by side; on narrow views, the working object comes
first. Use one intentional scroll region per panel and keep the current action
visible. A selected option remains identifiable when its group is collapsed.

Keep Create and AI connection separate. Within Create, Drawer layout, Standalone
bin, and Printer & settings are distinct tasks. Use the same labels and order for
shared bin settings across entry points. Put only task-critical controls on the
main path; less frequent controls stay available under concise, outcome-based
disclosures. Feedback and primary action follow the current state.

Preserve Studio branding and the working CAD app bar, saved layouts, field ids,
selected-bin inspection, theme contrast, keyboard behavior, and the native
plan/preview/inspect/apply/undo contracts. Generated diagrams remain guides, not
validated geometry. Keep stale-preview guards and never imply physical print fit.
