# Third-party notices

JumpStart 3D includes the open-source software and fonts below. Their full license texts are in the `LICENSES/` folder, and are also shown in the app under **About → Open-source credits**.

## three.js (r169)

- Used for: All 3D drawing: the main view, Chisel, the Projector, FlexiGen and Mesh to STEP.
- Copyright © 2010-2024 three.js authors
- License: MIT
- Project: https://github.com/mrdoob/three.js

## three.js (r128)

- Used for: The isolated Floor Planner page, generated into `src/floorplan.html` by `tools/make_floorplan.py`.
- Copyright © 2010-2020 three.js authors
- License: MIT (`LICENSES/MIT-three.js-r128.txt`)
- Project: https://github.com/mrdoob/three.js/tree/r128

## replicad (1.1.0)

- Used for: The CAD layer between the app and the geometry engine (sketches, extrude, fillets, STEP).
- Copyright 2023 QuaroTech Sàrl (Steve Genoud)
- License: MIT
- Project: https://github.com/sgenoud/replicad

## Open CASCADE Technology (OCCT), as replicad-opencascadejs (1.1.0 (built with opencascade.js))

- Used for: The geometry engine (the WebAssembly file the app loads at start).
- Copyright © Open CASCADE SAS; opencascade.js © Sebastian Alff; build configuration © Steve Genoud
- License: LGPL-2.1 (OCCT: LGPL-2.1 with the Open CASCADE Exception)
- Project: https://github.com/Open-Cascade-SAS/OCCT
- Source code: OCCT https://github.com/Open-Cascade-SAS/OCCT · opencascade.js https://github.com/donalffons/opencascade.js · this build's configuration https://github.com/sgenoud/replicad/tree/main/packages/replicad-opencascadejs. The engine is kept as its own file (occt-gz.wasm, or a separate block inside the single-file version), so it can be swapped for another build. The JumpStart 3D source download includes the engine files and how to rebuild the app with them.

## opentype.js (1.3.4)

- Used for: Reads the fonts for the Text tool.
- Copyright © 2020 Frederik De Bleser
- License: MIT
- Project: https://github.com/opentypejs/opentype.js

## Flatbush (4.6.2)

- Used for: A fast spatial index used inside replicad.
- Copyright © 2022 Vladimir Agafonkin
- License: ISC
- Project: https://github.com/mourner/flatbush

## React and React DOM (19.3.1, scheduler 0.28.0)

- Used for: Interface components in the Gridfinity drawer planner and build-time rendering of AR sharing pages. Only the production builds are included (`third_party/react`, `third_party/react-dom`, `third_party/scheduler`).
- Copyright (c) Meta Platforms, Inc. and affiliates.
- License: MIT (`LICENSES/MIT-react.txt`)
- Project: https://github.com/facebook/react

## Poppins Bold (font, subset)

- Used for: The "Rounded sans" font of the Text tool.
- Copyright 2020 The Poppins Project Authors (https://github.com/itfoundry/Poppins)
- License: SIL Open Font License 1.1
- Project: https://github.com/itfoundry/Poppins

## Liberation Serif Bold and Liberation Mono Bold (fonts, subsets)

- Used for: The "Serif" and "Mono" fonts of the Text tool. Shortened to the letters the tool needs and renamed JumpStart Serif / JumpStart Mono, since modified versions may not use the original names.
- Digitized data copyright © 2010 Google Corporation; Copyright © 2012 Red Hat, Inc.
- License: SIL Open Font License 1.1
- Project: https://github.com/liberationfonts/liberation-fonts

## IBM Plex Sans and IBM Plex Mono (fonts)

- Used for: The lettering of Mesh to STEP and FlexiGen, loaded from Google Fonts.
- Copyright © 2017 IBM Corp.
- License: SIL Open Font License 1.1
- Project: https://github.com/IBM/plex

## Additional Text tool fonts

- Used for: 42 additional Text tool fonts, embedded as subsets in `src/fonts_more.js`.
- Copyright and license details: `LICENSES/fonts-more.txt`.
- Licenses: SIL Open Font License 1.1 and Apache License 2.0 (`LICENSES/OFL-1.1-fonts.txt`, `LICENSES/Apache-2.0-fonts.txt`).
- Source: Google Fonts, https://fonts.google.com/

## Flatqueue (3.1.0)

- Included in this source package because replicad's code refers to it; the built app does not end up using it.
- Copyright (c) 2025 Volodymyr Agafonkin
- License: ISC (`LICENSES/ISC-flatqueue.txt`)
- Project: https://github.com/mourner/flatqueue

## Microlab 2 (rack parts, revision db9c009)

- Used for: Mini rack STEP downloads and the starter tray that generated rack trays build on (`third_party/microlab-2/`).
- Copyright (c) 2025 Can Berk DURMUS
- License: MIT (`LICENSES/MIT-microlab-2.txt`)
- Project: https://github.com/canberkdurmus/microlab-2

## Build tool (not included in the app)

- esbuild 0.28.2, MIT license, https://github.com/evanw/esbuild — only used to build the app, not shipped inside it.

## AR preview export dependencies

- Three.js USDZExporter and TextureUtils: r169 (0.169.0), MIT (`LICENSES/MIT-three.js.txt`), https://github.com/mrdoob/three.js/tree/r169/examples/jsm. Pinned to the editor's Three.js version.
- fflate: 0.8.2, copyright (c) 2023 Arjun Barrett, MIT (`LICENSES/MIT-fflate.txt`), https://github.com/101arrowz/fflate. Included from Three.js r169 for USDZ packaging.
- QR Code Generator: 1.4.4, copyright (c) 2009 Kazuhiko Arase, MIT (`LICENSES/MIT-qrcode-generator.txt`), https://github.com/kazuhikoarase/qrcode-generator. Bundled locally; no remote QR service receives model links.
