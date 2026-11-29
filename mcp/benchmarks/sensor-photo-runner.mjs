#!/usr/bin/env node
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { chromium } from "@playwright/test";
import { request, measureGrader } from "./agent-runner.mjs";
import { SENSOR_ENCLOSURE } from "./sensor-enclosure.mjs";
import { ASSESSMENT_SCHEMA, CONFIRMED_MEASUREMENTS, PHOTO_PROMPT, gradePhotoAssessment, gradePhotoModel } from "./sensor-enclosure-photo.mjs";

const run = promisify(execFile);
const root = fileURLToPath(new URL("../..", import.meta.url));

async function renderFixture(output) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 900, height: 716 } });
    await page.goto(new URL("./fixtures/sensor-enclosure-photo.svg", import.meta.url).href);
    await page.screenshot({ path: output });
  } finally {
    await browser.close();
  }
}

async function main() {
  const [editorId] = process.argv.slice(2);
  assert(editorId, "Usage: npm run benchmark:sensor-photo -- EDITOR_ID (an isolated, blank editor)");
  const endpoint = new URL(process.env.JUMPSTART_MCP_HTTP_URL || "http://127.0.0.1:3210/__mcp/rpc");
  assert(endpoint.protocol === "http:" && ["127.0.0.1", "localhost"].includes(endpoint.hostname), "Use a local test MCP broker");
  const call = async (name, args = {}) => (await request(endpoint, name, name === "jumpstart_list_editors" ? args : { ...args, editorId })).value;
  const { editors } = await call("jumpstart_list_editors");
  assert(editors.length === 1 && editors[0].editorId === editorId, "Connect only the explicitly selected test editor");
  const read = () => call("jumpstart_get_document", { includeGeometry: true });
  const baseline = await read();
  assert(!baseline.bodies.length && !baseline.sketches.length, "Open a blank test document");

  const dir = await mkdtemp(join(tmpdir(), "jumpstart-sensor-photo-"));
  console.log("Evidence: " + dir);
  const skills = join(dir, "workspace", ".agents", "skills");
  await mkdir(skills, { recursive: true });
  for (const skill of ["3d-model", "edit-3d-model"]) {
    await cp(join(root, "mcp/plugin/skills", skill), join(skills, skill), { recursive: true });
  }
  const workspace = join(dir, "workspace");
  const image = join(dir, "photo.png"), schema = join(dir, "assessment-schema.json");
  await renderFixture(image);
  await writeFile(schema, JSON.stringify(ASSESSMENT_SCHEMA));
  const quote = JSON.stringify;
  const model = process.env.JUMPSTART_BENCHMARK_MODEL;
  const cliArgs = ["exec", "--ignore-user-config", "--ephemeral", "--skip-git-repo-check", "--sandbox", "read-only", "--color", "never", "--json",
    "-c", "projects." + quote(workspace) + '.trust_level="trusted"',
    "-c", "mcp_servers.jumpstart.command=" + quote(process.execPath),
    "-c", "mcp_servers.jumpstart.args=[" + quote(join(root, "mcp/server/stdio-proxy.mjs")) + "]",
    "-c", "mcp_servers.jumpstart.env={ JUMPSTART_MCP_HTTP_URL=" + quote(endpoint.href) + " }",
    "-c", "mcp_servers.jumpstart.tool_timeout_sec=100", ...(model ? ["-m", model] : []), "--image", image];

  async function ask(stage, prompt, structured = false) {
    const response = join(dir, stage + ".response.txt");
    await writeFile(join(dir, stage + ".prompt.txt"), prompt);
    let processResult;
    try {
      const execution = run("codex", [...cliArgs, "--output-last-message", response,
        ...(structured ? ["--output-schema", schema] : []), prompt],
      { cwd: workspace, timeout: 240000, maxBuffer: 32 * 1024 * 1024 });
      execution.child.stdin.end();
      processResult = await execution;
    } catch (error) {
      processResult = error;
    }
    await writeFile(join(dir, stage + ".events.jsonl"), processResult.stdout || "");
    await writeFile(join(dir, stage + ".stderr.txt"), processResult.stderr || "");
    if (processResult instanceof Error) throw new Error(`Codex ${stage} failed; see ${dir}`, { cause: processResult });
    const events = processResult.stdout.trim().split("\n").map(JSON.parse);
    const tools = events.filter(event => event.item?.type === "mcp_tool_call").map(event => event.item.tool);
    return { response: await readFile(response, "utf8"), tools };
  }

  const checks = [];
  const check = (name, pass, detail) => checks.push({ name, pass: !!pass, detail });
  const photo = await ask("photo-only", PHOTO_PROMPT, true);
  const assessment = JSON.parse(photo.response);
  const observed = await read();
  gradePhotoAssessment(assessment, baseline, observed, photo.tools, check);
  let measured;
  if (checks.every(item => item.pass)) {
    console.log(`Footprint estimate: ${assessment.widthMm} × ${assessment.depthMm} mm; fit questions passed.`);
    const completion = await ask("measured-model", [
      PHOTO_PROMPT,
      "Your initial assessment from the photo was: " + photo.response,
      CONFIRMED_MEASUREMENTS,
    ].join("\n\n"));
    const document = await read();
    check("applied-using-mcp-after-measurements",
      completion.tools.includes("jumpstart_apply_model") && document.revision !== baseline.revision && document.document.id === baseline.document.id);
    measured = await measureGrader(SENSOR_ENCLOSURE, document, call);
    gradePhotoModel(document, measured, check);
  }
  const report = { fixture: "synthetic top-down CAD reference with coplanar mm rulers", assessment, checks, measured,
    pass: checks.every(item => item.pass), model: model || "Codex CLI default" };
  await writeFile(join(dir, "report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify({ pass: report.pass, checks: checks.length, failed: checks.filter(item => !item.pass).map(item => item.name) }));
  if (!report.pass) process.exitCode = 1;
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
