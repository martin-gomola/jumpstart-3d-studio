import { BIN_SIDES } from "./gridfinity-walls.js";
import { GRIDFINITY_LIMITS } from "./gridfinity-limits.js";
const number = (minimum, maximum) => ({ type: "number", minimum, maximum });
const integer = (minimum, maximum) => ({ type: "integer", minimum, maximum });
const text = maxLength => ({ type: "string", minLength: 1, maxLength });
const vector = (length, bound = 10000) => ({ type: "array", minItems: length, maxItems: length, items: number(-bound, bound) });
const object = (properties, required) => ({ type: "object", additionalProperties: false, properties, required });
const point2 = vector(2);
const dividerPositionsSchema = object({
  x: { type: "array", maxItems: GRIDFINITY_LIMITS.dividers, items: { type: "number", exclusiveMinimum: 0, exclusiveMaximum: 1 } },
  y: { type: "array", maxItems: GRIDFINITY_LIMITS.dividers, items: { type: "number", exclusiveMinimum: 0, exclusiveMaximum: 1 } },
}, []);
dividerPositionsSchema.description = "Optional divider center positions as fractions of the clear inside width/depth, measured from the left/front inside wall. Array lengths must match dividers.x/y; omitted positions are spaced evenly.";
export const magnetPocketsSchema = { oneOf: [
  { type: "boolean" },
  object({ diameter: number(2, 8), depth: number(0.5, 4) }, []),
], description: "Optional four magnet pockets per 42 mm cell, on 26 mm centers. true uses 6.5 mm pocket diameter and 2.4 mm pocket depth for nominal 6x2 magnets with glue clearance. Object dimensions describe the pocket, not the magnet. Printed fit needs calibration." };
export const openSidesSchema = { type: "array", maxItems: 4, uniqueItems: true, items: { type: "string", enum: [...BIN_SIDES] }, description: "Bin-only openings from the inside floor upward, including the rim. Left/right are -X/+X; front/back are -Y/+Y. Open matching sides on adjacent separately printed bins. The protected base and floor remain intact. Dividers are unchanged; no mechanical connector is generated." };
const fingerScoopSchema = { type: "string", enum: ["front", "back", "left", "right"], description: "Optional bin-only rounded ramp against a closed inside wall." };

export const closeGapsSchema = { type: "boolean", description: "Bin-only; requires openSides. Square corners adjoining open edges and extend the body from the foot tops at Z=4.75 mm by 0.25 mm per open edge to the grid boundary. Enable on both adjoining bins for nominal flush contact. Feet below Z=4.75 mm remain unchanged; no rounded ledge under the joining edge. No connector or physical fit guarantee." };
export const gridfinityOperationSchema = object({
  id: text(80), type: { const: "gridfinity" }, name: text(80), kind: { type: "string", enum: ["insert", "bin", "baseplate"] },
  columns: integer(1, GRIDFINITY_LIMITS.columns), rows: integer(1, GRIDFINITY_LIMITS.rows), heightUnits: integer(2, 12), floor: number(0.8, 6), wall: number(0.8, 4), lip: { type: "boolean" }, openSides: openSidesSchema, closeGaps: closeGapsSchema, fingerScoop: fingerScoopSchema, fingerScoopSlope: { type: "integer", enum: [1, 2] }, labelWall: { type: "boolean" },
  dividers: object({ x: integer(0, 6), y: integer(0, 6) }, []), dividerPositions: dividerPositionsSchema, magnets: magnetPocketsSchema, position: vector(3), rotation: vector(3, 360),
}, ["id", "type", "kind"]);
gridfinityOperationSchema.description = "Editable Gridfinity insert, bin or matching baseplate. 42 mm pitch; insert/bin footprint 42*n-0.5 mm (closeGaps adds 0.25 mm per open edge), top Z=7*heightUnits. Plain baseplate height is 5 mm; magnets add a perforated carrier of pocket depth +0.8 mm beneath it. Its baseplatePlacementZ reports the aligned bin-bottom height. Lip/dividers/dividerPositions/openSides/closeGaps/labelWall are bin-only. labelWall adds a lowered, slanted front wall for a label and requires the front side to remain closed. dividerPositions optionally places each divider as a fraction of the clear inside width/depth from the left/front inside wall; array lengths must match dividers.x/y, otherwise dividers are evenly spaced. Open sides remove walls and their rim above the floor for separately printed adjoining bins. Maximum 6x6 cells.";
const segment = { oneOf: [
  object({ type: { const: "line" }, start: point2, end: point2 }, ["type", "start", "end"]),
  object({ type: { const: "arc" }, start: point2, through: point2, end: point2 }, ["type", "start", "through", "end"]),
] };
export const pocketOperationSchema = object({
  id: text(80), type: { const: "pocket" }, target: text(80), profile: { oneOf: [
    object({ type: { const: "circle" }, radius: number(0.01, 10000) }, ["type", "radius"]),
    object({ type: { const: "roundedRect" }, width: number(0.02, 10000), height: number(0.02, 10000), radius: number(0.01, 10000) }, ["type", "width", "height", "radius"]),
    object({ type: { const: "capsule" }, length: number(0.02, 10000), width: number(0.02, 10000) }, ["type", "length", "width"]),
    object({ type: { const: "contour" }, segments: { type: "array", minItems: 2, maxItems: 64, items: segment } }, ["type", "segments"]),
  ] }, position: point2, rotation: number(-360, 360), depth: number(0.01, 10000), clearance: number(0, 10),
  minimumFloor: number(0.1, 10000), minimumWall: number(0.1, 10000), merge: { type: "boolean" }, referenceBodyId: text(80),
  sourceEvidence: object({ product: text(160), variant: text(160), url: text(2000), units: { type: "string", enum: ["mm", "cm", "in"] }, kind: { type: "string", enum: ["measured", "manufacturer", "model", "estimate"] } }, ["product", "kind"]),
}, ["id", "type", "target", "profile", "depth", "clearance", "minimumFloor", "minimumWall"]);
pocketOperationSchema.description = "Measured vertical pocket in an unchanged Gridfinity insert. Position is body-local XY; rotation is degrees about Z; cuts downward from insert top. Clearance is a true per-side 2D offset. Floor/wall and conservative neighboring-pocket bounds are enforced; merge authorizes overlap. Imported reconstruction and arbitrary 3D offset are unsupported. sourceEvidence records provenance without fetching URLs.";

const { type: _type, target: _target, referenceBodyId: _reference, ...binPocketProperties } = pocketOperationSchema.properties;
export const binPocketSchema = object(binPocketProperties, ["profile", "depth", "clearance"]);
binPocketSchema.description = "Pocket cut into this insert bin when the drawer is built, with the pocket operation's fields and checks. Position is insert-local XY from its centre; id defaults to pocket-N; minimumFloor and minimumWall default to the bin's floor and wall. Rotating the drawer or bin turns pockets with it.";
export const drawerLayoutOperationSchema = object({
  id: text(80), type: { const: "drawerLayout" }, layoutId: { type: "string", minLength: 1, maxLength: 80, pattern: "^[a-zA-Z0-9_-]+$" }, name: text(80),
  width: number(42, 881.99), depth: number(42, 881.99), height: number(14, 10000),
  includeBaseplate: { type: "boolean" }, baseplateMagnets: magnetPocketsSchema,
  baseplateClips: { oneOf: [{ type: "boolean" }, object({ clearance: number(0.05, 0.4) }, [])], description: "Optional separate inverted-U staple clips pressed in from above. The upper bridge follows the native Gridfinity surface and socket profile, with two downward legs and ramped snap tips captured by pocket shoulders. Up to two per joint; short joints use one. Default per-side assembly clearance 0.2 mm; snap shoulders retain intentional interference and release travel. Requires baseplates. Physical retention, removal and spring fatigue require a test print; these are not compatible with original CLICKbase clips." },
  replaceExisting: { type: "boolean" }, floor: number(0.8, 6), wall: number(0.8, 4),
  cornerSpacers: { oneOf: [{ type: "boolean" }, object({ clearance: number(0, 1), height: number(1, 12), legLength: number(5, 60), integrated: { type: "boolean" } }, [])], description: "Optional corner stops in unused drawer margins. Set integrated true to fuse them into matching baseplate bodies. Default clearance 0.2 mm, height 5 mm, legs 20 mm. Requires baseplates." },
  printArea: { oneOf: [{ type: "boolean", const: false }, object({ name: text(80), width: number(1, 2000), depth: number(1, 2000), height: number(1, 2000), edgeMargin: number(0, 20) }, ["width", "depth", "height"])], description: "Optional per-part printer envelope in mm. edgeMargin reserves space at each XY edge (default 2 mm). Baseplate tiling adapts to usable area up to native 6x6. Bins and spacers must fit individually, allowing 90-degree XY rotation. No whole-layout print-bed packing." },
  binLimits: object({ columns: integer(1, GRIDFINITY_LIMITS.columns), rows: integer(1, GRIDFINITY_LIMITS.rows) }, []),
  bins: { type: "array", minItems: 0, maxItems: 16, items: object({ id: text(80), label: text(80), x: integer(0, 19), y: integer(0, 19), columns: integer(1, GRIDFINITY_LIMITS.columns), rows: integer(1, GRIDFINITY_LIMITS.rows), heightUnits: integer(2, 12), kind: { type: "string", enum: ["bin", "insert"] }, openSides: openSidesSchema, closeGaps: closeGapsSchema, fingerScoop: fingerScoopSchema, fingerScoopSlope: { type: "integer", enum: [1, 2] }, labelWall: { type: "boolean" }, lip: { type: "boolean" }, magnets: magnetPocketsSchema, dividers: object({ x: integer(0, 6), y: integer(0, 6) }, []), dividerPositions: dividerPositionsSchema,
    floor: { ...number(0.8, 6), description: "Overrides the drawer floor for this bin." }, wall: { ...number(0.8, 4), description: "Overrides the drawer wall for this bin." },
    pockets: { type: "array", maxItems: 16, items: binPocketSchema, description: "Insert bins only. Measured pockets regenerate with the layout." } }, ["id", "x", "y", "columns", "rows"]) },
}, ["id", "type", "width", "depth", "height", "bins"]);
drawerLayoutOperationSchema.description = "Measured rectangular drawer in mm with nonoverlapping cell-aligned bins. x/y are whole cells from the front-left; +Y points to the back. Grid pitch is 42 mm. Matching baseplates default to 4x4 tiles; printArea enables printer-sized tiles up to 6x6. Bin limits default to 4x4; binLimits configures up to 6x6. Zero bins are allowed when matching baseplates are enabled. floor and wall are drawer defaults that each bin can override. Divider positions can be entered as fractions across the clear inside width/depth from the left/front inside wall; omitted positions are evenly spaced. Insert bins can carry measured pockets. Up to 16 bins, 20 cells per direction and 144 generated grid cells. layoutId persists native layout ownership; replaceExisting explicitly regenerates an unchanged existing layout. Rejects native edits, missing parts, locks and dependencies. Preview and inspect before apply.";
