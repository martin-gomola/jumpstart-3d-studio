# Fit and print checks

Use this reference when parts must meet, slide, mount, or print with a
specified clearance. Read the current inspection schema before requesting
measurements. The default printer profile, print pose and screw, nut and insert
holes are in [Print setup and hardware](print-and-hardware.md).

## Contents

- Establish the functional interface
- Check a complete fastened joint
- Measure a pair in one revision
- Attach pair acceptance before building
- Verify a parametric enclosure after resizing
- Choose the manufacturing assumptions
- Review the installation pose
- Load-bearing FDM parts

## Establish the functional interface

Record what the part touches, its insertion/removal direction, the relevant
mounting faces, the required access, and the available envelope. Obtain critical
interface sizes from supplied measurements, a verified drawing, or source CAD.
A product cover's outline does not establish the cavity underneath it. For a
concept, keep inferred dimensions explicitly provisional and editable.

Use named parameters such as `lid_gap_per_side` and `insert_extra_depth`. State
whether a clearance is per side, diametral, or a minimum between whole solids.
For a centered rectangular insert, a per-side gap changes each outside dimension
by twice the gap. This arithmetic is a design choice; inspect resulting geometry
independently. Avoid hidden fit constants in unrelated expressions.

## Check a complete fastened joint

1. Identify the exact parts and revisions, including the screw, nut, washer or
   snap frame used in the joint. Treat an already printed mating part as fixed.
   Use the CAD revision it was printed from or measured geometry at the
   interface. If either source leaves a critical dimension unknown, mark the
   affected check as unverified. Report the two checks below separately.
2. **CAD check.** Assemble the joint in its installation pose. Inspect insertion
   checkpoints and the seated pose with sections and supported pair checks.
   Measure the seating faces, clearance at the intended walls, screw alignment
   and passage, nut engagement, head seating, and tool access. Allow intended
   contact, including temporary interference from a snap feature. Record the
   checkpoints inspected. A seated pair check cannot establish a clear path
   through the entire insertion.
3. **Physical test.** Reuse the printed mating part and actual hardware. If a
   print is needed, use the shortest coupon that preserves the full seating
   depth, lead-in, fastener path, and representative snap geometry. Print it in
   the final part's pose, material, and settings. Check full seating, retention
   of the nut and frame before the screw goes in, tightening without binding or
   spinning the nut, and removal. Record the revision and settings tested.
   Leave any unperformed check marked unverified.

**MiniRack example:** Check the 4U column against the already printed Cap with
the M3 snap frame, nut, and M3 × 10 flange screw in place. In CAD, compare the
column's 5.25 mm seating faces to that Cap's socket, section the Ø3.2 mm passage
to the nut, and check engagement and driver access. For the nut pocket,
5.70 mm across flats against a nominal 5.50 mm nut means 0.20 mm **total** across
flats in the seating region. Measure the actual nut and inspect the keeper
separately for its intended interference. On the bench, reuse the old Cap,
fit the new column or its shortened end coupon, and check the whole joint
before printing the remaining columns.

## Measure a pair in one revision

`jumpstart_inspect_geometry` accepts `againstBodyId` alongside `bodyId`. Supply
`expectedRevision` and, for proposed geometry, `previewId`. Both operands must
belong to the same current document or cached preview. Initial support is native
CAD or STEP with one valid positive-volume solid per operand and rigid or
uniform-scale placement. Nonuniform scale, shear and perspective are unsupported. Imported STL/3MF
and Lathe recipe meshes are unsupported, even if their mesh passes validation.

The `pair` result contains a nonnegative `distanceMm`, world-space witness
points, and a separate `overlapVolumeMm3`. A completed query has `status:
"measured"`; a failed, unsupported or timed-out query is `unknown`, not zero.

Zero distance does not distinguish contact from overlap or containment.
Read the overlap result before claiming that bodies do not intersect. A minimum
distance between entire solids also includes intentional contacts: it is not a
measurement of one selected wall's running clearance or penetration depth.
Define which parts may touch before choosing a requirement. Selected-face gap
and automatic datum-mating operations are not part of this initial interface.

For an inserted lid, verify contact at the intended seating plane. Compare
case and lid sections along the same world X and Y lines at two or more
heights across the lip engagement. Report all four gaps separately. A lid
can clear the mouth yet bind deeper in a tapered cavity. Keep the pair
overlap check for corners, screw posts and other features outside those lines.

## Attach pair acceptance before building

All preview tools accept `requirements.pairs`. For example, this synthetic
fixture requests a 0.3 mm separation and no material overlap:

```json
{
  "requirements": {
    "pairs": [{
      "id": "lid-fit",
      "a": "base",
      "b": "lid",
      "minimumClearance": 0.3,
      "maximumOverlapVolume": 0
    }]
  }
}
```

`a` and `b` identify plan body references or existing native body ids, each
resolving to one different body. `minimumClearance` is mm;
`maximumOverlapVolume` is mm3. The fixture values are not printer recommendations.
Numerical `distanceTolerance` defaults to 0.0001 mm and `volumeTolerance` to
0.000001 mm3; these account for computation, not manufacturing allowance.

Read `acceptance.pairs` and the individual threshold results. Failed or unknown
attached pair requirements block apply. A later inspection using looser limits
cannot replace the original acceptance contract. Correct the design and preview
again; resubmit requirements on every later revision. Do not convert meshes or
invent proxy geometry merely to obtain a passing check. If a proxy is useful,
obtain agreement and label exactly which fit requirements remain unverified.

## Verify a parametric enclosure after resizing

Give the case and lid the same board and wall parameters and keep them as
separate native bodies in one parameter model. Derive the cavity, cap, lip and
mounting locations from the same measured board and hole datums. Define each
MCP parameter with `unit` and either `value` for an independent input or
`expression` for a derived one. Reference it in geometry with `$expr`. Treat the USB
or connector position as its own datum. Use the actual mounting-hole positions
when their relation to the board edges is unknown. Confirm mating dimensions
that are hidden or only estimated in a photo before claiming fit.

Leave the lid seated in the assembly pose for inspection. Its shoulder can
touch the rim, so attach a zero-overlap requirement and measure the lip clearance
separately. Compare both ends of X and Y material intervals at the engagement
height. Probe bores on both axes for location and diameter, then probe along the
bore to verify through depth or the intact floor. Measure the two meshes
individually. Report the measured gaps in mm per side.

When asked to validate another board size, use `jumpstart_preview_parameters`
on the same model and change only the independent board dimensions. Recalculate
the expected mounting positions and repeat the gap, bore and overlap checks on
that revision. Verify that old hole positions that should now be solid contain material.

## Choose the manufacturing assumptions

Establish the intended process, material, printer/nozzle if applicable, and
whether the part will be removed or moved repeatedly. Ask about relevant heat,
water, load and access requirements instead of certifying them from geometry.

Do not use one clearance, wall thickness, hole compensation or overhang limit
for every printer and material. Keep supplied values separate from calibration
assumptions. When behavior is unknown, propose a small native fit coupon using
the same mating profile, orientation and settings. Size the coupon and arrange
the plate using [Keep test coupons small](../../print-design/SKILL.md#keep-test-coupons-small).
Record the chosen tested variant before revising the complete part. Manufacturer-specific inserts need
manufacturer-specific dimensions; a nominal screw size is insufficient.

For the default X2D 0.4 mm PLA profile with no supplied or tested value, start
a part inserted into a printed socket, slot or pocket, including a `step-parts`
download, at 0.2 mm clearance per side (0.4 mm diametral). Name it as a
starting value and suggest a coupon when the fit is critical. A snap beam is not this sliding clearance. Its hook passes a temporary interference and then sits without preload; use [Snap-fit joints](snap-fit-joints.md).

Use a supplied clearance or relevant calibration result instead of repeatedly
resetting to a generic loose fit. Keep a user-requested tighter gap distinct from
a physically tested result, and distinguish slip fit from interference fit.
For a circular insert, record both item-to-insert and insert-to-holder diametral
clearances. Measure the holder at several depths before choosing a straight ring:
an approximate diameter can hide taper, an offset axis or a sloping seating face.

Build envelope and interfaces first, functional walls/openings second, then
finishing features. Preserve smooth surfaces and requested fillets. Use ribs
and thin contact plates where appropriate rather than adding an unnecessary
solid mass to support a phone or bridge a cavity.

## Review the installation pose

Inspect the assembled installation pose from complete views, especially the
mating side and insertion path. Do not rotate the reference assembly to hide a
placement error.

Report measured CAD clearance, overlap, source geometry and unverified physical
fit separately. A valid solid or passing pair check does not establish printed
fit, material strength, minimum wall thickness everywhere or collision freedom
through a continuous motion. Use bounded sections/mesh checks for additional
supported questions and name what remains unchecked.

## Load-bearing FDM parts

1. Establish mounted and print poses. On the mounted model, name the load, the
   contact that receives it, and the screws or other restraints that transfer it.
   For each contact, record its purpose: carries weight, locates, fastens, or
   clears. Give each observation a source: drawing, measured CAD, physical
   print, or assumption. An unused fastener is a clearance or deleted feature.
2. Before adding material, trace the load through the part. Add a rib or brace
   where it can transfer a stated load to a supported region. Keep clearance at
   assembly interfaces and do not infer physical strength from a connected CAD
   solid. Plan local blends in the print pose before judging their appearance.
3. Use a single preview revision for mounted and print views and the named
   sections in jumpstart_inspect_geometry. Cut through at least one root and
   the critical fastener or contact when those features change. Check the
   affected geometry, hardware seat depths, and the claimed print pose.
4. Report independently what passed in CAD, what a slicer verified at a named
   profile, and what was observed on a physical print. For no-support slicing,
   verify exported settings and toolpaths, including the junction layers.
5. When handing off an editable revision, use jumpstart_export_project for
   an exact native backup, especially when browser-local storage fails. Keep
   the CAD revision and sliced 3MF together for the next physical test.
