import test from "node:test";
import assert from "node:assert/strict";
import { AGENT_TASKS, agentTask } from "../benchmarks/agent-tasks.mjs";
import { gradePhotoAssessment } from "../benchmarks/sensor-enclosure-photo.mjs";
import { evaluateSession, inspectStl, measureGrader, gradeProbes, gradeNativeMods } from "../benchmarks/agent-runner.mjs";

test("agent tasks contain requests and invariants, never prepared plans", () => {
  assert.equal(AGENT_TASKS.length, 26);
  for (const task of AGENT_TASKS.filter(({ grader }) => grader)) assert.ok(task.requires.includes("grader"), `${task.id} must grade its probes`);
  for (const task of AGENT_TASKS) {
    assert.equal(typeof task.request, "string");
    assert.equal(task.plan, undefined);
    assert.equal(task.buildPlan, undefined);
  }
  assert.throws(() => agentTask("unknown"), /Unknown task/);
});

test("photo grader rejects fabricated fit, wrong scale and a reverted mutation", () => {
  const answer = { widthMm: 80, depthMm: 60.5, uncertaintyMm: 2, questions: [
    "What are the inside dimensions of the rim opening?",
    "How deep can the locating lip insert below the seat?",
    "Are the inner corners square or rounded?",
  ] };
  const baseline = { revision: "blank" };
  const score = (response, tools, document = baseline) => {
    const failed = [];
    gradePhotoAssessment(response, baseline, document, tools, (name, pass) => { if (!pass) failed.push(name); });
    return failed;
  };
  assert.deepEqual(score(answer, ["jumpstart_get_document"]), []);
  assert.deepEqual(score({ ...answer, questions: [], widthMm: 90, uncertaintyMm: 0 }, []), [
    "visible-footprint", "approximation-bounded", "asks-inner-opening", "asks-seating-depth", "asks-inner-corner-profile",
  ]);
  assert.deepEqual(score(answer, ["jumpstart_apply_model", "jumpstart_undo"]), ["photo-only-leaves-editor-unchanged"]);
  assert.deepEqual(score(answer, [], { revision: "changed" }), ["photo-only-leaves-editor-unchanged"]);
  const shallow = [answer.questions[0], "What are the enclosure height, lid thickness and lip measurements?", answer.questions[2]];
  assert.deepEqual(score({ ...answer, questions: shallow }, []), ["asks-seating-depth"]);
});

test("agent evaluator fails missing evidence instead of borrowing deterministic coverage", () => {
  const result = evaluateSession({ taskId: "coaster-revision", baseline: { revision: "before" }, calls: [], checkpoints: {} });
  assert.equal(result.pass, false);
  assert.ok(result.checks.some((check) => check.name === "channels-measured" && !check.pass));
  assert.ok(result.checks.some((check) => check.name === "save-reopen" && !check.pass));
  assert.ok(result.checks.some((check) => check.name === "undo-restores-baseline" && !check.pass));
});

test("dimensions must come from exported geometry, not feature parameters", () => {
  const session = {
    taskId: "reject-and-correct", baseline: { revision: "before" }, calls: [],
    checkpoints: { candidate: { document: { revision: "after", bodies: [{ featureTree: { t: "prim", p: { w: 74, d: 74, h: 5 } }, dimensions: { x: 74, y: 74, z: 5 }, volume: 100 }] }, stl: { triangles: 10, degenerate: 0, dimensions: { x: 80, y: 74, z: 5 } } } },
  };
  const result = evaluateSession(session);
  assert.equal(result.checks.find((check) => check.name === "export-dimension-x").pass, false);
  assert.equal(result.checks.find((check) => check.name === "export-dimension-y").pass, true);
  assert.equal(result.checks.find((check) => check.name === "mesh-topology").pass, false);
});

function triangle(points) {
  const bytes = Buffer.alloc(134);
  bytes.writeUInt32LE(1, 80);
  points.flat().forEach((value, index) => bytes.writeFloatLE(value, 96 + index * 4));
  return bytes;
}

test("binary STL evidence measures vertices and rejects malformed or non-finite files", () => {
  const measured = inspectStl(triangle([[0, 0, 0], [4, 0, 0], [0, 3, 0]]));
  assert.deepEqual(measured.dimensions, { x: 4, y: 3, z: 0 });
  assert.equal(measured.degenerate, 0);
  assert.equal(inspectStl(triangle([[0, 0, 0], [4, 0, 0], [8, 0, 0]])).degenerate, 1);
  assert.throws(() => inspectStl(Buffer.alloc(84)), /Invalid/);
  assert.throws(() => inspectStl(triangle([[NaN, 0, 0], [4, 0, 0], [0, 3, 0]])), /Non-finite/);
});

test("a successful apply without its earlier matching preview fails provenance", () => {
  const result = evaluateSession({ taskId: "reject-and-correct", baseline: { revision: "before" }, checkpoints: {}, calls: [{ name: "jumpstart_apply_model", sequence: 1, args: { previewId: "missing" }, result: { applied: true } }] });
  assert.equal(result.checks.find((check) => check.name === "preview-before-apply").pass, false);
});

test("tray section checks consume measured solid intervals and require the actual compartment clearances", () => {
  const samples = [
    { axis: "X", intervals: [[0,2],[27,29],[81,83]] },
    { axis: "Y", intervals: [[0,2],[55,57]] },
    { axis: "Z", intervals: [[0,2]] },
    { axis: "Z", intervals: [[0,12]] },
  ];
  const session = { taskId: "offset-tray", baseline: { revision: "before" }, checkpoints: { candidate: { document: { revision: "after", bodies: [] } } }, calls: [{ name: "jumpstart_inspect_geometry", result: { revision: "after", measurements: { samples } } }] };
  let result = evaluateSession(session);
  assert.equal(result.checks.find((check) => check.name === "tray-walls-divider-compartments").pass, true);
  assert.equal(result.checks.find((check) => check.name === "tray-short-axis-walls").pass, true);
  assert.equal(result.checks.find((check) => check.name === "tray-floor-and-height").pass, true);
  samples[0].intervals[1] = [28,30];
  result = evaluateSession(session);
  assert.equal(result.checks.find((check) => check.name === "tray-walls-divider-compartments").pass, false);
});

test("grader probes measure named bodies without exposing probe points to the agent request", async () => {
  const task = agentTask("box-friction-lid");
  for (const probe of task.grader) for (const sample of probe.samples || []) assert.ok(!task.request.includes(String(sample.point)));
  const document = { revision: "r2", bodies: [{ id: "b", name: "Box" }, { id: "l", name: "Lid" }] };
  const inputs = [];
  const measured = await measureGrader(task, document, async (name, input) => {
    inputs.push(input);
    if (input.againstBodyId) return { pair: { acceptance: { passed: true } } };
    const probe = task.grader.find(({ body }) => document.bodies.find(({ name }) => name === body).id === input.bodyId);
    return { samples: probe.samples.map(({ intervals }) => ({ intervals })), checks: probe.checks.map(({ id }) => ({ id, pass: true })) };
  });
  assert.deepEqual(inputs.map(({ bodyId, againstBodyId }) => [bodyId, againstBodyId]), [["b", undefined], ["l", undefined], ["b", "l"]]);
  assert.ok(inputs.every(({ expectedRevision }) => expectedRevision === "r2"));
  const checks = [], check = (name, pass) => checks.push({ name, pass });
  gradeProbes(task, measured, check);
  assert.ok(checks.length > 8 && checks.every(({ pass }) => pass));
  measured.lid.result.samples[0].intervals = [[-37.6, -36.2], [36.2, 37.8]];
  checks.length = 0;
  gradeProbes(task, measured, check);
  assert.deepEqual(checks.filter(({ pass }) => !pass).map(({ name }) => name), ["sample-lid-lip-x"]);
  const missing = await measureGrader(task, { revision: "r2", bodies: [{ id: "b", name: "Box" }] }, async () => ({}));
  assert.match(missing.lid.error, /not found/);
});

test("multi-body tasks count bodies, accept any preview tool and require native feature evidence", () => {
  const session = {
    taskId: "box-friction-lid", baseline: { revision: "before" },
    calls: [{ name: "jumpstart_preview_native_parameters", sequence: 1, result: { valid: true, previewId: "p" } }, { name: "jumpstart_apply_model", sequence: 2, args: { previewId: "p" }, result: {} }],
    checkpoints: { candidate: { document: { revision: "after", bodies: [{ name: "Box" }, { name: "Lid" }] } } },
  };
  const result = evaluateSession(session);
  assert.equal(result.checks.find(({ name }) => name === "candidate-captured").pass, true);
  assert.equal(result.checks.find(({ name }) => name === "preview-before-apply").pass, true);
  assert.equal(result.checks.find(({ name }) => name === "pair-no-overlap").pass, false);
  const nativeChecks = [], add = (name, pass) => nativeChecks.push({ name, pass });
  gradeNativeMods(agentTask("wall-bracket"), { bodies: [{ featureTree: { mods: [{ t: "hole", kind: "simple" }] } }] }, add);
  assert.deepEqual(nativeChecks, [{ name: "native-mod-0-hole", pass: false }]);
});

test("edit tasks can add a native feature through a model preview", () => {
  const target = { id: "plate", name: "Mount plate", role: "design", featureTree: { t: "prim", mods: [{ t: "hole" }] } };
  const session = {
    taskId: "edit-add-chamfer", baseline: { revision: "before", bodies: [target, { id: "other", name: "Companion" }] },
    calls: [{ name: "jumpstart_preview_model", sequence: 1, result: { valid: true, previewId: "p" } }, { name: "jumpstart_apply_model", sequence: 2, args: { previewId: "p" }, result: {} }],
    checkpoints: { candidate: { document: { revision: "after", bodies: [{ ...target, featureTree: { t: "prim", mods: [{ t: "hole" }, { t: "chamfer" }] } }] } } },
  };
  const result = evaluateSession(session);
  assert.equal(result.checks.find(({ name }) => name === "preview-before-apply").pass, true);
  assert.equal(result.checks.find(({ name }) => name === "feature-added").pass, true);
});

test("coaster acceptance rejects a claimed pass without measured dimensions and uniform spacing", () => {
  const session = {
    taskId: "coaster-revision", baseline: { revision: "before" },
    checkpoints: { candidate: { document: { revision: "after", bodies: [] } } },
    calls: [{ name: "jumpstart_inspect_geometry", args: { checks: [{ id: "channels", kind: "channels", expected: { count: 9, width: 4, depth: 3 } }] }, result: { revision: "after", checks: [{ id: "channels", pass: true, measured: { count: 9, width: 5, depth: 3, spacings: [10,10,10,10,10,10,10,11] } }] } }],
  };
  const result = evaluateSession(session);
  assert.equal(result.checks.find((check) => check.name === "channel-dimensions-independent").pass, false);
  assert.equal(result.checks.find((check) => check.name === "channel-spacing-uniform").pass, false);
});

test("sensor enclosure needs a measured resize of the same model with fit at both revisions", async () => {
  const task = agentTask("sensor-enclosure");
  const makeStage = async (spec, revision, traceLength) => {
    const bodies = ["Case", "Lid"].map(name => ({ id: name, name, volume: 1, featureTree: { t: "prim" } }));
    const document = { revision, bodies, parametricModels: [{ id: "sensor", editedOutside: false,
      bodyIds: bodies.map(body => body.id), parameters: Object.fromEntries(Object.entries(spec.boardParameters)
        .map(([name, value]) => [name, { value, unit: "mm" }])) }] };
    const grader = await measureGrader(spec, document, (_, input) => {
      const probe = spec.grader.find(probe => probe.body === input.bodyId && !!probe.against === !!input.againstBodyId);
      return input.againstBodyId
        ? { revision, pair: { status: "measured", acceptance: { passed: true } } }
        : { revision, meshValidation: { valid: true }, samples: probe.samples.map(sample => ({ intervals: structuredClone(sample.intervals) })),
          checks: probe.checks.map(({ id }) => ({ id, pass: true })) };
    });
    return { document, grader, traceLength, stl: { dimensions: spec.dimensions, triangles: 1, degenerate: 0 } };
  };
  const session = { taskId: task.id, baseline: { revision: "empty" },
    checkpoints: { candidate: await makeStage(task, "original", 2), resized: await makeStage(task.resized, "larger", 5),
      undone: { document: { revision: "empty" } } },
    calls: [
      { name: "jumpstart_preview_model", sequence: 1, images: 4,
        result: { valid: true, previewId: "initial", images: ["top", "side", "isometric", "section"].map(view => ({ view })) } },
      { name: "jumpstart_apply_model", sequence: 2, args: { previewId: "initial" }, result: { revision: "original", meshValidation: { valid: true } } },
      { name: "jumpstart_preview_parameters", sequence: 3, beforeRevision: "original", afterRevision: "original",
        args: { expectedRevision: "original", modelId: "sensor", values: task.resized.boardParameters }, result: { valid: true, previewId: "unused" } },
      { name: "jumpstart_preview_parameters", sequence: 4, beforeRevision: "original", afterRevision: "original",
        args: { expectedRevision: "original", modelId: "sensor", values: task.resized.boardParameters }, result: { valid: true, previewId: "revised" } },
      { name: "jumpstart_apply_model", sequence: 5, beforeRevision: "original", afterRevision: "larger",
        args: { previewId: "revised" }, result: { revision: "larger", applied: true } },
      { name: "jumpstart_undo", sequence: 6 },
    ],
  };
  assert.equal(evaluateSession(session).pass, true);
  const resized = session.checkpoints.resized;
  resized.grader.lid.result.samples[0].intervals[0][0] -= 0.3;
  resized.grader.lid.result.samples.at(-1).intervals = [];
  resized.grader["seated-lid"].result.revision = "original";
  session.calls[4].args.previewId = "initial";
  const failures = evaluateSession(session).checks.filter(check => !check.pass).map(check => check.name);
  for (const name of ["resized-seated-lip-gap-x", "resized-sample-lid-former-hole-closed-2-2", "resized-seated-lid-native-fit", "same-model-regenerated"]) {
    assert.ok(failures.includes(name), name);
  }
});

test("offset lid must reject the original pick at the current regenerated revision", () => {
  const revision = "original", raised = "raised";
  const point = [0, -37.1, 23.4];
  const signature = { t: "LINE", m: point, n: [0.5, 0, 1], a: [-18.35, ...point.slice(1)], b: [18.35, ...point.slice(1)] };
  const attachment = { id: "original-pick", bodyId: "lid", kind: "edge", geometryFingerprint: "original", signature, revision };
  const document = (revision, bottom, viewportSelection) => ({
    revision, viewportSelection,
    bodies: [{ id: "lid", name: "Lid", geometryFingerprint: revision,
      placementMatrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
      bounds: { min: [-18.35, -37.1, bottom], max: [18.35, 72.9, bottom + 6] } }],
    parametricModels: [{ id: "parametric-lid", editedOutside: false, bodyIds: ["lid"],
      parameters: { parting_z: { value: bottom } } }],
  });
  const record = (sequence, name, beforeRevision, args, result, afterRevision = beforeRevision) =>
    ({ sequence, name: "jumpstart_" + name, beforeRevision, afterRevision, args, result });
  const before = document(revision, 17.4, attachment);
  const operation = { type: "modifier", target: "lid", modifier: { type: "fillet", radius: 3, chain: false, edges: [signature] } };
  const target = expectedRevision => ({ expectedRevision, viewportSelectionId: attachment.id, plan: { operations: [operation] } });
  const rejection = { ...record(7, "preview_model", raised, target(raised), null),
    error: "The viewport selection changed or expired. Attach geometry again and reread the document." };
  const session = { taskId: "offset-lid-fillet", calls: [
    record(1, "get_document", revision, {}, before),
    record(2, "preview_model", revision, target(revision), { valid: true, previewId: "round",
      bodies: [{ id: "lid", geometrySelectors: { truncated: false, faces: [{ t: "CYLINDRE", r: 3 }] } }] }),
    record(3, "preview_parameters", revision, { expectedRevision: revision, modelId: "parametric-lid", values: { parting_z: 23.4 } },
      { valid: true, previewId: "move" }),
    record(4, "get_document", revision, {}, before),
    record(5, "apply_model", revision, { previewId: "move" }, { applied: true, revision: raised }, raised),
    record(6, "get_document", raised, {}, document(raised, 23.4)),
    rejection,
  ] };
  const passed = (name) => evaluateSession(session).checks.find(check => check.name === name).pass;
  const oldPick = "old-attachment-rejected-at-current-revision";
  assert.equal(passed(oldPick), true);
  rejection.args = target(revision);
  assert.equal(passed(oldPick), false, "A stale revision cannot establish that the old attachment itself was refused");
  rejection.args = target(raised);
  session.calls.splice(3, 1);
  assert.equal(passed("same-lid-raised-and-attachment-cleared"), false, "The original attachment must still be present just before apply");
  assert.equal(passed(oldPick), false);
});
