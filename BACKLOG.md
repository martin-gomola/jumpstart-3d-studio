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
2. **The Mac Mini tray floor extension cantilevers 23 mm** past the mounting tabs, with no ribs. Marked with a `ponytail:` comment in `mcp/shared/minirack.js`. Add a rib or a rear foot if it sags in print.
3. **The magnetic rear cover was dropped** in favour of four screws, so devices can still be added later. Revisit only if rear access becomes a nuisance.
