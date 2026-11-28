const board = { width: 60, depth: 40 };
const largerBoard = { width: 72, depth: 48 };
const gap = 8, wall = 2, height = 25, lidHeight = 4;
const inset = 3.5, postRadius = 4, holeRadius = 1.6;
const lipGap = 0.3, lipWall = 1.5;

function enclosureStage({ width, depth }, previous) {
  const innerX = width / 2 + gap, innerY = depth / 2 + gap;
  const outerX = innerX + wall, outerY = innerY + wall;
  const holeX = width / 2 - inset, holeY = depth / 2 - inset;
  const walls = (inner, outer) => [[-outer, -inner], [inner, outer]];
  const lip = inner => walls(inner - lipGap - lipWall, inner - lipGap);
  const halves = offset => [-offset, offset];
  const postSections = center => [
    [center - postRadius, center - holeRadius], [center + holeRadius, center + postRadius],
  ];
  const capSections = (outer, center) => [
    [-outer, -center - holeRadius], [-center + holeRadius, center - holeRadius], [center + holeRadius, outer],
  ];
  const samples = (axis, rows, body) => halves(rows).map((row, index) => {
    const x = axis === "X", center = x ? holeX : holeY;
    const inner = x ? innerX : innerY, outer = x ? outerX : outerY;
    return {
      id: `${body}-bores-${axis.toLowerCase()}-${index + 1}`, axis,
      point: [x ? 0 : row, x ? row : 0, body === "case" ? 5 : 27],
      intervals: body === "case"
        ? [walls(inner, outer)[0], ...halves(center).flatMap(postSections), walls(inner, outer)[1]]
        : capSections(outer, center),
    };
  });
  const corners = halves(holeX).flatMap(x => halves(holeY).map(y => [x, y]));
  const components = [{ id: "one-solid", kind: "components", expected: 1 }];
  const caseProbe = { id: "case", body: "Case", checks: components, samples: [
    { id: "board-clearance-x", axis: "X", point: [0, 0, 8], intervals: walls(innerX, outerX) },
    { id: "board-clearance-y", axis: "Y", point: [0, 0, 8], intervals: walls(innerY, outerY) },
    { id: "rim-x", axis: "X", point: [0, 0, 24], intervals: walls(innerX, outerX) },
    { id: "rim-y", axis: "Y", point: [0, 0, 24], intervals: walls(innerY, outerY) },
    { id: "floor", axis: "Z", point: [0, 0, 0], intervals: [[0, 2]] },
    { id: "usb-width-and-position", axis: "X", point: [0, 1 - outerY, 10], intervals: [[-outerX, 5], [15, outerX]] },
    { id: "usb-height-and-position", axis: "Z", point: [10, 1 - outerY, 0], intervals: [[0, 8], [13, 25]] },
    ...samples("X", holeY, "case"), ...samples("Y", holeX, "case"),
    ...corners.map(([x, y], index) => ({ id: `bore-floor-${index + 1}`, axis: "Z", point: [x, y, 0], intervals: [[0, 2]] })),
    { id: "standoff-height", axis: "Z", point: [holeX - 2.8, holeY, 0], intervals: [[0, 7]] },
  ] };
  const lidProbe = { id: "lid", body: "Lid", checks: components, samples: [
    { id: "lip-clearance-x", axis: "X", point: [0, 0, 24], intervals: lip(innerX) },
    { id: "lip-clearance-y", axis: "Y", point: [0, 0, 24], intervals: lip(innerY) },
    { id: "cap-seats-on-rim", axis: "Z", point: [0, 0, 0], intervals: [[25, 29]] },
    { id: "lip-engagement", axis: "Z", point: [innerX - lipGap - lipWall / 2, 0, 0], intervals: [[23, 29]] },
    ...samples("X", holeY, "lid"), ...samples("Y", holeX, "lid"),
    ...corners.map(([x, y], index) => ({ id: `through-hole-${index + 1}`, axis: "Z", point: [x, y, 0], intervals: [] })),
    ...(previous ? halves(previous.width / 2 - inset).flatMap((x, column) =>
      halves(previous.depth / 2 - inset).map((y, row) => ({
        id: `former-hole-closed-${column + 1}-${row + 1}`, axis: "Z", point: [x, y, 0], intervals: [[25, 29]],
      }))) : []),
  ] };
  return {
    dimensions: { x: 2 * outerX, y: 2 * outerY, z: height + lidHeight },
    boardParameters: { board_w: width, board_d: depth },
    grader: [caseProbe, lidProbe, { id: "seated-lid", body: "Case", against: "Lid", pairChecks: { maximumOverlapVolume: 0 } }],
  };
}

export function gradeEnclosureClearances(stage, measured, check) {
  function intervals(probeId, sampleId) {
    const probe = stage.grader.find(entry => entry.id === probeId);
    const result = measured?.[probeId]?.result?.samples?.[probe.samples.findIndex(sample => sample.id === sampleId)];
    return result && !result.ambiguous && result.intervals?.length === 2 ? result.intervals : null;
  }
  for (const [axis, dimension] of [["x", "board_w"], ["y", "board_d"]]) {
    const cavity = intervals("case", "board-clearance-" + axis);
    const rim = intervals("case", "rim-" + axis);
    const lip = intervals("lid", "lip-clearance-" + axis);
    const halfBoard = stage.boardParameters[dimension] / 2;
    const boardGaps = cavity && [-cavity[0][1] - halfBoard, cavity[1][0] - halfBoard];
    const lipGaps = rim && lip && [lip[0][0] - rim[0][1], rim[1][0] - lip[1][1]];
    for (const [name, values, expected] of [["board-gap", boardGaps, gap], ["seated-lip-gap", lipGaps, lipGap]]) {
      check(`${name}-${axis}`, values?.every(value => Number.isFinite(value) && Math.abs(value - expected) <= 0.05),
        { expectedMmPerSide: expected, measuredMm: values });
    }
  }
}

export const SENSOR_ENCLOSURE = {
  id: "sensor-enclosure",
  request: [
    "Build an editable, two-part sensor enclosure for a centred 60 × 40 mm PCB. Put the enclosure floor at Z=0 and centre the PCB and rectangular case on X=Y=0. Use 8 mm of board-to-inner-wall space on each side, 2 mm floor and walls, and a rim at Z=25.",
    "Name the bodies Case and Lid. In Case, add four Ø8 mm PCB standoffs 5 mm above the floor, with Ø3.2 mm bores open at the top and stopping at the floor. Place their axes 3.5 mm in from each adjacent board edge. Put a 10 mm wide by 5 mm high USB opening through the front (negative Y) wall, centred at X=10 with its bottom at Z=8.",
    "Seat the 4 mm lid cap on the rim. Match the case's outer footprint and add a continuous inward locating lip that engages 2 mm, has a 1.5 mm wall and leaves 0.30 mm per side against the cavity. Put four Ø3.2 mm through-holes in the cap on the same axes as the standoff bores. Use square corners for this fixture.",
    "Make both bodies in one editable parameter model with independent board_w and board_d dimensions. Preview, independently inspect both solids and their fit, then apply. Capture the candidate checkpoint. Regenerate that same model by changing only board_w to 72 mm and board_d to 48 mm. Preview, inspect and apply again, then capture the resized checkpoint. Keep the lid seated in both states so the fit can be measured. Undo both applies back to the empty document.",
  ].join("\n\n"),
  startingDocument: "A fresh empty document.",
  bodies: 2,
  ...enclosureStage(board),
  resized: enclosureStage(largerBoard, board),
  requires: ["images", "parameters", "grader", "parameter-resize", "undo"],
};
