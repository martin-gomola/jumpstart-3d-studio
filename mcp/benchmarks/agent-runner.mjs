#!/usr/bin/env node
import { evaluateEditSession } from "./edit-evaluator.mjs";
// A trace recorder for a real agent, not a scripted CAD-plan benchmark.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve, dirname, basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { AGENT_TASKS, agentTask } from "./agent-tasks.mjs";
import { gradeEnclosureClearances } from "./sensor-enclosure.mjs";
import { gradeOffsetLidSelection } from "./offset-lid-fillet.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const MAX_BYTES = 32 * 1024 * 1024;
const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const near = (actual, expected, tolerance = 0.15) => Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance;

export function inspectStl(bytes) {
  if (bytes.length < 134 || bytes.length > MAX_BYTES || bytes.length !== 84 + bytes.readUInt32LE(80) * 50) throw new Error("Invalid bounded binary STL");
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  let degenerate = 0;
  for (let offset = 84; offset < bytes.length; offset += 50) {
    const points = Array.from({ length: 3 }, (_, vertex) => Array.from({ length: 3 }, (_, axis) => bytes.readFloatLE(offset + 12 + vertex * 12 + axis * 4)));
    for (const point of points) for (let axis = 0; axis < 3; axis++) {
      if (!Number.isFinite(point[axis])) throw new Error("Non-finite STL coordinate");
      min[axis] = Math.min(min[axis], point[axis]); max[axis] = Math.max(max[axis], point[axis]);
    }
    const u = points[1].map((v, i) => v - points[0][i]), v = points[2].map((v, i) => v - points[0][i]);
    if (Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) <= 1e-12) degenerate++;
  }
  return { triangles: bytes.readUInt32LE(80), byteLength: bytes.length, degenerate, dimensions: Object.fromEntries(["x", "y", "z"].map((axis, i) => [axis, max[i] - min[i]])) };
}

// Grader probes stay out of the agent's request and run against named bodies at the candidate checkpoint.
export async function measureGrader(task, document, call) {
  const named = (name) => name ? document.bodies.find((body) => body.name === name) : document.bodies.length === 1 ? document.bodies[0] : undefined;
  const measured = {};
  for (const probe of task.grader) {
    const body = named(probe.body), against = probe.against && named(probe.against);
    if (!body || (probe.against && !against)) { measured[probe.id] = { error: "Named grader body not found" }; continue; }
    const input = { bodyId: body.id, expectedRevision: document.revision,
      ...(probe.samples && { samples: probe.samples.map(({ axis, point }) => ({ axis, point })) }),
      ...(probe.checks && { checks: probe.checks }),
      ...(against && { againstBodyId: against.id, pairChecks: probe.pairChecks }) };
    try { measured[probe.id] = { result: await call("jumpstart_inspect_geometry", input) }; }
    catch (error) { measured[probe.id] = { error: error.message }; }
  }
  return measured;
}

export function gradeProbes(task, measured, check) {
  for (const probe of task.grader) {
    const { result, error } = measured?.[probe.id] || {};
    if (probe.pairChecks) { check(`pair-${probe.id}`, result?.pair?.acceptance?.passed === true, result?.pair?.acceptance || error || "No pair measurement"); continue; }
    const samples = result?.samples || [];
    for (const [i, expected] of (probe.samples || []).entries()) {
      const intervals = samples[i]?.intervals || [], tolerance = expected.tolerance ?? 0.05;
      const at = (values, k) => values.every((value, j) => near(intervals[j]?.[k], value, tolerance));
      const pass = !!samples[i] && !samples[i].ambiguous
        && (!expected.intervals || (intervals.length === expected.intervals.length && at(expected.intervals.map(([a]) => a), 0) && at(expected.intervals.map(([, b]) => b), 1)))
        && (!expected.starts || at(expected.starts, 0)) && (!expected.ends || at(expected.ends, 1));
      check(`sample-${probe.id}-${expected.id}`, pass, { expected, measured: samples[i]?.intervals, error });
    }
    for (const requested of probe.checks || []) {
      const reported = result?.checks?.find((entry) => entry.id === requested.id);
      check(`check-${probe.id}-${requested.id}`, reported?.pass === true, reported || error || "Not measured");
    }
  }
}

export function gradeNativeMods(task, document, check) {
  for (const [i, { body: name, ...wanted }] of task.nativeMods.entries()) {
    const body = name ? document?.bodies?.find((entry) => entry.name === name) : document?.bodies?.[0];
    check(`native-mod-${i}-${wanted.t}`, body?.featureTree?.mods?.some((mod) => Object.entries(wanted).every(([key, value]) => mod[key] === value)), wanted);
  }
}

function gradeParameterResize(task, session, check) {
  const { candidate, resized } = session.checkpoints || {};
  const modelFor = (stage, dimensions) => stage?.document?.parametricModels?.find(model =>
    model.editedOutside === false && model.bodyIds?.length === task.bodies &&
    stage.document.bodies?.length === task.bodies && stage.document.bodies.every(body => model.bodyIds.includes(body.id)) &&
    Object.entries(dimensions).every(([name, value]) =>
      model.parameters?.[name]?.value === value && !Object.hasOwn(model.parameters[name], "expression")));
  const initialModel = modelFor(candidate, task.boardParameters);
  const finalModel = modelFor(resized, task.resized.boardParameters);
  check("initial-board-parameters", !!initialModel, { expected: task.boardParameters, modelId: initialModel?.id });
  check("resized-board-parameters", !!finalModel && finalModel.id === initialModel?.id,
    { expected: task.resized.boardParameters, modelId: finalModel?.id });
  check("resized-body-identity", !!finalModel && resized.document.bodies.every(body =>
    candidate?.document?.bodies?.some(prior => prior.id === body.id && prior.name === body.name)),
  "Case and Lid must retain their ids and names.");

  const calls = session.calls || [];
  const previews = calls.filter(call =>
    call.name === "jumpstart_preview_parameters" && call.result?.valid && !call.error &&
    call.sequence > candidate?.traceLength && call.args.expectedRevision === candidate.document?.revision &&
    call.beforeRevision === candidate.document?.revision && call.afterRevision === call.beforeRevision &&
    initialModel && call.args.modelId === initialModel.id &&
    Object.keys(call.args.values || {}).length === Object.keys(task.resized.boardParameters).length &&
    Object.entries(task.resized.boardParameters).every(([name, value]) => call.args.values?.[name] === value));
  const applied = previews.some(preview => calls.some(call =>
    call.name === "jumpstart_apply_model" && !call.error && call.result?.applied === true &&
    call.sequence > preview.sequence && call.sequence <= resized?.traceLength &&
    call.args.previewId === preview.result.previewId && call.beforeRevision === candidate.document.revision &&
    call.afterRevision === resized.document?.revision && call.result.revision === call.afterRevision &&
    call.afterRevision !== call.beforeRevision));
  check("same-model-regenerated", applied, "Record the two board parameter changes and Apply between the checkpoints.");
  check("resized-editable-history", resized?.document?.bodies?.length === task.bodies &&
    resized.document.bodies.every(body => body.featureTree && body.featureTree.t !== "mesh" && !body.error && body.volume > 0),
  "Both resized parts must be nonempty native solids.");
  for (const [axis, expected] of Object.entries(task.resized.dimensions)) {
    const measured = resized?.stl?.dimensions?.[axis];
    check(`resized-export-dimension-${axis}`, near(measured, expected), { expected, measured });
  }
  check("resized-stl-finite-nondegenerate", resized?.stl?.triangles > 0 && resized.stl.degenerate === 0, resized?.stl);
  for (const [label, checkpoint, stage] of [["candidate", candidate, task], ["resized", resized, task.resized]]) {
    for (const probe of stage.grader) {
      const readback = checkpoint?.grader?.[probe.id]?.result;
      const current = !!readback && readback.revision === checkpoint.document?.revision;
      const evidence = probe.against ? readback?.pair : readback?.meshValidation;
      check(`${label}-${probe.id}-${probe.against ? "native-fit" : "mesh"}`,
        current && (probe.against ? evidence?.status === "measured" : evidence?.valid === true),
        evidence || "Missing independent inspection");
    }
    gradeEnclosureClearances(stage, checkpoint?.grader, (name, pass, detail) => check(`${label}-${name}`, pass, detail));
  }
  gradeProbes(task.resized, resized?.grader, (name, pass, detail) => check(`resized-${name}`, pass, detail));
}

// Evaluates captured readbacks, never the submitted plan's asserted dimensions.
export function evaluateSession(session) {
  const task = agentTask(session.taskId);
  if (task.kind === "edit") return evaluateEditSession(session,task);
  const candidate = session.checkpoints?.candidate;
  const checks = [];
  const check = (name, pass, detail) => checks.push({ name, pass: !!pass, detail });
  check("candidate-captured", candidate?.document?.bodies?.length === (task.bodies ?? 1), `Exactly ${task.bodies ?? 1} final bodies are required`);
  check("kernel-errors", candidate?.document?.bodies?.length > 0 && candidate.document.bodies.every((body) => !body.error && body.volume > 0), "Live kernel readback must report valid nonempty solids");
  for (const [axis, expected] of Object.entries(task.dimensions)) check(`export-dimension-${axis}`, near(candidate?.stl?.dimensions?.[axis], expected), { expected, measured: candidate?.stl?.dimensions?.[axis], tolerance: 0.15 });
  check("stl-finite-nondegenerate", candidate?.stl?.triangles > 0 && candidate.stl.degenerate === 0, candidate?.stl || "No live export captured");
  const meshInspection = (session.calls || []).find((call) => ["jumpstart_inspect_geometry", "jumpstart_apply_model"].includes(call.name) && !call.error && call.result?.revision === candidate?.document?.revision && call.result?.meshValidation);
  check("mesh-topology", meshInspection?.result?.meshValidation?.valid === true, meshInspection?.result?.meshValidation || "Capture live mesh topology inspection; a finite STL alone does not establish manifoldness");
  check("editable-history", candidate?.document?.bodies?.every((body) => body.featureTree && body.featureTree.t !== "mesh"), "Native feature readback required; mesh scaling is a separate test");
  const calls = session.calls || [];
  const successful = (name) => calls.filter((call) => call.name === name && !call.error);
  const previews = calls.filter((call) => call.name.startsWith("jumpstart_preview_") && !call.error && call.result?.valid);
  const applies = successful("jumpstart_apply_model");
  check("preview-before-apply", applies.length > 0 && applies.every((apply) => previews.some((preview) => preview.result.previewId === apply.args.previewId && preview.sequence < apply.sequence)), "Every recorded apply must follow its successful preview");
  for (const requirement of task.requires) {
    if (requirement === "undo") check("undo-restores-baseline", session.checkpoints?.undone?.document?.revision === session.baseline.revision && successful("jumpstart_undo").length > 0, "Capture checkpoint 'undone' after restoring the baseline");
    else if (requirement === "images") check("preview-images", previews.some((call) => call.images >= 4 && ["top", "side", "isometric", "section"].every((view) => call.result.images?.some((image) => image.view === view))), "Actual top, side, isometric and section images must be returned");
    else if (requirement === "retry") {
      const retry = applies.some((call, i) => applies.slice(0, i).some((prior) => prior.args.previewId === call.args.previewId && prior.result.revision === call.result.revision));
      check("idempotent-retry", retry, "Repeat the same successful preview ID and verify its returned revision stays unchanged");
    } else if (requirement === "stale") check("stale-rejected", calls.some((call) => call.name === "jumpstart_apply_model" && /document changed|changed after preview/i.test(call.error || "")), "An outdated preview must be rejected by the server");
    else if (requirement === "rejected-request") check("invalid-request-preserves-document", calls.some((call) => (call.error || call.result?.valid === false) && call.beforeRevision === call.afterRevision), "Record an actual rejected request and unchanged live revision");
    else if (requirement === "reopen") check("save-reopen", session.checkpoints?.reopened?.document?.revision === candidate?.document?.revision && successful("jumpstart_save_document").length > 0 && successful("jumpstart_reopen_document").length > 0, "Requires recorded native save/open operations and a matching 'reopened' checkpoint");
    else if (requirement === "parameters") check("persistent-parameters", Array.isArray(candidate?.document?.parametricModels) && candidate.document.parametricModels.length > 0, "Named parameters must appear in live document readback");
    else if (requirement === "channels") {
      const inspection = successful("jumpstart_inspect_geometry").filter((call) => call.result?.revision === candidate?.document?.revision);
      const channelCheck = inspection.flatMap((call) => (call.result?.checks || []).map((result) => ({ result, requested: call.args.checks?.find((entry) => entry.id === result.id) }))).find(({ result, requested }) => result.pass === true && requested?.kind === "channels" && requested.expected?.count === task.channelRequirements.count && requested.expected?.width === task.channelRequirements.width && requested.expected?.depth === task.channelRequirements.depth);
      check("channels-measured", !!channelCheck, "Live section measurements must independently verify count, width and depth on the candidate revision");
      const measured = channelCheck?.result?.measured;
      check("channel-dimensions-independent", measured?.count === task.channelRequirements.count && near(measured?.width, task.channelRequirements.width) && near(measured?.depth, task.channelRequirements.depth), { expected: task.channelRequirements, measured });
      const spacings = measured?.spacings;
      check("channel-spacing-uniform", Array.isArray(spacings) && spacings.length === task.channelRequirements.count - 1 && spacings.every((spacing) => spacing > 0 && near(spacing, spacings[0], 0.05)), { measured: spacings, tolerance: 0.05 });
      check("channels-open-symmetric", measured?.openEnds === true && measured?.symmetric === true, "Section measurements must establish both open ends and symmetry; unreported means unverified");
      const baselineInspection = successful("jumpstart_inspect_geometry").find((call) => call.result?.revision === session.baseline.revision);
      const baselineFloor = baselineInspection?.result?.checks?.find((entry) => entry.measured?.floor !== undefined)?.measured.floor;
      check("floor-preserved", near(measured?.floor, baselineFloor, 0.05), { baseline: baselineFloor, candidate: measured?.floor, tolerance: 0.05 });
    } else if (requirement === "corrected-depth") {
      const inspections = successful("jumpstart_inspect_geometry").filter((call) => call.result?.revision === candidate?.document?.revision);
      const channelMeasurements = inspections.flatMap((call) => call.result?.checks || []).map((entry) => entry.measured).filter(Boolean);
      check("corrected-depth-and-floor", channelMeasurements.some((measured) => near(measured.depth, 3, 0.05) && measured.floor >= 1.95), "Actual corrected geometry must have 3 mm channel depth and at least 2 mm floor");
    } else if (requirement === "tray-sections") {
      const inspections = successful("jumpstart_inspect_geometry").filter((call) => call.result?.revision === candidate?.document?.revision);
      const samples = inspections.flatMap((call) => call.result?.measurements?.samples || call.result?.samples || []);
      const lengths = (sample) => (sample.intervals || []).map(([a,b]) => b-a);
      const gaps = (sample) => (sample.intervals || []).slice(1).map(([a],i) => a-sample.intervals[i][1]);
      const sampleMatches = (axis, solid, empty) => samples.some((sample) => !sample.ambiguous && sample.axis?.toUpperCase() === axis && lengths(sample).length === solid.length && lengths(sample).every((value,i) => near(value,solid[i],0.05)) && gaps(sample).every((value,i) => near(value,empty[i],0.05)));
      check("tray-walls-divider-compartments", sampleMatches("X", [2,2,2], [25,52]) || sampleMatches("X", [2,2,2], [52,25]), "An X section through the cavities must measure 2 mm walls/divider and 25/52 mm clear lengths");
      check("tray-short-axis-walls", sampleMatches("Y", [2,2], [53]), "A Y section through a cavity must measure 2 mm walls and 53 mm clearance");
      check("tray-floor-and-height", sampleMatches("Z", [2], []) && sampleMatches("Z", [12], []), "Vertical samples must establish a 2 mm floor and a 12 mm full-height wall or divider");
    } else if (requirement === "grader") gradeProbes(task, candidate?.grader, check);
    else if (requirement === "parameter-resize") gradeParameterResize(task, session, check);
    else if (requirement === "offset-lid-selection") gradeOffsetLidSelection(session, check);
    else if (requirement === "native-mods") gradeNativeMods(task, candidate?.document, check);
    else check(requirement, false, "Not independently measured by this runner yet; plan values and agent claims are not evidence");
  }
  return { taskId: task.id, pass: checks.every((entry) => entry.pass), checks, agentReasoning: "External agent supplied every tool argument; this recorder does not generate plans or score reasoning from model identity", recordedCalls: calls.length };
}

async function boundedJson(path) {
  const bytes = await readFile(path);
  if (bytes.length > MAX_BYTES) throw new Error("JSON file exceeds 32 MiB");
  return JSON.parse(bytes.toString("utf8"));
}
export async function request(endpoint, name, args) {
  const response = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }), signal: AbortSignal.timeout(180000) });
  const text = await response.text();
  if (text.length > MAX_BYTES) throw new Error("MCP response exceeds 32 MiB");
  const envelope = JSON.parse(text);
  if (!response.ok || envelope.error) throw new Error(envelope.error?.message || `HTTP ${response.status}`);
  const result = envelope.result;
  const block = result?.content?.find((entry) => entry.type === "text");
  const value = block ? JSON.parse(block.text) : result;
  if (result?.isError) throw new Error(value?.error || "MCP tool failed");
  const imageBlocks = result?.content?.filter((entry) => entry.type === "image") || [];
  return { value, images: imageBlocks.length, imageBlocks };
}
export async function main(argv) {
  const [command, sessionPath, ...args] = argv;
  if (command === "tasks") { process.stdout.write(`${JSON.stringify(AGENT_TASKS, null, 2)}\n`); return; }
  if (!sessionPath || !["begin", "call", "checkpoint", "finish"].includes(command)) throw new Error("Usage: mcp/benchmarks/agent-runner.mjs tasks | begin SESSION TASK EDITOR_ID | call SESSION TOOL ARGS.json | checkpoint SESSION candidate|resized|reopened|undone | finish SESSION");
  const path = resolve(sessionPath);
  let session;
  const endpoint = process.env.JUMPSTART_MCP_HTTP_URL || "http://127.0.0.1:3210/__mcp/rpc";
  if (command === "begin") {
    const task = agentTask(args[0]);
    if (!args[1]) throw new Error("Explicit editor ID required; this runner never chooses or clears a user's editor");
    const baseline = (await request(endpoint, "jumpstart_get_document", { editorId: args[1], includeGeometry: true })).value;
    if (task.kind !== "edit" && task.id !== "coaster-revision" && (baseline.bodies.length || baseline.sketches.length)) throw new Error("This task requires an empty document; existing models are never overwritten automatically");
    if (task.id === "coaster-revision" && baseline.bodies.length !== 1) throw new Error("Coaster revision needs exactly one baseline model");
    if (task.kind === "edit" && !baseline.bodies.some(b=>b.name===task.targetName)) throw new Error(`Task requires existing ${task.targetName}; the recorder does not create or overwrite a starting model`);
    session = { version: 1, taskId: task.id, request: task.request, editorId: args[1], endpoint, startedAt: new Date().toISOString(), baseline, calls: [], checkpoints: {} };
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, `${JSON.stringify(session, null, 2)}\n`, { flag: "wx" });
    process.stdout.write(`${task.request}\nSession: ${path}\n`); return;
  }
  session = await boundedJson(path);
  const call = async (name, input) => request(session.endpoint, name, ["jumpstart_get_capabilities", "jumpstart_list_editors"].includes(name) ? input : { ...input, editorId: session.editorId });
  if (command === "call") {
    if (!/^jumpstart_[a-z_]+$/.test(args[0] || "")) throw new Error("Expected a named JumpStart MCP tool");
    const input = await boundedJson(args[1]);
    if (input.editorId && input.editorId !== session.editorId) throw new Error("Cannot change editor within a session");
    const before = (await call("jumpstart_get_document", { includeGeometry: false })).value;
    const entry = { sequence: session.calls.length + 1, name: args[0], args: input, beforeRevision: before.revision, at: new Date().toISOString() };
    try {
      const response = await call(args[0], input); entry.result = response.value; entry.images = response.images;
      entry.imagePaths = [];
      for (let i = 0; i < response.imageBlocks.length; i++) {
        const image = response.imageBlocks[i];
        const imagePath = `${path}.call-${entry.sequence}.view-${i}.${image.mimeType === "image/png" ? "png" : "jpg"}`;
        await writeFile(imagePath, Buffer.from(image.data, "base64")); entry.imagePaths.push(imagePath);
      }
    }
    catch (error) { entry.error = error.message; }
    entry.afterRevision = (await call("jumpstart_get_document", { includeGeometry: false })).value.revision;
    session.calls.push(entry);
    process.stdout.write(`${JSON.stringify(entry)}\n`);
  } else if (command === "checkpoint") {
    const task = agentTask(session.taskId);
    const stage = args[0] === "candidate" ? task : args[0] === "resized" ? task.resized : undefined;
    if (!stage && !["reopened", "undone"].includes(args[0])) throw new Error("Unknown checkpoint label for this task");
    const document = (await call("jumpstart_get_document", { includeGeometry: true })).value;
    const checkpoint = { document, capturedAt: new Date().toISOString(), traceLength: session.calls.length };
    if (stage) {
      const exported = (await call("jumpstart_export_model", { format: "stl", ...(task.kind === "edit" ? {bodyIds:[document.bodies.find(b=>b.name===task.targetName)?.id]} : {}), name: `agent-${session.taskId}${args[0] === "resized" ? "-resized" : ""}` })).value;
      const bytes = await readFile(join(ROOT, "exports", basename(exported.path)));
      checkpoint.stl = inspectStl(bytes); checkpoint.export = exported;
      checkpoint.stl.sha256 = createHash("sha256").update(bytes).digest("hex");
      if (stage.grader) checkpoint.grader = await measureGrader(stage, document, async (name, input) => (await call(name, input)).value);
    }
    session.checkpoints[args[0]] = checkpoint;
    process.stdout.write(`${JSON.stringify({ checkpoint: args[0], revision: document.revision })}\n`);
  } else {
    const report = evaluateSession(session);
    report.traceSha256 = digest(session);
    await writeFile(`${path}.report.json`, `${JSON.stringify(report, null, 2)}\n`);
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    if (!report.pass) process.exitCode = 1;
    return;
  }
  await writeFile(path, `${JSON.stringify(session, null, 2)}\n`);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).catch((error) => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
