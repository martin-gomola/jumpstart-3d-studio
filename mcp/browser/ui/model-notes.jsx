import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { MODEL_NOTE_AXES, modelNoteView } from "../../shared/model-notes.js";
import { sectionAxes } from "../../shared/section-notes.js";
import { modelNoteImage } from "../model-note-image.js";
import { TraySection } from "./tray-section.jsx";

function NotesWorkspace({ target, request, close }) {
  const [kind, setKind] = useState("view"), [axis, setAxis] = useState("Y"), [sectionAt, setSectionAt] = useState(null);
  const depth = sectionAxes(axis)[2];
  const min = target.mesh.bounds.min[depth], max = target.mesh.bounds.max[depth];
  const offset = sectionAt ?? (min + max) / 2;
  const result = useMemo(() => {
    try {
      const section = modelNoteView(target.mesh, kind, axis, offset);
      return { section, image: kind === "view" ? modelNoteImage(target.mesh, section) : null };
    } catch (error) { return { error: error.message }; }
  }, [target, kind, axis, offset]);
  const { mesh, ...model } = target;
  const options = [["view", "View"], ["section", "Section"]];
  return <section className="rack-manager notes-workspace" aria-labelledby="model-notes-title">
    <header className="notes-workspace-header">
      <div><h2 id="model-notes-title">Notes</h2><p>{target.name}</p></div>
      <button type="button" className="rm-btn" onClick={close} autoFocus>Back to editor</button>
    </header>
    <div className="notes-workspace-controls">
      <div className="rm-seg" role="group" aria-label="Drawing type">
        {options.map(([id, label]) => <button key={id} type="button" className="rm-seg-btn" aria-pressed={kind === id} onClick={() => setKind(id)}>{label}</button>)}
      </div>
      <div className="rm-seg" role="group" aria-label="View direction">
        {MODEL_NOTE_AXES.map(option => <button key={option.axis} type="button" className="rm-seg-btn" aria-pressed={axis === option.axis}
          onClick={() => { setAxis(option.axis); setSectionAt(null); }}>{option.label}</button>)}
      </div>
      {kind === "section" && <label className="notes-offset">Section position
        <input type="range" min={min} max={max} step="any" value={offset}
          onChange={event => setSectionAt(Math.min(max, Math.max(min, Math.round(event.currentTarget.valueAsNumber * 100) / 100)))} />
        <output>{offset.toFixed(2)} mm</output>
      </label>}
    </div>
    {result.error ? <p className="rm-note notes-workspace-error" role="status">{result.error}</p>
      : <TraySection key={kind + axis} section={result.section} image={result.image} model={model} request={request} />}
  </section>;
}

export function initNotesWorkspace(app, request) {
  const button = document.getElementById("btn-model-notes"), dialog = document.getElementById("model-notes-dialog");
  if (!button || !dialog) return;
  const root = createRoot(dialog);
  function update() {
    button.disabled = app.sel.length !== 1 || app.mode === "arch" || !!app.simLock;
    button.title = button.disabled ? "Select one body in the editor to open Notes" : "Open Notes for the selected body";
  }
  async function open() {
    button.disabled = true;
    try {
      const target = await request("get_notes_target", { bodyId: app.sel[0] });
      root.render(<NotesWorkspace target={target} request={request} close={() => dialog.close()} />);
      dialog.showModal();
    } catch (error) { app.toast(error.message, "err"); }
    finally { update(); }
  }
  button.onclick = open;
  dialog.addEventListener("close", () => { root.render(null); update(); button.focus(); });
  app.uiListeners.add(update);
  update();
}
