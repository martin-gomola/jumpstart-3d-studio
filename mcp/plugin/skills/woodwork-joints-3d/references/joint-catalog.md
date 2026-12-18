# Joint catalog

FDM rating 1 to 5 rates printability with a 0.4 mm nozzle,
0.20 mm layers and PLA: can the joint print flat without supports and does its
critical load path lie in the XY plane? `T` is the material thickness.
Use the printer envelope in [Print setup and hardware](../../3d-model/references/print-and-hardware.md).

## Contents

- Western joints
- Japanese joints and terminology
- Selection by topology and load
- Joint fit classes and printed observations
- Joint-specific print adaptations

## Western joints

| Joint | Geometry | FDM | Loads / weakness |
| --- | --- | --- | --- |
| Through dovetail | slope α = arctan(1/7) ≈ 8.13° (structural) or arctan(1/8) ≈ 7.13° (drawers); pin width at narrow end p ≥ T/4; depth L = T | 5 | self-locking in tension perpendicular to slide; weak along slide axis |
| Sliding dovetail | same slope; groove length L ≥ 1.5·T; print groove opening upward | 5 | shear across groove; needs end key to prevent slide-out |
| Through mortise and tenon | tenon_thk = T/3; tenon_width ≥ 2·tenon_thk; L = full pass + 5 to 10 mm key stub | 4 | fails in pure tension without a key |
| Tusk / keyed tenon | through tenon + cross mortise behind shoulder; **offset 1.5 mm toward shoulder**; wedge taper 1:8 to 1:10 (6 to 7°) | 5 | self-locking in tension and compression; demountable; ideal FDM joint |
| Draw-bored M&T | tenon T/3; hole offset in tenon **1.0 mm** (reduced from 1.5 mm for PLA brittleness); tapered pin 1:12 | 4 | tension self-locking; pin in Z axis may delaminate under cyclic bending |
| Through-wedged tenon | kerf stop hole L/4 from shoulder; mortise flares 3 to 5° outward; fox-wedge kerfs 4.8 mm from edge | 4 | tension; add R 0.5 fillet at kerf root to prevent PLA tearing |
| Haunched tenon | tenon T/3, haunch h = T/4 into edge groove | 4 | resists frame racking; needs chamfer on haunch floor |
| Twin / double tenon | 2× tenon t = T/5, gap g = T/5 | 4 | torsion; more critical edges to adapt |
| Half-lap | both parts cut to T/2; keyed variant with 75° dovetail key | 4 keyed / 2 bare | shear; weak in torsion without key |
| Half-blind dovetail | slope 1:8; socket depth 2·T/3; outer wall T/3 | 3 | socket ceiling overhang needs FDM adaptation |
| Blind mortise and tenon | mortise 1.5 mm deeper than tenon; tenon T/3 | 3 | mortise ceiling is unsupported; print upside down or convert to through |
| Mitered spline | 45° miter + spline slot w = T/4, d = T/3 | 4 | spline printed separately, flat orientation |
| Miter | 45° only | 2 | end-grain analog = layer end; always add a spline |
| Dowel joint | d_dowel = T/3, L = 2.5·d | 2 | tiny contact area; delaminates in Z axis |

## Japanese joints (names and translations from *The Complete Japanese Joinery*)

| Japanese name | English translation (book) | FDM | Notes |
| --- | --- | --- | --- |
| **Kanawa tsugi** 金輪継 | Half blind tenoned, dadoed and rabbetted scarf joint | 5 | T-shaped half-blind tenon at both ends; book-scale pin opening is 15 mm square; L = 3 to 3.5 × width. Use for an I-splice after checking load and split location; size the printed pin separately. |
| Shiribasami / Shippasami tsugi | Blinded and stubbed, dadoed and rabbetted scarf joint | 4 | Pin not visible on surface; L = 3 to 3.5 × W |
| Okkake daisen tsugi 追掛け大栓継 | Dadoed and rabbetted scarf joint | 4 | Parts slide into each other; secured by a cross-pin |
| **Shachi tsugi** 車知継 | Key haunch mortise and tenon | 5 | Key slot angled toward centre, or use a tapered key. Used where parts cannot be slid together. Four slot-cutting methods documented. |
| Hako shachi tsugi 箱車知継 | L-shaped, dadoed and rabbetted and keyed lapped joint | 4 | Right-angle Shachi for cabinet corners |
| Koshikake ari tsugi 腰掛蟻継 | Lapped dovetail joint | 5 | Standard mudsill / beam splice; `lap_width = lap_depth = T/8` |
| Koshi-ire mechigai-zuki ari tsugi | Half-lapped, half blind tenoned dovetail joint | 4 | Dovetail + hidden tenon for concealed corners |
| Kama tsugi 鎌継 | Gooseneck joint | 4 | For situations where parts cannot be slid |
| Mechigai hozotsuki kama tsugi | Half blind mortised and tenoned gooseneck joint | 3 | Gooseneck plus hidden tenon; thin gooseneck tip is fragile in PLA |
| Mechigai tsugi 目違継 | Mortise and tenon (generic) | 4 | `mechigai ire` = mortise part; `mechi hozo` = tenon part |
| Hako mechigai tsugi 箱目違継 | Blind U-shaped stubbed mortise and tenon | 3 | Blind U-shape; needs ceiling adaptation |
| Kaneori mechigai tsugi 曲折目違継 | L-shaped half blind mortise and tenon | 3 | Right-angle half-blind variant |
| Jyuji mechigai tsugi 十字目違継 | Cross-shaped mortise and tenon | 4 | Cross-through of two members |
| Hakodai-mochi tsugi 箱台持継 | Shipped and pinned and halved half lap joint | 3 | Related to hako-mechigai family |
| Kabuto ari 兜蟻 | End lap joint with dovetail | 4 | Right-angle for do-sashi beams and mudsills |
| Watari ago 渡顎 | Dadoed cross lap joint | 4 | Right-angle / cross intersection |
| Hozo sashi ホゾ差 | Mortise and tenon (generic category) | 4 | Variants include `aire tan hozo sashi` (dadoed short tenon) and `nosekake` |

Fasteners used by Japanese joints:

- **Komisen** 込栓: pin
- **Shachisen** 車知栓: tapered key / wedge-pin
- **Hanasen** 鼻栓: nose pin
- **Kusabi** 楔: wedge (used in pairs as folding wedges)

Book terminology distinction: **tsugite** 継手 = end joints (I-axis splices,
extending a member) and **shiguchi** 仕口 = right-angle joints (L-axis corners
and crossings).

Not in this book, flagged for future sourcing: *Sashimono* 指物 (fine
cabinetmaking joinery) and *Shachihoko* (decorative roof element) are not
covered; the book is strictly a carpentry reference for mudsills, girders,
columns and roof framing.

## Selection by topology and load

### By geometry topology

| Topology | Primary load | First choice | Second choice |
| --- | --- | --- | --- |
| **I-splice** (extend a straight member in its own axis) | tension, bending | Kanawa tsugi (keyed scarf) | Okkake daisen tsugi (sliding scarf + pin) |
| **I-splice** of a compression-only member (column) | compression | Koshikake ari tsugi (lapped dovetail) | plain shiplap with a cross-pin |
| **L-corner** of a rigid frame | racking, bending | Haunched tenon with wedge or draw-bore | Shachi tsugi (keyed haunched M&T) |
| **L-corner** of a box or tray | shear across the corner, pulling apart | Through dovetail | Half-blind dovetail (visible outside) |
| **T-joint** (crossbar meeting a leg) | shear, racking | Keyed tenon through the leg | Sliding dovetail with end key |
| **Cross** (two members intersecting at 90°) | compression, racking | Watari ago (dadoed cross lap) | Jyuji mechigai tsugi |
| **Flat panel edge-to-edge** join | shear, bending | Sliding dovetail with key | Mitered spline |
| **Removable cap or lid** | gravity + mild tension | Half-lap with sliding dovetail retainer | Keyed tenon with hand-removable pin |

### By primary load vector

| Load the joint must resist | Pick | Avoid |
| --- | --- | --- |
| **Pure tension along the member axis** | Kanawa tsugi, through-wedged tenon, draw-bored M&T | Plain M&T, dowel in Z |
| **Tension tie between two standing parts** (legs pulled apart) | Flat strip with dovetail heads dropped into pockets open from below; the pull wedges the heads tighter | Rectangular head in a pocket open toward the inside (holds only by friction or glue) |
| **Racking of a rigid frame** | Haunched tenon, Shachi tsugi, Kabuto ari at the corner | Plain miter, biscuit |
| **Shear across the joint** | Through dovetail, sliding dovetail, keyed tenon | Dowel, miter |
| **Sustained vertical compression** (e.g. laptop on top) | Koshikake ari tsugi, half-lap keyed, direct butt with cross-pin | Dovetail oriented inverted, blind mortise with thin ceiling |
| **Torsion of a long member** | Twin / double tenon, haunched tenon with draw-bore | Single thin tenon, dowel joint |
| **Demountable yet rigid** | Keyed/tusk tenon, Shachi tsugi, Kanawa with removable wedges | Press-fit anything |
| **One-time assembly, must not come apart** | Fox-wedged tenon, draw-bored M&T, press-fit dovetail | Keyed joints (owner will remove them) |

### Decision shortcut

Ask three questions in order:

1. **Is this a splice, a corner, or a crossing?** Use the topology table.
2. **What is the dominant load vector?** → confirms or overrides the pick.
3. **Must it be demountable?** If yes, require a keyed or draw-bored
   variant; reject press-fit even if the FDM rating is higher.

### Anti-patterns

- **Dowel into end-grain (Z axis in FDM):** replace with a dovetail or keyed
  tenon.
- **Miter without a spline or key:** always a failure under any real load.
- **Blind mortise where a through variant fits:** through is always better
  on FDM (no ceiling to adapt, visual confirmation of seating).
- **Decorative joint on a load-bearing surface:** structural joint first,
  cosmetic cover second.
- **Oversized member for a load carried elsewhere:** a tall crossbar sized
  for racking that a wide foot and the payload already resist. See
  [`material-and-load.md`](material-and-load.md).

## Joint fit classes and printed observations

Use [Print design](../../print-design/SKILL.md) for measured fits and general
FDM rules. These joinery classes are provisional for a 0.4 mm nozzle,
0.20 mm layers and PLA. A measured fit on the same interface takes precedence;
they do not override the companion's measured dovetail fits. State total and
per-side gaps separately, and do not halve all geometry for a smaller nozzle.

| Fit | Use | Total gap (mm) | Per side (mm) |
| --- | --- | --- | --- |
| Press-fit, permanent | Fox-wedged tenon, draw-bore pin | 0.10 to 0.15 | 0.05 to 0.075 |
| Friction-fit, demountable | Through/keyed tenon, Kanawa | 0.20 to 0.30 | 0.10 to 0.15 |
| Sliding | Removable runner (dovetails start from print-design measured fits) | 0.30 to 0.40 | 0.15 to 0.20 |
| Pivot/cam | Cam clamp or holdfast pivot | 0.40 to 0.50 | 0.20 to 0.25 |

An opposed folding wedge starts 0.15 mm slimmer than its mortise at the thin
end and nominal at the thick end; interference is intentional. Test it rather
than using a zero-overlap clearance requirement to judge the lock.

Prior user-reported PLA tie tests on the default printer:

| Interface | Modeled gap | Observed result |
| --- | --- | --- |
| 2.4 mm flat tie head in a 2.5 mm pocket, one closed face | 0.10 mm to ceiling | Tight, seated by hand |
| 22.4 mm head width in a 23.0 mm pocket | 0.30 mm per side | Loose, did not retain itself |

Keep these results with the interface they describe. Record new printed results
in the design handoff. Print Z gaps round to whole layers: use at least one layer
or place a fine clearance in XY. Confirm one joint coupon when changing material
or nozzle; do not treat a table value as calibration.

## Joint-specific print adaptations

- Prefer through mortises to blind ceilings. If a blind socket is necessary,
  slope its ceiling within the print-design limit; roof a square cross-pin
  mortise rather than leaving an unsupported shelf.
- Place tenon axes in XY. On a flat member use a bare-faced tenon flush with
  the bed face; centering it in the thickness leaves an unsupported underside.
- Use R 0.5 to 1.0 mm internal mortise corners and R 0.8 mm dovetail roots.
  Apply the companion's loaded-root fillet rule at shoulders; a root fillet
  does not replace the required bed-edge chamfer. Check that the mate clears it.
- Start tenon and wedge lead-ins at 1 mm × 20 degrees. Keep at least 2 mm
  around a through mortise and inspect the sliced wall paths.
- Joint printability floors: tenon thickness 2 mm, wedge tip 1.2 mm and
  dovetail narrow end 3 mm. Loaded joints use the larger minimums in
  [Material and load](material-and-load.md); free-standing features also obey
  print-design, so the 1.2 mm wedge tip is not a free-standing wall allowance.
- Wedges lie flat with driving direction in XY. Start a single wedge at 1:10
  taper and each opposed folding wedge at 1:12. Test driving without splitting.
- Start PLA draw-bore offset at 1.0 mm rather than a wood-scale offset of
  1.5 to 2 mm. Test on a coupon; PLA can tear instead of yielding.
- For a cam lock require rise angle beta <= arctan(mu). A provisional PLA-on-PLA
  mu of 0.3 gives 16.7 degrees; start beta at 10 degrees. An Archimedean spiral
  can use r(theta) = r0 + k*theta with k = r0*tan(beta) for theta in radians.
  Friction varies with surface and wear, so geometric self-locking remains
  unverified until tested.
