// Run against a local Studio server: node mcp/tests/model-notes.live.mjs
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const origin = process.argv[2] || "http://localhost:3210";
let rpcId = 0;
async function rpc(name, args) {
  const response = await fetch(origin + "/__mcp/rpc", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method: "tools/call", params: { name, arguments: args } }),
  });
  const { result, error } = await response.json();
  assert.ok(!error && !result?.isError, JSON.stringify(error ?? result?.content));
  return result.structuredContent ?? JSON.parse(result.content[0].text);
}

const previous = new Set((await rpc("jumpstart_list_editors", {})).editors.map(editor => editor.editorId));
const browser = await chromium.launch({ args: ["--enable-webgl", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(origin + "/?mcp=1");
  let editor;
  for (let attempt = 0; attempt < 20 && !editor; attempt++) {
    const listed = await rpc("jumpstart_list_editors", {});
    editor = listed.editors.find(candidate => !previous.has(candidate.editorId) && candidate.connectionState === "listening");
    if (!editor) await new Promise(resolve => setTimeout(resolve, 350));
  }
  assert.ok(editor, "the isolated editor registered");
  const { editorId } = editor;
  async function apply(plan, expectedRevision) {
    const preview = await rpc("jumpstart_preview_model", { editorId, expectedRevision, plan, includeImage: false, includeSelectors: false, includeFeatureTree: false });
    assert.ok(preview.valid, JSON.stringify(preview.errors));
    return rpc("jumpstart_apply_model", { editorId, previewId: preview.previewId });
  }
  const solid = await apply({ name: "Notes fixture", mode: "advanced", primitives: [
    { id: "notes-block", kind: "box", parameters: { w: 40, d: 24, h: 20 }, position: [10, 0, 0] },
  ] }, editor.revision);
  const [bodyId] = solid.bodyIds;
  const open = page.getByRole("button", { name: "Notes", exact: true });
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Notes", exact: true });
  const view = dialog.getByRole("img", { name: "Front view", exact: true });
  await view.locator("image").waitFor();
  await view.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await dialog.getByText("1 saved note", { exact: false }).waitFor();
  const first = await rpc("jumpstart_list_section_notes", { editorId, bodyId });
  assert.equal(first.revision, solid.revision, "drawing did not edit the CAD document");
  assert.equal(first.notes[0].part.bodyId, bodyId);
  assert.equal(first.notes[0].anchorKind, "surface");
  assert.equal(first.notes[0].placementStatus, "current");
  assert.ok(first.notes[0].currentAnchor.every(Number.isFinite));
  await dialog.getByRole("button", { name: "Section", exact: true }).click();
  const cut = dialog.getByRole("img", { name: "Front section", exact: true });
  await cut.waitFor();
  await dialog.getByRole("button", { name: "Text", exact: true }).click();
  await dialog.getByRole("textbox", { name: "Note text" }).fill("Check this section");
  await cut.focus(); await page.keyboard.press("Enter");
  await dialog.getByText("1 saved note", { exact: false }).waitFor();
  const next = await rpc("jumpstart_list_section_notes", { editorId, bodyId, after: first.nextCursor });
  assert.equal(next.notes.length, 1);
  assert.equal(next.notes[0].anchorKind, "section-plane");
  assert.equal(next.notes[0].text, "Check this section");
  await dialog.getByRole("button", { name: "Back to editor" }).click();
  await dialog.waitFor({ state: "hidden" });
  const moved = await apply({ name: "Move notes fixture", operations: [
    { id: "move", type: "transform", target: bodyId, position: [40, 0, 0], relative: true },
  ] }, solid.revision);
  const afterMove = (await rpc("jumpstart_list_section_notes", { editorId, bodyId })).notes[0];
  assert.equal(afterMove.placementStatus, "current");
  assert.equal(afterMove.sameRevision, false);
  assert.ok(Math.abs(afterMove.currentAnchor[0] - first.notes[0].anchor[0] - 40) < 0.001);
  const edited = await apply({ name: "Edit notes fixture", primitives: [
    { id: "cutter", kind: "box", parameters: { w: 6, d: 6, h: 4 }, position: [50, 0, 18] },
  ], operations: [{ id: "trim", type: "combine", target: bodyId, tool: "cutter", operation: "cut" }] }, moved.revision);
  assert.equal(edited.applied, true);
  const afterEdit = (await rpc("jumpstart_list_section_notes", { editorId, bodyId })).notes[0];
  assert.equal(afterEdit.placementStatus, "geometry-changed");
  assert.equal(afterEdit.currentAnchor, undefined);
  assert.deepEqual(errors, []);
  console.log("Independent Notes mode, view and section, MCP coordinates, movement and stale geometry passed.");
} finally {
  await browser.close();
}
