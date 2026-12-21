<div align="center">

# JumpStart 3D Studio

**A browser CAD editor on your homelab that your AI agent can model with.**

![Docker Compose](https://img.shields.io/badge/Run-Docker%20Compose-2496ED?logo=docker&logoColor=white)
![MCP](https://img.shields.io/badge/AI-Local%20MCP-477652)
![Studio 0.1.107](https://img.shields.io/badge/Studio-0.1.107-1f4fa8)
![Editor 3.0.8.62](https://img.shields.io/badge/Editor-JumpStart%203D%203.0.8.62-365F40)
[![MIT License](https://img.shields.io/badge/License-MIT-6B7D5C.svg)](LICENSE)

[Try the demo](https://jumpstart-3d.onrender.com) ·
[Start the app](#start-the-app) · [Connect an agent](#connect-an-agent) ·
[Read the guides](#guides)

</div>

## Why this exists

I wanted JumpStart 3D running on my own server, next to the apps in
[homelab-services](https://github.com/martin-gomola/homelab-services), and I
wanted an AI agent to do the modeling: Gridfinity bins for a drawer, a bracket,
a knob that fits a shaft. Codex, Claude Code and Antigravity CLI (Gemini) all
come with subscriptions I already pay for, so the agent signs in with those. No
model API key is needed or collected.

The agent never edits the model blindly. It sends a typed plan, gets a preview
with measurements and images, and applies it only when the checks pass. The
result is normal editor features that I can edit or undo by hand.

**agent prompt → typed plan → preview and inspect → apply → editable features**

## What you need

- Docker with Compose, and Make
- Node.js 22 or newer on the computer that runs the agent

## Start the app

```bash
cp .env.example .env    # set JUMPSTART_DATA_DIR to a folder outside the repo
make up
```

Open [http://localhost:3210/?mcp=1](http://localhost:3210/?mcp=1) and keep the
tab open. The AI button in the top bar shows whether an agent is connected.

## Access from your Wi-Fi or VPN

Set `JUMPSTART_LAN_ADDRESS` to your server's LAN IP and, optionally, `JUMPSTART_CAD_ORIGIN` to your HTTPS CAD hostname in `.env`, then run `make deploy`.

For public browser access, set `JUMPSTART_PUBLIC_CAD_ORIGIN` to a separate HTTPS
origin at your reverse proxy. The public editor supports browser-local projects,
file downloads and temporary QR shares. Allow only POST to `/__mcp/ar` for AR
uploads and GET or HEAD to `/ar/` for reading them. Apply an upload rate limit
and a 24 MiB body limit at the proxy. Temporary desktop links use the private editor.
To enable Umami pageviews, configure `ANALYTICS_SCRIPT` as in `.env.example`.
The server adds the tag to the public origin when configured, otherwise to
`JUMPSTART_CAD_ORIGIN`. The example excludes query strings and fragments and
respects Do Not Track.

The same container publishes the editor on `<LAN-IP>:3210` and AR shares on port `3211`. The LAN editor accepts only the configured addresses. A reverse proxy can forward the CAD hostname to `<LAN-IP>:3210` and the AR hostname to `<LAN-IP>:3211`. Use the Wi-Fi network or your VPN on the phone.

The localhost editor and MCP retain `127.0.0.1:3210`. Network editor pages support manual modeling and AR sharing; agent connections remain local, even with `?mcp=1`. Designs are stored per browser origin, so opening the IP address or another hostname does not automatically transfer existing browser-local projects. Save and open a project file to move one.

## Connect an agent

| Agent | Command |
| --- | --- |
| Codex | `make codex-install` |
| Claude Code | `make claude-install` |
| Cursor | `make cursor-install` |
| Antigravity CLI (Gemini) | Manual setup in the [MCP guide](mcp/README.md#connect-claude-code-or-antigravity-cli) |

Each command registers the MCP server and installs the `3d-model` and
`edit-3d-model` skills with their `step-parts`, `woodwork-joints-3d` and
`bambu-handoff` companions.

The server only listens on the server's loopback. To use it from a laptop, open
an SSH tunnel and keep local port 3210, because the server only accepts
requests from `localhost` on its own port:

```bash
ssh -N -L 3210:127.0.0.1:3210 <user>@<homelab-host>
```

Then open [http://localhost:3210/?mcp=1](http://localhost:3210/?mcp=1) on the
laptop and run the agent there.

## Try the demo

The editor runs at [jumpstart-3d.onrender.com](https://jumpstart-3d.onrender.com)
on Render's free static hosting. The first visit downloads about 13 MB, mostly
the CAD engine, so it takes a few seconds to open. The demo has no AI agent connection or QR-sharing storage. It can download USDZ models for AR; use a server-hosted installation for QR share links.

## Commands you will use

| Command | Use it when |
| --- | --- |
| `make up` | Build and start the app for localhost access |
| `make deploy` | Build and start the app for LAN and reverse proxy access |
| `make down` | Stop the app |
| `make logs` | See server messages |
| `make mcp-config` | Print the MCP config for TOML-based clients |
| `make rack-slicer` | Run local Mini rack print verification with Bambu Studio on the Mac host |
| `npm run build` | Rebuild the browser app into `build/site/` |
| `npm test` | Run the MCP regression tests |

### Mini rack print verification

On the Mac that runs the localhost editor, start `make rack-slicer` with
Bambu Studio and its X2D presets installed. In **Mini rack → Trays**, select
**LRS-75 tray** to see its print and mounted poses, named sections, and
editable project download. **Verify print** checks the bundled STEP revision
using X2D PETG at 0.20 mm, front face down, with supports and raft off.
The host runner picks up the request through the existing Docker exports mount
and returns the sliced 3MF and a short report. Physical test results are recorded
in the browser for the selected asset revision.

On a named LRS-75 section in Mini rack, use **Open in Notes** to annotate it
with **Arrow**, **Line**, **Highlight**, or **Text**.
Annotations save as you place them, separately from the geometry, in this
browser's project. **jumpstart_list_section_notes** returns structured notes
from the current editor. Pass its `nextCursor` as `after` to read new notes.
Locations use print-pose world millimetres. Each note includes the catalog
asset and source document revision, so an agent can resolve a fresh preview.

Open **Notes** from the editor with one body selected. Use **View** or **Section**
with **Front**, **Left**, or **Top**, then add arrows, lines, highlights, or
text. Notes retain their body-local location through placement changes.
Agents can pass the actual `bodyId` to **jumpstart_list_section_notes** and
check `placementStatus` before using the current-world coordinates. When the
body's shape changes, the original coordinates and revision remain available.
Add a short intent to arrows, lines, and highlights when requesting a change.
For 2D views and sections, `jumpstart_render_note_view` returns a PNG with the
current geometry and saved marks overlaid. A mark without intent still needs
clarification before the agent previews a model change.

Use **Select** to drag an existing mark or either of its handles, edit its
text, or delete it. MCP returns the same `noteId` for changes, with a new
cursor and a `change` value of `updated` or `deleted`.
In **View** and **Section**, scroll over a detail to zoom around the pointer,
or use the **−** and **+** controls. Click the zoom percentage to fit the drawing.
In **3D**, drag to orbit and double-click the body to focus and zoom. Choose
**Arrow** or **Text**, then click the surface to anchor a mark. Select a mark on
the model or in the list to move its point, edit its text, or return to its
location with **Show on model**. **Copy for AI** includes its stable ID, body,
revision and position. Use
`sectionId: "view-3d"` to read these marks through MCP. `localAnchor` is the
picked point in body-local millimetres. When `placementStatus` is `current`,
`currentAnchor` is the same point in the body's current world placement.

## What this repo adds to JumpStart 3D

| Area | What we added |
| --- | --- |
| AI modeling | Local MCP server (loopback only) with typed plans: preview, inspect, apply with revision checks, no duplicate applies, undo. |
| Agent skills | `3d-model` in `mcp/plugin/` teaches the agent how to model, check fit and recover from failures. It looks up published product dimensions, builds models from dimensioned drawings, and checks downloaded reference models against the published sizes. `step-parts` fetches STEP files for real screws, bearings, motors and boards from step.parts, `woodwork-joints-3d` designs printable wood joinery, and `bambu-handoff` opens exports in Bambu Studio. |
| Inspection | Geometry reports, preview images, sections, measurements, solid pair distance and overlap, acceptance requirements. |
| Exports and drawings | STL, STEP and 3MF of the printable bodies. Dimensioned SVG or PDF drawings with front, top, right and iso views, hidden lines, diameter callouts and a title block on A4 or A3. |
| Gridfinity | Bins, inserts with measured pockets, baseplates with optional magnet pockets, a drawer layout planner with corner spacers and clips, open-sided bins with flush joins, printer-fit checks. |
| Parts tools | Fasteners, hole patterns, gears, name plates, knurled knobs and springs. |
| Model settings | Named parameters, so saved models can be revised later. |
| Body roles | Design, reference and hardware bodies; exports include only what should be printed. |
| Traced outlines | Tool outlines exported from Tracefinity become insert pockets. |
| Self-hosting | Docker Compose setup with a persistent data folder and local save and reopen. |
| Editor updates | `upstream/editor/` base and the `update-editor-source` skill for merging new author zips. |

## iPhone AR preview (prototype)

Open **Open/Export → View in AR / QR** and click **Create QR code**. When using an HTTPS editor address, the app uses that same address for the share automatically. Only localhost or plain HTTP asks for a phone-accessible HTTPS address. Static hosting offers a USDZ download instead of QR sharing. An optional separate AR hostname can forward to the same container’s read-only port `3211`. MCP remains restricted to localhost. Scan the QR with the iPhone camera and tap the model to open AR Quick Look. Public shares work without VPN. The server automatically deletes public models after 10 minutes and private models after 30 minutes. A server restart clears both. The prototype preserves physical size and body colors; face paints and image textures are not included.

See the [AR setup and verification notes](AR-QR-RESEARCH.md#prototype-implemented). Actual iPhone placement and your HTTPS route still need device verification.

## Editor updates

The author publishes new JumpStart 3D versions as zip archives in a
[Google Drive folder](https://drive.google.com/drive/folders/1IbgwR0PddrV7Q6wchvndJ5eUvLd_e_HL),
not on GitHub. `upstream/editor/` holds the untouched archive this build is
based on. Put a new zip in `sources/` and ask your agent to update the editor
core; the `.agents/skills/update-editor-source` skill merges it into `src/` and
keeps our changes.

Manual tools such as Architect, CAM Studio, CosForge and Chip Carving work in
the editor but are not MCP operations.

## Project folders

```text
src/              The editor (JumpStart 3D source with our changes)
mcp/              MCP server, browser bridge, shared contracts, tests, agent skill
upstream/editor/  Untouched author archive used as the merge base
.agents/skills/   Developer skills for working on this repo
third_party/      Pinned libraries and their licenses
```

## Guides

- [MCP guide](mcp/README.md): setup, tools, plan schemas and limits
- [Sources and licenses](SOURCES.md)
- [Agent rules for this repo](AGENTS.md)

## License

MIT. Based on JumpStart 3D; see [NOTICE.md](NOTICE.md) and
[third-party notices](THIRD-PARTY-NOTICES.md).

## Versions and builds

Studio has its own release version in `package.json`, separate from the upstream editor version in `src/version.js`. About, the loading screen and `version.json` show both plus the build's short Git revision. `make up` and `make deploy` pass the revision into Docker; development builds are marked `-dirty` when the checkout has changes. Builds without Git or an explicit revision show `unversioned`. For a direct Docker build, pass `JUMPSTART_BUILD_REVISION` as a build argument. Use `npm version patch --no-git-tag-version` to bump the Studio release and lockfile together.
