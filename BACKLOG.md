# JumpStart 3D backlog

## Reduce the editor startup bundle

**Status: Deferred.**

1. Disable Floor Planner, Neon Sign Builder and Layerscape in the editor build and remove their menu, search and tutorial entries. Preserve saved project data.
2. Load Mesh to STEP Helper and FlexiGen when opened. Preserve their existing workflows and the standard STEP import and export paths.
3. Revisit Architect after deciding how to open and preserve older Architect projects. Review CosForge and Helmet Maker, Voxel Studio, Flower Studio, Stained Glass, Color Lithophane and Jump Brick Builder as a group. Revisit CAM Studio if the CNC workflow is unused.

The November 2026 audit measured `app.js` at 10.53 MB (3.57 MB gzip). An experimental build omitting the three modules in step 1 saved 2.35 MB (658 kB gzip). Omitting the five modules in steps 1 and 2 together saved 4.34 MB (1.19 MB gzip), an estimate of what could be removed from the initial load. Startup time and memory were not measured.

Keep the CAD kernel, editable features including `revolve`, MCP Lathe, document save and reopen, preview, geometry inspection, apply, undo, imports and exports, and MCP tutorial checks. When implementing, verify that existing projects open and run an MCP model through preview, inspection, apply, save and export. Recheck transferred bytes and cold startup time.

## Mini rack planner: known ceilings

**Status: Deferred.** Left open when the planner landed on `minirack-planner` (`0144a18`).

1. **Heat-set insert seats are not modelled.** The BOM asks for 48 inserts, but the stock Microlab column hole is 3.2 mm and a 4 mm insert will not seat in it. The panel shows a warning to check and ream where needed. No seat is cut in the model, because the column is stock geometry we import rather than regenerate.
2. **The Mac Mini tray floor extension cantilevers 23 mm** past the mounting tabs, with no ribs. See [Rear support for heavy trays](#rear-support-for-heavy-trays).
3. **The magnetic rear cover was dropped** in favour of four screws, so devices can still be added later. Revisit only if rear access becomes a nuisance.

## MiniRack ideas from the KWS 3U rack

Start with the nut carrier. Use the existing MiniRack geometry and hardware as the reference. The [KWS 3U rack with nuts](https://kwslabs.com/racks/#u=3&f=nuts) shows the assembly details in Build steps 2, 5 and 3.

### Nut carrier for Corner column 4U

The roof of the captive nut pocket deformed on the 30 mm `Structure-Col-4U` test print, leaving the nut loose. KWS installs nuts from inside the rack before assembly.

**Status: MCP prototypes exported. Physical fit and retention still need a print check.**

1. Use the 15 mm coupon to test the click and release without a screw. It has one shared socket with 0.2 mm total fit clearance. The M3 carrier is 5.7 mm across flats with a Ø3.2 mm bore. The M4 comparison carrier is 7.2 mm across flats with a Ø4.2 mm bore.
2. The full 4U M3 prototype keeps the strip groove and the 5.25 mm lower fit on both legs. It takes sixteen narrow carriers for the panel rows and four flush carriers for the cap screws. The column prints on its two bed edges and the carriers print pocket up.
3. Use the existing printed cap to check the seat fit, screw alignment and access to the flush carriers. Verify that two panel carriers fit side by side, stay seated without screws, and resist turning when tightened. Check the strip and tray fit before changing the default rack.

### Rear support for heavy trays

KWS rests a heavy shelf on the frame and uses stops to prevent forward movement. The MiniRack planner already warns when a tray extends past the stock floor and is supported at the front only.

1. Start with the Mac mini tray. Identify a rear bearing surface on the assembled rack and prototype a short removable foot or ledge that transfers the load to the frame. Check compatibility with the Zotac tray once the Mac mini fit is known.
2. Verify that the loaded tray sits level, stays seated when cables are plugged in or removed, and leaves room for cables and the level below. Keep the support optional for heavy trays.

### Replaceable column magnet carrier

Revisit if gluing column magnets or correcting polarity becomes a recurring assembly problem. KWS uses a removable insert to hold the magnets in the leg.

1. Prototype one removable carrier on a short column section. Measure the existing MiniRack magnets and preserve the mating panel's magnet position, face gap and screw mounting option.
2. Fit the panel, remove and reverse the magnet, then reassemble. Check that the carrier stays seated during repeated panel removal and clears the nut pockets and strip groove.

Implementation links: [MiniRack plan builder](mcp/shared/minirack.js), [MiniRack tests](mcp/tests/minirack.test.mjs) and [print design rules](mcp/plugin/skills/print-design/SKILL.md).
