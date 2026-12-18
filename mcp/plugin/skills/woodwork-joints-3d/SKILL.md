---
name: woodwork-joints-3d
description: Generates printable hardware-free wood-joinery assemblies in JumpStart through local MCP, adapting dovetails, mortise-and-tenon, keyed tenons, Kanawa and Shachi scarf splices, and folding-wedge locks to FDM. Use for jigs, laptop and tablet stands, interlocking fixtures, boxes, display stands, measured frames, oversized-part splices, and assemblies that hold without glue or screws. Avoid generic 3D illustration, decorative rendering, and parts intended for CNC or real wood.
metadata:
  version: "0.6.0"
---

# Model a wood-joinery assembly in JumpStart

Use the installed `jumpstart` MCP with a running local editor. All coordinates
are millimetres. No external tools, scripts or uploads are required.

## Hard constraints

1. **Build volume:** use the current printer and usable envelope in
   [Print setup and hardware](../3d-model/references/print-and-hardware.md).
   Split oversized parts with [Splitting strategies](references/splitting-strategies.md).
2. **Print design:** load [Print design](../print-design/SKILL.md) before modeling.
   It owns pose, wall roots, supported and free-standing thickness, bed edges
   (0.4 to 0.6 mm chamfer), overhangs and horizontal-hole rules.
3. **Layer direction:** orient each joint so tension and shear run in XY.
   Rotate a tenon or dowel loaded across Z, or choose a keyed/dovetail variant.
4. **Hardware-free:** use friction, wedges, latches, draw-bore offsets or gravity
   locks. No screws, bearings or glue.
5. **Material:** PLA is a starting point for light display and jig loads.
   For sustained load, heat or outdoor use, follow
   [Material and load](references/material-and-load.md); a material change needs
   its own fit coupon.

## Workflow

1. Identify mating parts, insertion direction, load vectors (including racking),
   duration, demountability and the dimension that exceeds the usable envelope.
   Follow the companion `3d-model` inspect, preview, apply and export workflow.
2. Select topology and load path, then ratios and fit class from
   [Joint catalog](references/joint-catalog.md). Prefer FDM ratings 4 or 5.
   Size members for their actual load and estimate filament before preview.
3. Use splitting strategies to keep splices away from bending maxima.
   Apply joint-specific adaptations from the catalog and general print-design
   rules before issuing `jumpstart_preview_model`.
4. Choose `friction-fit` for demountable joints, `press-fit` only for permanent
   ones, and `sliding` for repeated separation. Catalog gaps are provisional;
   measured fits for the same interface, material and printer take precedence.
5. Attach `requirements.pairs` for mating native bodies. Use the chosen per-side
   gap as `minimumClearance` and zero `maximumOverlapVolume` for clearance fits.
   A touching shoulder measures zero: use a separate inspection pose offset by
   the gap to expose joint clearance, then verify the actual seated pose too.
   Wedges intentionally interfere; verify their insertion on a coupon.
6. Attach printability checks to bodies already in print pose. They test +Z;
   use the print-design limits. Inspect other poses with
   `jumpstart_inspect_geometry` and `printOrientations: {}`.
   Verify per-part world bounds against the current usable envelope.
7. Failed or unknown requirements block apply. Mesh validity does not establish
   physical fit or strength. Inspect slicer layers and print a joint coupon
   before committing to the full assembly.

## Worked example: demountable laptop stand

A compact starting design uses two frame legs and a flat dovetail tie.
Dimensions below are editable examples, not a load rating or proof of fit.

1. Establish laptop size, mass, contact points and desk temperature. Use a
   15 degree typing angle only when agreed. Route weight through the legs;
   the tie holds their spacing and does not carry the laptop.
2. Start each leg 180 mm deep, 10 mm thick and 15 mm high at the front.
   The rest edge rises to `15 + 180 × tan(15°) = 63.2 mm`.
   Add a front stop and open windows with 5 mm ribs and an 8 mm floor rail.
   Keep the sloped rail 5 mm thick measured normal to its slope.
3. Give each foot an inward 10 × 56 × 8 mm pad. Use a 4 mm thick tie with a
   170 × 10 mm neck and a dovetail head on each end, flaring from 10 to
   24 mm over 16 mm. Total tie length is 202 mm.
4. Cut each pocket upward from the foot underside and open toward the inside
   where the tie enters. Start flank/end clearance at 0.15 mm per side and height at 4.1 mm.
   The 0.1 mm ceiling gap was tight in a prior printed tie test; the 0.15 mm
   flanks remain provisional. Preserve at least 3.85 mm outer wall and
   3.9 mm ceiling, and verify those sections.
5. Press legs down onto the tie heads. Pulling legs apart locks the dovetails;
   lifting a leg can leave the tie behind. If lift retention is required,
   choose keyed tenons from the catalog instead and reassess the load path.
6. Print legs on their outer faces and the tie flat, subject to print-design
   rules. Check actual bed fit rather than assuming all parts share one plate.
7. Preview three bodies, sections through pockets and roots, and clearance
   pairs for the seated and inspection poses. Confirm the laptop clears the tie
   and front stops, then apply only after all requirements pass.
8. Export one foot section and tie end as a coupon in the final material and
   pose. Check assembly, removal, retention and load behavior before the full set.
   Use material-and-load guidance for walls, infill and sustained-load limits.

## Sources and limits

[Japanese sources](references/japanese-sources.md) records book pages and terms.
Western ratios come from *The Joint Book* and *Woodwork Joints*. Print-process
baselines come from *3D Printing Failures*, *Blender 3D Printing by Example*
and *Make: Ultimate Guide to 3D Printing*. Fit classes and structural starting
values are engineering conventions; calibrate when material or nozzle changes.

Flexing snap-fits belong to the `3d-model` snap-fit reference. Real wood grain,
moisture and species shrinkage are outside scope. Creep and fatigue are not
simulated; material guidance and geometric checks are not a strength analysis.
