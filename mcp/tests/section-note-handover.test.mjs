import assert from "node:assert/strict";
import test from "node:test";
import { sectionNoteHandover } from "../shared/section-note-handover.js";

const section = { id: "view-X", label: "Left view", kind: "view", axis: "X", offset: 12, pose: "body-local" };

test("model note handover identifies the document part and includes current notes", () => {
  const prompt = sectionNoteHandover({
    model: { name: "Side panel", bodyId: "body-7", documentId: "doc-2", revision: "rev-4", shapeFingerprint: "shape-9" },
    section,
    notes: [
      { noteId: 14, kind: "text", text: "Keep the rib", localPoints: [[2.126, 3, 4]] },
      { noteId: 16, kind: "line", localPoints: [[0, 2.17, 13.07], [0, -2.2, 13.12]] },
    ],
  });
  assert.match(prompt, /Part Side panel \(bodyId body-7; geometry fingerprint shape-9\)/);
  assert.match(prompt, /Document doc-2, captured at revision rev-4/);
  assert.match(prompt, /sectionId=view-X, bodyId=body-7/);
  assert.match(prompt, /#14 text; text "Keep the rib"; body-local XYZ in mm: \[2\.13, 3, 4\]/);
  assert.match(prompt, /#16 line; no intent text; body-local XYZ in mm: \[0, 2\.17, 13\.07\] → \[0, -2\.2, 13\.12\]/);
  assert.match(prompt, /editor with documentId doc-2/);
  assert.match(prompt, /jumpstart_render_note_view/);
  assert.match(prompt, /If intent text is missing/);
  assert.match(prompt, /Do not apply until I approve/);
});

test("surface arrows carry intent separately from their location", () => {
  const prompt = sectionNoteHandover({
    model: { name: "Panel", bodyId: "body", documentId: "doc", revision: "rev", shapeFingerprint: "shape" },
    section: { id: "view-3d", label: "3D view", kind: "3d" },
    notes: [{ noteId: 31, kind: "arrow", text: "Continue the rim", localAnchor: [1, 2, 3], localPoints: [[1, 2, 4], [1, 2, 3]], revision: "rev" }],
  });
  assert.match(prompt, /intent "Continue the rim"/);
  assert.match(prompt, /sectionId=view-3d/);
});

test("catalog handover uses the preview body and reports older notes separately", () => {
  const prompt = sectionNoteHandover({
    preview: { id: "tray-lrs75", previewId: "preview-3", bodyId: "body-10", assetId: "asset-22", documentId: "doc-3", revision: "rev-9", name: "LRS-75 tray" },
    section: { ...section, pose: "front-face-down" }, notes: [], older: 2,
  });
  assert.match(prompt, /Catalog part LRS-75 tray \(partId tray-lrs75; preview bodyId body-10\)/);
  assert.match(prompt, /sectionId=view-X, bodyId=body-10, assetId=asset-22/);
  assert.match(prompt, /PreviewId preview-3/);
  assert.match(prompt, /Document doc-3, captured at revision rev-9/);
  assert.match(prompt, /catalog preview body may not exist in the saved document/);
  assert.match(prompt, /2 notes on earlier geometry are not included/);
});

test("failed note loading is not presented as an empty note list", () => {
  const prompt = sectionNoteHandover({ preview: { name: "Panel", id: "panel", bodyId: "body" }, section, notes: [], notesError: "Offline" });
  assert.match(prompt, /Notes could not be loaded in the editor: Offline/);
  assert.doesNotMatch(prompt, /No saved notes for this geometry/);
});
