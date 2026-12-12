import assert from "node:assert/strict";
import test from "node:test";
import { normalizeSectionNote, sectionBoard } from "../shared/section-notes.js";

test("annotation points round-trip from the drawn X section to world millimetres", () => {
  const section = { axis: "X", offset: 50.2, segments: [[[50.2, 20, 0], [50.2, 10, 40]]] };
  const board = sectionBoard(section);
  const note = normalizeSectionNote(section, { kind: "arrow", points: [[10, -18], [32, -11.4567]], text: "Continue the rim" });
  assert.equal(note.text, "Continue the rim");
  assert.deepEqual(note.points, [[50.2, 18, 10], [50.2, 11.457, 32]]);
  assert.deepEqual(note.points.map(board.project), [[10, -18], [32, -11.457]]);
});

test("board validates geometry and keeps note content as plain text", () => {
  const section = { axis: "Y", offset: 20.625, segments: [[[0, 20.625, 0], [12, 20.625, 20]]] };
  assert.deepEqual(normalizeSectionNote(section, { kind: "text", text: "  <mark>Inspect</mark>  ", points: [[3, -5]] }),
    { kind: "text", points: [[3, 20.625, 5]], text: "<mark>Inspect</mark>" });
  assert.throws(() => normalizeSectionNote(section, { kind: "highlight", points: [[2, -3], [2, -9]] }), /Drag further/);
  assert.throws(() => normalizeSectionNote(section, { kind: "line", points: [[2, -3], [99, -10]] }), /inside/);
  assert.throws(() => normalizeSectionNote(section, { kind: "text", text: "x".repeat(241), points: [[3, -5]] }), /240/);
  assert.throws(() => normalizeSectionNote(section, { kind: "arrow", text: "x".repeat(241), points: [[3, -5], [5, -5]] }), /240/);
});
