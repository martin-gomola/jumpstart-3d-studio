import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { MODEL_NOTE_AXES, modelNoteView } from "../../shared/model-notes.js";
import { sectionAxes } from "../../shared/section-notes.js";
import { modelNoteImage } from "../model-note-image.js";
import { TraySection } from "./tray-section.jsx";
import { SurfaceNotes } from "./surface-notes.jsx";

function NotesWorkspace({ name, description, back, close, children }) {
  return <section className="notes-workspace" aria-labelledby="model-notes-title" onKeyDown={event => {
    event.stopPropagation();
    if (event.key === "Escape" && !event.defaultPrevented) {
      event.preventDefault();
      close();
    }
  }}>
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
  return <NotesWorkspace name={target.name} back="Close Notes" close={close}>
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
        <output>{(Math.round(offset * 100) / 100).toFixed(2)} mm</output>
      </label>}
    </div>
    {kind === "3d" ? <SurfaceNotes mesh={mesh} model={model} request={request} /> : result.error ? <p className="rm-note notes-workspace-error" role="status">{result.error}</p>
      : <TraySection key={kind + axis} section={result.section} image={result.image} model={model} request={request} />}
  </NotesWorkspace>;
}

export function initNotesWorkspace(app, request, getDocument) {
  const button = document.getElementById("btn-model-notes"), panel = document.getElementById("model-notes-panel");
  if (!button || !panel) return;
  const editor = panel.parentElement;
  const maker = document.getElementById("ai-setup-panel");
  const root = createRoot(panel);
  let opener, openDocument, opening = false;
  const close = (restoreFocus = true) => {
    if (panel.hidden) return;
    panel.hidden = true;
    root.render(null);
    editor.append(panel);
    delete panel.dataset.source;
    openDocument = undefined;
    button.setAttribute("aria-expanded", "false");
    update();
    if (restoreFocus && opener?.isConnected && !opener.closest("[hidden]")) opener.focus();
  };
  function show(trigger, content, source) {
    if (!panel.hidden && panel.dataset.source !== source) return;
    opener = trigger;
    panel.dataset.source = source;
    if (source === "maker") maker.after(panel);
    panel.hidden = false;
    button.setAttribute("aria-expanded", String(source === "editor"));
    root.render(content);
    update();
  }
  function update() {
    const active = !panel.hidden && panel.dataset.source === "editor";
    if (active && (openDocument !== getDocument() || app.mode === "arch" || app.simLock)) {
      close(panel.contains(document.activeElement));
      app.toast("Reopen Notes for the current model.");
      return;
    }
    button.disabled = !active && (opening || app.sel.length !== 1 || app.mode === "arch" || !!app.simLock);
    button.title = active ? "Close Notes" : button.disabled ? "Select one body in the editor to open Notes" : "Open Notes for the selected body";
  }
  async function open() {
    if (!panel.hidden) { close(); return; }
    if (opening) return;
    const bodyId = app.sel[0];
    const documentAtOpen = getDocument();
    opening = true;
    update();
    try {
      const target = await request("get_notes_target", { bodyId });
      if (documentAtOpen === getDocument() && app.sel.length === 1 && app.sel[0] === bodyId && app.mode !== "arch" && !app.simLock && maker?.hidden !== false) {
        openDocument = documentAtOpen;
        show(button, <ModelNotes target={target} request={request} close={() => close()} />, "editor");
      }
    } catch (error) { app.toast(error.message, "err"); }
    finally { opening = false; update(); }
  }
  button.onclick = open;
  maker?.addEventListener("workspaceopen", () => { if (panel.dataset.source === "editor") close(false); });
  maker?.addEventListener("workspaceclose", () => { if (panel.dataset.source === "maker") close(false); });
  maker?.addEventListener("makercontextchange", () => { if (panel.dataset.source === "maker") close(false); });
  app.uiListeners.add(update);
  update();
  return (preview, section, trigger) => show(trigger,
    <NotesWorkspace key={preview.previewId + section.id} name={preview.name} description={section.label} back="Back to Mini rack" close={() => close()}>
      <TraySection section={section} preview={preview} request={request} />
    </NotesWorkspace>, "maker");
}
