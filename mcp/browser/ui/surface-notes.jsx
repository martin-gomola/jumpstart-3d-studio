import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SECTION_NOTE_MAX_TEXT } from "../../shared/section-notes.js";
import { SURFACE_NOTE_VIEW } from "../../shared/model-notes.js";
import { sectionNoteHandover } from "../../shared/section-note-handover.js";
import { previewViewer } from "../preview-viewer.js";
import { SidebarToggle } from "./controls.jsx";

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const tools = [["orbit", "Orbit"], ["select", "Select"], ["arrow", "Arrow"], ["text", "Text"]];
const compactPanel = element => (element?.closest(".notes-panel")?.clientWidth ?? window.innerWidth) <= 620;

function projectMarks(notes, project) {
  return notes.flatMap(note => {
    const position = project(note.localAnchor);
    return position ? [{ note, position }] : [];
  });
}

export function SurfaceNotes({ mesh, model, request }) {
  const host = useRef(null), viewer = useRef(null), activeNotes = useRef([]), pick = useRef(null);
  const controlsHost = useRef(null);
  const busy = useRef(false);
  const [frame, setFrame] = useState(null), [error, setError] = useState("");
  const [kind, setKind] = useState("orbit"), [text, setText] = useState("");
  const [editText, setEditText] = useState("");
  const [notes, setNotes] = useState([]), [marks, setMarks] = useState([]);
  const [selected, setSelected] = useState(null), [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const selectedNote = notes.find(note => note.noteId === selected);
  const placing = kind === "arrow" || kind === "text" || kind === "move";
  const allowFocus = useRef(true);

  useLayoutEffect(() => {
    setSidebarOpen(!compactPanel(host.current));
    try {
      const view = previewViewer([{ ...mesh, matrix: IDENTITY }], {}, {
        focusDetail: true,
        controlsHost: controlsHost.current,
        canFocusDetail: () => allowFocus.current,
        onPick: hit => pick.current?.(hit),
        onDraw: project => { if (activeNotes.current.length) setMarks(projectMarks(activeNotes.current, project)); },
      });
      viewer.current = view;
      host.current.append(view.element);
      setFrame(view.frame);
      return () => { viewer.current = null; view.dispose(); };
    } catch { setError("The interactive 3D view is unavailable."); }
  }, [mesh]);

  useEffect(() => {
    let active = true;
    (async () => {
      const notes = [];
      let after = 0, page;
      do {
        page = await request("list_section_notes", { bodyId: model.bodyId, sectionId: SURFACE_NOTE_VIEW.id, currentOnly: true, limit: 50, after });
        notes.push(...page.notes.filter(note => note.part.shapeFingerprint === model.shapeFingerprint));
        after = page.nextCursor;
      } while (active && page.hasMore);
      if (active) setNotes(notes);
    })().catch(error => { if (active) setMessage(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [request, model.bodyId, model.shapeFingerprint]);

  useLayoutEffect(() => {
    activeNotes.current = notes;
    if (viewer.current) setMarks(projectMarks(notes, viewer.current.projectVisible));
  }, [notes]);

  async function save(change) {
    if (busy.current || loading) return;
    busy.current = true;
    try {
      const note = await request("record_model_note", { ...model, view: SURFACE_NOTE_VIEW, ...change });
      if (note.change === "deleted") {
        setNotes(current => current.filter(entry => entry.noteId !== note.noteId));
        setSelected(null);
        setMessage("Deleted.");
      } else {
        setNotes(current => note.change === "updated"
          ? current.map(entry => entry.noteId === note.noteId ? note : entry)
          : [...current, note]);
        select(note);
        if (note.change === "created") setKind("orbit");
        setText("");
        setMessage(note.change === "updated" ? "Changes saved." : "Saved for MCP.");
      }
    } catch (error) { setMessage(error.message); }
    finally { busy.current = false; }
  }
  function select(note) {
    setSelected(note.noteId);
    setEditText(note.text ?? "");
    setKind("select");
    setMessage("");
  }
  async function copyForAI(list = [selectedNote]) {
    try {
      await navigator.clipboard.writeText(sectionNoteHandover({ model, section: SURFACE_NOTE_VIEW, notes: list }));
      setMessage("Copied for AI.");
    } catch { setMessage("Could not copy the note."); }
  }
  function returnToModel() {
    if (compactPanel(host.current)) setSidebarOpen(false);
    viewer.current?.frame.querySelector("canvas")?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    allowFocus.current = !placing;
    pick.current = hit => {
      if (!placing || busy.current || loading) return;
      if (kind === "text" && !text.trim()) { setMessage("Enter the note text first."); return; }
      const surface = hit();
      if (!surface) { setMessage("Choose a point on the visible surface."); return; }
      if (kind === "move" && selectedNote) {
        void save({ replaceSequence: selectedNote.sequence,
          note: { ...surface, kind: selectedNote.kind, text: selectedNote.text } });
      } else {
        void save({ note: { kind, ...surface, ...(text.trim() ? { text: text.trim() } : {}) } });
      }
    };
  });

  // The new mark's text sits in the saved marks sidebar, like the 2D inspector; with the sidebar
  // closed it gets its own row under the toolbar, so it never covers the model.
  const textField = (kind === "text" || kind === "arrow") && <label className="rm-section-text">{kind === "text" ? "Note text" : "What should change?"}
    <input value={text} maxLength={SECTION_NOTE_MAX_TEXT} placeholder={kind === "text" ? "Describe this note" : "Optional, e.g. round this corner"} onChange={event => setText(event.target.value)} />
  </label>;
  return <div className="notes-preview-3d">
    <div className="notes-surface-toolbar">
      <div className="rm-seg" role="group" aria-label="3D annotation tools">
        {tools.map(([id, label]) => <button key={id} type="button" className="rm-seg-btn" aria-pressed={kind === id}
          onClick={() => { setKind(id); setMessage(""); }}>{label}</button>)}
      </div>
      <div ref={controlsHost} className="notes-camera-controls" />
      <SidebarToggle open={sidebarOpen} controls="notes-saved-marks" label="saved marks" onToggle={() => setSidebarOpen(open => !open)} />
    </div>
    {!sidebarOpen && textField && <div className="notes-surface-text-row">{textField}</div>}
    <div className="notes-surface-feedback">
      <p className="rm-note">{placing
        ? <>{kind === "move" ? "Click the new point on the surface." : "Click the surface to place the mark."} With keyboard, focus the preview and press Enter to use the crosshair.</>
        : "Drag to rotate. Double-click a spot to focus and zoom."}</p>
      <p className="rm-note" role="status">{error || message}</p>
    </div>
    <div className={`notes-surface-stage${sidebarOpen ? " has-sidebar" : ""}`}>
      <div ref={host} className={placing ? "notes-surface-picking" : undefined} />
      {frame && createPortal(<svg className="notes-surface-overlay" aria-hidden="true">
        <svg x="50%" y="50%" overflow="visible" className="notes-surface-crosshair"><path d="M-7 0H7M0 -7V7" /></svg>
        {marks.map(({ note, position: [x, y] }) => {
          const side = x > frame.clientWidth / 2 ? -1 : 1;
          const rise = y < 34 ? -1 : 1;
          return <g key={note.noteId} data-note-id={note.noteId}
            className={`${note.noteId === selected ? "is-selected " : ""}${placing ? "" : "is-pickable"}`}
            onClick={placing ? undefined : () => select(note)}
            transform={`translate(${x},${y})`}>
            <circle className="notes-surface-hit" r="13" />
            {note.kind === "arrow"
              ? <><path className="notes-surface-hit" d={`M${side * 26} ${rise * -26}L0 0`} />
                <path d={`M${side * 26} ${rise * -26}L0 0L${side * 4} ${rise * -10}M0 0L${side * 10} ${rise * -4}`} /></>
              : <circle r="4" />}
            <text x={side * (note.kind === "arrow" ? 29 : 9)} y={rise * (note.kind === "arrow" ? -29 : -9)}
              textAnchor={side < 0 ? "end" : "start"}>{note.kind === "arrow" ? `#${note.noteId}`
                : note.text.length > 36 ? note.text.slice(0, 35) + "…" : note.text}</text>
          </g>;
        })}
      </svg>, frame)}
      <aside id="notes-saved-marks" className="notes-saved-marks" aria-labelledby="notes-saved-marks-title" hidden={!sidebarOpen}>
        <h3 id="notes-saved-marks-title">Saved marks <span>{notes.length}</span></h3>
        {sidebarOpen && textField}
        {notes.length === 0 && <p className="rm-note">{loading ? "Loading marks…" : "No saved marks yet."}</p>}
        <div role="group" aria-label="Saved marks" className="notes-mark-list">
          {notes.map(note => <button key={note.noteId} type="button" className="rm-btn" aria-pressed={note.noteId === selected}
            onClick={() => select(note)}>{note.kind === "arrow" ? `Arrow #${note.noteId}${note.text ? ` · ${note.text}` : ""}` : `#${note.noteId} ${note.text}`}</button>)}
        </div>
        {notes.length > 0 && !selectedNote && <button type="button" className="rm-btn studio-primary" onClick={() => void copyForAI(notes)}>Copy all marks for AI</button>}
        {selectedNote && <div role="group" aria-label="Selected mark actions" className="notes-mark-actions">
          <button type="button" className="rm-btn" onClick={() => {
            const found = viewer.current?.focusPoint(selectedNote.localAnchor, selectedNote.viewAngle);
            if (found) returnToModel();
            setMessage(found ? "" : "This point is hidden. Rotate the model to bring the surface into view.");
          }}>Show on model</button>
          <button type="button" className="rm-btn" aria-pressed={kind === "move"}
            onClick={() => {
              if (kind !== "move") returnToModel();
              setKind(kind === "move" ? "select" : "move"); setMessage("");
            }}>Move point</button>
          {selectedNote && <>
            <label className="rm-section-text">{selectedNote.kind === "text" ? "Edit note text" : "Edit intent"}
              <input maxLength={SECTION_NOTE_MAX_TEXT} value={editText} onChange={event => setEditText(event.target.value)} />
            </label>
            <button type="button" className="rm-btn" disabled={selectedNote.kind === "text" && !editText.trim() || editText.trim() === (selectedNote.text ?? "")}
              onClick={() => void save({ replaceSequence: selectedNote.sequence, editText })}>Save text</button>
          </>}
          <button type="button" className="rm-btn studio-primary" onClick={() => void copyForAI()}>Copy for AI</button>
          <button type="button" className="rm-btn" onClick={() => void save({ deleteSequence: selectedNote.sequence })}>Delete mark</button>
        </div>}
      </aside>
    </div>
  </div>;
}
