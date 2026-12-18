# Mounts and assemblies

## Contents

- Use a MiniRack catalog part
- Assemble and mount imported parts
- Place linked instances
- Add a revolute joint
- Classify assembly context
- Vehicle phone holders with native sketches and extrusions
- Phone cases

## Use a MiniRack catalog part

1. List supported IDs with `jumpstart_list_minirack_parts`. This works even
   before an editor is connected.
2. Read the target document revision. Call `jumpstart_preview_minirack_part`
   with the exact `partId` and `expectedRevision`. It uses the editor's
   MiniRack material setting and opens the assembly's definition in its print
   orientation. Record `part.geometryRevision` when comparing revisions.
3. Inspect the returned body in the preview. When authorized, apply its
   `previewId` and export the applied body ID with `jumpstart_export_model`.

## Assemble and mount imported parts

1. Describe each part's role and the intended relationship before transforming
   anything: which face mates, which direction hooks or clips point, what sits
   in front of or behind the board, and whether an existing mount stays or is
   replaced. If the user's reference or wording does not settle a critical
   orientation, ask before applying a transform.
2. When the editor is open at localhost and a browser screenshot tool is
   available, capture the full viewport if its current camera or visible part
   arrangement will help resolve the assembly. Use the screenshot only as visual
   context; use MCP document data for body identity and dimensions. Do not use
   browser UI actions to edit the model or bypass preview/apply.
3. Read each body's local dimensions, world bounds, and feature tree. Use
   geometry selectors where available to ground local features. Imported meshes
   are opaque geometry; do not assume a hook is a separate editable feature.
   Do not choose placement from bounding-box overlap alone.
4. Preview the assembly from the reference pose. Inspect a complete isometric
   view and a view from the mating side. Check that the retaining features face
   the board and the holder sits on the intended side. Use a board model and
   measured thickness/pitch for clearance checks where the available geometry
   tools support them. Without a board model or a supported clearance check,
   report board engagement and physical fit as unverified.
5. Distinguish a spatial assembly from a fused solid. A valid mesh check only
   establishes the mesh properties reported by the inspector; it does not prove
   contact, clearance, fit, or printability. If a boolean times out, do not
   describe two overlapping bodies as a fused or print-ready part. Explain the
   result and preview an alternative only when it still meets the user's stated
   assembly intent.
6. Before apply, confirm the document revision still matches the preview. If it
   changed, reread and summarize the current document. Treat changes not
   explained by your preview as user work: do not undo, replace, or save them
   until their intent is clear.
7. After apply, reread the document and inspect the final assembly. Save only
   when requested or already part of the agreed task.

## Place linked instances

1. Choose a single native or STEP solid as the definition. Its body ID is the
   definition ID and it remains the first occurrence. Read the current revision.
   A plan can also use an earlier reference that resolves to one finished solid
   in that same plan. Finish cuts and joins on the definition before placing copies.
2. Read `plan.operations.addInstance` with `jumpstart_get_capabilities`. Preview
   one operation per extra occurrence with `definitionBodyId`, `name`, and
   absolute `position` in world mm. The position locates the source's local
   origin. Optional `rotation` uses the transform operation's Euler degrees.
   Pass `expectedRevision`, inspect each occurrence and apply.
3. Reread the placed body IDs and their `definitionBodyId`. For a base with
   three identical arms, use the three arm body IDs as the moving endpoints
   of three revolute joints in a separate joint plan. Locate each world pivot
   and axis at that occurrence's design pose.
4. Edit shared geometry on the definition. For `jumpstart_preview_feature_edit`,
   list the definition and every linked body in `requirements.intent.targetBodyIds`.
   Inspect the changed geometry on all occurrences and confirm their design
   placements, mating pivots and joint IDs after apply. Saved joint frames
   use world coordinates and do not follow a relocated pin or bore.
5. In **Simulate → Drive**, drive one occurrence at a time to look for unintended
   motion. Verify the links and joints after save/reopen when requested.

## Add a revolute joint

1. Build, inspect, and apply the separate solids in their intended design pose.
   Read the current revision and body IDs with `jumpstart_get_document`.
2. Locate the pivot and axis from the actual pin or bore, or use supplied
   coordinates. Express the pivot in world mm and the axis in world coordinates
   at the design pose. Use the specified limits in degrees, or omit them.
3. Read the focused schema with `schemaPaths: ["plan.operations.addJoint"]`.
   In a separate plan with only `addJoint` operations, give each moving
   `bodyId`, its `parentBodyId` (omit for ground), `origin` and `axis`. Pass
   `expectedRevision`. Check `jointChanges.added` for the endpoints, normalized
   axis, pivot, and limits. Body geometry stays unchanged in this preview.
4. Apply the valid preview and reread `joints`. Confirm the saved definition
   using its native ID. In the Advanced editor, **Simulate → Drive** previews motion.
   Report motion and clearance as unverified unless independently checked.
   Use the editor to remove an existing driving joint before replacing it or
   moving one of its endpoints through MCP.

## Classify assembly context

Keep phones, boards and cavity envelopes visible as `reference`; classify purchased
screws and nuts as `hardware`. Parts being manufactured are `design`, the default
for unclassified bodies and generated fasteners. A printed bolt can remain design.
Assign the role with a `setRole` operation through preview, inspection and explicit
apply; its target can be a current body id or an earlier alias in the same plan:

```json
{ "id": "phone-context", "type": "setRole", "target": "phone", "role": "reference" }
```

Check returned body roles before export. Printable scope excludes references and
hardware; assembly scope includes hardware and still excludes references. Use
explicit `bodyIds` for a subset. The export result lists the actual selected ids.
Do not hide, delete or move context bodies simply to keep them out of a print.
The native project retains all roles through save/reopen and parameter revision.

A union or intersection involving reference/hardware geometry conservatively
inherits that classification. A cut retains the target role. Inspect before
reclassifying a fused result. Native ungroup restores original child roles; it
does not copy an assembly's later role assignment onto every child.

## Vehicle phone holders

For vehicle-mounted parts, establish X across, +Y toward the dashboard, and Z up.
State which direction the phone top edge leans, which way its screen faces, and
where the lower stop sits. Resolve critical orientation before applying.

Build angled stands and cradles with native sketches and extrusions through
`jumpstart_preview_model`. Make a thin contact plate, two side ribs and a lower
stop, joined into one body. Expose contact width/length, incline, plate and rib
thickness, stop dimensions, and lower-edge position as named `plan.parameters`.
Define the incline relative to the horizontal and verify it in the side section.
For example, a provisional design may use a 72 × 145 mm contact area, 50 degree
incline, 3 mm plate, 8 mm ribs, 12 × 8 mm stop and lower edge at [0, -30, 5].
Use supplied dimensions instead when available.

For a top edge leaning toward +Y, the screen faces -Y, toward the driver.
Sketch the side profile in that frame, extrude across X, and join ribs and the
stop with positive material overlap. Apply the print-design root and bed-edge
rules in the chosen print pose. Do not replace the requested thin plate and
ribs with a solid wedge.

Inspect axis-labeled top, driver-side and isometric views. Attach a per-body
check `{"id":"connected-support","kind":"components","expected":1}` to
require one connected support mesh, plus `dimension` checks for the agreed
bounds. Run `jumpstart_inspect_geometry` with mesh validation before apply.
Failed or unknown checks block apply. Connectivity does not establish vehicle
fit, phone-case clearance, structural strength or printability.

A charger cover describes a top outline; it does not establish the dimensions of
the tapered cavity beneath it. Keep conceptual cavity dimensions labeled as
estimates. Check how the phone is inserted and removed, access to ports, and
space for the gear selector. Add only requested storage and support material.

## Phone cases

Get the phone's geometry from the manufacturer's drawing first ([Find product
dimensions](inspection-and-recovery.md)). Model the phone as a `reference` body,
then build the case around it with named parameters for wall, fit gap, screen
lip, camera lip and each cut-out, and attach a `requirements.pairs` check
between case and phone. Keep camera and flash openings outside the drawing's
keep-out cones, and chamfer the camera opening's trim.

A snap-on case needs a flexible filament such as TPU, with walls of about
1.2-1.6 mm; a PLA case cannot stretch over the phone and must slide on or split.
Rounded phone sides are approximated with fillets, so propose a short test print
of one corner with the camera opening before the full case, and report the
printed fit as unverified.
