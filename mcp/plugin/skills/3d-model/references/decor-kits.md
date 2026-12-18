# Decor kits for an existing object

Load this reference when printed parts dress an object that already exists:
corner armor, straps, trims, feet, gem settings or a latch surround on a
wooden box, a chest, a cabinet or a frame. It comes from a kids' treasure
chest built as about 60 glued and screwed PLA and PETG parts.

## Model the object first

1. Model the object as a reference body from the user's measurements: outer
   size, lid seam, hinge and latch positions, and how sharp its corners are.
   Give it the `reference` role so exports skip it.
2. Agree on the look from the user's picture before detail work. Keep one
   style across all parts: the same trim width and thickness (for example
   13 × 3 mm), flush with the feet, and decorations centred on the part
   they sit on.
3. Ask for the bed limit before sizing any long part (see the companion
   `print-design` skill).

## Build parts that print

- Make one master part per shape and place linked mirrors or rotated
  copies for the other corners, so a change to the master reaches all of
  them. Follow edit-3d-model for linked mirror edits.
- Give corner feet, corner caps and trims the same lip thickness on every
  face they cover. A part with a thicker lip on one face is keyed or marked,
  and you tell the user which face gets it; mirrored corners carry L and R
  labels (see the companion `print-design` skill).
- Design printable units: merge strips that meet into one L part, merge a
  side panel with its trim, and carry the feet into the rails. A part laid
  on its side keeps a bend within the layers.
- Split a run longer than the bed with a 45° scarf joint (a 10 × 10 mm
  tongue prints without supports) or a hidden butterfly key (1.4 mm thick,
  0.15 mm clearance per side). Stop a rail 0.2 mm short of a neighbouring
  part, with a straight cut.
- Leave 0.2 to 0.3 mm per side between neighbouring parts, 0.2 mm in a
  press fit and 0.3 to 0.8 mm in a socket around the wood.
- Replace a part by giving the old one the `reference` role, not by
  deleting it, until the user agrees.
- Write repetitive geometry (rivet rows, vines, mirrored ornaments) as a
  short script that emits the plan JSON, not by hand.

## Fasten and decorate

- Choose the screws with the user first, then size the holes for them: for
  a 2.5 × 16 mm wood screw a 2.9 mm hole, a counterbore or 90° seat for the
  head, and about 10 mm of thread in the wood. Put holes in flat areas at
  least 3 mm thick, away from ribs, and hide a screw under a gem where the
  user wants it unseen.
- Gems print in clear filament and glue into a setting with a 1.2 mm deep
  pocket and 0.2 mm clearance per side. Move a gem and its setting together.
- Rivets as hemispheres about 5 mm across and 2 mm tall read well at this
  scale.
- Keep latch and hinge surrounds parametric (width, height, clearance) and
  split them at the lid seam with a 1 mm gap.

## Check before plates

1. Run pair checks with zero overlap and the agreed clearance between every
   part and the reference object, and between neighbours. Mesh bodies need
   an offline check or a native stand-in.
2. Check each part in its print pose: bed fit, overhangs, bed-edge chamfer
   and teardrops on sideways holes.
3. Lay out plates only when the user says the design is finished. Never
   remove design detail to fit a plate or the editor's limits; split or
   lighten the editor copy instead.
4. Save a versioned document and export a project backup at each milestone.
