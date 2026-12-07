---
name: print-design
description: Design rules for FDM parts and compact test coupons before preview, apply, export or commit. Covers coupon size and plate layout, print pose and layer direction, wall-root fillets and gussets, bed-edge chamfers, overhangs, bridges, a flat bed face, colour inlays, engraving, horizontal holes, feature minimums, snap-beam roots and measured fits. Use when creating, changing or reviewing a printed part in JumpStart or its generators. Use print-troubleshooter for defects on an existing print and the slicer for supports, speeds and temperatures.
---

# Print design

Apply these rules while designing, not as a check afterwards. They are for the
default profile in the 3d-model skill's [print setup](../3d-model/references/print-and-hardware.md)
(Bambu Lab X2D, 0.4 mm nozzle, PLA or PETG). A user's measurement, a datasheet
or a tested coupon overrides any number here; say which one you used.

## Before the first feature: pose and load

1. Choose the print pose first: which face lies on the bed, and where Z runs.
2. Name each load: what pulls, bends, presses or flexes the part, and where.
3. Layers split under tension across them. Lay a beam, hook, clip or tab so
   its bending runs along the layers, not across them. If the pose cannot do
   that, make the root thicker and say it is the weak spot.

## Rules

| Where | Rule |
| --- | --- |
| Wall roots | Every wall, rib, stop, boss, tab or post that stands on a plate gets a root fillet of at least 0.4 mm, preferably 1 mm or more, or a 45° gusset of the same size, on every side that takes load. A square root breaks off at the first layer joint. When a mating part leaves only a clearance gap beside the wall, size the gusset to fit inside that gap rather than leaving the root square. |
| Inside corners | Round loaded inside corners and bends (a bracket's root, a hook's bend) at least 0.4 mm. |
| Slot ends and snap beams | A slot that frees a flexing beam ends round, radius at least 0.4 mm (a full round of half the slot width is simplest). A beam's root is at least 2.0 mm, tapering toward the tip; see the 3d-model skill's snap-fit reference. |
| Bed edges | A face that mates with another part and touches the bed gets a 45° chamfer of 0.4 to 0.6 mm on that bottom edge against elephant's foot. Never a fillet there: it starts as an overhang. |
| Overhangs | Keep unsupported downward faces within 45° from vertical. Chamfer downward edges instead of relying on supports. |
| Bridges | Keep bridges short (about 10 mm or less), flat, and anchored on both ends. A web hanging on a few lines breaks; fill it or give it a sacrificial layer. |
| Horizontal holes | Teardrop or diamond the top of holes that run parallel to the bed. |
| Walls | At least 1.0 mm where the wall is supported along an edge, 2.0 mm for anything free-standing (fins, tabs, lips, cantilevers). Load-bearing walls 1.2 to 1.6 mm or more, sized in whole extrusion lines. |
| Small features | Holes 2.0 mm or more. No sliver thinner than two lines between a hole and an edge. |
| Bed face | Keep the face on the bed flat. A groove, recess or engraving there starts as a bridge over air and prints rough or sags. Put the detail on the top face, or make it a colour inlay. |
| Colour inlay | A second colour in the top or bed face is a flush inlay, whole layers deep (3 layers, 0.6 mm at 0.2 mm layers): a second body, cut from the part with the cut kept as a tool, named as the accent body. It may be several islands in one body. Lines at least 4 extrusion lines wide. Tell the user to assemble both bodies in the slicer and give the inlay the accent filament. |
| Engraving | Engraved text or marks on a top face: at least 0.6 mm deep and 5 mm tall, or they fill in and read rough, worst in PETG. Suggest ironing for the top surfaces. |
| Fits | Use the clearance per side measured for that material (slide, seat or press), not a generic value; see Measured fits. Without a measurement start at 0.2 mm per side and propose a coupon. |
| Tall, narrow parts | Keep height over base under about 8:1 or add a brim, a wider foot or a lying pose. |

## Measured fits

Measured on a Bambu Lab X2D with a 0.4 mm nozzle. Per side unless a size is given.

| Fit | PETG | PLA |
| --- | --- | --- |
| Slide (dovetail that moves) | 0.06 | 0.05 |
| Seat (dovetail that stays put) | 0.05 | 0.05 |
| Click lip in a notch | -0.05 (line to line fell out) | not measured |
| Ø4 × 1.7 mm disc magnet pocket, vertical | 4.22 mm (4.2 tight, 4.3 falls out) | not measured |

For an unknown fit, material or printer, use a measured starting value when
available. Print one confirmation sample if that will settle the fit. Use a
labelled size ladder around the starting value when a single sample cannot
resolve the uncertainty. Record the size that fits.

## Check the whole joint before printing

1. Identify the printed part, its mating part and the actual fastener stack. Use the original revision or measurements for an already printed mate and treat its interface as fixed.
2. **CAD check.** In assembly, check the lead-in, seating depth, screw passage and alignment, nut engagement, and access for tightening. Record clearances as total or per side. In the MiniRack 4U column, check the 5.25 mm seat against the already printed Cap and the Ø3.2 mm passage to the M3 snap frame and nut. A 5.70 mm seat across flats minus a 5.50 mm nut is 0.20 mm total clearance before the keeper.
3. **Physical test.** Reuse that Cap and the actual M3 × 10 screw and nut. If needed, print only the smallest column end and frame that preserve the full mating interface, in the final print pose, material and settings. Check full seating, retention before tightening, tightening without binding or nut rotation, and removal. Record the physical result separately and leave any untested behavior marked unverified.

## Keep test coupons small

1. Define what this print must prove. Crop the model to the shortest section
   that keeps the features under test, their mating geometry, and enough
   material for representative stiffness, insertion depth and bed contact.
   Keep the intended material, print pose and settings.
2. Reuse an existing printed mating part or a verified coupon where possible.
   Use one socket for interchangeable inserts. Omit unused holes, superseded
   pockets and duplicate features unless the test explicitly compares them.
3. Lay out only the needed pieces on one plate when their settings are
   compatible. Keep their print poses and leave room for brims and toolhead
   clearance. Use the slicer's time and filament estimates when comparing
   layouts. Prefer the smaller footprint and lower print cost when both
   layouts answer the same question.

## In code that generates parts

A generator (a plan builder, template or parameter model) must follow the
same rules for every part it emits:

- Keep each rule's size as a named constant beside the geometry it shapes,
  with a comment naming the rule, so a later change cannot drop it silently.
- Add one test per rule the part depends on: the gusset or chamfer exists,
  its size, and the side it sits on.
- When a rule cannot be met (no room, a mating part forbids it), write why in
  a comment and in the report. Do not drop it quietly.

## Before you call the part done

- Section each wall root, slot end and bed edge, and confirm the fillet,
  gusset or chamfer in the measured geometry, not only in the plan.
- Run a printability check in the print pose: overhang area and `minWall`.
- In the report, list the pose, the rules applied, any waived rule with its
  reason, and what to look at in the slicer preview.
