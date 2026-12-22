import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeZip } from "../../src/util.js";

test("stdio MCP discovery and localhost registration work through mcp/server/server.mjs", { timeout: 15000 }, async (t) => {
  const entry = "mcp/server/server.mjs";
  const imports = await mkdtemp(join(tmpdir(), "jumpstart-print-project-"));
  const settings = { printer_model: "Bambu Lab X2D", print_settings_id: "0.20mm Standard @BBL X2D", filament_settings_id: ["Bambu PETG Basic"], nozzle_temperature: ["250"], machine_start_gcode: "G28" };
  const project = makeZip([{ name: "Metadata/project_settings.config", data: new TextEncoder().encode(JSON.stringify(settings)) }]);
  await writeFile(join(imports, "test-project.3mf"), Buffer.from(await project.arrayBuffer()));
  const child = spawn(process.execPath, [entry], {
    cwd: new URL("../..", import.meta.url),
    env: { ...process.env, JUMPSTART_MCP_PORT: "0", JUMPSTART_MCP_IMPORT_DIR: imports, JUMPSTART_MCP_ALL_TOOLS: "1" },
    stdio: ["pipe", "pipe", "pipe"],
  });
  const lines = createInterface({ input: child.stdout });
  const output = [];
  const waiting = [];
  lines.on("line", (line) => {
    const next = waiting.shift();
    if (next) next(JSON.parse(line));
    else output.push(line);
  });
  let stderr = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => { stderr += chunk; });

  const readMessage = () => output.length ? Promise.resolve(JSON.parse(output.shift())) : new Promise((resolve) => waiting.push(resolve));
  const send = async (message) => {
    const response = readMessage();
    child.stdin.write(`${JSON.stringify(message)}\n`);
    return response;
  };

  try {
    const discover = await send({ jsonrpc: "2.0", id: 1, method: "server/discover", params: {} });
    assert.ok(discover.result.supportedVersions.includes("2026-07-28"));
    assert.deepEqual(discover.result.capabilities, { tools: {} });

    const listing = await send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
    const names = listing.result.tools.map((tool) => tool.name);
    assert.deepEqual(names, [
      "jumpstart_list_imports",
      "jumpstart_get_outline",
      "jumpstart_inspect_print_project",
      "jumpstart_get_filament_reference",
      "jumpstart_list_editors",
      "jumpstart_get_document",
      "jumpstart_list_minirack_parts",
      "jumpstart_preview_minirack_part",
      "jumpstart_preview_model",
      "jumpstart_preview_resize_body",
      "jumpstart_apply_model",
      "jumpstart_undo",
      "jumpstart_export_model",
      "jumpstart_preview_new_document",
      "jumpstart_get_capabilities",
      "jumpstart_preview_parameters",
      "jumpstart_inspect_geometry",
      "jumpstart_select_geometry",
      "jumpstart_save_document",
      "jumpstart_reopen_document",
      "jumpstart_export_project",
      "jumpstart_list_section_notes",
      "jumpstart_render_note_view",
      "jumpstart_preview_feature_edit",
      "jumpstart_preview_native_parameters",
      "jumpstart_preview_lathe",
      "jumpstart_start_tutorial",
      "jumpstart_get_tutorial_status",
      "jumpstart_render_drawing",
      "jumpstart_export_drawing",
    ]);
    const catalog = await send({ jsonrpc: "2.0", id: 43, method: "tools/call", params: { name: "jumpstart_list_minirack_parts", arguments: {} } });
    const parts = catalog.result.structuredContent.parts;
    assert.deepEqual(parts.map(({ id, qty }) => [id, qty]), [["corner-column", 4], ["corner-cap", 1], ["corner-cap-top", 1]]);
    const partPreview = listing.result.tools.find(tool => tool.name === "jumpstart_preview_minirack_part");
    // Any rack part id the panel copies (resolved in the editor against the design's rack); catalog ids
    // pass the pattern, a path never does.
    const partIdPattern = new RegExp(partPreview.inputSchema.properties.partId.pattern);
    assert.ok(parts.every(part => partIdPattern.test(part.id)) && ["tray-flexMini", "shell-left-0", "corner-lid"].every(id => partIdPattern.test(id)));
    assert.equal(partIdPattern.test("../other.step"), false);
    assert.ok(partPreview.inputSchema.required.includes("expectedRevision"));
    const invalidPart = await send({ jsonrpc: "2.0", id: 44, method: "tools/call", params: { name: partPreview.name, arguments: { partId: "../other.step", expectedRevision: "test" } } });
    assert.equal(invalidPart.result.isError, true);
    assert.equal(listing.result.tools.find(tool => tool.name === "jumpstart_inspect_print_project").annotations.readOnlyHint, true);
    const assets = await send({ jsonrpc: "2.0", id: 41, method: "tools/call", params: { name: "jumpstart_list_imports", arguments: {} } });
    const [asset] = JSON.parse(assets.result.content[0].text).assets;
    const inspected = await send({ jsonrpc: "2.0", id: 42, method: "tools/call", params: { name: "jumpstart_inspect_print_project", arguments: { assetId: asset.assetId } } });
    const value = inspected.result.structuredContent;
    assert.equal(value.status, "read");
    assert.equal(value.settings.printer.printer_model, "Bambu Lab X2D");
    assert.deepEqual(value.settings.filament.nozzle_temperature, ["250"]);
    assert.ok(!JSON.stringify(value).includes("G28"));
    assert.equal(listing.result.tools.find((tool) => tool.name === "jumpstart_preview_model").inputSchema.properties.plan.type, "object");
    assert.equal(listing.result.tools.find((tool) => tool.name === "jumpstart_preview_model").inputSchema.properties.plan.properties.primitives.items.properties.kind.enum.includes("tube"), true);
    const profileVariants = listing.result.tools.find((tool) => tool.name === "jumpstart_preview_model").inputSchema.properties.plan.properties.sketches.items.properties.profile.oneOf;
    const contour = profileVariants.find((profile) => profile.properties.type.const === "contour");
    assert.ok(contour);
    assert.deepEqual(contour.properties.segments.items.oneOf.map((segment) => segment.properties.type.const), ["line", "arc", "spline"]);
    const operationVariants = listing.result.tools.find(tool => tool.name === "jumpstart_preview_model").inputSchema.properties.plan.properties.operations.items.oneOf;
    assert.equal(operationVariants.length, 18);
    assert.ok(operationVariants.some(operation => operation.properties.type.const === "addInstance"));
    const revolute = operationVariants.find(operation => operation.properties.type.const === "addJoint");
    assert.deepEqual(revolute.required, ["id", "type", "bodyId", "origin", "axis"]);
    const roleSchema = listing.result.tools.find(tool => tool.name === "jumpstart_preview_model").inputSchema.properties.plan.properties.operations.items.oneOf.find(operation => operation.properties.type.const === "setRole");
    assert.deepEqual(roleSchema.properties.role.enum, ["design", "reference", "hardware"]);
    const exportSchema = listing.result.tools.find(tool => tool.name === "jumpstart_export_model").inputSchema;
    assert.deepEqual(exportSchema.properties.scope.enum, ["printable", "assembly"]);
    assert.equal(exportSchema.properties.scope.default, "printable");
    assert.equal(exportSchema.properties.bodyIds.maxItems, 128);
    assert.equal(exportSchema.properties.slicerHandoff.type, "boolean");
    assert.deepEqual(exportSchema.properties.x2dProfile.oneOf.map((v) => v.type), ["boolean", "string"]);
    const importOperation = listing.result.tools.find((tool) => tool.name === "jumpstart_preview_model").inputSchema.properties.plan.properties.operations.items.oneOf.find((operation) => operation.properties.type.const === "import");
    assert.equal(importOperation.properties.assetId.pattern, "^[a-f0-9]{64}$");
    assert.equal(importOperation.properties.units.description.includes("Required for STL"), true);
    assert.equal(listing.result.tools.find((tool) => tool.name === "jumpstart_preview_model").inputSchema.properties.plan.properties.operations.items.oneOf.some((operation) => operation.properties.type.const === "gear"), true);
    const publishedKnurl = listing.result.tools.find((tool) => tool.name === "jumpstart_preview_model").inputSchema.properties.plan.properties.operations.items.oneOf.find((operation) => operation.properties.type.const === "knurl");
    assert.deepEqual(Object.keys(publishedKnurl.properties), ["type"]);
    assert.match(publishedKnurl.description, /schemaPaths \["plan\.operations\.knurl"\]/);
    const fragments = await send({ jsonrpc: "2.0", id: 26, method: "tools/call", params: { name: "jumpstart_get_capabilities", arguments: { schemaPaths: ["plan.operations.knurl", "plan.operations.gear"] } } });
    const [knurlSchema, gearSchema] = JSON.parse(fragments.result.content[0].text).schemaFragments.map((entry) => entry.schema);
    assert.deepEqual([knurlSchema.properties.diameter.oneOf[0].minimum, knurlSchema.properties.diameter.oneOf[0].maximum], [6, 150]);
    assert.deepEqual([knurlSchema.properties.grooves.oneOf[0].minimum, knurlSchema.properties.grooves.oneOf[0].maximum], [8, 120]);
    assert.deepEqual(gearSchema.properties.gearType.enum, ["spur", "rack", "bevel"]);
    assert.deepEqual([gearSchema.properties.coneAngle.oneOf[0].minimum, gearSchema.properties.coneAngle.oneOf[0].maximum], [5, 80]);
    assert.match(gearSchema.properties.coneAngle.oneOf[0].description, /mating accuracy is not certified/);
    assert.equal(listing.result.tools.find((tool) => tool.name === "jumpstart_preview_model").inputSchema.properties.plan.properties.operations.items.oneOf.some((operation) => operation.properties.type.const === "mirror"), true);
    assert.equal(listing.result.tools.find((tool) => tool.name === "jumpstart_preview_model").inputSchema.properties.plan.properties.operations.items.oneOf.some((operation) => operation.properties.type.const === "splitBody"), true);
    assert.equal(listing.result.tools.find((tool) => tool.name === "jumpstart_preview_model").inputSchema.properties.plan.properties.operations.items.oneOf.some((operation) => operation.properties.type.const === "featurePattern"), true);
    assert.equal(listing.result.tools.find((tool) => tool.name === "jumpstart_preview_resize_body").inputSchema.properties.size.additionalProperties, false);
    assert.equal(listing.result.tools.length, 30);
    const toolListBytes = Buffer.byteLength(JSON.stringify(listing.result.tools), "utf8");
    t.diagnostic(`Entire tools/list: ${listing.result.tools.length} tools, ${toolListBytes} UTF-8 bytes`);
    // The 94,000-byte budget applies to the default 26-tool listing (see the default tools/list test);
    // the opt-in JUMPSTART_MCP_ALL_TOOLS listing only has to stay bounded.
    assert.ok(toolListBytes < 100_000, `Opt-in tools/list payload is ${toolListBytes} bytes; ceiling is 100,000`);
    for (const type of ["phoneCradle", "pathPattern", "pocket"]) {
      assert.equal(operationVariants.some(operation => operation.properties.type.const === type), false);
      const rejected = await send({ jsonrpc: "2.0", id: 45, method: "tools/call", params: { name: "jumpstart_preview_model", arguments: { expectedRevision: "test", plan: { operations: [{ id: "removed", type }] } } } });
      assert.equal(rejected.result.isError, true);
    }
    assert.equal(Object.hasOwn(listing.result.tools.find(tool => tool.name === "jumpstart_inspect_geometry").inputSchema.properties, "frame"), false);
    const byName = Object.fromEntries(listing.result.tools.map((tool) => [tool.name, tool]));
    assert.ok(listing.result.tools.every((tool) => tool.annotations?.openWorldHint === (tool.name === "jumpstart_get_filament_reference") && typeof tool.annotations.readOnlyHint === "boolean"));
    // apply: true lets a preview commit, so previews are no longer read-only.
    for (const name of Object.keys(byName).filter((name) => name.startsWith("jumpstart_preview_"))) {
      assert.deepEqual(byName[name].annotations, { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }, name);
      assert.equal(byName[name].inputSchema.properties.apply.type, "boolean", name);
      assert.match(byName[name].inputSchema.properties.apply.description, name === "jumpstart_preview_model" ? /^Default false/ : /jumpstart_preview_model\.apply/, name);
    }
    assert.equal(byName.jumpstart_select_geometry.annotations.readOnlyHint, true);
    const fillet = byName.jumpstart_preview_model.inputSchema.properties.plan.properties.operations.items.oneOf.find((operation) => operation.properties.type.const === "modifier").properties.modifier.oneOf.find((variant) => variant.properties.type.const === "fillet");
    assert.deepEqual(fillet.oneOf.map((entry) => entry.required), [["edges"], ["edgeQuery"]]);
    assert.equal(fillet.properties.edgeQuery.type, "object");
    const modifierCall = (modifier) => send({ jsonrpc: "2.0", id: 46, method: "tools/call", params: { name: "jumpstart_preview_model", arguments: { expectedRevision: "test", plan: { primitives: [{ id: "b", kind: "box" }], operations: [{ id: "m", type: "modifier", target: "b", modifier }] } } } });
    const edge = { m: [0, 0, 0], n: [0, 0, 0], t: "LINE" };
    for (const [modifier, pattern] of [
      [{ type: "fillet", radius: 1, edges: [edge], edgeQuery: { axis: "Z" } }, /exactly one of edges or edgeQuery/],
      [{ type: "chamfer", distance: 1 }, /exactly one of edges or edgeQuery/],
      [{ type: "offset", distance: 1, faces: [{ c: [0, 0, 0], t: "PLANE" }], faceQuery: { type: "PLANE" } }, /exactly one of faces or faceQuery/],
      [{ type: "shell", thickness: 1, faceQuery: {} }, /property count outside limits/],
      [{ type: "fillet", radius: 1, edgeQuery: { kind: "edge" } }, /unknown property kind/],
    ]) {
      const rejected = await modifierCall(modifier);
      assert.equal(rejected.result.isError, true, JSON.stringify(modifier));
      assert.match(rejected.result.content[0].text, pattern, JSON.stringify(modifier));
    }
    const contract = await send({ jsonrpc: "2.0", id: 47, method: "tools/call", params: { name: "jumpstart_preview_model", arguments: { expectedRevision: "test", plan: { name: "Contract", primitives: [{ id: "b", kind: "box", parameters: { w: 10, d: 10, h: 10 } }] }, requirements: { bodyCount: 1, contract: { mode: "clear" } } } } });
    assert.equal(contract.result.isError, true);
    assert.match(contract.result.content[0].text, /unknown property contract/);
    assert.deepEqual(byName.jumpstart_apply_model.annotations, { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false });
    assert.equal(byName.jumpstart_undo.annotations.destructiveHint, true);
    const primitive = byName.jumpstart_preview_model.inputSchema.properties.plan.properties.primitives.items.properties;
    const { primitiveParameterKeys } = await import("../shared/primitives.js");
    assert.deepEqual(Object.keys(primitiveParameterKeys()).sort(), [...primitive.kind.enum].sort());
    for (const keys of Object.values(primitiveParameterKeys())) for (const key of keys) assert.ok(primitive.parameters.properties[key], key);
    assert.match(primitive.parameters.description, /cone: w,d,h,top;/);
    assert.deepEqual(Object.keys(byName).filter((name) => byName[name].outputSchema), ["jumpstart_inspect_print_project", "jumpstart_list_editors", "jumpstart_list_minirack_parts", "jumpstart_apply_model", "jumpstart_undo", "jumpstart_export_model", "jumpstart_save_document", "jumpstart_export_drawing"]);
    assert.equal(byName.jumpstart_render_drawing.annotations.readOnlyHint, true);
    assert.equal(byName.jumpstart_render_note_view.annotations.readOnlyHint, true);
    assert.equal(byName.jumpstart_render_note_view.inputSchema.properties.noteId.type, "integer");
    assert.equal(byName.jumpstart_render_drawing.inputSchema.properties.requirements, undefined);
    assert.ok(byName.jumpstart_undo.inputSchema.properties.expectedRevision.description);
    assert.equal(byName.jumpstart_get_document.inputSchema.properties.bodyIds.description.startsWith("Return these"), true);
    const unknownTool = await send({ jsonrpc: "2.0", id: 22, method: "tools/call", params: { name: "jumpstart_invented", arguments: {} } });
    assert.equal(unknownTool.error.code, -32602);
    const editorList = await send({ jsonrpc: "2.0", id: 23, method: "tools/call", params: { name: "jumpstart_list_editors", arguments: {} } });
    assert.deepEqual(editorList.result.structuredContent, JSON.parse(editorList.result.content[0].text));
    const wrongModifier = await send({ jsonrpc: "2.0", id: 24, method: "tools/call", params: { name: "jumpstart_preview_model", arguments: { plan: { name: "x", operations: [{ id: "m", type: "modifier", target: "b", modifier: { type: "hole", at: [{ p: [0, 0, 0], n: [0, 0, 1] }], diameter: 3, dept: 4 } }] } } } });
    assert.match(JSON.parse(wrongModifier.result.content[0].text).error, /^arguments\.plan\.operations\[0\]\.modifier: unknown property dept; allowed: type, at, diameter.* \(does not match an allowed input shape for type hole\)$/);
    const holeOperation = await send({ jsonrpc: "2.0", id: 25, method: "tools/call", params: { name: "jumpstart_preview_model", arguments: { plan: { name: "x", operations: [{ id: "h", type: "hole" }] } } } });
    assert.match(JSON.parse(holeOperation.result.content[0].text).error, /type must be one of .*modifier.*; hole is a modifier\.modifier\.type/);
    assert.ok(listing.result.tools.find((tool) => tool.name === "jumpstart_preview_model").inputSchema.$defs.expr);
    assert.equal(listing.result.tools.find((tool) => tool.name === "jumpstart_preview_model").inputSchema.properties.requirements.additionalProperties, false);
    assert.equal(listing.result.tools.find((tool) => tool.name === "jumpstart_preview_lathe").inputSchema.properties.requirements.properties, undefined);
    const fullRequirements = await send({ jsonrpc: "2.0", id: 19, method: "tools/call", params: { name: "jumpstart_preview_lathe", arguments: { expectedRevision: "r1", requirements: { script: "bad" }, plan: {} } } });
    assert.equal(fullRequirements.result.isError, true);
    assert.match(JSON.parse(fullRequirements.result.content[0].text).error, /requirements/);
    const invalid = await send({ jsonrpc: "2.0", id: 20, method: "tools/call", params: { name: "jumpstart_preview_parameters", arguments: { modelId: "x", values: { diameter: -1 }, arbitraryCode: "bad" } } });
    assert.equal(invalid.result.isError, true);
    const capabilities = await send({ jsonrpc: "2.0", id: 21, method: "tools/call", params: { name: "jumpstart_get_capabilities", arguments: {} } });
    const capabilityData = JSON.parse(capabilities.result.content[0].text);
    assert.equal(capabilityData.schemaVersion, 1);
    assert.equal(capabilityData.limits.importFileBytes, 24 * 1024 * 1024);
    const insertPlan = { expectedRevision: "test", plan: { name: "Measured insert", operations: [{ id: "insert", type: "gridfinity", kind: "insert", pockets: [{ profile: { type: "circle", radius: 5 }, depth: { $expr: "cutDepth" }, clearance: 0.2, referenceBodyId: "reference" }] }] } };
    const insertPreview = await send({ jsonrpc: "2.0", id: 46, method: "tools/call", params: { name: "jumpstart_preview_model", arguments: insertPlan } });
    assert.match(JSON.parse(insertPreview.result.content[0].text).error, /^No JumpStart editor is connected/);
    insertPlan.plan.operations[0].pockets[0].script = "execute";
    const unsafePocket = await send({ jsonrpc: "2.0", id: 47, method: "tools/call", params: { name: "jumpstart_preview_model", arguments: insertPlan } });
    assert.match(JSON.parse(unsafePocket.result.content[0].text).error, /unknown property script/);
    const drawerPocketRef = await send({ jsonrpc: "2.0", id: 48, method: "tools/call", params: { name: "jumpstart_preview_model", arguments: { expectedRevision: "test", plan: { name: "Drawer", operations: [{ id: "drawer", type: "drawerLayout", width: 100, depth: 100, height: 40, bins: [{ id: "b1", x: 0, y: 0, columns: 1, rows: 1, kind: "insert", pockets: [{ profile: { type: "circle", radius: 5 }, depth: 5, clearance: 0.2, referenceBodyId: "ref" }] }] }] } } } });
    assert.match(JSON.parse(drawerPocketRef.result.content[0].text).error, /unknown property referenceBodyId/);
    assert.ok(capabilityData.operations.includes("operator-managed STL/3MF/STEP/STP imports by digest id"));
    assert.equal(capabilityData.operations.some((entry) => /phone cradle|rectangular frame|bound rectangle|path body patterns/.test(entry)), false);

    const portReady = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(`Server did not report its port: ${stderr}`)), 5_000);
      const check = () => {
        const match = /JumpStart MCP app: http:\/\/localhost:(\d+)\//.exec(stderr);
        if (match) { clearTimeout(timeout); resolve(Number(match[1])); }
      };
      child.stderr.on("data", check);
      check();
    });
    const port = await portReady;
    const httpInvalid = await fetch(`http://127.0.0.1:${port}/__mcp/rpc`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 22, method: "tools/call", params: { name: "jumpstart_get_document", arguments: { unexpected: true } } }),
    });
    const rejectedHttp = await httpInvalid.json();
    assert.equal(rejectedHttp.result.isError, true);
    assert.match(JSON.parse(rejectedHttp.result.content[0].text).error, /unknown property/);
    const heartbeat = await fetch(`http://127.0.0.1:${port}/__mcp/heartbeat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ editorId: "test-editor", documentId: "doc-1", documentName: "Test", focused: true }),
    });
    assert.equal(heartbeat.status, 200);
    // The served editor bundle's build id lets an open tab notice it runs an older build.
    const heartbeatBody = await heartbeat.json();
    assert.ok(heartbeatBody.build === undefined || /^[0-9a-f]+-[0-9a-f]+$/.test(heartbeatBody.build));
    const crossOrigin = await fetch(`http://127.0.0.1:${port}/__mcp/heartbeat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://outside.example" },
      body: JSON.stringify({ editorId: "forged", documentId: "doc-2", documentName: "forged" }),
    });
    assert.equal(crossOrigin.status, 403);
    const staticPage = await fetch(`http://127.0.0.1:${port}/?mcp=1`, {
      headers: { "Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document" },
    });
    assert.equal(staticPage.status, 200);
    const shellEtag = staticPage.headers.get("etag");
    assert.ok(shellEtag && shellEtag.startsWith("W/"), `shell should expose a weak ETag, got ${shellEtag}`);
    assert.equal(staticPage.headers.get("vary"), "Accept-Encoding");
    const shell = await staticPage.text();
    assert.match(shell, /<meta name="jumpstart-mcp-bridge" content="1">/);
    const appBundle = shell.match(/<script type="module" src="(app\.[a-f0-9]{12}\.js)"><\/script>/)?.[1];
    assert.ok(appBundle, "shell should reference a content-addressed app bundle");
    const staticRevalidate = await fetch(`http://127.0.0.1:${port}/?mcp=1`, {
      headers: { "If-None-Match": shellEtag, "Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document" },
    });
    assert.equal(staticRevalidate.status, 304);
    assert.equal(staticRevalidate.headers.get("etag"), shellEtag);
    const appJs = await fetch(`http://127.0.0.1:${port}/app.js`, {
      headers: { "Accept-Encoding": "gzip", "Sec-Fetch-Site": "same-origin", "Sec-Fetch-Mode": "no-cors", "Sec-Fetch-Dest": "script" },
    });
    assert.equal(appJs.status, 200);
    const versionedApp = await fetch(`http://127.0.0.1:${port}/${appBundle}`);
    assert.equal(versionedApp.status, 200);
    assert.equal(appJs.headers.get("content-encoding"), "gzip");
    const appEtag = appJs.headers.get("etag");
    assert.ok(appEtag && appEtag.startsWith("W/"));
    await appJs.arrayBuffer();
    const appJsRevalidate = await fetch(`http://127.0.0.1:${port}/app.js`, {
      headers: { "If-None-Match": appEtag, "Accept-Encoding": "gzip", "Sec-Fetch-Site": "same-origin", "Sec-Fetch-Mode": "no-cors", "Sec-Fetch-Dest": "script" },
    });
    assert.equal(appJsRevalidate.status, 304);
    const wasm = await fetch(`http://127.0.0.1:${port}/occt-gz.wasm`, {
      method: "HEAD", headers: { "Accept-Encoding": "gzip", "Sec-Fetch-Site": "same-origin", "Sec-Fetch-Mode": "no-cors", "Sec-Fetch-Dest": "empty" },
    });
    assert.equal(wasm.status, 200);
    assert.equal(wasm.headers.get("content-encoding"), null, "wasm already carries gzip bytes internally");
    assert.ok(wasm.headers.get("content-length"), "non-gzipped responses expose Content-Length");
    const editors = await send({
      jsonrpc: "2.0", id: 3, method: "tools/call",
      params: { name: "jumpstart_list_editors", arguments: {} },
    });
    const result = JSON.parse(editors.result.content[0].text);
    assert.equal(result.editors[0].editorId, "test-editor");
    assert.ok(result.editors[0].lastSeenAt);
    const imports = await send({ jsonrpc: "2.0", id: 32, method: "tools/call", params: { name: "jumpstart_list_imports", arguments: {} } });
    assert.deepEqual(JSON.parse(imports.result.content[0].text).assets, [asset]);
    const badHandoff = await send({ jsonrpc: "2.0", id: 33, method: "tools/call", params: { name: "jumpstart_export_model", arguments: { editorId: "test-editor", format: "stl", slicerHandoff: true } } });
    assert.equal(badHandoff.result.isError, true);
    assert.match(JSON.parse(badHandoff.result.content[0].text).error, /slicerHandoff is only supported for 3mf/);
    const badX2D = await send({ jsonrpc: "2.0", id: 34, method: "tools/call", params: { name: "jumpstart_export_model", arguments: { editorId: "test-editor", format: "stl", x2dProfile: true } } });
    assert.equal(badX2D.result.isError, true);
    assert.match(JSON.parse(badX2D.result.content[0].text).error, /x2dProfile is only supported for 3mf/);

    const sampleThreeMf = Buffer.from(await makeZip([{ name: "3D/3dmodel.model", data: new TextEncoder().encode("<model/>") }]).arrayBuffer());
    const x2dProject = { printer: "Bambu Lab X2D 0.4 nozzle", process: "0.20mm Standard @BBL X2D", filament: "Bambu PLA Basic @BBL X2D 0.4 nozzle", label: "Bambu PLA Basic", bedType: "Textured PEI Plate" };
    const exportCall = send({ jsonrpc: "2.0", id: 35, method: "tools/call", params: { name: "jumpstart_export_model", arguments: { editorId: "test-editor", format: "3mf", name: "handoff-test", slicerHandoff: true, x2dProfile: "Bambu PLA Basic" } } });
    const poll1 = await (await fetch(`http://127.0.0.1:${port}/__mcp/poll`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ editorId: "test-editor" }) })).json();
    assert.equal(poll1.command.action, "export_model");
    assert.equal(poll1.command.params.x2dProfile, "Bambu PLA Basic");
    await fetch(`http://127.0.0.1:${port}/__mcp/result`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ editorId: "test-editor", commandId: poll1.command.id, ok: true, data: { format: "3mf", revision: "rev-1", scope: "printable", bodyIds: ["b1"], roles: [{ id: "b1", role: "design" }], byteLength: sampleThreeMf.length, base64: sampleThreeMf.toString("base64"), x2dProject } }),
    });
    const poll2 = await (await fetch(`http://127.0.0.1:${port}/__mcp/poll`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ editorId: "test-editor" }) })).json();
    assert.equal(poll2.command.action, "export_complete");
    await fetch(`http://127.0.0.1:${port}/__mcp/result`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ editorId: "test-editor", commandId: poll2.command.id, ok: true, data: { notified: true } }),
    });
    const exported = await exportCall;
    assert.equal(exported.result.isError, false);
    const exportedData = exported.result.structuredContent;
    assert.deepEqual(exportedData.x2dProject, x2dProject);
    assert.match(exportedData.slicerHandoff.id, /^[a-f0-9]{48}$/);
    assert.equal(exportedData.slicerHandoff.modelUrl, `http://localhost:${port}/slicer-handoff/${exportedData.slicerHandoff.id}/handoff_test_${exportedData.slicerHandoff.id.slice(0, 6)}.3mf`);
    assert.equal(exportedData.slicerHandoff.macosUrl, `bambustudioopen://${encodeURIComponent(exportedData.slicerHandoff.modelUrl)}`);
    assert.equal(exportedData.slicerHandoff.desktopUrl, `bambustudio://open?file=${encodeURIComponent(exportedData.slicerHandoff.modelUrl)}`);
    const fetched = await fetch(exportedData.slicerHandoff.modelUrl.replace("localhost", "127.0.0.1"));
    assert.equal(fetched.status, 200);
    assert.deepEqual(Buffer.from(await fetched.arrayBuffer()), sampleThreeMf);
    await rm(exportedData.path, { force: true });

    await fetch(`http://127.0.0.1:${port}/__mcp/heartbeat`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ editorId: "second-tab", documentId: "doc-1", documentName: "Same design", focused: true }),
    });
    const multiple = await send({ jsonrpc:"2.0",id:30,method:"tools/call",params:{name:"jumpstart_list_editors",arguments:{}} });
    assert.ok(JSON.parse(multiple.result.content[0].text).editors.every(editor => editor.sameDocumentEditors === 2));
    const ambiguous = await send({ jsonrpc:"2.0",id:31,method:"tools/call",params:{name:"jumpstart_get_document",arguments:{}} });
    assert.equal(ambiguous.result.isError,true);
    assert.match(JSON.parse(ambiguous.result.content[0].text).error,/Multiple.*editorId/);

  } finally {
    child.stdin.end();
    let timer;
    await Promise.race([once(child, "exit"), new Promise((resolve) => { timer = setTimeout(resolve, 3_000); })]);
    clearTimeout(timer);
    if (child.exitCode === null) child.kill("SIGTERM");
    await rm(imports, { recursive: true, force: true });
  }
});

const HIDDEN = { tutorial: ["jumpstart_start_tutorial", "jumpstart_get_tutorial_status"], minirack: ["jumpstart_list_minirack_parts", "jumpstart_preview_minirack_part"] };
async function listTools(flags) {
  const env = { ...process.env, JUMPSTART_MCP_PORT: "0", ...flags };
  for (const key of ["JUMPSTART_MCP_ALL_TOOLS", "JUMPSTART_MCP_TUTORIALS", "JUMPSTART_MCP_MINIRACK"]) if (!flags[key]) delete env[key];
  const child = spawn(process.execPath, ["mcp/server/server.mjs"], { cwd: new URL("../..", import.meta.url), env, stdio: ["pipe", "pipe", "pipe"] });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const send = async (message) => { child.stdin.write(`${JSON.stringify(message)}\n`); return JSON.parse((await lines.next()).value); };
  try {
    await send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1" } } });
    const { tools } = (await send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} })).result;
    const hiddenCall = await send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "jumpstart_list_minirack_parts", arguments: {} } });
    return { names: tools.map((tool) => tool.name), bytes: Buffer.byteLength(JSON.stringify(tools), "utf8"), hiddenCall };
  } finally { child.stdin.end(); child.kill("SIGKILL"); await once(child, "exit"); }
}

test("default tools/list hides tutorial and minirack tools; env flags list them; tools/call still works", { timeout: 15000 }, async () => {
  const plain = await listTools({});
  assert.equal(plain.names.length, 26);
  assert.ok(plain.bytes < 94_000, `Default tools/list payload is ${plain.bytes} bytes; budget is 94,000`);
  for (const name of [...HIDDEN.tutorial, ...HIDDEN.minirack]) assert.equal(plain.names.includes(name), false, name);
  assert.notEqual(plain.hiddenCall.result.isError, true);
  assert.ok(JSON.parse(plain.hiddenCall.result.content[0].text).parts.length > 0);
  assert.equal((await listTools({ JUMPSTART_MCP_ALL_TOOLS: "1" })).names.length, 30);
  const tutorials = (await listTools({ JUMPSTART_MCP_TUTORIALS: "1" })).names;
  assert.equal(tutorials.length, 28);
  assert.ok(HIDDEN.tutorial.every((name) => tutorials.includes(name)) && !tutorials.includes(HIDDEN.minirack[0]));
  const minirack = (await listTools({ JUMPSTART_MCP_MINIRACK: "1" })).names;
  assert.equal(minirack.length, 28);
  assert.ok(HIDDEN.minirack.every((name) => minirack.includes(name)) && !minirack.includes(HIDDEN.tutorial[0]));
});
