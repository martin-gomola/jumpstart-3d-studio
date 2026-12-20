// The local server reports which editor build it serves. A tab that loaded an older build keeps
// running its old MCP bridge until it reloads, so it saves the design and reloads itself once it
// is idle: never mid-command, mid-preview or inside an open editor command. A server restart that
// serves the same bundle keeps the same build id and does not reload the tab.
export function buildReloadDecision({ known, build, idle }) {
  if (typeof build !== "string" || !build) return { known, reload: false };
  if (!known) return { known: build, reload: false };
  if (build === known) return { known, reload: false };
  return { known, reload: idle };
}
