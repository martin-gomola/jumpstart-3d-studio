export const MCP_TOOL_GROUPS = [
  {
    title: "Create and edit models",
    tools: [
      "jumpstart_preview_model", "jumpstart_preview_parameters", "jumpstart_preview_native_model",
      "jumpstart_preview_native_parameters", "jumpstart_preview_lathe", "jumpstart_preview_frame",
      "jumpstart_preview_resize_body", "jumpstart_preview_new_document", "jumpstart_preview_feature_edit",
      "jumpstart_apply_model", "jumpstart_undo",
    ],
  },
  {
    title: "Inspect the workspace and geometry",
    tools: [
      "jumpstart_list_editors", "jumpstart_get_document", "jumpstart_get_capabilities",
      "jumpstart_inspect_geometry", "jumpstart_select_geometry", "jumpstart_list_section_notes",
      "jumpstart_render_note_view",
      "jumpstart_save_document", "jumpstart_reopen_document",
    ],
  },
  {
    title: "Imports and 3D printing",
    tools: [
      "jumpstart_list_imports", "jumpstart_get_outline", "jumpstart_inspect_print_project",
      "jumpstart_get_filament_reference", "jumpstart_list_minirack_parts", "jumpstart_preview_minirack_part",
    ],
  },
  {
    title: "Drawings and exports",
    tools: ["jumpstart_render_drawing", "jumpstart_export_drawing", "jumpstart_export_model", "jumpstart_export_project"],
  },
  {
    title: "Guided tutorials",
    tools: ["jumpstart_start_tutorial", "jumpstart_get_tutorial_status"],
  },
];

export const MCP_TOOL_NAMES = MCP_TOOL_GROUPS.flatMap(group => group.tools);
