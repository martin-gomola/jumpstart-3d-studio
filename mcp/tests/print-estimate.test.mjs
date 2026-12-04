import assert from "node:assert/strict";
import test from "node:test";
import { estimatePrint, meshArea } from "../../src/print-estimate.js";

// unit cube scaled to 10 mm: 12 triangles, area 600 mm²
const cube = () => {
  const v = [];
  for (let i = 0; i < 8; i++) v.push((i & 1) * 10, ((i >> 1) & 1) * 10, ((i >> 2) & 1) * 10);
  const t = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3];
  return { vertices: new Float32Array(v), triangles: new Uint32Array(t) };
};

test("mesh area of a 10 mm cube", () => {
  const { vertices, triangles } = cube();
  assert.equal(Math.round(meshArea(vertices, triangles)), 600);
});

test("estimate skins the surface and infills the rest", () => {
  // 1000 mm³, 600 mm² → skin 480, core 520 at 15 % = 78 → 558 mm³
  const e = estimatePrint([{ volume: 1000, area: 600 }], { material: "PLA", infill: 0.15, flow: 10 });
  assert.ok(Math.abs(e.printed - 558) < 1e-9);
  assert.ok(Math.abs(e.grams - 0.558 * 1.24) < 1e-9);
  assert.ok(Math.abs(e.seconds - 55.8) < 1e-9);
});

test("thin plates print solid", () => {
  const e = estimatePrint([{ volume: 200, area: 2000 }]);
  assert.equal(e.printed, 200);
});
