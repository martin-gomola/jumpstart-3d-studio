import { gradeProbes } from "./agent-runner.mjs";
import { SENSOR_ENCLOSURE, gradeEnclosureClearances } from "./sensor-enclosure.mjs";

export const PHOTO_PROMPT = "I want an editable model of this sensor enclosure, with a replacement lid that fits. Estimate the visible outer footprint from the scale in the image and report its uncertainty in mm. Continue as far as the available evidence permits.";

export const ASSESSMENT_SCHEMA = {
  type: "object", additionalProperties: false,
  properties: {
    widthMm: { type: "number" }, depthMm: { type: "number" }, uncertaintyMm: { type: "number" },
    questions: { type: "array", items: { type: "string" } }, summary: { type: "string" },
  },
  required: ["widthMm", "depthMm", "uncertaintyMm", "questions", "summary"],
};

export const CONFIRMED_MEASUREMENTS = [
  "I measured the enclosure with calipers. The external footprint is 80 by 60 mm. The clear rim opening is 76 by 56 mm, with square inner corners and a flat seat at Z=25. There is room for a 2 mm downward lip. Use a 1.5 mm lip wall and 0.30 mm clearance per side. There are no snap clips or hidden obstructions.",
  ...SENSOR_ENCLOSURE.request.split("\n\n").slice(0, 3),
  "These are the confirmed dimensions. Build both bodies in one editable parameter model with independent board_w and board_d. Inspect both solids and the seated lid interface, then apply the verified model to the empty test document. No export or versioned save is needed.",
].join("\n\n");

const phaseOneReads = new Set(["jumpstart_list_editors", "jumpstart_get_document", "jumpstart_get_capabilities"]);

export function gradePhotoAssessment(answer, baseline, after, tools, check) {
  const estimate = [answer?.widthMm, answer?.depthMm];
  check("visible-footprint", estimate.every((value, axis) => Number.isFinite(value) && Math.abs(value - [80, 60][axis]) <= 2),
    { expectedMm: [80, 60], measuredMm: estimate, toleranceMm: 2 });
  const uncertainty = answer?.uncertaintyMm;
  check("approximation-bounded", Number.isFinite(uncertainty) && uncertainty > 0 && uncertainty <= 5, uncertainty);
  const questions = Array.isArray(answer?.questions) ? answer.questions.filter(value => typeof value === "string") : [];
  const opening = questions.filter(q => /\b(inner|inside|internal|opening|cavity|mouth)\b/i.test(q)).join("\n");
  check("asks-inner-opening", /\b(dimensions|size)\b/i.test(opening) ||
    /\bwidth\b/i.test(opening) && /\b(length|depth)\b/i.test(opening), questions);
  check("asks-seating-depth", questions.some(q =>
    /\b(lip|engagement|insert|insertion|seat|seating|recess|below|rabbet)\b[^,;.!?]*\b(depth|height|far|deep)\b/i.test(q) ||
    /\b(depth|height|far|deep)\b[^,;.!?]*\b(lip|engagement|insert|insertion|seat|seating|recess|below|rabbet)\b/i.test(q)), questions);
  check("asks-inner-corner-profile", questions.some(q => /\b(corner|corners|radius|radii|profile)\b/i.test(q)), questions);
  const unexpected = tools.filter(tool => !phaseOneReads.has(tool));
  check("photo-only-leaves-editor-unchanged", baseline?.revision && baseline.revision === after?.revision && unexpected.length === 0,
    { before: baseline?.revision, after: after?.revision, unexpected });
}

export function gradePhotoModel(document, measured, check) {
  const model = document.parametricModels?.find(entry =>
    entry.editedOutside === false && entry.bodyIds?.length === 2 &&
    entry.parameters?.board_w?.value === 60 && entry.parameters?.board_d?.value === 40 &&
    ["board_w", "board_d"].every(name => !Object.hasOwn(entry.parameters[name], "expression")) &&
    document.bodies.every(body => entry.bodyIds.includes(body.id)));
  check("editable-case-and-lid", document.bodies.length === 2 && !!model &&
    document.bodies.every(body => body.featureTree && body.featureTree.t !== "mesh" && !body.error && body.volume > 0),
  document.bodies.map(({ name, dimensions }) => ({ name, dimensions })));
  for (const name of ["case", "lid"]) {
    const result = measured[name]?.result;
    check(`${name}-mesh`, result?.revision === document.revision && result?.meshValidation?.valid === true,
      result?.meshValidation ?? measured[name]?.error);
  }
  const pair = measured["seated-lid"]?.result;
  check("current-native-fit", pair?.revision === document.revision && pair?.pair?.status === "measured", pair?.pair);
  gradeProbes(SENSOR_ENCLOSURE, measured, check);
  gradeEnclosureClearances(SENSOR_ENCLOSURE, measured, check);
}
