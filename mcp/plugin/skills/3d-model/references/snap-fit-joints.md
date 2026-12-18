# Snap-fit joints

Use this reference for a flexing latch on a multi-part FDM print: a cantilever
hook, a slotted annular detent, a torsion clip, a split pin, or a bayonet catch.
Rigid glue-free joints (dovetails, mortise-and-tenon, wedges, scarfs) belong to
the `woodwork-joints-3d` companion, not here. Read
[Fit and print checks](fit-and-print-checks.md) and
[Print setup and hardware](print-and-hardware.md) with this file.

## Contents

- Choose the latch
- Size the beam
- Leave room for the flex
- Orient and print it
- Model and verify
- Sliding lids that catch a flange
- Modular clip crates

## Choose the latch

Decide what the latch resists. Locating faces carry shear: pins, rims, or
grooves. The latch only resists pull-off. Do not ask a hook to align the parts.

| Need | Use |
| --- | --- |
| Lid, cover, or removable panel | Cantilever hook, one or more, with locating pins or a rim |
| Round cap or knob | Slotted annular detent. A continuous ring is a hoop strain; slots turn it into bending, which this workflow can check |
| Cover that must open from the outside | Torsion clip: a bar twists and a short catch drops into the seat |
| Peg into a hole, or a panel on posts | Split pin: two or more leaves around a core |
| Part that turns a short angle to lock | Bayonet: a printable ramp plus a small detent. The ramp guides; the detent holds |

Ask for the missing engagement direction, whether the user must open it
repeatedly, and which material. A one-time permanent catch and a serviceable
cover are different return faces.

## Size the beam

The Covestro snap-fit guide treats the permissible deflection as equal to the
undercut the beam must pass. Taper the beam thickness toward the hook; the
guide's preferred linear taper to half the root thickness raises the allowable
deflection by more than 60 percent versus a constant section. If both parts
flex, split that deflection between them. After assembly the beam must be able
to return to a stress-free seat. For a joint that will be opened repeatedly,
use about 60 percent of the single-assembly allowable strain.

Do not copy a molding-resin strain from that guide into PLA, PETG, ASA, or TPU.
Those tables are for Covestro molding resins. When the filament's allowable
snap strain is unknown, do not present a calculated deflection as the printed
one. Lengthen the beam or reduce the hook until a coupon flexes easily, and
keep the strain conclusion unverified.

On the default X2D 0.4 mm profile, start a free-standing beam at a 2.4 mm root
and a 1.2 mm tip. The root stays above the print reference's 2.0 mm cantilever
minimum, and the tip is the guide's half-thickness taper while remaining above
the 1.0 mm supported-wall minimum. The root radius should not be under 0.4 mm,
and about half the root thickness is the useful upper target when it does not
consume the flexible length. The guide shows that a very large root radius
stops reducing stress and only shortens the beam.

Name `snap_root`, `snap_tip`, `snap_length`, `snap_undercut`, `snap_clearance`,
`snap_lead_angle`, and `snap_return_angle`. Start `snap_clearance` at the fit
reference's 0.2 mm per side. Start `snap_undercut` at 0.8 mm so the hook is a
printable positive feature, not a paper-thin lip. Start both angles near 45
degrees, which is the guide's worked lead and return. Round the hook edge. Use
a shallower return only when the user wants an easier opening, and a steeper
return only when they want it to stay closed. A steep return needs a finger
recess or a tool slot. Do not pry the beam apart across layers to open it.

The deflection the beam must survive is the undercut plus the per-side
clearance, not the undercut alone. If the beam cannot pass that distance
without a coupon that creases or whitens, change the length or the hook.
Do not keep both and call the joint acceptable.

## Leave room for the flex

Beside or behind the beam, leave an empty pocket at least as deep as the
deflection above, and at least as wide as the beam's moving face. A fillet, a
rib, or the mating wall must not fill that pocket. The seated hook needs a
ledge deeper than the undercut so the beam can relax. A hook that remains bent
after the click will creep, especially in PLA.

Keep the locating fit separate from the latch. Pins and rims use the ordinary
sliding clearance. The hook's temporary interference during insertion is not a
collision to Boolean away.

## Orient and print it

Print the beam so its length and its bending thickness both lie in XY. The
outer-fiber tension then runs along extruded lines. A beam printed flat on the
bed that must flex in Z is loaded across the layer bonds; rotate it or choose
another latch. The same rule applies to a torsion bar: its axis lies in XY.

Chamfer bed-facing edges. Keep unsupported faces within the print reference's
45 degree limit, including the hook's lead-in in the chosen pose. A flat ledge
under the hook becomes a shelf; slope it or put that face on the bed. Slots in
a split pin or annular detent must stay open after slicing. Start a slot at
1.0 mm and check it in the slicer, because a narrower gap can fuse shut.

PLA is the brittle default and creeps if left bent. PETG is the better default
for a cover that will be opened repeatedly. ASA adds heat resistance and still
needs its own coupon. TPU can be the flexing member only, as a separate body;
do not use it for the locating pins. Name the material in the report.

## Model and verify

There is no snap-fit operation. Build the beam with sketches, extrudes, and a
root fillet, and expose the named parameters above. Preview the two parts in
the seated pose.

Attach `requirements.pairs` for that pose: `maximumOverlapVolume` 0, and
`minimumClearance` only on faces that must not touch. A locating shoulder may
sit at zero distance. A seated pair check cannot prove that the hook can pass
the lip during insertion. Measure the undercut, the relaxed seat, the root
thickness, and the empty pocket with sections through the beam. Run
`jumpstart_inspect_geometry` with `printOrientations: {}` and reject a pose
that bends the beam across layers. Attach the printability check, then still
section the free-standing root against the 2.0 mm rule, because one `minWall`
does not grade cantilevers separately.

Before printing the whole product, preview and export one coupon of a single
latch in the same orientation, profile, and material. The coupon checks
insertion, retention, and removal. A valid mesh, a passed pair check, or a
nominal strain does not prove cycle life, opening force, or that the beam
returns. Report those as unverified until the coupon is printed.

For a crate assembled from corners, rails, panels and clips, use the
modular crate workflow below with these latch sizing rules.

## Sliding lids that catch a flange

### Read the reference and locate the contact

- Inspect the underside, entry and closed position in reference CAD or photos supplied with a 3MF. A reference shows how the mechanism works. Size the new interface from the actual container.
- Establish flange thickness, outside width, usable underside projection and any wall taper at the hook depth. A calibrated top photo can estimate the outline and corner radius. Use the side view to identify a visible overhanging flange and keep dimensions uncertain if it is out of the scale plane. See the workflow table for photo measurements.
- Keep the rail spacing, vertical slot, and hook reach as separate parameters. Use the user's clearance on the specified axis and account for folded foil in the mating envelope. A nominal flange thickness alone gives neither the rail spacing nor the amount of underlap.

### Model the path and the catch

- Start with a U layout for a one-way lid: open entry, two side rails and a rear travel stop. Follow the user's motions from entry through full closure and back out. Check for a front crossbar or abrupt edge that could bunch the foil, and leave a way to grasp the lid.
- In a section through the flange, identify which surfaces guide it, which prevent lift, and which stop travel. Use a return under the visible flange for retention. A bump on a vertical stop can make side contact but cannot catch the underside. If foil should be held only at closure, keep the foil contact near the rear and leave it room along the entry path. Verify the actual contact with the folded foil before calling it a clamp or seal.
- When slimming the rails, shorten their return and reduce excess height first. Keep a broad root joined to the lid, and keep its outside face flush with the lid edge when the envelope and mating geometry allow. Preserve rail spacing and slot height when changing only the outer root or return.
- In the intended print pose, start with the broad lid face on the bed and use a sloped return suited to the printer's overhang limit. A flat lip can become an unsupported shelf in this pose. Shorten the return or adjust its slope while keeping useful underlap and a printable tip.

### Verify before applying

- Preview the full underside and a transverse section through the working rail. Inspect a longitudinal section through the rear catch and a line sample at the entry. Use `jumpstart_inspect_geometry` with the preview ID and axis samples to measure the open entry, rail spacing, root thickness, slot height, and return reach. Sample away from tangent and boundary faces. Inspect the actual flange in the same section or pose when reliable mating geometry is available.
- Attach checks for the outer envelope, one connected body, and the specified overhang limit in the print pose. Inspect the root and tip after a thickness change. Report geometric checks and physical checks separately. A short coupon with the same rail profile and print orientation can check insertion and clearance; the full lid with the original foil checks closure, removal, and retention.

## Modular clip crates

Use this for a stackable crate or box built from separate printed parts that
clip together: corner posts, edge rails, panels, and small latches. Use the latch sizing rules above before sizing a clip.

A photo of a commercial system, including a Blokz-style crate, shows the part
roles only. It is not a measured drawing and it is not permission to reproduce
that product. Design an original crate. Do not copy its labels, mesh artwork,
or section, and do not claim the result fits the commercial parts.

### Name the parts

Agree the outside width, depth, and one module height before modeling. A photo
does not supply those sizes. Call one module `H` and a double module `2H`, and
keep both on the same corner and rail sections so they stack only if the user
asks for a stack.

Keep the parts separate bodies:

| Part | Role |
| --- | --- |
| Corner post | Locates the vertical edges. One height is `H` or `2H`. |
| Edge rail | Spans between two corners and carries the panel. |
| Panel | Mesh or solid fill for a side or the floor. It does not carry the crate's shear. |
| Clip | Small latch that holds a panel or rail after the shoulders are seated. |
| Lid | Optional cover. It uses the same clip or a rim, not a new joint type. |

Four corners, rails between them, then panels, then clips. The corner and the
rail shoulders carry the load. The clip only resists pull-off. A loose spring,
pin, or nut is hardware from the print reference or `step-parts`, not one of
these printed parts.

### Choose the clip

Use a rounded bead on the panel or rail and a jaw on the clip. The jaw needs a
lead-in, a small return, and an empty pocket so it can flex and then sit
without preload. Locating shoulders seat before the bead reaches the return.
Do not ask the bead to align the crate.

Follow the rules above for root and tip thickness, the half-thickness
taper, the root radius, the 0.2 mm per-side starting clearance, and the 0.8 mm
starting undercut. As starting values for the coupon (not measured commercial
sizes), use a 1.2 mm bead radius (2.4 mm bead width, above the 2.0 mm
free-standing minimum), a 2.4 mm jaw root tapering to a 1.2 mm tip, and a
deflection pocket at least `crate_undercut + crate_clearance` deep. Name
`crate_bead`, `crate_undercut`, `crate_clearance`, and `crate_jaw_length`. A
serviceable crate is opened repeatedly, so use the repeated-opening strain
reduction and prefer PETG for the clips. PLA corners and rails are acceptable
when the clips are the only flexing parts.

### Size and print

Keep every corner, rail, panel, and clip inside the print reference's usable
envelope. Split a long side into more than one rail instead of exceeding the
bed. Mesh openings stay large enough that the printed strands are at least the
2.0 mm free-standing minimum. A decorative hole pattern that leaves knife edges
is not a panel.

Print each clip so its jaw length and bending thickness lie in XY. Print rails
and corners with their long axis in XY when that pose does not put the bead's
lead-in past 45 degrees. Panels lie flat. Chamfer bed-facing edges.

State every size as `given`, `measured`, or `assumed`. Outer size and `H` are
assumed until the user supplies them. The commercial photo does not calibrate
them.

### Verify

Preview one corner, one rail, one panel edge, and one clip in the seated pose
before building the whole crate. Attach `requirements.pairs` with
`maximumOverlapVolume` 0. A seated pair check cannot prove that the jaw can
pass the bead. Section the bead, the return, the empty pocket, and the root.

Export one clip coupon on a short rail in the crate's print pose and material
before the full set. Report stack fit, clip life, and compatibility with any
commercial crate as unverified.
