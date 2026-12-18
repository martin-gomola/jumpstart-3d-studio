# Gridfinity inserts, bins and baseplates

## Contents

- [Choose the object and evidence](#choose-the-object-and-evidence)
- [Build the editable foundation](#build-the-editable-foundation)
- [Define pockets and access](#define-pockets-and-access)
- [Inspect, apply and deliver](#inspect-apply-and-deliver)
- [Open sides for long-item bins](#open-sides-for-separately-printed-long-item-bins)
- Optional Gridfinity magnet pockets

## Choose the object and evidence

Use `gridfinity` for an editable insert blank, bin or baseplate. Prefer a custom
insert when the useful result is a set of object pockets. Discover the focused
`gridfinity` operation schema, including `pockets`, before composing the plan.

Establish the grid width/depth, height, placement, pocket depths, per-side
clearances, minimum floor/wall material, and insertion/removal direction. Name
missing values as assumptions; do not turn a suggested clearance into a printer
calibration. Propose a small fit coupon when physical fit matters.

For a product-specific pocket, identify the exact model, variant and accessories.
Prefer manufacturer drawings or attributable CAD models. Record the source URL,
units, product variant, and whether each dimension is supplied, published,
measured from geometry, or estimated. Persist the pocket's `sourceEvidence`
(product, optional variant/URL, original units, and evidence kind) and
`referenceBodyId` when available. Pocket sizes entered in JumpStart are
millimetres; convert source dimensions before modeling and retain their original
unit in the evidence. Keep measurement details with the design handoff.
Ask for the missing variant or measurement when it changes the pocket's shape.

Use the client's existing research and file tools for source acquisition. Put
approved model files in the operator-managed imports directory and import by the
digest returned by `jumpstart_list_imports`. Never invent a host path or send a
download URL to a modeling tool. Respect source access and licensing conditions.
Do not run downloaded scripts, upload private models, or add an API-key service.

Published overall dimensions support an envelope pocket, not an exact fitted outline.
A photograph alone does not establish a measured object-shaped profile. Explain
whether the proposal is a measured profile, an explicit envelope, or still an
estimate. Get agreement before substituting an envelope for a fitted shape.

## Build the editable foundation

The pinned interface reference uses a 42 mm XY grid and 7 mm height units. Bin and
insert width/depth use the grid footprint minus the interface gap. Their native
feet and the baseplate sockets have shaped mating profiles, not rectangular pegs.
Use the generator's returned dimensions and height information instead of
reconstructing the interface from the screenshot or adding a second tolerance.

Choose `kind: "insert"`, `"bin"` or `"baseplate"`, with `columns` and `rows`.
For inserts/bins, set `heightUnits`, `floor` and `wall`; bins can also use `lip`
and `dividers`. Optional `dividerPositions.x/y` arrays place those dividers as
fractions across the clear inside width/depth from the left/front inside wall;
omit them for equal spacing. Keep every clear compartment at least 2 mm wide.
Check current capability limits before requesting a large layout.
The nominal top height and any additional stacking lip are separate dimensions.
With a stacking lip, the generator keeps the dividers below the upper bin's
feet and the scoop below the receiving profile. Dividers have rounded joints at
closed outer walls. Check a stack with deliberately uneven divider positions
using a native pair overlap measurement at the intended seating height.
Set `fingerScoop` to the closed wall that receives the full-width ramp. The
default slope is 1 for a shallow ramp; set `fingerScoopSlope: 2` for a taller,
longer ramp within the available space. Omit both
fields to disable the scoop.
Plain baseplates are 5 mm tall; bin/insert width and depth are 42 times the cell count
minus 0.5 mm, while a baseplate spans the full cell grid. The initial generator
supports optional magnet pockets; screw pockets remain outside this generator.

Use named parameters for dimensions likely to change. Save/reopen and numerical
revisions must retain the native recipe. A reference item's placement should
remain separate from printable geometry. Assign it `reference` through `setRole`
and retain it for visual comparison; printable exports exclude it.

## Define pockets and access

Put measured cutouts in `pockets` on the `gridfinity` operation with
`kind: "insert"`. They belong to the insert recipe and regenerate with it.
For example, start with `{"id":"insert","type":"gridfinity","kind":"insert"}`
and supply the measured `pockets` array plus grid, height and material fields
from the focused schema. Discover each pocket profile's fields before use.

Pockets use the insert's local XY coordinates and cut downward from its top.
`position` is a local XY pair; `rotation` turns the profile about local Z. A
world-space screenshot is not sufficient to choose those local coordinates.
Confirm front/back and a complete top view before positioning asymmetric items.

Use a circle, rounded rectangle, capsule, or closed line/arc contour. Supply
`depth`, `clearance`, `minimumFloor` and `minimumWall` explicitly. Clearance is
per side; a contour offset is not uniform model scaling. Depth must leave both
the protected Gridfinity base and the requested floor material intact.

Start with separated pockets. Intentional finger recesses can be additional
pockets with `merge: true`; do not use merge to conceal an accidental collision.
Check the failed pocket and its material requirement before changing a layout.
Conservative envelope checks can reject a layout even when the shapes appear to
fit. Such a rejection is a limitation to resolve, not permission to bypass it.

Imported STEP/STL/3MF items are usable as references for placement and dimensions.
The initial pocket workflow does not create an exact clearance surface around
an arbitrary imported object. Use a measured profile or an agreed envelope,
or report that the requested shape needs a later supported workflow.
Never describe uniform scaling of an imported model as constant surface clearance.

## Inspect, apply and deliver

Preview the foundation and every pocket without changing the document. Inspect
the reported errors, source preservation, dimensions, top and side views, pocket
positions/depths, supported material-margin checks, and connected components.
When supported, inspect the insert/baseplate pair for unintended material
overlap at the intended mounting pose. Zero distance alone does not prove fit.

Attach supported acceptance requirements before preview. Unknown or failed
requirements block apply. Do not lower a required floor/wall, remove a failing
check, or silently enlarge the insert to make the preview pass. Resolve the
design change, then preview again against the current revision.

Apply the successful preview only. Check the final document, save when part of
the agreed task, and verify the exported body ids. Report CAD measurements,
conservative or unsupported checks, source assumptions and physical fit
separately. Printed compatibility remains unverified until a physical fit test.

## Open sides for separately printed long-item bins

Native storage bins round the inside wall-to-floor joint on retained outer
walls. The nominal radius is 1 mm, reduced to half the clear cavity height for
very shallow bins. Check the transition with a section near the wall; check an
open join separately for a level floor. Keep Gridfinity feet and the outer
footprint unchanged. Geometry alone does not establish printed strength.

Use `openSides` on a `kind: "bin"` Gridfinity operation or drawer bin. It is an
array of distinct `left`, `right`, `front`, and `back` values; omission leaves
all walls closed. Sides are local XY: left/right are -X/+X, front/back are -Y/+Y.
An opening clears its wall and stacking rim above the inside floor, preserving
floor material and the protected base. Inserts and baseplates reject openings.

For a long item, plan adjacent independently printable bins and open their
facing sides. For example, a 5x2 main bin with `openSides: ["right"]` beside a
2x2 extension with `openSides: ["left"]` spans seven cells (293.5 mm externally),
while each part fits an example usable 246 × 246 mm bed. Measure the item’s
width and clearance too; a 5+1 cell arrangement is insufficient for 280 mm length.
Keep the item’s path clear of internal dividers. The default geometry retains the normal seam. This
does not add a connector or guarantee physical fit.
Check per-part printer fit and native connected geometry before explicit apply.


Use `closeGaps: true` with open-sided bins for flush joining ends. Enable it on
both neighbours. Corners touching an open side become square and each open
edge extends by 0.25 mm to its grid boundary, continuing straight down to the
foot tops at Z=4.75 mm. There is no separate rounded ledge beneath the joint.
The standard feet below that plane remain unchanged. Walls and dividers end on the joining
plane. Closed corners stay rounded. Per-part printer checks use the enlarged
upper-body footprint. The option is off by default and requires a bin with an
open side. Clearing the last opening clears the option in the UI. There is no
mechanical connector; printed fit still requires calibration.

## Optional Gridfinity magnet pockets

Read the focused `gridfinity` and `drawerLayout` schemas. Magnets are optional
and off by default. The generator creates pockets; it does not insert physical
magnets or certify their retention or magnetic strength.

Use `gridfinity.magnets: true` for default pocket dimensions, or an object with
`diameter` and `depth` in mm. Defaults are 6.5 mm diameter and 2.4 mm depth for
nominal 6 by 2 mm magnets with glue clearance. These are pocket dimensions, not
the physical magnet's diameter/depth. Ask which magnets the user has when the
default is not agreed. Do not call the default a calibrated press fit.

Pockets repeat four times per 42 mm cell at local ±13 mm (26 mm centers). Bins
and insert blanks have blind pockets opening from the underside. Their shaped
feet, top height, protected base and cutout floor requirements remain intact.

An open baseplate needs supporting material around its magnets. The magnetic
baseplate adds a perforated carrier beneath the original sockets, retaining a
0.8 mm floor under the pockets. Carrier height is pocket depth +0.8 mm. With
defaults, the plate is 8.2 mm tall and an aligned bin's foot bottom is at Z=3.45 mm
when the plate bottom is at Z=0. Use the recipe's `baseplatePlacementZ`; do not
retain the plain plate's 0.25 mm seating value for a magnetic plate.

For a drawer layout, use `baseplateMagnets` at layout level and `magnets` on each
bin. The compiler applies the same carrier height to bin placement and includes
that placement in usable-height checks. Reducing a bin's height, disabling the
carrier, or increasing the measured usable height requires an explicit design
choice; do not silently change measurements to make the layout pass.

The sidebar exposes bin magnets under More bin options and baseplate magnets
under Advanced construction. Use this magnet fit in all bins copies the current
bin configuration to all existing bins; newly added bins can be configured later.
Drawer changes require a fresh preview and explicit apply. The editor's
Gridfinity part dialog has its own Magnet pockets checkbox and previews live.

Inspect pocket count and opening direction in `magnetPockets` recipe data,
retained floor/roof with supported samples, connected geometry, and the aligned
native bin/baseplate pair for unintended overlap. The current geometry bounds
pocket diameter to 2–8 mm and depth to 0.5–4 mm. Unsupported sizes need a reviewed
interface change rather than bypassing validation.

Preview, inspect and apply as usual; save/reopen and named parameter revisions
retain pocket dimensions. Before gluing, use a polarity jig and confirm the
intended bin/baseplate pairing attracts. Propose a small fit coupon when actual
magnet and printer fit is unknown. Report physical fit and retention as unverified.
