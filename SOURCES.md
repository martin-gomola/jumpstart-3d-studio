# Source references

Where outside code and ideas came from, and what may be copied. None of these
repositories is merged; changes are adapted file by file.

## Editor core

- Author: [classyapps2026/jumpstart3d](https://github.com/classyapps2026/jumpstart3d), MIT.
  Keep the author's notice in `LICENSE` and `NOTICE.md`.
- Releases now arrive as zip archives. `upstream/editor/` is the untouched
  archive `src/` and `tools/` are based on (currently 2.9.9.9.14); file manifests are
  in `test/fixtures/upstream-v*.json`. Update with the
  `.agents/skills/update-editor-source` skill.
- Adopt only CAD core changes and selected features that improve modeling
  through MCP. Skip future Architect, Floor Planner, and Chisel changes,
  including their code in shared files.
- Local changes to keep through merges: the author update checker and the
  prebuilt `camworker.bundle.txt` stay out; `parseSVG` (`importers.js`)
  sanitizes imported SVGs; `esc` (`tutorial_anims.js`) escapes quotes; the
  OCCT loader's virtual `HOME` is `/`.

## Editor 2.8.1.3 archive update

- Archive: `sources/JumpStart-3D-v2.8.1.3-full-source` (author full-source archive).
- Manifest: [`test/fixtures/upstream-v2813.json`](test/fixtures/upstream-v2813.json), SHA-256 `612edfbd74419b213767270a4b02f97b099748367ee156dc6a4fcc8105f12861`.
- Adopted the 2.8.1.3 editor changes, including print-plate arrangement and G-code timing, Floor Planner tutorials and saving, the expanded font set, Quick Hinge, and Architect changes. The Floor Planner build inputs and bundled three.js r128 source are included with their notices.
- Kept the local React Beginner ribbon, Studio About/version label, MCP worker operations, and local geometry and persistence integrations. Floor Planner mutations are blocked from MCP while its embedded view or separate tab is open.
- The archive's `app/src/fasteners.js` collided with the existing local parts tool; the archive implementation is adapted as `src/fastener-parts.js`. The author's update checker and prebuilt CAM worker remain excluded; the worker is built from `src/camworker.js`.

## Editor 2.9.9.9.14 archive update

- Archive: `dist/JumpStart-3D-v2.9.9.9.14-full-source.zip` (author full-source archive).
- Manifest: [`test/fixtures/upstream-v299914.json`](test/fixtures/upstream-v299914.json), SHA-256 `4c154e99754ae84927461ec77adc7f0fe61096edc7450df6fa1dcb4ee367587d`.
- Adopted the CAD core changes in `src/kernel.js` and `src/regions.js`, including curved and spherical lattice geometry, lattice shells, more robust fillets and sweeps, mesh handling, and faster sketch curve-pair checks. Updated the editor-core version.
- At the user's request, also adopted the archive's layout and Tablet & Pencil controls, tool search, download-save options, constraints palette, timeline playback, freehand sketch/router, Views to 3D, point-based fillets, and curved-face lattice controls. Architect now includes furniture and landscape animals; its panels retain scroll/focus, the Architect tutorials are updated, and Floor Planner can download a plan on Save. The shared Advanced source also brings its connected tool panels and required modules.
- Preserved the local React Beginner ribbon, MCP adapters and worker operations, custom fastener implementation, and the removal of the author update checker. Chisel tutorials remain excluded. No `third_party/` files or notices changed; the Floor Planner continues using the already-pinned three.js r128.

## Editor 3.0.8.62 archive update

- Archive: `sources/JumpStart-3D-v3.0.8.62-full-source.zip` (user-supplied full-source archive).
- Manifest: [`test/fixtures/upstream-v30862.json`](test/fixtures/upstream-v30862.json), SHA-256 `96a057c980b5d49cc80c0051d75e5caf9757b016236ccf5dc1c9421be59540d5`.
- Adopted the CAD kernel updates in `src/kernel.js`, including angled and tapered extrudes, smart fillet/chamfer and feature removal, face wrapping, bending, pipe sections, mesh repair/export, and solid cleanup. Added `src/bendmath.js` and the general face patterns in `src/facepat.js`; updated shared scene picking/display support, kernel scheduling, worker error messages, and the editor-core version.
- Kept local pocket profile offsets, packed face-mesh export, MCP analysis worker operations, and the standalone React workspace. Author UI and mode changes were not adopted; Architect and Chisel remain excluded. No changed third-party dependencies or notices were copied.

## Other sources

| Source | License | What we use |
| --- | --- | --- |
| [MaxSikorski/jumpstart-3d](https://github.com/MaxSikorski/jumpstart-3d) | MIT up to build 23; AGPL-3.0 from build 24 (`4e49a01`) | Parts tools (`fasteners`, `holepattern`, `gears`, `nameplate`, `knurl`, `spring`) from build 23 (`21417c3`). Move / Rotate access (`src/rotationui.js`, the Advanced Modify button, 15° ring snap with a Free switch, touch ring picking and Beginner turn boxes) from `06e3dbd`, an ancestor of build 24. Never copy code that first appears in build 24 or later. |
| [earthtojake/text-to-cad](https://github.com/earthtojake/text-to-cad) (`2f79365`) | MIT | Pair distance and overlap queries in `src/pairGeometry.js`; notice in `third_party/text-to-cad/LICENSE`. Workflow text adapted in the `step-parts` and `bambu-handoff` skills, and the process-limits table in the `3d-model` print reference. The drawing sheet's off-geometry and overlap warnings follow its engineering-drawing skill; no code was copied. |
| [enesozturk/dimensional-drawing](https://github.com/enesozturk/dimensional-drawing) (`5c45743`) | MIT | Ideas for the `3d-model` dimensioned-drawings reference: `TBD` and `CONFLICT` values, variable codes with closing formulas, general notes and phantom and hatch conventions. Rewritten in our words; no text or code copied. |
| [kennetek/gridfinity-rebuilt-openscad](https://github.com/kennetek/gridfinity-rebuilt-openscad) (`910e22d`) | MIT | Gridfinity interface and magnet dimensions; notices in `third_party/gridfinity-rebuilt-openscad/`. |
| [canberkdurmus/microlab-2](https://github.com/canberkdurmus/microlab-2) (`db9c009`) | MIT | All upstream STEP parts, unchanged, for the Mini rack planner; notice in `third_party/microlab-2/`. |
Never copy code from GPL or AGPL projects; they may inform ideas only.
