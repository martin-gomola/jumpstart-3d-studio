import { protectedRegionSchema, editIntentSchema } from "./edit-contracts.js";
import { previewPairSchema } from "./pairs.js";
// The same bounded acceptance contract is validated by the broker and browser.
const id = { type: "string", minLength: 1, maxLength: 120 };
const number = { type: "number", minimum: -10000, maximum: 10000 };
const positive = { type: "number", exclusiveMinimum: 0, maximum: 10000 };
const printerDimension = { type: "number", minimum: 1, maximum: 2000 };
const tolerance = { type: "number", minimum: 0.00000001, maximum: 1 };
const axis = { type: "string", enum: ["X", "Y", "Z"] };
const point2 = { type: "array", minItems: 2, maxItems: 2, items: number };
const object = (properties, required) => ({ type: "object", additionalProperties: false, properties, required });
export const geometryCheckSchema = { oneOf: [
  object({ id, kind: { const: "dimension" }, axis, expected: positive, tolerance }, ["id", "kind", "axis", "expected"]),
  object({ id, kind: { const: "bound" }, axis, side: { type: "string", enum: ["min", "max"] }, expected: number, tolerance }, ["id", "kind", "axis", "side", "expected"]),
  object({ id, kind: { const: "components" }, expected: { type: "integer", minimum: 1, maximum: 128 } }, ["id", "kind", "expected"]),
  object({ id, kind: { const: "channels" }, axis: { type: "string", enum: ["X", "Y"] }, crossAt: number, tolerance,
    expected: { ...object({ count: { type: "integer", minimum: 1, maximum: 24 }, width: positive, depth: positive, floor: positive, spacing: positive, symmetric: { type: "boolean" }, openEnds: { type: "boolean" } }, []), minProperties: 1 } }, ["id", "kind", "axis", "crossAt", "expected"]),
  { description: "Blind Z-axis socket openings at world XY centers; checks X/Y spans and depth, not roundness or fit.", ...object({ id, kind: { const: "socketArray" }, side: { type: "string", enum: ["min", "max"] }, centers: { type: "array", minItems: 1, maxItems: 24, items: point2 }, widthX: positive, widthY: positive, depth: positive, tolerance }, ["id", "kind", "side", "centers", "widthX", "widthY", "depth"]) },
  { description: "Print check in printPose (default -Z bed). Needs maxOverhangArea, minWall, printArea, or maxBedStep.", ...object({ id, kind: { const: "printability" },
    printPose: { oneOf: [{ type: "string", enum: ["+X", "-X", "+Y", "-Y", "+Z", "-Z"] }, { type: "array", minItems: 3, maxItems: 3, items: number }] },
    printArea: object({ name: { type: "string", minLength: 1, maxLength: 80 }, width: printerDimension, depth: printerDimension, height: printerDimension, edgeMargin: { type: "number", minimum: 0, maximum: 20 } }, ["width", "depth", "height"]),
    maxBedStep: { type: "number", minimum: 0, maximum: 5 },
    bedProbeGrid: { type: "integer", minimum: 2, maximum: 9 },
    bedProbeDepth: { type: "number", exclusiveMinimum: 0, maximum: 20 },
    overhangAngle: { type: "number", minimum: 0, maximum: 89 },
    maxOverhangArea: { type: "number", minimum: 0, maximum: 100000000 },
    baseZone: { type: "number", minimum: 0, maximum: 10 },
    minWall: { type: "number", exclusiveMinimum: 0, maximum: 100 },
    maxThinWallArea: { type: "number", minimum: 0, maximum: 100000000 } }, ["id", "kind"]) },
] };
export const requirementsSchema = { description: "Acceptance contract for this preview. All attached checks must pass before apply; resubmit requirements on later revisions.", ...object({
  intent: editIntentSchema,
  preserveRegions: { type: "array", minItems: 1, maxItems: 8, items: protectedRegionSchema, description: "Compare baseline and candidate native material inside world AABB regions. Defaults to zero permitted changed volume. Failed or unknown blocks apply." },
  pairs: { type: "array", minItems: 1, maxItems: 8, items: previewPairSchema, description: "Native/STEP body pairs measured within this preview; each pair needs a clearance and/or overlap requirement." },
  bodyCount: { type: "integer", minimum: 0, maximum: 128, description: "Total candidate document bodies, including hidden bodies and hole tools." },
  preserveBodyIds: { type: "array", minItems: 1, maxItems: 128, items: id, description: "Existing bodies whose source definitions, resolved geometry inputs, and placements must remain unchanged. This is not an exact solid-volume comparison." },
  acceptSkippedSteps: { type: "array", minItems: 1, maxItems: 16, items: id, description: "Feature ids already in the committed document that the kernel may skip without failing this preview, when the current kernel can no longer build an old step. New plan steps cannot be listed. Accepted skips are reported in warnings." },
  bodies: { type: "array", minItems: 1, maxItems: 16, items: object({
    target: { ...id, description: "Plan body reference or existing native body id. Must resolve to one body." },
    checks: { type: "array", minItems: 1, maxItems: 8, items: geometryCheckSchema },
  }, ["target", "checks"]) },
}, []), minProperties: 1 };
