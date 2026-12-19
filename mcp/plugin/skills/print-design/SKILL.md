---
name: print-design
description: Design rules for FDM parts and compact test coupons before preview, apply, export or commit. Covers coupon size and plate layout, print pose and layer direction, the visible face printed on the bed, wall-root fillets and gussets, bed-edge chamfers, overhangs, bridges, a flat bed face, colour inlays, engraving, horizontal holes, feature minimums, snap-beam roots, equal lips or keys on corner and edge parts, and measured fits. Use when creating, changing or reviewing a printed part in JumpStart or its generators. Use print-troubleshooter for defects on an existing print and the slicer for supports, speeds and temperatures.
---

# Print design

Apply these rules while designing, not as a check afterwards. They are for the
default profile in the 3d-model skill's [print setup](../3d-model/references/print-and-hardware.md)
(Bambu Lab X2D, 0.4 mm nozzle, PLA or PETG). A user's measurement, a datasheet
or a tested coupon overrides any number here; say which one you used.

## Before the first feature: pose and load

1. Ask for the bed limit the user prints with when the part is large (the
   profile's envelope is the ceiling; a user often keeps a margin, such as
   210 mm). Design printable units, not visual pieces: merge a decoration
   into the part it sits on (an L strap instead of two strips), and split
   only at a joint such as a scarf or a hidden key.
2. Name the face the user sees after assembly. It should be the best-looking
   face, and the bed face prints smoothest and sharpest, so lay the visible
   face on the bed whenever the part allows it. Then design every feature on
   that face for printing face down; see Visible face on the bed.
3. Choose the print pose: which face lies on the bed, and where Z runs.
4. Name each load: what pulls, bends, presses or flexes the part, and where.
5. Layers split under tension across them. Lay a beam, hook, clip or tab so
   its bending runs along the layers, not across them. If the pose cannot do
   that, make the root thicker and say it is the weak spot.

## Rules

| Where | Rule |
| --- | --- |
| Wall roots | Every wall, rib, stop, boss, tab or post that stands on a plate gets a root fillet of at least 0.4 mm, preferably 1 mm or more, or a 45° gusset of the same size, on every side that takes load. A square root breaks off at the first layer joint. When a mating part leaves only a clearance gap beside the wall, size the gusset to fit inside that gap rather than leaving the root square. |
| Inside corners | Round loaded inside corners and bends (a bracket's root, a hook's bend) at least 0.4 mm. |
| Slot ends and snap beams | A slot that frees a flexing beam ends round, radius at least 0.4 mm (a full round of half the slot width is simplest). A beam's root is at least 2.0 mm, tapering toward the tip; see the 3d-model skill's snap-fit reference. |
| Bed edges | A face that mates with another part and touches the bed gets a 45° chamfer of 0.4 to 0.6 mm on that bottom edge against elephant's foot, all the way round its outline, not only on the long straight edges. Never a fillet there: it starts as an overhang. A chamfer that fails on short arc segments needs a smaller size there, not a skipped edge. |
| Overhangs | Keep unsupported downward faces within 45° from vertical. Chamfer downward edges instead of relying on supports. |
| Bridges | Keep bridges short (about 10 mm or less), flat, and anchored on both ends. A web hanging on a few lines breaks; fill it or give it a sacrificial layer. |
| Horizontal holes | Teardrop or diamond the top of holes that run parallel to the bed. |
| Countersinks | A countersunk head needs plate thickness: the cone depth is (head diameter minus hole) / 2 for a 90° head, so a 6.3 mm head over a 3 mm hole is 1.65 mm deep. Thicken the boss under a thin plate or use a pan head. A countersink in a sideways hole gets a teardrop too. |
| Walls | At least 1.0 mm where the wall is supported along an edge, 2.0 mm for anything free-standing (fins, tabs, lips, cantilevers). Load-bearing walls 1.2 to 1.6 mm or more, sized in whole extrusion lines. |
| Small features | Holes 2.0 mm or more. No sliver thinner than two lines between a hole and an edge. |
| Bed face | Keep the face on the bed flat. A groove, recess or engraving there starts as a bridge over air and prints rough or sags. Put the detail on the top face, or make it a colour inlay. A recess that must stay on the bed face gets a 45° roof; see Visible face on the bed. |
| Colour inlay | A second colour in the top or bed face is a flush inlay, whole layers deep (3 layers, 0.6 mm at 0.2 mm layers): a second body, cut from the part with the cut kept as a tool, named as the accent body. It may be several islands in one body. Lines at least 4 extrusion lines wide. Tell the user to assemble both bodies in the slicer and give the inlay the accent filament. |
| Engraving | Engraved text or marks on a top face: at least 0.6 mm deep and 5 mm tall, or they fill in and read rough, worst in PETG. Suggest ironing for the top surfaces. |
| Fits | Use the clearance per side measured for that material (slide, seat or press), not a generic value; see Measured fits. Without a measurement start at 0.2 mm per side and propose a coupon. |
| Tall, narrow parts | Keep height over base under about 8:1 or add a brim, a wider foot or a lying pose. |

## Visible face on the bed

When the visible face prints face down, every feature on it starts on the
bed or hangs over it. Shape each one for that pose:

- **Recesses.** A screw countersink is a 45° cone that opens on the bed face,
  never a flat counterbore. A groove or notch gets a V floor or a 45°
  chamfered floor, never a flat floor that bridges. Check the face-down pose
  with a printability check: the overhang area there should be near 0.
- **Ornament relief.** Shallow carved patterns (vines, dots) print rough face
  down. Drop them, or move the pattern into a colour inlay.
- **Protrusions.** A dome, boss or knob that stands out of the visible face
  blocks that pose. Make it a separate part that clicks in: a split peg
  with a barb and a round-ended slot, or a hex plug. Print each piece in its
  own best pose: the dome with its flat back on the bed, the plug standing.
  A hex hole that runs parallel to the bed puts a vertex up, so its roof is
  60°. Size the plug to the press fit in Measured fits, or propose a coupon
  when that fit is not measured.
- **Text and logos.** Raised or flush lettering is its own body, so it can
  take another filament, as in Colour inlay.
- **Holes without a job.** A hole that holds nothing and adds no strength
  only shows on the visible face. Fill it.

## Parts that wrap a corner or edge

Corner feet, corner covers, lid corner caps, edge trims and rails sit on two
or three faces of a box. A user mounts them by eye, and a part that looks
symmetric gets turned the wrong way; once it is glued, the model has to
follow the print.

- Give every face the part covers the same lip or wall thickness, so any
  orientation fits. Match the neighbouring trims to it.
- When one face really needs a different thickness, key the part so it fits
  only one way: an asymmetric peg or notch against the object, or at least a
  visible mark (an engraved arrow or letter on the thick lip). In the report
  and the assembly note, tell the user which face of the object gets the
  thick lip, for example "6 mm lip on the short end, 3 mm on the long side".
- A blunted corner (a 45° facet on the vertical corner edge) gets the same
  perimeter chamfer on that facet's edge, so the chamfer runs round the
  outline without a sharp point where the faces meet.
- A chiral part (a left and a right that are mirror images) gets an explicit
  L or R engraved where it stays hidden after mounting, and the same letter
  in its body name.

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

## Re-check the bed face after every edit

An edit made for another reason often breaks the print face without showing
in the bounds or the acceptance checks. Name the bed face before the first
preview of a change to a printed part, and measure it again on every preview
before apply, including fixes to an earlier fix:

- Sample the bed face with rays across its whole outline, including the area
  the edit added or moved. Every sample ends at the bed height; a step of a
  few tenths is a cutout to the user.
- A face offset moves the chosen face but not the chamfer or fillet beside
  it, so the old edge break stays as a step band on the bed face. Fill it, or
  offset the edge break with the face.
- A plug over an old hole covers the whole countersink diameter, not just
  the bore, or a crescent stays on the bed face.
- Mirroring or copying half a part carries its pockets, notches and scarf
  joints to a face that has no mating part. Fill each one there, and keep the
  original where its mate still is.
- Run the printability check in that pose and compare the overhang and bed
  contact with the part before the edit.

## Before you call the part done

- Name the visible face in the report and say whether it prints on the bed.
  If it does, confirm that no feature on it needs support in that pose.
- For a corner or edge part, confirm every covered face has the same lip
  thickness, or that the part is keyed and the report names the thick face.
- Section each wall root, slot end and bed edge, and confirm the fillet,
  gusset or chamfer in the measured geometry, not only in the plan.
- Run a printability check in the print pose: overhang area and `minWall`.
- In the report, list the pose, the rules applied, any waived rule with its
  reason, and what to look at in the slicer preview.
