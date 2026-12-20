import test from "node:test";
import assert from "node:assert/strict";
import { componentLinkError, promoteOrphanedInstances } from "../../src/components.js";

test("deleting a definition promotes its first instance and relinks the rest", () => {
  const node = { t: "extrude", sketch: "s1", depth: 2 };
  const previous = { bodies: [
    { id: "def", node },
    { id: "a", node: { t: "instance", definitionBodyId: "def" } },
    { id: "b", node: { t: "instance", definitionBodyId: "def" } },
  ] };
  const doc = structuredClone(previous);
  promoteOrphanedInstances(doc, ["def"]);
  doc.bodies = doc.bodies.filter(body => body.id !== "def");
  assert.deepEqual(doc.bodies[0].node, node);
  assert.equal(doc.bodies[1].node.definitionBodyId, "a");
  assert.equal(componentLinkError(doc, previous), undefined);
});

test("a definition with a surviving linked mirror is not promoted, so the delete is refused", () => {
  const previous = { bodies: [
    { id: "def", node: { t: "extrude", sketch: "s1", depth: 2 } },
    { id: "a", node: { t: "instance", definitionBodyId: "def" } },
    { id: "m", node: { t: "mirror", srcBody: "def", plane: {}, mods: [] } },
  ] };
  const doc = structuredClone(previous);
  promoteOrphanedInstances(doc, ["def"]);
  doc.bodies = doc.bodies.filter(body => body.id !== "def");
  assert.equal(doc.bodies[0].node.t, "instance");
  assert.ok(componentLinkError(doc, previous));
});
