// Run with npm run build && node mcp/tests/ventilation-components.live.mjs.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium, expect } from "@playwright/test";
import { request } from "../benchmarks/agent-runner.mjs";
import { defaultVentilationValues, planVentilationComponent, VENTILATION_COMPONENTS } from "../shared/ventilation-components.js";

const server = spawn(process.execPath, ["mcp/server/server.mjs"], {
  env: { ...process.env, JUMPSTART_MCP_PORT: "0" }, stdio: ["pipe", "ignore", "pipe"],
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
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(url + "/?mcp=1");
  await expect.poll(async () => {
    editorId = (await call("list_editors")).editors[0]?.editorId;
    return !!editorId;
  }, { timeout: 20_000 }).toBe(true);
  const blank = await call("get_document");
  for (const component of VENTILATION_COMPONENTS) {
    const raw = defaultVentilationValues(component.id);
    const built = planVentilationComponent(component.id, Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, Number(value)])));
    const preview = await call("preview_model", { plan: built.plan, expectedRevision: blank.revision, includeImage: false });
    assert.equal(preview.valid, true, `${component.id}: ${JSON.stringify(preview.errors)}`);
    assert.equal(preview.bodies.length, 1, `${component.id} should create one component`);
    const printCheck = { id: "print-pose", kind: "printability", overhangAngle: 45,
      maxOverhangArea: component.id === "elbow" ? 2800 : component.id === "coupler" ? 1200 : component.id === "round-louver" ? 2700 : component.id === "filter-cassette" ? 4500 : component.id === "bellmouth" ? 2500 : component.id === "blast-gate" ? 3000 : component.id === "pipe-hanger" ? 900 : component.id === "rain-cap" ? 12000 : 0,
      ...(["bellmouth", "rain-cap"].includes(component.id) ? {} : { minWall: 1.2 }) };
    const geometry = await call("inspect_geometry", {
      previewId: preview.previewId, bodyId: preview.bodies[0].id, mesh: true,
      checks: [printCheck],
    });
    assert.equal(geometry.meshValidation.valid, true, `${component.id} mesh should be valid: ${JSON.stringify(geometry.meshValidation)}`);
    assert.equal(geometry.meshValidation.disconnectedComponents, 1, `${component.id} should be connected`);
    assert.ok(geometry.meshValidation.bounds.dimensions.every(value => Number.isFinite(value) && value > 0), `${component.id} should have measurable dimensions`);
    assert.equal(geometry.checks[0].pass, true, `${component.id} print check: ${JSON.stringify(geometry.checks[0])}`);
  }
  console.log(`Ventilation catalog: ${VENTILATION_COMPONENTS.length} native plans previewed as connected solids.`);
} finally {
  await browser?.close();
  server.kill("SIGKILL");
}
