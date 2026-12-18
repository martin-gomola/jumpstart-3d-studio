# Splitting an oversized part

Read the current usable envelope in
[Print setup and hardware](../../3d-model/references/print-and-hardware.md).
When a part exceeds it, choose both the split location and the joint geometry.
An unsuitable split can weaken the whole assembly.

## Rule 1: never split through a bending maximum

Locate the bending maximum from the actual loads and restraints. Choose a
low-moment region for the splice, then check shear and local bearing there too:

- For a simply supported platform with a point load in the middle: close to
  the support, not the middle.
- For a cantilever: at the free end, not the root.
- For a stand: trace the load through its rails, legs and feet. Height alone
  does not locate a low-moment region.

If you cannot put the splice outside the bending maximum, change the
splitting topology instead.

## Rule 2: pick the splitting topology first, then the joint

| Splitting topology | When | Joint pattern |
| --- | --- | --- |
| **Longitudinal splice** (two halves of a long beam) | long thin member, bending along its length | Kanawa tsugi at a low-moment zone |
| **Transverse split with cross-connector** (two halves + a middle piece bridging them) | wide platform, point load in the middle, usable printer width exceeded | Each half mates to the connector with a sliding dovetail or keyed tenon |
| **Modular segments on a shared rail** | long member that could be reused with different lengths | Repeated keyed-tenon pockets along a central rail |
| **Hinged fold** | needs transport volume, not strength under load | Pin-and-knuckle (not covered by this skill, use external hinge) |

## Rule 3: match the splice to the dominant load

- **Compression along the splice axis:** butt joint with a cross-pin
  (Okkake daisen style) is enough; a scarf adds nothing.
- **Tension or bending across the splice:** Kanawa tsugi or draw-bored
  scarf; the keyed geometry turns the ongoing load into a self-tightening
  force.
- **Pure shear across the splice:** sliding dovetail with a locking key at
  the far end.
- **Combined bending + torsion** (common on wide flat parts): twin tenon or
  twin sliding dovetails; a single keyway allows the parts to rotate under
  torsion.

## Rule 4: budget the kerf

Every joint consumes material in the splice. Budget:

- Kanawa tsugi: **L = 3 to 3.5 × member width**. A 60 mm wide beam needs a
  180–210 mm long overlap zone — this is often *larger* than the piece you
  tried to splice. Verify before committing.
- Keyed tenon: `tenon_length ≥ 2 × T` plus 15 mm for the wedge pocket.
- Sliding dovetail: full length of the mating edge; no extra budget needed.

## Rule 5: prefer symmetric splits

Three equal parts beat two unequal parts for printing (same orientation,
same supports, same shrinkage behaviour). When a 3-part split is required
and no load argues against it, aim for **thirds**, not halves plus a
leftover.

## Example: oversized laptop platform

A 300 × 220 × 12 mm platform exceeds the default usable envelope. Compare
these layouts after establishing foot positions and payload contacts:

1. Two 150 × 220 mm halves with a 50 × 220 mm connector overlapping their
   undersides. The connector does not add to the platform width. Locate its
   dovetails or keyed tenons from the load path; being between feet does not
   by itself establish low bending moment.
2. A Kanawa splice only when its full overlap fits outside the bending maximum.
   Hiding the pin underneath does not resolve a weak split at midspan.
3. Three 100 × 220 mm strips with two seams. Add joint engagement to each
   part's footprint before checking bed fit. This has no automatic stiffness
   advantage; compare load paths and assembly access before selecting it.
