import { useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";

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
    const attached = state.selection && `${state.selection.bodyName} · 1 ${state.selection.kind}`;
    if (panel) return <section className="ai-geometry-panel" aria-label="Geometry for AI">
      <h3>Geometry for AI</h3>
      <p>Attach a feature target before asking your connected assistant to edit it.</p>
      <div className="ai-geometry-actions">
        <button type="button" className="btn" onClick={() => start("edge")}>Attach edge</button>
        <button type="button" className="btn" onClick={() => start("face")}>Attach face</button>
        {attached && <button type="button" className="btn" onClick={() => selection.clear()}>Remove attachment</button>}
      </div>
      <span role="status">{state.message || attached}</span>
    </section>;
    if (!state.kind && !attached) return null;
    return <div className="ai-geometry-indicator">
      <span role="status">{state.message || (state.kind ? `Pick ${state.kind === "edge" ? "an edge" : "a face"} to attach to AI` : `Attached to AI · ${attached}`)}</span>
      {state.kind
        ? <button type="button" className="btn" onClick={() => { selection.cancel(); canvas.focus(); }}>Cancel</button>
        : <button type="button" className="btn" onClick={() => { selection.clear(); canvas.focus(); }}>Remove</button>}
    </div>;
  }

  if (context) createRoot(context).render(<Feedback panel />);
  createRoot(banner).render(<Feedback />);
}
