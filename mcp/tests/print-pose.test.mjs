import test from "node:test";
import assert from "node:assert/strict";
import { bedFaceLabel, printPoses } from "../../src/print-pose.js";

// Closed, outward-wound box from the origin to [x, y, z].
const box = (x, y, z) => ({
  vertices: [0,0,0, x,0,0, x,y,0, 0,y,0, 0,0,z, x,0,z, x,y,z, 0,y,z],
  triangles: [0,2,1,0,3,2, 4,5,6,4,6,7, 0,1,5,0,5,4, 1,2,6,1,6,5, 2,3,7,2,7,6, 3,0,4,3,4,7],
});

test("a standing post ranks lying on a long side first and still lists the pose as placed", () => {
  const { poses, note } = printPoses(box(10, 10, 40));
  assert.match(poses[0].face, /side/);
  assert.equal(poses[0].bedContactArea, 400);
  assert.equal(poses[0].height, 10);
  const placed = poses.find(pose => pose.current);
  assert.equal(placed.face, "Bottom (−Z)");
  assert.equal(placed.height, 40);
  assert.match(note, /overhang/);
});

test("bed face labels name the axis or the flat face normal", () => {
  assert.equal(bedFaceLabel([0, 0, 1]), "Top (+Z)");
  assert.equal(bedFaceLabel([0.6, 0, -0.8]), "Flat face (0.60, 0.00, -0.80)");
});
