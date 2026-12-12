import assert from "node:assert/strict";
import test from "node:test";
import { modelNoteLocation, modelNoteView, notePointInWorld, noteSurfacePoint, surfaceNoteLocation } from "../shared/model-notes.js";

const mesh = {
  vertices: [0,-2,0, 10,-2,0, 0,-2,8, 0,3,0, 10,3,0, 0,3,8],
  triangles: [0,1,2, 3,4,5],
  bounds: { min: [0,-2,0], max: [10,3,8] },
};

test("notes on an orthographic view attach to the first visible surface", () => {
  const view = modelNoteView(mesh, "view", "Y");
  assert.deepEqual(noteSurfacePoint(mesh, "Y", [2, 0, 2]), [2, -2, 2]);
  assert.equal(noteSurfacePoint(mesh, "Y", [9, 0, 7]), null);
  const note = modelNoteLocation(mesh, view, { kind: "arrow", points: [[8,-6], [2,-2]] });
  assert.equal(note.anchorKind, "surface");
  assert.equal(modelNoteLocation(mesh, view, { kind: "arrow", text: "Continue the rim", points: [[8,-6], [2,-2]] }).text, "Continue the rim");
  assert.deepEqual(note.anchor, [2,-2,2]);
  assert.deepEqual(note.points, [[8,-2,6], [2,-2,2]]);
  const empty = modelNoteLocation(mesh, view, { kind: "text", text: "Gap", points: [[9,-7]] });
  assert.equal(empty.anchorKind, "view-plane");
  assert.ok(!empty.anchor);
});

test("section notes retain the chosen plane and body-local positions map to a changed placement", () => {
  assert.throws(() => modelNoteView(mesh, "section", "Y", 9), /outside/);
  const cut = modelNoteView(mesh, "section", "X", 3);
  const note = modelNoteLocation(mesh, cut, { kind: "line", points: [[2,0], [4,0]] });
  assert.equal(note.anchorKind, "section-plane");
  assert.deepEqual(note.points, [[3,0,2],[3,0,4]]);
  assert.deepEqual(notePointInWorld([0,1,0,0,-1,0,0,0,0,0,1,0,10,20,30,1], [3,0,2]), [10,23,32]);
});

test("3D notes resolve the picked triangle in body coordinates and reject off-surface input", () => {
  const pick = { kind: "text", text: " Corner ", faceIndex: 1, weights: [0.55, 0.2, 0.25] };
  assert.deepEqual(surfaceNoteLocation(mesh, pick), {
    kind: "text", text: "Corner", points: [[2, 3, 2]], anchor: [2, 3, 2], anchorKind: "surface",
  });
  assert.throws(() => surfaceNoteLocation(mesh, { ...pick, faceIndex: 2 }), /visible surface/);
  assert.throws(() => surfaceNoteLocation(mesh, { ...pick, weights: [1, 0.1, -0.1] }), /visible surface/);
  assert.throws(() => surfaceNoteLocation(mesh, { ...pick, weights: [1, 0.1, 0.1] }), /visible surface/);
});
