// Run with npm run build && node mcp/tests/fan-adapter.live.mjs.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium, expect } from "@playwright/test";
import { request } from "../benchmarks/agent-runner.mjs";
import { planFanAdapter } from "../shared/fan-adapter.js";

const server = spawn(process.execPath, ["mcp/server/server.mjs"], {
  env: { ...process.env, JUMPSTART_MCP_PORT: "0" },
  stdio: ["pipe", "ignore", "pipe"],
});
let browser;
try {
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Local MCP broker did not start")), 8000);
    server.stderr.on("data", data => {
      const match = /http:\/\/localhost:(\d+)\//.exec(String(data));
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
  });
  const url = `http://localhost:${port}`;
  let editorId;
  const call = (action, args = {}) => request(url + "/__mcp/rpc", "jumpstart_" + action, { editorId, ...args }).then(result => result.value);
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1512, height: 900 } });
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.goto(url + "/?mcp=1");
  await expect.poll(async () => {
    editorId = (await call("list_editors")).editors[0]?.editorId;
    return !!editorId;
  }, { timeout: 20_000 }).toBe(true);

  await page.locator("#ai-status").click();
  const mode = page.getByRole("button", { name: "Components", exact: true });
  await mode.click();
  const panel = page.getByRole("region", { name: "Components", exact: true });
  const add = panel.getByRole("button", { name: "Add component to document" });
  const hose = panel.getByRole("spinbutton", { name: "Hose inside diameter (mm)" });
  await expect(panel.getByRole("button", { name: "120 mm", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(add).toBeEnabled({ timeout: 30_000 });
  const preset = panel.getByRole("button", { name: "92 mm", exact: true });
  await preset.focus();
  await page.keyboard.press("Enter");
  await expect(preset).toHaveAttribute("aria-pressed", "true");
  await hose.fill("24");
  await expect(add).toBeDisabled();
  await expect(panel.getByRole("status")).toHaveText(/25 to 160 mm/);
  await hose.fill("75");
  await expect(hose).toHaveValue("75");
  await panel.getByRole("button", { name: "3D", exact: true }).click();
  await expect(panel.locator("canvas")).toBeVisible({ timeout: 30_000 });
  await add.click();
  await expect(panel.getByRole("status").filter({ hasText: "Component added." })).toBeVisible({ timeout: 30_000 });

  const doc = await call("get_document", { includeGeometry: true });
  assert.equal(doc.bodies.length, 1);
  const [body] = doc.bodies;
  assert.equal(body.name, "92 mm fan to Ø75 mm hose");
  const inspect = args => call("inspect_geometry", { bodyId: body.id, expectedRevision: doc.revision, ...args });
  const pitchHalf = 82.5 / 2;
  const report = await inspect({
    section: { axis: "Y", offset: 0 },
    samples: [
      { axis: "Z", point: [0, 0, 0] },
      ...[-1, 1].flatMap(x => [-1, 1].map(y => ({ axis: "Z", point: [x * pitchHalf, y * pitchHalf, 0] }))),
      { axis: "X", point: [0, 0, 0.25] },
      { axis: "X", point: [0, 0, 1] },
      { axis: "X", point: [0, 0, 4.25] },
      { axis: "X", point: [0, 0, 4.75] },
      { axis: "X", point: [0, 0, 36] },
      { axis: "X", point: [0, pitchHalf, 0.25] },
      { axis: "X", point: [0, pitchHalf, 1] },
    ],
    checks: [{ id: "flange-down", kind: "printability", overhangAngle: 46, maxOverhangArea: 0, minWall: 1.2 }],
  });
  assert.equal(report.meshValidation.valid, true);
  assert.equal(report.meshValidation.disconnectedComponents, 1);
  assert.ok(report.section.segments.length > 0);
  assert.ok(report.samples.slice(0, 5).every(sample => !sample.ambiguous && sample.intervals.length === 0));
  const [bed, flange, rootLower, rootUpper, neck, holeBed, holeThrough] = report.samples.slice(5);
  const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.08, `Measured ${actual}, expected ${expected}`);
  close(flange.intervals[1][1] - bed.intervals[1][1], 0.25); // Outside bed chamfer.
  close(bed.intervals[1][0] - flange.intervals[1][0], 0.25); // Airway bed chamfer.
  close(rootLower.intervals[1][1] - rootUpper.intervals[1][1], 0.5); // Gusset.
  close(neck.intervals[1][1] - neck.intervals[1][0], 2.4);
  close(holeThrough.intervals.at(-1)[0] - pitchHalf, 2.2);
  close(holeBed.intervals.at(-1)[0] - holeThrough.intervals.at(-1)[0], 0.25);
  assert.equal(report.checks[0].pass, true, JSON.stringify(report.checks[0].errors));
  await call("undo", { expectedRevision: doc.revision });
  const blank = await call("get_document");
  assert.equal(blank.bodies.length, 0);

  for (const [size, diameter] of [[80, 160], [140, 25]]) {
    const adapter = planFanAdapter(size, diameter);
    const preview = await call("preview_model", { plan: adapter.plan, includeImage: false, expectedRevision: blank.revision });
    assert.equal(preview.valid, true, JSON.stringify(preview.errors));
    const { meshValidation, checks } = await call("inspect_geometry", {
      previewId: preview.previewId, bodyId: preview.bodies[0].id,
      checks: [{ id: "flange-down", kind: "printability", overhangAngle: 46, maxOverhangArea: 0, minWall: 1.2 }],
    });
    assert.equal(meshValidation.valid, true);
    assert.equal(checks[0].pass, true, JSON.stringify(checks[0].errors));
    close(meshValidation.bounds.dimensions[0], adapter.footprint);
    close(meshValidation.bounds.dimensions[2], adapter.height);
  }

  await panel.getByRole("button", { name: "Dimensions", exact: true }).click();
  for (const [width, height] of [[1512, 900], [900, 720], [390, 844], [844, 390]]) {
    await page.setViewportSize({ width, height });
    for (const colorScheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await expect(mode).toBeVisible();
      await expect(hose).toBeVisible();
      const bounds = await panel.evaluate(el => ({ scroll: el.scrollWidth, client: el.clientWidth }));
      assert.ok(bounds.scroll <= bounds.client + 1, JSON.stringify({ width, height, colorScheme, ...bounds }));
    }
  }
  await panel.getByRole("button", { name: "Change", exact: true }).click();
  const search = panel.getByRole("searchbox", { name: "Search ventilation parts" });
  await search.fill("Duct reducer");
  await expect(panel.getByRole("button", { name: "Duct reducer", exact: true })).toBeVisible();
  await panel.getByRole("button", { name: "Duct reducer", exact: true }).click();
  const reducer = panel.getByRole("spinbutton", { name: "Large end diameter (mm)" });
  await expect(reducer).toHaveValue("80");
  const reducerAdd = panel.getByRole("button", { name: "Add component to document" });
  await expect(reducerAdd).toBeEnabled({ timeout: 30_000 });
  await reducerAdd.click();
  await expect(panel.getByRole("status").filter({ hasText: "Component added." })).toBeVisible({ timeout: 30_000 });
  const reducerDoc = await call("get_document", { includeGeometry: true });
  assert.equal(reducerDoc.bodies.length, 1);
  assert.equal(reducerDoc.bodies[0].name, "Duct reducer");
  await call("undo", { expectedRevision: reducerDoc.revision });
  assert.deepEqual(pageErrors, []);
  console.log("Components / fan adapter: native geometry, print checks, selection, parameters, preview, apply and undo passed.");
} finally {
  await browser?.close();
  server.kill("SIGKILL");
}
