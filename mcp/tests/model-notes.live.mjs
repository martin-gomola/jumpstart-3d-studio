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
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });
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
  const dialog = page.getByRole("complementary", { name: "Notes", exact: true });
  const viewport = page.locator("#viewport");
  const [modelBounds, notesBounds] = await Promise.all([viewport.boundingBox(), dialog.boundingBox()]);
  assert.ok(modelBounds.width > 0 && modelBounds.x + modelBounds.width <= notesBounds.x + 1,
    "Notes docks beside the editor viewport");
  assert.equal(await viewport.evaluate(el => Boolean(el.closest("[inert]"))), false);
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
  const fullSection = await cut.getAttribute("viewBox");
  const location = await cut.evaluate(svg => {
    const { x, y, width, height } = svg.viewBox.baseVal;
    const point = [x + width * 0.6, y + height * 0.4];
    const screen = new DOMPoint(...point).matrixTransform(svg.getScreenCTM());
    return { point, x: screen.x, y: screen.y };
  });
  const fit = dialog.getByRole("button", { name: "Fit drawing" });
  const screenPoint = () => cut.evaluate((svg, point) => {
    const { x, y } = new DOMPoint(...point).matrixTransform(svg.getScreenCTM());
    return [x, y];
  }, location.point);
  await page.mouse.move(location.x, location.y);
  await page.mouse.wheel(0, -100);
  await fit.filter({ hasText: "125%" }).waitFor();
  assert.notEqual(await cut.getAttribute("viewBox"), fullSection);
  const screen = await screenPoint();
  assert.ok(Math.hypot(screen[0] - location.x, screen[1] - location.y) < 1, "wheel zoom anchors under the cursor");
  await dialog.getByRole("button", { name: "Text", exact: true }).click();
  await dialog.getByRole("textbox", { name: "Note text" }).fill("Check this section");
  await page.mouse.click(...await screenPoint());
  await dialog.getByText("1 saved note", { exact: false }).waitFor();
  const next = await rpc("jumpstart_list_section_notes", { editorId, bodyId, after: first.nextCursor });
  assert.equal(next.notes.length, 1);
  assert.equal(next.notes[0].anchorKind, "section-plane");
  assert.equal(next.notes[0].text, "Check this section");
  assert.ok(Math.abs(next.notes[0].localPoints[0][0] - location.point[0]) < 0.2);
  assert.ok(Math.abs(next.notes[0].localPoints[0][2] + location.point[1]) < 0.2);
  const renderResponse = await fetch(origin + "/__mcp/rpc", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method: "tools/call", params: { name: "jumpstart_render_note_view", arguments: {
      editorId, expectedRevision: solid.revision, noteId: next.notes[0].noteId,
    } } }),
  });
  const rendered = await renderResponse.json();
  assert.ok(!rendered.error && !rendered.result?.isError, JSON.stringify(rendered.error ?? rendered.result?.content));
  assert.ok(rendered.result.content.some(item => item.type === "image" && item.mimeType === "image/png"), "MCP returns an annotated PNG image");
  await dialog.getByRole("button", { name: "Zoom in", exact: true }).click();
  await fit.filter({ hasText: "156%" }).waitFor();
  await dialog.getByRole("button", { name: "Zoom out", exact: true }).click();
  await fit.filter({ hasText: "125%" }).waitFor();
  await fit.click();
  assert.equal(await cut.getAttribute("viewBox"), fullSection);
  await dialog.getByRole("button", { name: "3D", exact: true }).click();
  const canvas = dialog.getByRole("region", { name: /Interactive 3D preview/ });
  await canvas.waitFor();
  const zoomIn = dialog.getByRole("button", { name: "Zoom in", exact: true });
  const sidebar = dialog.locator("#notes-saved-marks");
  assert.ok((await zoomIn.boundingBox()).y < (await canvas.boundingBox()).y);
  const desktopCanvas = await canvas.boundingBox();
  assert.ok((await sidebar.boundingBox()).x >= desktopCanvas.x + desktopCanvas.width);
  await dialog.getByRole("button", { name: "Hide saved marks", exact: true }).click();
  await sidebar.waitFor({ state: "hidden" });
  assert.ok((await canvas.boundingBox()).width > desktopCanvas.width);
  await dialog.getByRole("button", { name: "Show saved marks", exact: true }).click();
  await sidebar.waitFor();
  const normalZoom = await canvas.screenshot();
  await canvas.dblclick();
  assert.notDeepEqual(await canvas.screenshot(), normalZoom);
  await dialog.getByRole("button", { name: "Reset view", exact: true }).click();
  assert.deepEqual(await canvas.screenshot(), normalZoom);
  await dialog.getByRole("button", { name: "Top view", exact: true }).click();
  await dialog.getByRole("button", { name: "Arrow", exact: true }).click();
  const fitBounds = await canvas.boundingBox();
  await page.mouse.click(fitBounds.x + 5, fitBounds.y + 5);
  await dialog.getByText("Choose a point on the visible surface.", { exact: true }).waitFor();
  await dialog.getByRole("button", { name: "Orbit", exact: true }).click();
  await canvas.dblclick();
  await dialog.getByRole("button", { name: "Arrow", exact: true }).click();
  await dialog.getByRole("textbox", { name: "What should change?" }).fill("Continue the rim around the corner");
  const bounds = await canvas.boundingBox();
  await page.mouse.click(bounds.x + bounds.width / 2 + 20, bounds.y + bounds.height / 2 - 15);
  await dialog.getByText("Saved for MCP.", { exact: true }).waitFor();
  const arrowPage = await rpc("jumpstart_list_section_notes", { editorId, bodyId, sectionId: "view-3d", after: next.nextCursor });
  const [arrow] = arrowPage.notes;
  assert.equal(arrow.kind, "arrow");
  assert.equal(arrow.anchorKind, "surface");
  assert.equal(arrow.revision, solid.revision);
  assert.equal(arrow.localAnchor[2], 20);
  assert.deepEqual(arrow.currentAnchor, arrow.anchor);
  const mark = dialog.locator(`.notes-surface-overlay [data-note-id="${arrow.noteId}"]`);
  const arrowButton = dialog.getByRole("button", { name: `Arrow #${arrow.noteId} · Continue the rim around the corner`, exact: true });
  assert.ok(await sidebar.getByRole("button", { name: `Arrow #${arrow.noteId} · Continue the rim around the corner`, exact: true }).isVisible());
  await mark.waitFor();
  const atTop = await mark.getAttribute("transform");
  await dialog.getByRole("button", { name: "Zoom out", exact: true }).click();
  assert.notEqual(await mark.getAttribute("transform"), atTop);
  await dialog.getByRole("button", { name: "Text", exact: true }).click();
  await dialog.getByRole("textbox", { name: "Note text" }).fill("Inspect top face");
  await canvas.focus();
  await page.keyboard.press("Enter");
  await dialog.getByRole("button", { name: /#\d+ Inspect top face/ }).waitFor();
  const textPage = await rpc("jumpstart_list_section_notes", { editorId, bodyId, sectionId: "view-3d", after: arrowPage.nextCursor });
  assert.equal(textPage.notes[0].text, "Inspect top face");
  assert.equal(textPage.notes[0].localAnchor[2], 20);
  const keyboardMark = dialog.locator(`.notes-surface-overlay [data-note-id="${textPage.notes[0].noteId}"]`);
  assert.ok(await keyboardMark.evaluate(mark => {
    const surface = mark.closest(".ai-preview-canvas").getBoundingClientRect();
    const point = new DOMPoint(0, 0).matrixTransform(mark.getScreenCTM());
    return Math.hypot(point.x - (surface.x + surface.width / 2), point.y - (surface.y + surface.height / 2)) < 2;
  }));
  const target = await mark.evaluate(svg => {
    const point = new DOMPoint(0, 0).matrixTransform(svg.getScreenCTM());
    const hit = document.elementFromPoint(point.x, point.y);
    if (hit?.closest("[data-note-id]") !== svg) {
      throw new Error(`Marker click hit ${hit?.tagName} ${hit?.getAttribute("class")} at ${point.x}, ${point.y}`);
    }
    return [point.x, point.y];
  });
  await page.mouse.click(...target);
  assert.equal(await arrowButton.getAttribute("aria-pressed"), "true");
  await dialog.getByRole("button", { name: "Move point", exact: true }).click();
  await canvas.focus();
  await page.keyboard.press("Enter");
  await dialog.getByText("Changes saved.", { exact: true }).waitFor();
  const relocated = await rpc("jumpstart_list_section_notes", { editorId, bodyId, sectionId: "view-3d", after: textPage.nextCursor });
  const [updatedArrow] = relocated.notes;
  assert.equal(updatedArrow.change, "updated");
  assert.equal(updatedArrow.noteId, arrow.noteId);
  assert.notDeepEqual(updatedArrow.localAnchor, arrow.localAnchor);
  await dialog.getByRole("button", { name: "Copy for AI", exact: true }).click();
  await dialog.getByText("Copied for AI.", { exact: true }).waitFor();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  for (const value of [`noteId ${arrow.noteId}`, bodyId, solid.revision, `[${updatedArrow.localAnchor.join(", ")}]`, "sectionId=view-3d"]) {
    assert.ok(copied.includes(value), `Copy for AI includes ${value}`);
  }
  await canvas.focus();
  for (let i = 0; i < 22; i++) await page.keyboard.press("ArrowDown");
  await mark.waitFor({ state: "hidden" });
  const beforeFocus = await canvas.screenshot();
  await dialog.getByRole("button", { name: "Show on model", exact: true }).click();
  assert.notDeepEqual(await canvas.screenshot(), beforeFocus);
  await mark.waitFor();
  await dialog.getByRole("button", { name: "View", exact: true }).click();
  await dialog.getByRole("button", { name: "3D", exact: true }).click();
  const noteTextButton = dialog.getByRole("button", { name: `#${textPage.notes[0].noteId} Inspect top face`, exact: true });
  await noteTextButton.click();
  await dialog.getByRole("textbox", { name: "Edit note text" }).fill("Check this face");
  await dialog.getByRole("button", { name: "Save text", exact: true }).click();
  const updatedTextButton = dialog.getByRole("button", { name: `#${textPage.notes[0].noteId} Check this face`, exact: true });
  await updatedTextButton.waitFor();
  const textEdit = await rpc("jumpstart_list_section_notes", { editorId, bodyId, sectionId: "view-3d", after: relocated.nextCursor });
  assert.equal(textEdit.notes[0].change, "updated");
  assert.deepEqual(textEdit.notes[0].localAnchor, textPage.notes[0].localAnchor);
  await dialog.getByRole("button", { name: "Delete mark", exact: true }).click();
  await updatedTextButton.waitFor({ state: "hidden" });
  const deletion = await rpc("jumpstart_list_section_notes", { editorId, bodyId, sectionId: "view-3d", after: textEdit.nextCursor });
  assert.equal(deletion.notes[0].change, "deleted");
  await page.setViewportSize({ width: 390, height: 740 });
  await arrowButton.click();
  await sidebar.getByRole("button", { name: "Show on model", exact: true }).click();
  await sidebar.waitFor({ state: "hidden" });
  const narrowZoom = await zoomIn.boundingBox();
  assert.ok(narrowZoom.y >= 0 && narrowZoom.y < (await canvas.boundingBox()).y);
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  await dialog.getByRole("button", { name: "Close Notes" }).click();
  await dialog.waitFor({ state: "hidden" });
  await open.click();
  await dialog.waitFor();
  const moved = await apply({ name: "Move notes fixture", operations: [
    { id: "move", type: "transform", target: bodyId, position: [40, 0, 0], relative: true },
  ] }, solid.revision);
  await dialog.waitFor({ state: "hidden" });
  const afterMove = (await rpc("jumpstart_list_section_notes", { editorId, bodyId })).notes[0];
  assert.equal(afterMove.placementStatus, "current");
  assert.equal(afterMove.sameRevision, false);
  assert.ok(Math.abs(afterMove.currentAnchor[0] - first.notes[0].anchor[0] - 40) < 0.001);
  const [movedArrow] = (await rpc("jumpstart_list_section_notes", { editorId, bodyId, sectionId: "view-3d" })).notes;
  assert.deepEqual(movedArrow.localAnchor, updatedArrow.localAnchor);
  assert.ok(movedArrow.currentAnchor.every((value, axis) =>
    Math.abs(value - (updatedArrow.anchor[axis] + (axis === 0 ? 40 : 0))) < 0.001));
  const edited = await apply({ name: "Edit notes fixture", primitives: [
    { id: "cutter", kind: "box", parameters: { w: 6, d: 6, h: 4 }, position: [50, 0, 18] },
  ], operations: [{ id: "trim", type: "combine", target: bodyId, tool: "cutter", operation: "cut" }] }, moved.revision);
  assert.equal(edited.applied, true);
  const afterEdit = (await rpc("jumpstart_list_section_notes", { editorId, bodyId })).notes[0];
  assert.equal(afterEdit.placementStatus, "geometry-changed");
  assert.equal(afterEdit.currentAnchor, undefined);
  const [staleArrow] = (await rpc("jumpstart_list_section_notes", { editorId, bodyId, sectionId: "view-3d" })).notes;
  assert.equal(staleArrow.placementStatus, "geometry-changed");
  assert.equal(staleArrow.currentAnchor, undefined);
  assert.deepEqual(errors, []);
  console.log("Notes views, section zoom, 3D surface marks, MCP coordinates and stale geometry passed.");
} finally {
  await browser.close();
}
