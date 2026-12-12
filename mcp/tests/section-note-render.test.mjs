import assert from "node:assert/strict";
import test from "node:test";
import { sectionNotesSvg } from "../shared/section-note-render.js";

const mesh = {
  vertices: [0,0,0, 0,10,0, 0,10,10, 0,0,10, 5,0,0, 5,10,0, 5,10,10, 5,0,10],
  triangles: [0,2,1, 0,3,2, 4,5,6, 4,6,7, 0,1,5, 0,5,4, 1,2,6, 1,6,5, 2,3,7, 2,7,6, 3,0,4, 3,4,7],
  bounds: { min: [0,0,0], max: [5,10,10] },
};

test("note view renders projected geometry and escaped annotation intent", () => {
  const svg = sectionNotesSvg(mesh, { id: "view-X", label: "Left view", kind: "view", axis: "X", offset: 2.5, bounds: mesh.bounds }, [
    { noteId: 31, kind: "arrow", text: "Continue <rim> & wrap", localPoints: [[2.5,-1,1], [2.5,0,1]] },
  ]);
  assert.match(svg, /Left view · X = 2\.5 mm/);
  assert.match(svg, /#31 · Continue &lt;rim&gt; &amp; wrap/);
  assert.match(svg, /<path class="edge" d="M/);
  assert.match(svg, /<rect width="100%" height="100%" fill="#fff"/);
});
