# Material budget, load path and structural limits

Size each member for its actual load and estimate filament before preview.
Fit and printability checks do not prove strength, creep resistance or fatigue.
These are provisional FDM engineering conventions, not certified material data.

## Load path first

For every member name tension, compression, bending or racking, the restraints,
load magnitude, temperature and duration.

- A tie that only holds leg spacing is in tension; a flat strip may suffice.
  Do not size it like a bending rail, but verify its section and end retention.
- Racking may be resisted by a wide foot, the payload across two legs or a
  second tie. Count a path only when its contact and restraint are established.
- Add a strut under a long loaded rail before thickening the whole rail.
  A prior estimate for a 6 × 10 mm PLA rail spanning 160 mm under 10 N at
  midspan was about 1.4 mm deflection; it is not a tested load rating.
- Favor compression and triangulation for sustained loads. A diagonal brace
  routes bending into axial load. Keep the primary bending plane in XY.

## Material and creep

PLA deforms under constant stress, faster as temperature rises. Shelf thickness
or payload mass alone cannot predict sag: span, restraint, stress, material and
temperature matter. Do not assign a safe duration from a generic example.

| Use | Starting material | Verification |
| --- | --- | --- |
| Light display or briefly used jig | PLA | Coupon and actual load test |
| Sustained load | PETG or a specified tougher PLA grade | Material data, bracing and creep test at service temperature |
| Sunlit or warm location | PETG or ASA as appropriate | Service temperature and creep data |
| Outdoors | Weather-suitable ASA or PETG | UV, heat and exposure data; avoid default PLA |
| Repeatedly driven keys or cyclic joints | PETG as a starting point | Fit and cycle coupon |
| Food or warm liquid contact | Specifically qualified material and process | This skill cannot certify hygiene or suitability |

A tougher PLA label does not establish improved creep or heat resistance.
Rerun the fit coupon on a material change using the classes in
[Joint catalog](joint-catalog.md). PETG may need another 0.05 to 0.10 mm gap
for a rough or stringing interface; treat that as a coupon range, not a rule.

## Structural sections and slicer settings

Use [Print design](../../print-design/SKILL.md) for general wall, root,
bed-edge, horizontal-hole and pose rules. For load-bearing joinery start with:

- Tenon cross-section at least 5 × 5 mm.
- Wedge tip at least 2 mm and butt at least 5 mm.
- Dovetail tail narrow end at least 5 mm.
- At least four perimeters on loaded surfaces, 25 to 40 percent gyroid or
  cubic infill and at least five top and bottom layers. Target at least 1 mm
  top skin when point loads or surface finish need it.
- Use actual outer/inner extrusion widths and the wall generator to check
  paths. A nozzle-diameter multiple does not guarantee gap-free toolpaths.
  Preserve functional dimensions and verify sliced paths.

These section sizes are starting minimums, not load ratings. Size upward from
the load and material evidence. Two walls and 15 percent infill are decorative
starting settings; extra infill above 50 percent often offers little benefit
compared with a better load path or additional walls.

Lay an A-frame leg's silhouette flat. Print a platform on its broad face so
bending tension runs in the layer plane; still brace sustained spans. Print
wedges on their side with driving direction in XY, never standing on the tip.

## Estimate filament as the slicer prints it

For each part in its print pose, use the actual profile where available:

```text
skin   = (top skin + bottom skin) × footprint area
walls  = perimeter length × wall count × line width × height
infill = remaining volume × infill fraction
grams  ≈ (skin + walls + infill) / 1000 × material density in g/cm³
```

A rough PLA example uses 1.24 g/cm³, 0.42 mm lines and four walls. Count skins
and walls once, subtract them before estimating infill, and count narrow ribs
as solid when walls fill them. Large plates cost skin; tall ribs cost walls.
Compare revisions with the same settings, label estimates and confirm in the slicer.

## Learning from a reference model

1. Import an STL as a reference body with explicit units using the companion
   3d-model imported-parts workflow. Keep the source shape separate.
2. Section each joint to measure heads, pockets, walls, ribs and clearances.
3. Identify shape retention versus friction or glue. A rectangular head open
   toward the pull direction does not lock just because a photo looks rigid.
4. Ask how the printed reference fits. A known result such as a 0.1 mm tight
   gap is evidence for that interface; retain it with the design handoff and
   compare the catalog's prior printed observations.
5. Keep useful low frames, thin ties and drop-in assembly, while replacing
   glue-dependent retention when the request requires hardware-free assembly.
