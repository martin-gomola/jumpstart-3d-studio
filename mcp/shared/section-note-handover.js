const formatPoint = point => `[${point.map(value => Number(value.toFixed(2))).join(", ")}]`;

export function sectionNoteHandover({ model, preview, section, notes, older = 0, notesError = "" }) {
  const catalog = !model;
  const surface = section.kind === "3d";
  const partName = model?.name ?? preview?.name ?? "Unknown part";
  const bodyId = model?.bodyId ?? preview?.bodyId ?? preview?.id ?? "unknown";
  const partId = model?.bodyId ?? preview?.id ?? bodyId;
  const documentId = model?.documentId ?? preview?.documentId;
  const pointsKind = model ? "body-local XYZ" : "preview-part XYZ";
  const viewDetail = section.kind === "section" ? `${section.label}, plane ${section.axis} = ${section.offset} mm`
    : section.kind === "view" ? `${section.label}, looking along local ${section.axis}` : section.label;
  const filters = [`sectionId=${section.id}`, `bodyId=${bodyId}`];
  if (catalog && preview?.assetId) filters.push(`assetId=${preview.assetId}`);

  const lines = ["Continue work on this JumpStart 3D design with the connected MCP tools.", "", "Target:"];
  const revision = model?.revision ?? preview?.revision;
  if (documentId) lines.push(`- Document ${documentId}${revision ? `, captured at revision ${revision}` : ""}.`);
  if (model) {
    lines.push(`- Part ${partName} (bodyId ${bodyId}; geometry fingerprint ${model.shapeFingerprint}).`);
  } else {
    lines.push(`- Catalog part ${partName} (partId ${partId}; preview bodyId ${bodyId}).`);
    if (preview?.assetId) lines.push(`- Part assetId ${preview.assetId}.`);
    if (preview?.previewId) lines.push(`- PreviewId ${preview.previewId}; it may need to be reopened if it has expired.`);
  }
  lines.push(`- Drawing: ${viewDetail}${section.pose ? `; pose ${section.pose}` : ""}.`);
  lines.push("", "Saved notes:");
  if (notes.length) {
    notes.forEach(note => {
      const points = note.localPoints ?? note.points ?? [];
      if (surface) {
        const world = note.currentAnchor ?? (note.revision === revision ? note.anchor : null);
        const point = value => `[${value.join(", ")}]`;
        const text = note.text ? `; ${note.kind === "text" ? "text" : "intent"} ${JSON.stringify(note.text)}` : "";
        lines.push(`- #${note.noteId} (noteId ${note.noteId}) ${note.kind}${text}; note revision ${note.revision}; body-local XYZ in mm: ${point(note.localAnchor)}${world ? `; current world XYZ in mm: ${point(world)}` : ""}.`);
        return;
      }
      const location = points.length ? `; ${pointsKind} in mm: ${points.map(formatPoint).join(" → ")}` : "";
      const text = note.text ? `; ${note.kind === "text" ? "text" : "intent"} ${JSON.stringify(note.text)}` : "";
      const noText = note.text ? "" : "; no intent text";
      lines.push(`- #${note.noteId} ${note.kind}${text}${noText}${location}.`);
    });
  } else if (notesError) lines.push(`- Notes could not be loaded in the editor: ${notesError}.`);
  else lines.push("- No saved notes for this geometry and drawing.");
  if (older) lines.push(`- ${older} note${older === 1 ? "" : "s"} on earlier geometry ${older === 1 ? "is" : "are"} not included.`);

  lines.push("", "Next:",
    `1. Call jumpstart_list_editors and select the editor with documentId ${documentId ?? "that owns this note set"}.`,
    model
      ? `2. Call jumpstart_get_document with its editorId; confirm bodyId ${bodyId} and the geometry fingerprint.`
      : `2. Call jumpstart_get_document with its editorId; this catalog preview body may not exist in the saved document. Reopen the preview if it has expired.`,
    `3. Call jumpstart_list_section_notes with the same editorId, sectionId=${section.id}, ${filters.slice(1).join(", ")}. ${surface ? "Match the noteId and check placementStatus before using currentAnchor." : "Compare the returned notes and placement status when available."}`,
    model
      ? `4. If the mark's location is unclear from its coordinates, call jumpstart_render_note_view with the same editorId, expectedRevision=${revision}, and the noteId of the relevant mark; use its image only to identify the marked feature. A line, arrow, or highlight gives location, while accompanying intent text gives the requested change. If intent text is missing or the goal remains unclear, state what the mark identifies and ask what change is wanted before previewing.`
      : "4. A line, arrow, or highlight gives location, while accompanying intent text gives the requested change. If intent text is missing or the goal remains unclear, explain the visual context you have and ask what change is wanted before previewing.",
    "5. For an agreed change, preview it first. Do not apply until I approve.");
  return lines.join("\n");
}
