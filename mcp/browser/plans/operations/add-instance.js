import { isComponentDefinition } from "../../../../src/components.js";
import { matrixForTransform } from "../plan-geometry.js";
import { fail, strictObject, text, triple } from "../plan-input.js";

export const advanced = true;

export function normalize(operation, label, { type, id }) {
  strictObject(operation, label, ["type", "id", "definitionBodyId", "name", "position", "rotation"]);
  return {
    type, id, name: text(operation.name, `${label}.name`),
    definitionBodyId: text(operation.definitionBodyId, `${label}.definitionBodyId`),
    position: triple(operation.position, `${label}.position`),
    rotation: triple(operation.rotation ?? [0, 0, 0], `${label}.rotation`),
  };
}

export function build(operation, { bodyList, addBody, remember }) {
  const [definition, extra] = bodyList(operation.definitionBodyId);
  if (extra || !isComponentDefinition(definition)) fail("An instance requires exactly one native or STEP solid as its definition");
  const node = { t: "instance", definitionBodyId: definition.id, mods: [] };
  const instance = addBody(operation.name, node, matrixForTransform(operation.position, operation.rotation));
  instance.color = definition.color;
  if (definition.role !== undefined) instance.role = definition.role;
  remember(operation.id, [instance]);
}
