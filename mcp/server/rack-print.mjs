import { createHash } from "node:crypto";
import { lstat, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { LRS75_PRINT_PROFILE, LRS75_TRAY_FILE } from "../shared/lrs75-pilot.js";

const route = "/__mcp/rack-print";
const quiet = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const maxProjectBytes = 24 * 1024 * 1024;
const fresh = (file, ms) => stat(file).then(info => Date.now() - info.mtimeMs < ms).catch(() => false);

export async function rackPrint(req, res, url, allowed, { docs, exportsDir }) {
  const respond = (code, value) => {
    res.writeHead(code, { ...quiet, "Content-Type": "application/json" });
    res.end(JSON.stringify(value));
  };
  if (!allowed) return respond(403, { error: "Same-origin localhost requests only" });
  const download = url.pathname === `${route}/project.3mf`;
  if (url.pathname !== route && !download) return respond(404, { error: "Unknown print verification route" });
  if (!(download ? ["GET", "HEAD"] : ["GET", "POST"]).includes(req.method)) return respond(405, { error: "Unsupported method" });
  if (req.method === "POST" && (Number(req.headers["content-length"] || 0) !== 0 || req.headers["transfer-encoding"]))
    return respond(400, { error: "This catalog check takes no uploaded input" });
  try {
    const step = await readFile(join(docs, "microlab", LRS75_TRAY_FILE));
    const assetId = createHash("sha256").update(step).digest("hex");
    if (url.searchParams.get("asset") !== assetId) return respond(409, { error: "This catalog revision changed. Reload the editor and select the tray again." });
    const dir = join(exportsDir, ".rack-print");
    const prefix = join(dir, `${assetId}-${LRS75_PRINT_PROFILE}`);
    const file = `${prefix}.3mf`;
    const report = await readFile(`${prefix}.json`, "utf8").then(JSON.parse).catch(() => null);
    if (report?.assetId === assetId && report?.profile === LRS75_PRINT_PROFILE && report?.status === "sliced" &&
        report.supports === false && report.raft === false && Number.isFinite(report.seconds) && Number.isFinite(report.grams)) {
      const info = await lstat(file).catch(() => null);
      if (info?.isFile() && info.size > 0 && info.size <= maxProjectBytes) {
        const bytes = await readFile(file);
        if (bytes.length === info.size && createHash("sha256").update(bytes).digest("hex") === report.sha256) {
          if (!download) return respond(200, { ...report, download: `${route}/project.3mf?asset=${assetId}` });
          res.writeHead(200, { ...quiet, "Content-Type": "model/3mf", "Content-Length": String(bytes.length),
            "Content-Disposition": 'attachment; filename="LRS-75-tray-X2D-PETG.3mf"' });
          return res.end(req.method === "HEAD" ? undefined : bytes);
        }
      }
    }
    if (download) return respond(404, { error: "No sliced project for this catalog revision" });
    if (await fresh(`${prefix}.request`, 150_000)) return respond(200, { status: "queued" });
    const online = await fresh(join(dir, "worker"), 15_000);
    if (!online) return respond(200, { status: "unavailable", error: "Local Bambu Studio runner is offline. Start make rack-slicer on the host." });
    if (req.method === "GET") return respond(200, report?.status === "failed" ? { status: "failed", error: report.error } : { status: "not_sliced" });
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await writeFile(`${prefix}.request`, "", { flag: "wx", mode: 0o600 }).catch(error => {
      if (error.code !== "EEXIST") throw error;
    });
    return respond(202, { status: "queued" });
  } catch {
    return respond(500, { error: "Could not read the catalog print verification. Check the local runner and exports folder." });
  }
}
