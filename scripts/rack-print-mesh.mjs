// Tessellate the trusted, face-down catalog STEP used by the local slicer runner.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { build } from "esbuild";
import opencascade from "../third_party/replicad-opencascadejs/dist/replicad_single.js";
import { LRS75_TRAY_FILE } from "../mcp/shared/minirack.js";
import { inspectTriangleMesh } from "../mcp/shared/geometry.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const [work, expected] = process.argv.slice(2);
const bytes = await readFile(join(root, "src/assets/minirack", LRS75_TRAY_FILE));
const asset = createHash("sha256").update(bytes).digest("hex");
if (asset !== expected) throw new Error("Catalog STEP digest changed");
const outfile = join(work, "kernel.cjs");
await build({
  stdin: { contents: 'export { initKernel, buildBodies, setAsset } from "./src/kernel.js";', resolveDir: root },
  bundle: true, platform: "node", format: "cjs", outfile, logLevel: "error",
  alias: {
    replicad: join(root, "third_party/replicad/src/index.ts"),
    "opentype.js": join(root, "third_party/opentype.js/dist/opentype.module.js"),
    flatbush: join(root, "third_party/flatbush/index.js"),
    flatqueue: join(root, "third_party/flatqueue/index.js"),
  },
});
const kernel = createRequire(import.meta.url)(outfile);
await kernel.initKernel(opencascade, gunzipSync(await readFile(join(root, "src/occt-gz.wasm"))));
kernel.setAsset(asset, "step", bytes);
const [body] = kernel.buildBodies([{ id: "tray-lrs75", rev: asset, node: { t: "step", asset, mods: [] } }]);
if (!body.mesh) throw new Error(body.error || "STEP build failed");
const { vertices, triangles } = body.mesh;
const check = inspectTriangleMesh(body.mesh, { tolerance: 0.0001 });
if (check.boundaryEdges || check.nonManifoldEdges || check.inconsistentWindingEdges || check.disconnectedComponents !== 1)
  throw new Error("Catalog tray is not a single closed solid");
const size = check.bounds.dimensions;
if (size.some((value, i) => Math.abs(value - [199.6, 44.45, 106.7][i]) > 0.05) || Math.abs(check.bounds.min[2]) > 0.001)
  throw new Error("Catalog tray is not in its face-down print pose");
const stl = Buffer.alloc(84 + triangles.length / 3 * 50);
stl.writeUInt32LE(triangles.length / 3, 80);
for (let i = 0; i < triangles.length; i++) {
  const at = 96 + Math.floor(i / 3) * 50 + (i % 3) * 12;
  for (let axis = 0; axis < 3; axis++) stl.writeFloatLE(vertices[triangles[i] * 3 + axis], at + axis * 4);
}
await writeFile(join(work, "LRS-75-tray.stl"), stl);
