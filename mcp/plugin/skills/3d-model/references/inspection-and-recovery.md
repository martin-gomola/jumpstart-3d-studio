# Inspection, acceptance and recovery

## Contents

- Find product dimensions
- Attach acceptance requirements
- Review the proposed change
- Preview and apply
- Save and hand off
- Failure recovery

## Find product dimensions

When a part must fit a named commercial product, research it with the client's
own search and file tools before asking the user for numbers. The user should
not have to request this. Prefer sources in this order:

1. The manufacturer's dimensioned drawing or accessory guide. Apple, for
   example, publishes accessory dimensional drawings for each iPhone, iPad and
   Watch, with camera keep-outs, corner radii and button positions.
2. Manufacturer or attributable CAD (STEP) that the operator places in managed
   imports, or a catalog part through the `step-parts` companion. Check its
   licence before use.
3. Community CAD libraries such as the
   [GrabCAD Library](https://grabcad.com/library?categories=tech) (its tech
   category has phones, boards and devices). These models are user-made: check
   them against published dimensions before relying on them, and mark unchecked
   values `assumed`. Downloads need a signed-in account, so ask the operator to
   download the STEP into managed imports; never ask for their login. Check the
   model's licence and the site's terms.
4. The manufacturer's specification page, which usually gives only overall size.
5. Commercial accessories for the same product (cases, mounts, holders). Use
   them for features and style, such as a raised screen lip, open or covered
   buttons and wall thickness. Their numbers are `assumed`, never the product's
   geometry.

Read a drawing with [Dimensioned drawings](dimensioned-drawings.md): from
rendered pages, not extracted PDF text, into a dimension ledger with the source,
revision, page and view of each `listed` value. Confirm the exact model and
variant first; similar models differ. Do not copy a proprietary drawing into the
project. Ask the user only for what the sources leave open, such as their
variant, or a caliper measurement where the drawing has no dimension.
Without research tools, say so and ask for the drawing or measurements.

## Attach acceptance requirements

Before building, write a short checklist: required dimensions and orientation,
expected body/component counts, preserved bodies, and requested exports. Give
each item an independent measurement or a complete visual review. Do not
manufacture dimensions from a screenshot.

Record where every dimension came from: `measured` (by whom and with what),
`given` by the user, `listed` (quote the product page or datasheet and its
rounding), or `assumed` with a reason. List what the evidence does not show as
unknowns. Make assumed dimensions native parameters, and repeat the list in the
final report.

All preview tools accept optional `requirements` alongside the plan or edit:

```json
{
  "bodyCount": 2,
  "preserveBodyIds": ["existing-base-id"],
  "bodies": [{
    "target": "new-bracket",
    "checks": [
      { "id": "width", "kind": "dimension", "axis": "X", "expected": 40, "tolerance": 0.05 },
      { "id": "connected", "kind": "components", "expected": 1 }
    ]
  }]
}
```

Targets resolve to plan references or existing body ids and must identify one
body. Dimensions and `bound` checks use world axes; a bound adds `side: "min"`
or `"max"`. `components` counts mesh components. `channels` checks support straight
axis-aligned parallel channels with a shared flat floor. `printability` checks
a closed body in its current pose as if printed along world +Z with the bed at
its lowest Z: `maxOverhangArea` (mm²) limits downward faces steeper than
`overhangAngle` (default 45° from vertical), and `minWall` with optional
`maxThinWallArea` (default 0) limits surface over walls thinner than `minWall`.
Use `overhangRegions` (each with area, centre and height above the bed, largest first; also per pose in `printOrientations`), `thinWallBounds` and `thinnestSamples` to locate a failure.
A body built from a plan reports `source` in `jumpstart_get_document`: the plan name, the plan entry (`ref`) and, when the plan set it, the `generator` code. Fix a generated part there, not in the document, which the generator will overwrite.
Each printability result has `notes` with a `code`, `severity` and `fix`. An
`error` note is a failed limit; `warn` notes (`slender`, `bed_contact`,
`thin_part`, or an overhang within its limit) do not fail the check. Apply each
note's fix to the model or name why it stays, then preview again. Downward faces
within `baseZone` (default 1 mm) of the bed are `base_overhang`, not overhang.
Native pair queries also measure distance and intersection volume for supported
single CAD/STEP solids. These checks do not recognize arbitrary holes or pockets,
measure exact wall thickness everywhere, or certify continuous-motion interference.
Read the focused schema before requesting a check. All `requirements` are scoped
to the single preview they accompany, including `bodyCount`, `bodies`, `pairs`,
`intent`, `preserveRegions`, `preserveBodyIds` and `acceptSkippedSteps`. They are
not persisted or merged into later previews; resubmit the requested checks on
every new preview or parameter revision.
Unknown or failed attached requirements block apply. A later optional inspection cannot replace them.

## Review the proposed change

Preview `changes` lists added, removed, changed and unchanged body ids, with
before/after world bounds, dimensions and volume for changed bodies. Check the
requested delta and preservation requirements separately. An unchanged volume
or bounding box alone does not establish unchanged geometry. Preservation checks
compare source definitions and resolved geometry inputs, not exact 3D regions.
Do not center or align reference geometry in a way that hides a placement error.

## Preview and apply

For straightforward authorized edits whose pre-apply checks are covered by attached
requirements and mesh validation, set `apply: true` on `jumpstart_preview_*` to
preview and commit in one call. Revision, acceptance, and mesh validation checks
still run before the one undoable edit. Failed or unknown attached requirements
or invalid mesh validation block apply in either path. Confirm the resulting
document and measurements after a successful inline apply.

`apply` defaults to `false`. Use the following two-step path for proposals,
comparisons, or when images or independent measurements need inspection before
applying:

1. Read the current revision and pass `expectedRevision` to preview operations
   that accept it. Use `jumpstart_preview_new_document` only when a fresh document
   is requested or replacing the current document has been authorized.
2. Inspect preview errors, dimensions, assumptions, axis triad, camera directions,
   and images. For angled mounts, confirm the phone's top edge leans in the
   requested world direction and the screen faces the user. Use
   `jumpstart_inspect_geometry` with `previewId` for dimensions, sections, and
   mesh checks. Require `meshValidation.valid: true` for every created or changed
   body before apply. A phone-cradle preview must also report one connected support mesh.
   A cropped image is insufficient visual evidence; obtain a complete view before
   claiming the appearance was checked. Look at the images even when every check
   passes: mirrored text, a hole in the wrong face or a feature too shallow to
   see passes the numbers.
3. Correct the plan and preview again when errors or measurements disagree with
   the request. Stop on unsupported operations or critical validation failures.
4. Apply only the successful `previewId` using `jumpstart_apply_model` against the
   same editor. For a changed document, reread and preview again. For an ambiguous
   timeout, inspect state before retrying; reuse the same preview ID rather than
   generating a second edit blindly. Never bypass the MCP transport through raw
   HTTP, arbitrary JavaScript, or UI clicks. Report a closed transport and request
   MCP reconnection when it cannot recover. If apply was never sent, report
   it as unapplied. If it was sent without a confirmed result, report the
   outcome as unknown until the same document can be checked.
5. Confirm the resulting document and dimensions. Preserve other bodies unless
   the user requested replacement. Use `jumpstart_undo` with the current revision
   for recovery; do not undo unrelated edits.

### Shared editing and large results

- The user often edits in the same tab while you work. A preview whose
  touched bodies did not change rebases and reports `rebased`; read its
  `changedBodyIds`. A stale error names the current revision and the bodies
  that changed: reread only those and preview again. Never claim the user
  changed something you have not read. After two stale errors in a row,
  ask the user to say when they are done editing, and keep each preview to
  one part or one small group so it finishes between their edits.
- When `editingState.ready` is false, tell the user its `blocker` and wait
  before previewing; do not retry the preview until they finish.
- Keep tool results small: read a large document with `compact: true` first
  to find body ids, pass `summary: true` to previews when you need
  only checks, dimensions and changes; pass `bodyIds` (full id, a unique
  prefix of 6 or more characters, or the exact name); leave `includeGeometry`, selectors, feature trees and images off unless the
  step needs them, and read one body at a time. When a result is still saved
  to a file, extract only the fields you need from it.
- A plan with many holes, mesh Booleans or pair checks can pass the editor's
  30 to 60 s limit. Split it into batches or narrow the inspection, keep every
  required check, and apply only after a preview in which they all pass. A
  check the user did not require may still run after apply; report it as such.
- On a failed `Preview requirements did not pass`, find the failing check in
  the acceptance results before changing the plan. Never drop the requirement.

## Save and hand off

Save with `jumpstart_save_document` when requested or part of the agreed task;
reopen with `jumpstart_reopen_document` only for an intended restore or verification.
The revision covers the design only: a save or a rename does not change it.
Use `jumpstart_export_model` with an explicit supported format: STL, 3MF, or STEP.
Use `scope: "printable"` for manufactured design bodies or `scope: "assembly"`
for design plus hardware; reference bodies are excluded in both. Optional
`bodyIds` must be eligible for the selected scope. Check the returned ids and
roles; an excluded or empty selection fails, rather than exporting another part.
Check actual export success; mesh-only models may not support a useful STEP solid.

Report the created or revised part, measured dimensions, editable representation,
where each dimension came from and the unknowns, remaining printability notes,
unverified fit requirements, and returned local export link when available. Do not claim printability, electrical suitability, or installation fit
from dimensions alone.

## Failure recovery

Use the returned failure category and next checks. A timeout does not establish
that a mutation failed: reread current state before retrying the same preview id.
Reduce inspection scope for a resource limit; do not simplify the design without
confirming that this meets the user's intent. For CAD construction failures,
inspect intermediate features. For failed unions, distinguish separate bodies
from a fused solid. Never call overlapping bodies a successful union.

Do not lower a required count, remove a fit requirement, or increase tolerances
merely to turn a failed check into a pass. Return to the earliest incorrect
assumption or feature and preview again. Report unsupported measurements as
unverified, not passed.


For edits within one body, use `requirements.intent` and native
`preserveRegions` rather than treating equal volume or bounds as preservation.
The [existing-part reference](../../edit-3d-model/references/edit-existing-parts.md) defines the supported world
AABB masks and before/after detail views. Keep region comparisons and physical
fit conclusions separate. Unknown regional checks cannot permit apply.
