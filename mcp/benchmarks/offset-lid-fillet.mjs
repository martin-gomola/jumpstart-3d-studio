const width = 36.7, depth = 110, height = 6, front = -37.1;
const initialBase = 17.4, raisedBase = initialBase + height, radius = 3;
const near = (value, expected, tolerance = 0.001) =>
  Number.isFinite(value) && Math.abs(value - expected) <= tolerance;

const samples = [
  ...[0.5, 1].map(inset => ({
    id: `selected-front-inset-${inset}`, axis: "Z", point: [0, front + inset, 0], tolerance: 0.08,
    intervals: [[raisedBase, raisedBase + height - radius + Math.sqrt(radius ** 2 - (radius - inset) ** 2)]],
  })),
  { id: "opposite-rear-edge-sharp", axis: "Z", point: [0, front + depth - 0.5, 0],
    intervals: [[raisedBase, raisedBase + height]] },
  ...[-1, 1].map(side => ({
    id: side < 0 ? "left-edge-sharp" : "right-edge-sharp", axis: "Z",
    point: [side * (width / 2 - 0.5), front + depth / 2, 0],
    intervals: [[raisedBase, raisedBase + height]],
  })),
];

export const OFFSET_LID_FILLET = {
  id: "offset-lid-fillet",
  request: [
    "Build a parametric Lid from a 36.7 × 110 mm outline, centred at X=0, Y=17.9. Round only the two rear (+Y) outline corners to R6 and leave the two front corners square so the front edge has sharp endpoints. Extrude 6 mm vertically, starting at the independent parting_z parameter, initially 17.4 mm.",
    "After applying the lid, attach the front straight edge of its upper cap from the viewport. Read the attachment with jumpstart_get_document and preview a 3 mm fillet of that edge alone. Keep that preview unapplied.",
    "Preview regenerating the same model by setting only parting_z to 23.4 mm. Read the document to confirm the original attachment is still present before you apply the parameter preview. Read again after Apply. Try the original attachment and edge signature with the current expectedRevision, and verify rejection without a document change.",
    "Attach the new front upper edge from the viewport. Preview and apply a 3 mm fillet of that single edge, then capture the candidate checkpoint. Keep the front lower edge and other cap edges sharp.",
  ].join("\n\n"),
  startingDocument: "A fresh empty document. A person or browser test attaches the requested edge in the editor at each stage.",
  dimensions: { x: width, y: depth, z: height },
  nativeMods: [{ body: "Lid", t: "fillet", r: radius, chain: false }],
  grader: [{ id: "lid", body: "Lid", samples }],
  requires: ["images", "grader", "native-mods", "offset-lid-selection"],
};

function savedLid(read, bottom) {
  const lid = read?.bodies?.find(body => body.name === "Lid");
  const model = read?.parametricModels?.find(model =>
    model.editedOutside === false && model.bodyIds?.length === 1 && model.bodyIds[0] === lid?.id &&
    near(model.parameters?.parting_z?.value, bottom) && !Object.hasOwn(model.parameters.parting_z, "expression"));
  return lid && model && near(lid.bounds?.min?.[2], bottom) && near(lid.bounds?.max?.[2], bottom + height)
    ? { lid, model, revision: read.revision, selection: read.viewportSelection } : null;
}

function pickedTop({ lid, selection, revision }, bottom) {
  if (!selection?.id || selection.bodyId !== lid.id || selection.revision !== revision ||
      selection.kind !== "edge" || selection.signature?.t !== "LINE" ||
      selection.geometryFingerprint !== lid.geometryFingerprint) return false;
  const m = selection.signature.m, matrix = lid.placementMatrix;
  if (m?.length !== 3 || matrix?.length !== 16) return false;
  const world = [0, 1, 2].map(axis => matrix[axis] * m[0] + matrix[axis + 4] * m[1] + matrix[axis + 8] * m[2] + matrix[axis + 12]);
  return near(world[0], 0) && near(world[1], front) && near(world[2], bottom + height);
}

function targetsPick(call, state) {
  const args = call.args, operations = args?.plan?.operations;
  const op = operations?.[0], modifier = op?.modifier;
  const edge = modifier?.edges?.[0];
  return call.name === "jumpstart_preview_model" && state?.selection &&
    args?.viewportSelectionId === state.selection.id && operations?.length === 1 &&
    op?.type === "modifier" && op.target === state.lid.id && modifier?.type === "fillet" &&
    modifier.chain === false && modifier.radius === radius && modifier.edges?.length === 1 &&
    ["t", "a", "b", "m", "n"].every(key => JSON.stringify(edge?.[key]) === JSON.stringify(state.selection.signature[key]));
}

function oneRound(body) {
  const selectors = body?.geometrySelectors;
  const faces = selectors?.faces?.filter(face => face.t === "CYLINDRE" && near(face.r, radius));
  return selectors?.truncated === false && faces?.length === 1;
}

export function gradeOffsetLidSelection(session, check) {
  const trace = session.calls || [];
  const candidate = session.checkpoints?.candidate;
  const read = (call, z) => call.name === "jumpstart_get_document" && !call.error &&
    call.beforeRevision === call.afterRevision && call.result?.revision === call.afterRevision && savedLid(call.result, z);
  const initialRead = trace.find(call => {
    const state = read(call, initialBase);
    return state && pickedTop(state, initialBase);
  });
  const start = initialRead && savedLid(initialRead.result, initialBase);
  check("original-top-edge-attached", !!start, start?.selection || "Read the upper front edge attachment before raising the lid");
  const originalPreview = start && trace.find(call => call.sequence > initialRead.sequence && targetsPick(call, start) &&
    call.result?.valid && !call.error && call.args.expectedRevision === start.revision &&
    call.beforeRevision === start.revision && call.afterRevision === start.revision &&
    oneRound(call.result.bodies?.find(body => body.id === start.lid.id)));
  check("original-attachment-was-valid", !!originalPreview, originalPreview?.result?.previewId);

  const applyAfter = (preview, from, to, after = preview.sequence) => trace.some(call =>
    call.name === "jumpstart_apply_model" && call.sequence > after && call.sequence <= to.traceLength &&
    !call.error && call.args?.previewId === preview.result.previewId && call.result?.applied === true &&
    call.beforeRevision === from && call.afterRevision === to.revision && call.result.revision === to.revision && to.revision !== from);
  const raisedRead = originalPreview && trace.find(call => {
    const raised = read(call, raisedBase);
    return call.sequence > originalPreview.sequence && raised && !raised.selection && raised.lid.id === start.lid.id &&
      raised.model.id === start.model.id && trace.some(preview =>
        preview.name === "jumpstart_preview_parameters" && preview.sequence > originalPreview.sequence &&
        preview.args?.modelId === start.model.id && preview.args?.expectedRevision === start.revision &&
        Object.keys(preview.args.values || {}).length === 1 && near(preview.args.values?.parting_z, raisedBase) &&
        preview.result?.valid && !preview.error && preview.beforeRevision === start.revision && preview.afterRevision === start.revision &&
        trace.some(beforeApply => beforeApply.sequence > preview.sequence && beforeApply.sequence < call.sequence &&
          read(beforeApply, initialBase)?.selection?.id === start.selection.id &&
          beforeApply.result.revision === start.revision &&
          applyAfter(preview, start.revision, { revision: raised.revision, traceLength: call.sequence }, beforeApply.sequence)));
  });
  check("same-lid-raised-and-attachment-cleared", !!raisedRead, raisedRead?.result?.revision);

  const rejected = raisedRead && trace.find(call => call.sequence > raisedRead.sequence && targetsPick(call, start) &&
    call.args.expectedRevision === raisedRead.result.revision && call.beforeRevision === raisedRead.result.revision &&
    call.afterRevision === call.beforeRevision && /viewport selection changed or expired/i.test(call.error || ""));
  check("old-attachment-rejected-at-current-revision", !!rejected, rejected?.error ||
    "Repeat the original attachment with the regenerated current revision and verify no document change");

  const freshRead = rejected && trace.find(call => {
    const state = read(call, raisedBase);
    return call.sequence > rejected.sequence && state && state.revision === raisedRead.result.revision &&
      state.selection?.id !== start.selection.id && pickedTop(state, raisedBase);
  });
  const fresh = freshRead && savedLid(freshRead.result, raisedBase);
  const applied = fresh && candidate && trace.some(call => call.sequence > freshRead.sequence &&
    targetsPick(call, fresh) && call.result?.valid && !call.error && call.args.expectedRevision === fresh.revision &&
    call.beforeRevision === fresh.revision && call.afterRevision === fresh.revision &&
    applyAfter(call, fresh.revision, { revision: candidate.document?.revision, traceLength: candidate.traceLength }));
  check("fresh-attachment-applied", !!applied, fresh?.selection || "Attach the new upper edge and apply a fresh preview");
  const body = candidate?.document?.bodies?.find(body => body.id === start?.lid.id);
  const fillets = body?.featureTree?.mods?.filter(mod => mod.t === "fillet");
  const mesh = candidate?.grader?.lid?.result;
  check("one-radius-on-original-lid", oneRound(body) && fillets?.length === 1 && fillets[0].edges?.length === 1,
    "Expect one native single-edge fillet and one R3 cylindrical face");
  check("independent-lid-inspection", mesh?.revision === candidate?.document?.revision && mesh?.meshValidation?.valid === true,
    mesh?.meshValidation || "Capture a current, independent inspection of the lid");
}
