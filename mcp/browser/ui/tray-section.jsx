import { useEffect, useMemo, useRef, useState } from "react";
import { sectionBoard, SECTION_NOTE_MAX_TEXT } from "../../shared/section-notes.js";
import { sectionNoteHandover } from "../../shared/section-note-handover.js";

const tools = [["select", "Select"], ["arrow", "Arrow"], ["line", "Line"], ["highlight", "Highlight"], ["text", "Text"]];

const outline = lines => lines.map(([a, b]) => `M${a.join(",")}L${b.join(",")}`).join("");
const printPlane = section => `${section.axis} = ${section.offset} mm in print pose`;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const boardCenter = ([x, y, width, height]) => [x + width / 2, y + height / 2];
const clampPoint = ([x, y], [left, top, width, height]) =>
  [clamp(x, left, left + width), clamp(y, top, top + height)];
const MAX_ZOOM = 8;
const ZOOM_STEP = 1.25;

function resizeViewport(full, current, factor, anchor = boardCenter(current)) {
  const [x, y, width, height] = current;
  const ratio = clamp(full[2] / width * factor, 1, MAX_ZOOM);
  if (ratio === 1) return null;
  const nextWidth = full[2] / ratio, nextHeight = full[3] / ratio;
  const [u, v] = clampPoint(anchor, current);
  return [
    clamp(u - (u - x) * nextWidth / width, full[0], full[0] + full[2] - nextWidth),
    clamp(v - (v - y) * nextHeight / height, full[1], full[1] + full[3] - nextHeight),
    nextWidth, nextHeight,
  ];
}

function drawingPoint(svg, event) {
  const matrix = svg.getScreenCTM();
  if (!matrix) return null;
  const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
  return [x, y];
}

export function TraySectionPreview({ section, openNotes }) {
  const board = sectionBoard(section);
  if (!board) return <p className="rm-note">This plane does not cut the tray.</p>;
  return <figure className="rm-tray-section">
    <svg role="img" aria-label={section.label} viewBox={board.viewBox.join(" ")}>
      <path d={outline(board.lines)} />
    </svg>
    <figcaption>{printPlane(section)}</figcaption>
    <button type="button" className="rm-btn" aria-controls="model-notes-panel" onClick={openNotes}>Open in Notes</button>
  </figure>;
}

function Mark({ kind, points, text, scale, middle }) {
  const [a, b = a] = points;
  if (kind === "text") {
    const end = a[0] > middle;
    return <g><title>{text}</title><circle cx={a[0]} cy={a[1]} r={scale * 0.6} />
      <text x={a[0] + scale * (end ? -1.5 : 1.5)} y={a[1] - scale} textAnchor={end ? "end" : "start"} fontSize={scale * 3.2}>
        {text.length > 42 ? text.slice(0, 41) + "…" : text}
      </text></g>;
  }
  if (kind === "highlight") return <><title>{text || "Highlighted area"}</title><rect className="rm-note-highlight" x={Math.min(a[0], b[0])} y={Math.min(a[1], b[1])} width={Math.abs(a[0] - b[0])} height={Math.abs(a[1] - b[1])} /></>;
  const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
  const head = Math.min(scale * 2.4, length * 0.4);
  const ux = length ? dx / length : 0, uy = length ? dy / length : 0;
  return <g><title>{text || (kind === "arrow" ? "Arrow" : "Line")}</title>
    <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
    {kind === "arrow" && length > 0 && <polygon points={`${b[0]},${b[1]} ${b[0] - head * (ux + uy * 0.4)},${b[1] - head * (uy - ux * 0.4)} ${b[0] - head * (ux - uy * 0.4)},${b[1] - head * (uy + ux * 0.4)}`} />}
  </g>;
}

export function TraySection({ section, preview, request, model, image }) {
  const board = useMemo(() => sectionBoard(section), [section]);
  const drawing = useRef(null), start = useRef(null), writing = useRef(false);
  const [kind, setKind] = useState("arrow"), [text, setText] = useState("");
  const [draft, setDraft] = useState(null), [cursor, setCursor] = useState(null);
  const [notes, setNotes] = useState([]), [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [picked, setPicked] = useState(null), [editText, setEditText] = useState("");
  const [viewport, setViewport] = useState(null);
  const [notesError, setNotesError] = useState("");
  const full = board?.viewBox;
  useEffect(() => {
    const svg = drawing.current;
    if (!svg || !full) return;
    function wheel(event) {
      if (event.ctrlKey || event.metaKey || event.deltaY === 0 || start.current) return;
      const anchor = drawingPoint(svg, event);
      if (!anchor) return;
      event.preventDefault();
      const factor = event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP;
      setCursor(null);
      setViewport(current => resizeViewport(full, current ?? full, factor, anchor));
    }
    svg.addEventListener("wheel", wheel, { passive: false });
    return () => svg.removeEventListener("wheel", wheel);
  }, [full]);
  useEffect(() => {
    let active = true;
    setLoading(true); setNotes([]); setNotesError(""); setPicked(null);
    (async () => {
      const current = [];
      let after = 0, page;
      do {
        page = await request("list_section_notes", { sectionId: section.id, currentOnly: true,
          ...(model ? { bodyId: model.bodyId } : { assetId: preview.assetId }), limit: 50, after });
        current.push(...page.notes);
        after = page.nextCursor;
      } while (active && page.hasMore);
      if (active) setNotes(current);
    })().catch(error => { if (active) { setNotesError(error.message); setMessage(error.message); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [request, section.id, model?.bodyId, preview?.assetId]);
  if (!board) return <p className="rm-note">This plane does not intersect the part.</p>;
  const { lines, viewBox, project } = board;
  const [minX, minY, width, height] = viewBox;
  const frame = viewport ?? viewBox;
  const zoom = Math.round(width / frame[2] * 100);
  const scale = Math.max(frame[2], frame[3]) / 100;
  const middle = boardCenter(frame);
  const here = model && section.kind === "section" ? notes.filter(note => note.section.offset === section.offset) : notes;
  const visible = model ? here.filter(note => note.part.shapeFingerprint === model.shapeFingerprint) : here;
  const older = here.length - visible.length;
  const selected = visible.find(note => note.noteId === picked);
  const painted = selected ? [...visible.filter(note => note !== selected), selected] : visible;
  const select = note => { setPicked(note?.noteId ?? null); setEditText(note?.text ?? ""); };
  const coordinates = note => (note.localPoints ?? note.points).map(project);
  function point(event, aimInside = false) {
    const at = drawingPoint(drawing.current, event);
    if (!at) return null;
    const bounded = clampPoint(at, frame);
    return aimInside || bounded.every((value, i) => value === at[i]) ? bounded : null;
  }
  function cancel() { start.current = null; setDraft(null); }
  function zoomBy(factor) {
    cancel();
    setCursor(null);
    setViewport(current => factor ? resizeViewport(viewBox, current ?? viewBox, factor) : null);
  }
  async function write(input, editing, removing = false) {
    if (writing.current || loading) return;
    cancel();
    writing.current = true;
    try {
      const change = removing ? { deleteSequence: editing.sequence }
        : { note: input, ...(editing ? { replaceSequence: editing.sequence } : {}) };
      const note = model
        ? await request("record_model_note", { ...model, view: { kind: section.kind, axis: section.axis, offset: section.offset }, ...change })
        : await request("record_section_note", { previewId: preview.previewId, bodyId: preview.bodyId, sectionId: section.id, ...change });
      setNotes(old => [...old.filter(entry => entry.noteId !== note.noteId), ...(removing ? [] : [note])]);
      if (editing) select(removing ? null : note);
      setMessage(removing ? "Deleted." : editing ? "Changes saved." : "Saved for MCP.");
      if (!editing) setText("");
    } catch (error) { setMessage(error.message); }
    finally { writing.current = false; }
  }
  const create = points => write({ kind, points, ...(text.trim() ? { text: text.trim() } : {}) });
  const edit = (note, points, label = note.text ?? "") => write({ kind: note.kind, points, ...(label.trim() ? { text: label.trim() } : {}) }, note);
  function chooseTool(next) {
    cancel();
    if (next !== "select") select(null);
    setKind(next);
    setMessage("");
  }
  function deleteMark() {
    if (writing.current) return;
    drawing.current?.focus();
    if (selected) void write(null, selected, true);
    else chooseTool("select");
  }
  async function copyInstructions() {
    try {
      const content = sectionNoteHandover({ model, preview, section, notes: visible, older, notesError });
      await navigator.clipboard.writeText(content);
      setMessage("Instructions copied. Paste them into your AI agent's chat.");
    } catch { setMessage("Unable to copy instructions. Check clipboard access and try again."); }
  }
  function begin(at, pointerId) {
    if (!at || writing.current || loading) return;
    if (kind === "text") {
      if (!text.trim()) { setMessage("Type the note, then place it on the section."); return; }
      void create([at]); return;
    }
    start.current = { at, pointerId };
    setDraft({ kind, points: [at, at] }); setMessage("");
  }
  function movePoints(points, delta, handle) {
    if (handle !== null) return points.map((point, i) => i === handle
      ? clampPoint(point.map((value, j) => value + delta[j]), viewBox) : point);
    const [dx, dy] = delta.map((value, axis) => {
      const low = Math.min(...points.map(point => point[axis])), high = Math.max(...points.map(point => point[axis]));
      return Math.max(viewBox[axis] - low, Math.min(viewBox[axis] + viewBox[axis + 2] - high, value));
    });
    return points.map(([x, y]) => [x + dx, y + dy]);
  }
  function editPoints(drag, at) { return movePoints(drag.points, at.map((v, i) => v - drag.at[i]), drag.handle); }
  function press(event) {
    const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (event.key === "Escape" && (start.current || selected)) {
      event.preventDefault(); event.stopPropagation(); cancel(); if (selected) select(null); return;
    }
    if (kind === "select") {
      if (selected && (event.key === "Delete" || event.key === "Backspace")) {
        event.preventDefault(); event.stopPropagation(); void write(null, selected, true);
      } else if (selected && Object.hasOwn(moves, event.key)) {
        event.preventDefault(); event.stopPropagation();
        const handle = event.target.dataset?.handle;
        const delta = moves[event.key].map(value => value * scale * (event.shiftKey ? 3 : 1));
        void edit(selected, movePoints(coordinates(selected), delta, handle === undefined ? null : Number(handle)));
      }
      return;
    }
    const here = cursor ?? middle;
    if (Object.hasOwn(moves, event.key)) {
      event.preventDefault(); event.stopPropagation();
      const next = clampPoint(here.map((value, i) => value + moves[event.key][i] * scale * (event.shiftKey ? 3 : 1)), frame);
      setCursor(next);
      if (start.current?.pointerId === null) setDraft({ kind, points: [start.current.at, next] });
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault(); event.stopPropagation();
      if (start.current) void create([start.current.at, here]);
      else { setCursor(here); begin(here, null); }
    }
  }
  return <figure className="rm-tray-section rm-section-board">
    <div className="rm-section-toolbar">
      <div className="rm-seg rm-section-tools" role="group" aria-label="Annotation tools">
        {tools.map(([id, label]) => <button key={id} type="button" className="rm-seg-btn" aria-pressed={kind === id}
          onClick={() => chooseTool(id)}>{label}</button>)}
      </div>
      <div className="rm-seg" role="group" aria-label="Drawing zoom">
        <button type="button" className="rm-seg-btn" aria-label="Zoom out" disabled={!viewport} onClick={() => zoomBy(1 / ZOOM_STEP)}>−</button>
        <button type="button" className="rm-seg-btn" aria-label="Fit drawing" title="Fit drawing" disabled={!viewport}
          onClick={() => zoomBy(null)}>{zoom}%</button>
        <button type="button" className="rm-seg-btn" aria-label="Zoom in" disabled={zoom >= MAX_ZOOM * 100} onClick={() => zoomBy(ZOOM_STEP)}>+</button>
      </div>
      <button type="button" className="rm-btn" disabled={loading || !visible.length} onClick={deleteMark}>Delete mark</button>
    </div>
    <svg ref={drawing} role="img" aria-label={section.label} aria-describedby="rack-section-note-controls" tabIndex={0} viewBox={frame.join(" ")}
      onKeyDown={press} onBlur={() => setCursor(null)}
      onPointerDown={event => {
        if (event.button !== 0 || !event.isPrimary) return;
        const at = point(event); if (!at) return;
        event.preventDefault(); drawing.current.focus(); setCursor(null);
        if (kind === "select") {
          if (loading || writing.current) return;
          const mark = event.target.closest("[data-note-id]");
          const note = visible.find(entry => entry.noteId === Number(mark?.dataset.noteId));
          select(note);
          if (note) {
            const handle = event.target.dataset.handle;
            start.current = { at, pointerId: event.pointerId, note, points: coordinates(note),
              clientX: event.clientX, clientY: event.clientY, handle: handle === undefined ? null : Number(handle) };
          }
        } else begin(at, event.pointerId);
        if (start.current?.pointerId === event.pointerId) drawing.current.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        if (start.current?.pointerId !== event.pointerId) return;
        const at = point(event, true);
        if (at) {
          const drag = start.current;
          setDraft(drag.note ? { ...drag.note, points: editPoints(drag, at) } : { kind, points: [drag.at, at] });
        }
      }}
      onPointerUp={event => {
        if (start.current?.pointerId !== event.pointerId) return;
        const at = point(event, true);
        const drag = start.current;
        if (!at) return cancel();
        if (!drag.note) return void create([drag.at, at]);
        if (Math.hypot(event.clientX - drag.clientX, event.clientY - drag.clientY) < 3) return cancel();
        const points = editPoints(drag, at);
        if (points.some((point, i) => Math.hypot(point[0] - drag.points[i][0], point[1] - drag.points[i][1]) >= 0.1))
          void edit(drag.note, points);
        else cancel();
      }}
      onLostPointerCapture={event => { if (start.current?.pointerId === event.pointerId) cancel(); }}>
      {image && <image href={image} x={minX} y={minY} width={width} height={height} preserveAspectRatio="none" />}
      <path d={outline(lines)} />
      <g className="rm-section-marks">
        {painted.map(note => {
          const points = coordinates(note), [a, b = a] = points;
          return <g key={note.noteId} data-note-id={note.noteId} className={kind === "select" ? "rm-note-selectable" : undefined}
            tabIndex={kind === "select" ? 0 : undefined} aria-label={`Select ${note.kind} ${visible.indexOf(note) + 1}${note.text ? `: ${note.text}` : ""}`}
            onFocus={() => { if (kind === "select") select(note); }}>
            {kind === "select" && (note.kind === "text"
              ? <circle className="rm-note-hit-dot" cx={a[0]} cy={a[1]} r={scale * 2} />
              : note.kind !== "highlight" && <line className="rm-note-hit" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />)}
            {draft?.noteId !== note.noteId && <Mark {...note} points={points} scale={scale} middle={middle[0]} />}
            {selected?.noteId === note.noteId && (draft?.points ?? points).map(([x, y], i) =>
              <circle key={i} className="rm-note-handle" data-handle={i} tabIndex={0} aria-label={i ? "End handle" : "Start handle"} cx={x} cy={y} r={scale * 1.05} />)}
          </g>;
        })}
        {draft && <Mark {...draft} scale={scale} middle={middle[0]} />}
        {cursor && <circle cx={cursor[0]} cy={cursor[1]} r={scale * 0.6} />}
      </g>
    </svg>
    <figcaption>{model ? section.kind === "section" ? `${section.axis} = ${Number(section.offset.toFixed(2))} mm in body coordinates` : section.label
      : printPlane(section)} · {visible.length} saved {visible.length === 1 ? "note" : "notes"}{older > 0 && ` · ${older} from earlier geometry`}</figcaption>
    <div className="notes-inspector">
      {kind === "select" && selected && <div className="rm-note-actions">
        <label className="rm-section-text">{selected.kind === "text" ? "Edit note text" : "Edit intent"} <input value={editText} maxLength={SECTION_NOTE_MAX_TEXT} onChange={event => setEditText(event.target.value)} /></label>
        <button type="button" className="rm-btn" onClick={() => void edit(selected, coordinates(selected), editText)}
          disabled={selected.kind === "text" && !editText.trim() || editText.trim() === (selected.text ?? "")}>Save text</button>
      </div>}
      {kind !== "select" && <label className="rm-section-text">{kind === "text" ? "Note text" : "What should change?"}
        <input value={text} maxLength={SECTION_NOTE_MAX_TEXT} placeholder={kind === "text" ? "Describe this note" : "Optional, e.g. round this corner"} onChange={event => setText(event.target.value)} />
      </label>}
      <div className="notes-mark-list" role="group" aria-label="Saved marks">
        <h3>Saved marks</h3>
        {!loading && !notesError && visible.length === 0 && <p className="rm-note">No marks in this view yet.</p>}
        {visible.map(note => <button key={note.noteId} type="button" className="rm-btn" aria-pressed={selected?.noteId === note.noteId}
          onClick={() => { chooseTool("select"); select(note); }}>{note.kind[0].toUpperCase() + note.kind.slice(1)} #{note.noteId}{note.text && ` · ${note.text}`}</button>)}
      </div>
      {visible.length > 0 && <button type="button" className="rm-btn studio-primary" disabled={loading} onClick={() => void copyInstructions()}>Copy instructions</button>}
    </div>
    <p id="rack-section-note-controls" className="rm-note">{kind === "select"
      ? selected ? "Click Delete mark or press Delete to remove the selected mark. Drag it or its handles to move it."
        : "Select a mark on the drawing to move or delete it."
      : <>{kind === "text" ? "Click to place text." : "Drag to place a mark."} With keyboard, use arrows and Enter.</>} Scroll over the drawing to zoom.</p>
    <p className="rm-note" role="status">{message}</p>
  </figure>;
}
