import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rackPrint } from "../server/rack-print.mjs";
import { LRS75_PRINT_PROFILE, LRS75_TRAY_FILE } from "../shared/lrs75-pilot.js";

test("the localhost print pilot queues only the current catalog revision and verifies the download digest", async t => {
  const dir = await mkdtemp(join(tmpdir(), "jumpstart-rack-print-"));
  const docs = join(dir, "site"), exportsDir = join(dir, "exports"), queue = join(exportsDir, ".rack-print");
  await mkdir(join(docs, "microlab"), { recursive: true });
  await mkdir(queue, { recursive: true });
  t.after(() => rm(dir, { recursive: true, force: true }));
  const step = "catalog STEP bytes";
  const digest = value => createHash("sha256").update(value).digest("hex");
  const assetId = digest(step);
  await writeFile(join(docs, "microlab", LRS75_TRAY_FILE), step);
  let origin;
  const server = createServer((req, res) => void rackPrint(req, res, new URL(req.url, origin),
    req.method !== "POST" || req.headers.origin === origin, { docs, exportsDir }));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  origin = `http://127.0.0.1:${server.address().port}`;
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = `${origin}/__mcp/rack-print?asset=${assetId}`;
  const post = (body, headers = { Origin: origin }) => fetch(url, { method: "POST", headers, body });
  assert.equal((await post(undefined, { Origin: "https://example.test" })).status, 403);
  assert.equal((await post("not accepted")).status, 400);
  assert.equal((await fetch(url.replace(assetId, "0".repeat(64)))).status, 409);
  assert.equal((await (await post()).json()).status, "unavailable");
  await writeFile(join(queue, "worker"), "");
  const prefix = `${assetId}-${LRS75_PRINT_PROFILE}`;
  const responses = await Promise.all([post(), post()]);
  assert.ok(responses.every(response => response.ok));
  assert.deepEqual((await readdir(queue)).sort(), [`${prefix}.request`, "worker"].sort());
  const blob = Buffer.from("host runner result");
  await writeFile(join(queue, `${prefix}.3mf`), blob);
  await writeFile(join(queue, `${prefix}.json`), JSON.stringify({
    assetId, profile: LRS75_PRINT_PROFILE, status: "sliced", sha256: digest(blob), grams: 33.4, seconds: 8256,
    supports: false, raft: false,
  }));
  const verified = await (await fetch(url)).json();
  assert.equal(verified.status, "sliced");
  const file = await fetch(origin + verified.download);
  assert.equal(file.headers.get("content-type"), "model/3mf");
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), blob);
  await writeFile(join(queue, `${prefix}.3mf`), "changed");
  assert.equal((await fetch(origin + verified.download)).status, 404);
});
