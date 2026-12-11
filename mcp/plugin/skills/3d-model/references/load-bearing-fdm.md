# Load-bearing FDM parts

1. Establish mounted and print poses. On the mounted model, name the load, the
   contact that receives it, and the screws or other restraints that transfer it.
   For each contact, record its purpose: carries weight, locates, fastens, or
   clears. Give each observation a source: drawing, measured CAD, physical
   print, or assumption. An unused fastener is a clearance or deleted feature.
2. Before adding material, trace the load through the part. Add a rib or brace
   where it can transfer a stated load to a supported region. Keep clearance at
   assembly interfaces and do not infer physical strength from a connected CAD
   solid. Plan local blends in the print pose before judging their appearance.
3. Use a single preview revision for mounted and print views and the named
   sections in jumpstart_inspect_geometry. Cut through at least one root and
   the critical fastener or contact when those features change. Check the
   affected geometry, hardware seat depths, and the claimed print pose.
4. Report independently what passed in CAD, what a slicer verified at a named
   profile, and what was observed on a physical print. For no-support slicing,
   verify exported settings and toolpaths, including the junction layers.
5. When handing off an editable revision, use jumpstart_export_project for
   an exact native backup, especially when browser-local storage fails. Keep
   the CAD revision and sliced 3MF together for the next physical test.
