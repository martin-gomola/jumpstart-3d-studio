---
name: edit-3d-model
description: Revises existing CAD parts in JumpStart through local MCP. Use for parameter regeneration, resizing an imported part, changing or removing a native feature, or adding a local edit such as a fillet to an attached edge or a cut to an existing body. Use 3d-model for new parts or inspection-only requests.
---

# Edit an existing part in JumpStart

## Contents

[Identify](#identify-the-edit-and-its-evidence) · [Notes](#interpret-saved-notes) · [Preview](#preview-the-smallest-suitable-change) · [Deliver](#verify-and-deliver)

Use the local `jumpstart` MCP with a running editor. For creation, start with
[3d-model](../3d-model/SKILL.md) and switch here once the part exists. Read only the references needed for the edit:

- [Local edits and preservation](references/edit-existing-parts.md) for target
  identity, supported edits, local booleans and preservation requirements.
- [Inspection and recovery](../3d-model/references/inspection-and-recovery.md)
  for the shared preview, inspection, apply, recovery and export contract.
- [Fit and print checks](../3d-model/references/fit-and-print-checks.md) for
  mating interfaces and enclosure fit after a parameter change.
- [Imported parts](../3d-model/references/imported-parts.md) for import
  representations, resizing and native versus mesh limitations.

## Identify the edit and its evidence

1. Read the document and current revision; omit `editorId` with one editor tab.
   List editors when multiple tabs may be open or none is connected, and select the target. If none is connected, open the local MCP editor and relist.
   Verify the document again after reconnecting. Resolve named targets or a clear user selection. Ask which target
   when several fit the request. Apply may select its resulting bodies
   automatically. For “this part”, “this edge” or “this face”, read `viewportSelection`;
   ask the user to attach the element if the target is otherwise ambiguous.
   A `kind: "body"` attachment names a whole part: target its `bodyId` directly,
   without `viewportSelectionId`. A pasted reference such as
   `Part "Back shell" (bodyId b_1)` names a body in `jumpstart_get_document`.
2. Read only the relevant bodies and focused tool schemas. For a native feature
   edit, use `editing`, the geometry fingerprint and the feature id as needed.
   Establish baseline dimensions and the interfaces, bodies or material that
   must stay unchanged before constructing the preview.

## Interpret saved notes

When a user points to a saved section note, read it with
`jumpstart_list_section_notes` using the same editor, body and section. A line,
arrow or highlight identifies a location. Its optional text records intent;
never infer a geometry change from the marker alone. For a 2D view or section,
call `jumpstart_render_note_view` when the coordinates do not identify which
feature is marked. If intent is missing or still ambiguous, describe the
marked feature and ask what change is wanted before previewing. Preview the
agreed edit and wait for approval before applying it.

## Preview the smallest suitable change

Read [print-design](../print-design/SKILL.md) before the first preview of a
printed part and name its bed face in every reply. A change keeps it within it:
a moved or added wall keeps its root fillet or gusset, and a mating bottom edge
keeps its chamfer. A changed lip on a corner or edge part keeps every covered
face the same thickness, or stays keyed and the user is told which face gets
the thick lip. Name the part's bed face before the first preview and measure
it again on every preview before apply, as `print-design` describes under
Re-check the bed face after every edit: an offset, plug, fill or mirror made
for another reason can leave a step or recess there.

For straightforward authorized edits whose pre-apply checks are covered by attached requirements and mesh validation, use `apply: true` on `jumpstart_preview_*` for one undoable edit with revision, acceptance, and mesh validation checks.
It defaults to `false`; keep preview then `jumpstart_apply_model` for proposals,
comparisons or inspecting images and independent measurements before applying.

- **Regenerate existing parameters.** Prefer changing the independent inputs
  of the same saved model. Use `jumpstart_preview_parameters` for a template
  model or `jumpstart_preview_native_parameters` for native document parameters.
  A parameter regeneration can alter attachment topology. Reread the resulting
  document and recheck affected openings and mating surfaces.
- **Change an existing feature.** Use `jumpstart_preview_feature_edit` for a
  supported edit. Give it the observed feature id, current revision and
  fingerprint, and explicit intent. For a shared definition, include its linked
  occurrences in `requirements.intent.targetBodyIds` and inspect their geometry.
- **Add a localized feature.** Use `jumpstart_preview_model` with the existing
  body id as the target. For a viewport attachment, pass
  `viewportSelection.id` as `viewportSelectionId` and its revision as
  `expectedRevision`. Copy its body-local signature into the single modifier.
  For a single attached fillet edge, set `chain: false`. If the attachment expires
  after regeneration, ask for a fresh pick. Never reuse the old signature or
  silently choose the nearest edge.
  Without an attachment, `fillet`/`chamfer` accept inline `edgeQuery` and
  `offset`/`shell` accept `faceQuery` when body-local predicates identify the intended
  edges/faces cleanly, avoiding a separate `jumpstart_select_geometry` round-trip.
  Combine an inline `edgeQuery` or `faceQuery` with `apply: true` only when the query sets `unique: true`; otherwise use the two-step preview path so multi-element matches are checked before applying.
- **Resize an imported body.** Use `jumpstart_preview_resize_body` if the request
  is a change to its overall size. Inspect the result in its actual representation.
- **Edit a linked mirror family.** Change the source body, never a mirror.
  Linked copies follow it: list them in the intent's targets, but put them in
  `replaceBodyIds` (which deletes them) only for a rebuild that recreates every
  copy. A mirror of a mirror and an instance of a linked group are rejected:
  mirror the source again instead. Check the change on every copy after apply.

## Verify and deliver

Use the shared inspection and recovery reference for completion. Measure both
the requested change and what must be preserved, including neighboring edges
for a local fillet. In the two-step path, check the current preview's mesh and
required acceptance results before applying. Read back the edited bodies and confirm that the
intended ids and placement remain correct. For a proposal-only request, leave
the verified preview unapplied.

For physical feedback on a load-bearing part, revisit the original contacts
before adding or removing reinforcement. Follow the [load-bearing FDM
workflow](../3d-model/references/fit-and-print-checks.md) and export a native project
backup when the user asks for an editable handoff.

[Sources](../3d-model/sources.yaml) and [grounding](../3d-model/grounding.yaml) cover both workflows. The local MCP is the only runtime dependency.
