import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { MODEL_NOTE_AXES, modelNoteView } from "../../shared/model-notes.js";
import { sectionAxes } from "../../shared/section-notes.js";
import { modelNoteImage } from "../model-note-image.js";
import { TraySection } from "./tray-section.jsx";
import { previewViewer } from "../preview-viewer.js";

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function NotesPreview3D({ mesh }) {
  const host = useRef(null), [error, setError] = useState("");
  useLayoutEffect(() => {
    let view;
    try {
      view = previewViewer([{ ...mesh, matrix: IDENTITY }], {}, { focusDetail: true });
      host.current.append(view.element);
    } catch { setError("The interactive 3D view is unavailable."); }
    return () => view?.dispose();
  }, [mesh]);
  return <div ref={host} className="notes-preview-3d">{error && <p className="rm-note" role="status">{error}</p>}</div>;
}

function NotesWorkspace({ name, description, back, close, children }) {
  return <section className="rack-manager notes-workspace" aria-labelledby="model-notes-title">
    <header className="notes-workspace-header">
      <div><h2 id="model-notes-title">Notes</h2><p>{name}{description && ` · ${description}`}</p></div>
      <button type="button" className="rm-btn" onClick={close} autoFocus>{back}</button>
    </header>
    {children}
  </section>;
}

function ModelNotes({ target, request, close }) {
  const [kind, setKind] = useState("view"), [axis, setAxis] = useState("Y"), [sectionAt, setSectionAt] = useState(null);
  const depth = sectionAxes(axis)[2];
  const min = target.mesh.bounds.min[depth], max = target.mesh.bounds.max[depth];
  const offset = sectionAt ?? (min + max) / 2;
  const result = useMemo(() => {
    if (kind === "3d") return {};
    try {
      const section = modelNoteView(target.mesh, kind, axis, offset);
      return { section, image: kind === "view" ? modelNoteImage(target.mesh, section) : null };
    } catch (error) { return { error: error.message }; }
  }, [target, kind, axis, offset]);
  const { mesh, ...model } = target;
  const options = [["view", "View"], ["section", "Section"], ["3d", "3D"]];
  return <NotesWorkspace name={target.name} back="Back to editor" close={close}>
    <div className="notes-workspace-controls">
      <div className="rm-seg" role="group" aria-label="Drawing type">
        {options.map(([id, label]) => <button key={id} type="button" className="rm-seg-btn" aria-pressed={kind === id} onClick={() => setKind(id)}>{label}</button>)}
      </div>
      {kind !== "3d" && <div className="rm-seg" role="group" aria-label="View direction">
        {MODEL_NOTE_AXES.map(option => <button key={option.axis} type="button" className="rm-seg-btn" aria-pressed={axis === option.axis}
          onClick={() => { setAxis(option.axis); setSectionAt(null); }}>{option.label}</button>)}
      </div>}
      {kind === "section" && <label className="notes-offset">Section position
        <input type="range" min={min} max={max} step="any" value={offset}
          onChange={event => setSectionAt(Math.min(max, Math.max(min, Math.round(event.currentTarget.valueAsNumber * 100) / 100)))} />
        <output>{offset.toFixed(2)} mm</output>
      </label>}
    </div>
    {kind === "3d" ? <NotesPreview3D mesh={mesh} /> : result.error ? <p className="rm-note notes-workspace-error" role="status">{result.error}</p>
      : <TraySection key={kind + axis} section={result.section} image={result.image} model={model} request={request} />}
  </NotesWorkspace>;
}

export function initNotesWorkspace(app, request) {
  const button = document.getElementById("btn-model-notes"), dialog = document.getElementById("model-notes-dialog");
  if (!button || !dialog) return;
  const root = createRoot(dialog);
  let opener;
  const close = () => dialog.close();
  function show(trigger, content) {
    if (dialog.open) return;
    opener = trigger;
    root.render(content);
    dialog.showModal();
  }
  function update() {
    button.disabled = app.sel.length !== 1 || app.mode === "arch" || !!app.simLock;
    button.title = button.disabled ? "Select one body in the editor to open Notes" : "Open Notes for the selected body";
  }
  async function open() {
    button.disabled = true;
    try {
      const target = await request("get_notes_target", { bodyId: app.sel[0] });
      show(button, <ModelNotes target={target} request={request} close={close} />);
    } catch (error) { app.toast(error.message, "err"); }
    finally { update(); }
  }
  button.onclick = open;
  dialog.addEventListener("close", () => { root.render(null); update(); opener?.focus(); });
  app.uiListeners.add(update);
  update();
  return (preview, section, trigger) => show(trigger,
    <NotesWorkspace name={preview.name} description={section.label} back="Back to Mini rack" close={close}>
      <TraySection section={section} preview={preview} request={request} />
    </NotesWorkspace>);
}
