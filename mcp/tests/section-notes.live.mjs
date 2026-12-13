// Run against a local Studio server: node mcp/tests/section-notes.live.mjs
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
  await rpc("jumpstart_save_document", { editorId, expectedRevision: editor.revision });
  async function openSection(label) {
    await page.locator("#ai-status").click();
    await page.getByRole("tab", { name: "Create", exact: true }).click();
    await page.getByRole("button", { name: "Mini rack", exact: true }).click();
    const categories = page.getByRole("group", { name: "Part category" });
    await categories.getByRole("button", { name: "Trays", exact: true }).click();
    assert.equal(await page.getByRole("list", { name: "Structure", exact: true }).count(), 0);
    await page.getByRole("list", { name: "Trays" }).getByRole("button", { name: /Mean Well LRS-75-5.*tray-/ }).click();
    await page.getByRole("button", { name: label, exact: true }).click();
    const selection = page.getByRole("region", { name: "Selection", exact: true });
    const details = selection.getByRole("button", { name: "Details", exact: true });
    const verify = selection.getByRole("button", { name: "Verify print", exact: true });
    assert.equal(await verify.isVisible(), false);
    await details.click();
    await verify.waitFor();
    await selection.getByRole("button", { name: "Hide details", exact: true }).click();
    assert.equal(await verify.isVisible(), false);
    assert.equal(await selection.getByRole("button", { name: "Add to plate", exact: true }).isVisible(), true);
    const preview = page.getByRole("img", { name: label, exact: true });
    await preview.waitFor();
    assert.equal(await page.getByRole("group", { name: "Annotation tools" }).count(), 0);
    assert.equal(await preview.locator("[data-note-id]").count(), 0);
    await page.getByRole("button", { name: "Open in Notes" }).click();
    return page.getByRole("complementary", { name: "Notes", exact: true }).getByRole("img", { name: label, exact: true });
  }
  const drawing = await openSection("Brace and support tips");
  const screen = (u, v) => drawing.evaluate((svg, [u, v]) => {
    const { x, y, width, height } = svg.viewBox.baseVal;
    const p = new DOMPoint(x + u * width, y + v * height).matrixTransform(svg.getScreenCTM());
    return { x: p.x, y: p.y };
  }, [u, v]);
  const a = await screen(.4, .45), b = await screen(.54, .62);
  const after = await rpc("jumpstart_list_section_notes", { editorId });
  assert.deepEqual(after.notes, []);
  await page.getByLabel("What should change?").fill("Blend the marked corner");
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
  await page.getByText("1 saved note", { exact: false }).waitFor();
  const first = await rpc("jumpstart_list_section_notes", { editorId, after: after.nextCursor });
  assert.equal(first.notes[0].kind, "arrow");
  assert.equal(first.notes[0].text, "Blend the marked corner");
  assert.equal(first.notes[0].part.id, "tray-lrs75");
  assert.equal(first.notes[0].part.bodyScope, "catalog-preview");
  assert.equal(first.notes[0].revision, first.revision);
  assert.ok(first.notes[0].points.every(p => p[1] === 20.625));
  assert.deepEqual((await rpc("jumpstart_list_section_notes", { editorId, after: first.nextCursor })).notes, []);
  await page.getByRole("button", { name: "Text", exact: true }).click();
  await page.getByLabel("Note text").fill("<b>Blend here</b>");
  const textPoint = await screen(.58, .61);
  await page.mouse.click(textPoint.x, textPoint.y);
  await page.getByText("2 saved notes", { exact: false }).waitFor();
  assert.equal(await drawing.locator("b").count(), 0);
  await page.getByRole("button", { name: "Line", exact: true }).click();
  await drawing.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await page.getByText("3 saved notes", { exact: false }).waitFor();
  await page.getByRole("button", { name: "Highlight", exact: true }).click();
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
  await page.getByText("4 saved notes", { exact: false }).waitFor();
  const more = await rpc("jumpstart_list_section_notes", { editorId, after: first.nextCursor, limit: 2 });
  assert.deepEqual(more.notes.map(n => n.kind), ["text", "line"]);
  assert.equal(more.notes[0].text, "<b>Blend here</b>");
  assert.equal(more.hasMore, true);
  const last = await rpc("jumpstart_list_section_notes", { editorId, after: more.nextCursor });
  assert.deepEqual(last.notes.map(n => n.kind), ["highlight"]);
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await drawing.locator(`[data-note-id="${first.notes[0].noteId}"]`).focus();
  const end = drawing.getByLabel("End handle", { exact: true });
  const handle = await end.boundingBox();
  assert.ok(handle);
  const endX = handle.x + handle.width / 2, endY = handle.y + handle.height / 2;
  await page.mouse.move(endX, endY);
  await page.mouse.down();
  await page.mouse.move(endX + 24, endY - 12, { steps: 4 });
  await page.mouse.up();
  await page.getByText("Changes saved.", { exact: true }).waitFor();
  const edited = await rpc("jumpstart_list_section_notes", { editorId, after: last.nextCursor });
  const [arrow] = edited.notes;
  assert.equal(arrow.noteId, first.notes[0].noteId);
  assert.equal(arrow.change, "updated");
  assert.deepEqual(arrow.points[0], first.notes[0].points[0]);
  assert.notDeepEqual(arrow.points[1], first.notes[0].points[1]);
  const stem = drawing.locator(`[data-note-id="${arrow.noteId}"] .rm-note-hit`);
  const middle = await stem.evaluate(line => {
    const { x, y } = new DOMPoint((line.x1.baseVal.value + line.x2.baseVal.value) / 2,
      (line.y1.baseVal.value + line.y2.baseVal.value) / 2).matrixTransform(line.getScreenCTM());
    return { x, y };
  });
  await page.mouse.move(middle.x, middle.y);
  await page.mouse.down();
  await page.mouse.move(middle.x - 12, middle.y + 14, { steps: 4 });
  await page.mouse.up();
  await page.getByText("Changes saved.", { exact: true }).waitFor();
  const move = await rpc("jumpstart_list_section_notes", { editorId, after: edited.nextCursor });
  assert.equal(move.notes[0].noteId, arrow.noteId);
  assert.ok(arrow.points.every((point, i) => point[0] !== move.notes[0].points[i][0]));
  await drawing.focus();
  await page.keyboard.press("Delete");
  await page.getByText("3 saved notes", { exact: false }).waitFor();
  const deleted = await rpc("jumpstart_list_section_notes", { editorId, after: move.nextCursor });
  assert.deepEqual(deleted.notes.map(({ noteId, change }) => [noteId, change]), [[arrow.noteId, "deleted"]]);
  assert.equal(deleted.notes[0].points, undefined);
  const removeMark = page.getByRole("button", { name: "Delete mark", exact: true });
  await page.getByRole("button", { name: "Arrow", exact: true }).click();
  await removeMark.click();
  await page.getByRole("button", { name: "Select", exact: true, pressed: true }).waitFor();
  assert.deepEqual((await rpc("jumpstart_list_section_notes", { editorId, after: deleted.nextCursor })).notes, []);
  const textMark = drawing.locator(`[data-note-id="${more.notes[0].noteId}"] .rm-note-hit-dot`);
  const textCenter = await textMark.evaluate(circle => {
    const point = new DOMPoint(circle.cx.baseVal.value, circle.cy.baseVal.value).matrixTransform(circle.getScreenCTM());
    return [point.x, point.y];
  });
  await page.mouse.click(...textCenter);
  await page.getByLabel("Edit note text", { exact: true }).waitFor();
  await removeMark.click();
  await page.getByText("2 saved notes", { exact: false }).waitFor();
  const toolbarDeletion = await rpc("jumpstart_list_section_notes", { editorId, after: deleted.nextCursor });
  assert.deepEqual(toolbarDeletion.notes.map(({ noteId, change }) => [noteId, change]), [[more.notes[0].noteId, "deleted"]]);
  const reopened = await rpc("jumpstart_preview_minirack_part", { editorId, partId: first.notes[0].part.id,
    expectedRevision: first.revision, includeImage: false });
  assert.equal(reopened.valid, true);
  assert.equal(reopened.part.assetId, first.notes[0].part.assetId);
  await page.getByRole("button", { name: "Back to Mini rack" }).click();
  await page.getByRole("complementary", { name: "Notes", exact: true }).waitFor({ state: "hidden" });
  assert.equal(await page.getByRole("group", { name: "Annotation tools" }).count(), 0);
  assert.equal(await page.getByRole("button", { name: "Open in Notes" }).evaluate(button => document.activeElement === button), true);
  await page.reload();
  await openSection("Brace and support tips");
  await page.getByText("2 saved notes", { exact: false }).waitFor();
  assert.deepEqual(errors, []);
  console.log("Read-only rack section, Notes dialog and return focus, four annotation tools, MCP cursor and persistence passed.");
} finally {
  await browser.close();
}
