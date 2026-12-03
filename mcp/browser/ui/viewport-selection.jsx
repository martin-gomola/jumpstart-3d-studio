import { useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";

// One line to paste into any agent chat: the name a person reads and the id jumpstart_get_document lists.
export const partReference = selection => `${selection.kind === "body" ? "Part" : `${selection.kind[0].toUpperCase()}${selection.kind.slice(1)} on`} "${selection.bodyName}" (bodyId ${selection.bodyId})`;

function CopyReference({ selection }) {
  const [copied, setCopied] = useState(false);
  return <button type="button" className="btn" onClick={() => navigator.clipboard.writeText(partReference(selection)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>
    {copied ? "Copied" : "Copy reference"}</button>;
}

export function mountViewportSelection(selection, workspace, canvas) {
  const context = document.getElementById("ai-geometry-context");
  const banner = document.createElement("div");
  banner.className = "ai-geometry-banner";
  canvas.parentElement.append(banner);

  function start(kind) {
    if (!selection.start(kind)) return;
    workspace.close();
    canvas.focus({ preventScroll: true });
  }

  function Feedback({ panel = false }) {
    const state = useSyncExternalStore(selection.subscribe, selection.getState);
    const attached = state.selection && (state.selection.kind === "body" ? `${state.selection.bodyName} · part` : `${state.selection.bodyName} · 1 ${state.selection.kind}`);
    if (panel) return <section className="ai-geometry-panel" aria-label="Geometry for AI">
      <h3>Geometry for AI</h3>
      <p>Attach a part, edge or face, then refer to it as "the attached part" in your assistant's chat: it reads it over MCP, no screenshot needed. Copy reference gives you a line to paste.</p>
      <div className="ai-geometry-actions">
        <button type="button" className="btn" onClick={() => start("body")}>Attach part</button>
        <button type="button" className="btn" onClick={() => start("edge")}>Attach edge</button>
        <button type="button" className="btn" onClick={() => start("face")}>Attach face</button>
        {attached && <CopyReference selection={state.selection} />}
        {attached && <button type="button" className="btn" onClick={() => selection.clear()}>Remove attachment</button>}
      </div>
      <span role="status">{state.message || attached}</span>
    </section>;
    if (!state.kind && !attached) return null;
    return <div className="ai-geometry-indicator">
      <span role="status">{state.message || (state.kind ? `Pick ${{ body: "a part", edge: "an edge", face: "a face" }[state.kind]} to attach to AI` : `Attached to AI · ${attached}`)}</span>
      {!state.kind && <CopyReference selection={state.selection} />}
      {state.kind
        ? <button type="button" className="btn" onClick={() => { selection.cancel(); canvas.focus(); }}>Cancel</button>
        : <button type="button" className="btn" onClick={() => { selection.clear(); canvas.focus(); }}>Remove</button>}
    </div>;
  }

  if (context) createRoot(context).render(<Feedback panel />);
  createRoot(banner).render(<Feedback />);
}
