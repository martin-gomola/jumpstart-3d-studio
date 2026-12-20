# Imported parts

## Contents

- Managed imports
- Mesh size and health
- Resize and fit intent
- Preservation checklist
- Fitted adapters for existing holders

## Managed imports

Load this reference for managed imports, mesh scaling, or STEP revisions.

- To import a file, call `jumpstart_list_imports` and choose a listed digest id.
  The operator places files in the local `imports/` directory. Use a typed
  `import` operation with that `assetId`; never request or invent a host path or
  send file bytes. STL requires explicit `units` (`mm`, `cm`, or `in`). Leave
  `units` out for 3MF and STEP so file semantics are preserved. Plans support at
  most 16 distinct imported files (one file may be placed many times) and 24 MiB total. STL and 3MF remain editable mesh bodies;
  STEP/STP become native STEP bodies. Use `jumpstart_preview_resize_body` for
  resizing an imported body, and do not claim parametric reconstruction.
  After the preview, compare its dimensions with the object it represents. A
  part about 25.4 or 1000 times too small or too large usually has the wrong
  `units`: ask the user to confirm them instead of resizing it to fit.
- When the user needs a purchased part that is not yet in `imports/`, the
  `step-parts` companion skill finds it in the public catalog and saves a
  checksum-verified STEP file there. Its `assetId` then equals the catalog
  SHA-256. Give purchased parts the `hardware` role.

## Mesh size and health

The editor keeps at most 20,000 triangles per imported mesh and rejects a mesh
with more than one connected piece or near-zero edges. A dense model (hundreds
of thousands of triangles, tens of MB) times out the geometry build and can
leave the tab's kernel failing every later import until the tab reloads.

- Before importing, check the triangle count and pieces. Ask the user for a
  lighter version or reduce it to about 2,000 to 10,000 triangles, weld
  vertices and split separate pieces into one file each.
- Import one or two meshes per preview. Several mesh Booleans in one preview
  also run into the 30 to 60 s editor limit.
- When an import that worked before starts failing, preview it in a new
  document before blaming the file, then ask the user to reload the tab.
- When the full detail matters for printing, keep it in a separate print file
  and place the light copy in the design only for fit and layout.
- Mesh bodies do not support drawings, pair clearance checks or the `hole`
  modifier. Cut a mesh with a `combine` cut against a primitive, and check fit
  against the native bodies around it.

## Resize and fit intent

Read body-local dimensions and world bounds. Establish whether resizing means
uniform scaling or independent axes. Scaling a mesh also scales its locking
details; it does not independently adjust a fit clearance. An imported STL remains
a mesh. Use native features for edits around it, and report physical fit as
unverified until supported measurements establish it.

Inspect support for each requested operation separately. A mesh without editable
fillet history may still support cuts and intersections. Preview supported typed
operations and inspect their material delta;
an empty or unchanged Boolean result can also be a failed solid conversion.
Do not declare a general capability limit from one failed operation or silently
replace the source with an approximate reconstruction. A mesh with no feature
history still copies: a body pattern clones it with its asset, for example
`{ "id": "copy", "type": "pattern", "source": "<mesh body id>", "mode": "linear", "axis": "X", "count": 2, "spacing": 30 }`,
then a `transform` places the copy. Try copying, moving, resizing and Booleans
separately before remodeling an imported part. Diagnose the reported
failure through supported tools; application-code changes require their own scope.

## Preservation checklist

Name the exact target body and list existing bodies that must stay intact. Attach
`preserveBodyIds` in preview requirements. Source-preservation checks compare
native definitions, resolved inputs and placements; they do not prove exact
solid equality or recover a mesh feature tree. Inspect the changed region from
complete views before applying.

For critical mating geometry, prefer retaining the original source region while
editing surrounding material when the tools support it. Bounds and a single
section cannot capture rounding across a hook's width, tapered ends or a latch
undercut. Compare several transverse and longitudinal sections in an aligned
frame, including entry tips and roots. State which surfaces are retained from
the source and which are reconstructed; sampled agreement is not a global proof.

## Fitted adapters for existing holders

Use when a new insert must fit an existing holder while preserving the item-facing
opening and the holder's mounting features. Use the import and resizing guidance above
when bringing in source geometry.

1. Identify the holder, shaped insert and any earlier agent drafts that are
   present. Reread the document after the user adds or moves a
   body. Never treat a prior preview or applied-body selection as the user's new
   choice. Preserve the holder and unrelated bodies in attached requirements.
2. Establish the fit frame: insertion direction, holder wall or floor, item-facing
   opening, and mounting interface. Measure the holder's *interior* with sections
   and line samples at several heights and positions. Whole-body bounds are not
   cavity dimensions. Record the user's printed measurements alongside CAD
   measurements and investigate disagreements before changing geometry.
3. Preserve a supplied item contour. A rounded rectangle based only on overall
   product dimensions is a provisional envelope, not an exact substitute for a
   supplied STEP or measured outline. If the shaped insert is already present,
   build outward from that body; do not replace it with a generic frame. Keep
   external holder clearance separate from internal item clearance.
4. Choose a supported edit that preserves the item-facing shape and meets the
   measured external clearance and wall requirements. One option for a filler is
   a native outer envelope with the item opening removed, joined to the existing
   insert. Check that the added material overlaps the insert sufficiently to join
   without gaps or thin slivers, while remaining outside the protected opening.
   If the source was over-trimmed, positioning and clipping may be needed before
   adding material. Prefer a simpler supported parameter or feature edit when it
   meets the same requirements. Do not scale the entire source when that also
   changes its item-facing opening.
5. Preview before apply. Check the source holder is unchanged; compare inner
   opening intervals before and after at multiple stations; check outer intervals
   against the holder at the same world coordinates and several heights; inspect
   floor and end-wall thickness, mesh components and complete views. A successful
   `combine` or mesh validation does not prove that a mesh used as a cutting tool
   actually removed overlapping material. Verify the expected material delta
   independently. Failed, unknown or contradictory fit evidence blocks apply.
6. For an authorized model edit, make the result visible in the editor; honor a
   request for a proposal or preview only. A preview is not an applied body; say
   which it is. After applying a successful preview, reread the document, identify the
   final body, and export only that printable body when an export is needed.
   Earlier agent drafts must not be described as the final insert. If the MCP
   cannot remove an obsolete draft safely, identify it explicitly rather than
   using undo after later user edits.

CAD sections and nominal clearances support a prototype, not certified physical
fit. Use a small test print when printer tolerance is unknown.
