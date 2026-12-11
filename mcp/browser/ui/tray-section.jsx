import { useEffect, useRef, useState } from "react";
import { sectionBoard, SECTION_NOTE_MAX_TEXT } from "../../shared/section-notes.js";

const tools = [["arrow", "Arrow"], ["line", "Line"], ["highlight", "Highlight"], ["text", "Text"]];

function Mark({ kind, points, text, scale, middle }) {
  const [a, b = a] = points;
  if (kind === "text") {
    const end = a[0] > middle;
    return <g><title>{text}</title><circle cx={a[0]} cy={a[1]} r={scale * 0.6} />
      <text x={a[0] + scale * (end ? -1.5 : 1.5)} y={a[1] - scale} textAnchor={end ? "end" : "start"} fontSize={scale * 3.2}>
        {text.length > 42 ? text.slice(0, 41) + "…" : text}
      </text></g>;
  }
  if (kind === "highlight") return <rect className="rm-note-highlight" x={Math.min(a[0], b[0])} y={Math.min(a[1], b[1])} width={Math.abs(a[0] - b[0])} height={Math.abs(a[1] - b[1])} />;
  const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
  const head = Math.min(scale * 2.4, length * 0.4);
  const ux = length ? dx / length : 0, uy = length ? dy / length : 0;
  return <g>
    <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
    {kind === "arrow" && length > 0 && <polygon points={`${b[0]},${b[1]} ${b[0] - head * (ux + uy * 0.4)},${b[1] - head * (uy - ux * 0.4)} ${b[0] - head * (ux - uy * 0.4)},${b[1] - head * (uy + ux * 0.4)}`} />}
  </g>;
}

export function TraySection({ section, preview, request, model, image }) {
  const board = sectionBoard(section), drawing = useRef(null), start = useRef(null), writing = useRef(false);
  const [kind, setKind] = useState("arrow"), [text, setText] = useState("");
  const [draft, setDraft] = useState(null), [cursor, setCursor] = useState(null);
  const [notes, setNotes] = useState([]), [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    (async () => {
      const current = [];
      let after = 0, page;
      do {
        page = await request("list_section_notes", { sectionId: section.id,
          ...(model ? { bodyId: model.bodyId } : { assetId: preview.assetId }), limit: 50, after });
        current.push(...page.notes);
        after = page.nextCursor;
      } while (active && page.hasMore);
      if (active) setNotes(current);
    })().catch(error => { if (active) setMessage(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [request, section.id, model?.bodyId, preview?.assetId]);
  if (!board) return <p className="rm-note">This plane does not cut the tray.</p>;
  const { lines, viewBox, project } = board;
  const [minX, minY, width, height] = viewBox;
  const scale = Math.max(width, height) / 100;
  const middle = [minX + width / 2, minY + height / 2];
  const clamp = ([x, y]) => [Math.max(minX, Math.min(minX + width, x)), Math.max(minY, Math.min(minY + height, y))];
  function point(event, aimInside = false) {
    const matrix = drawing.current.getScreenCTM();
    if (!matrix) return null;
    const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    if (aimInside) return clamp([x, y]);
    return x >= minX && x <= minX + width && y >= minY && y <= minY + height ? [x, y] : null;
  }
  function cancel() { start.current = null; setDraft(null); }
  async function save(points) {
    if (writing.current || loading) return;
    cancel();
    writing.current = true;
    try {
      const input = { kind, points, ...(kind === "text" ? { text } : {}) };
      const note = model
        ? await request("record_model_note", { ...model, view: { kind: section.kind, axis: section.axis, offset: section.offset }, note: input })
        : await request("record_section_note", { previewId: preview.previewId, bodyId: preview.bodyId, sectionId: section.id, note: input });
      setNotes(old => [...old, note]); setMessage("Saved for MCP.");
      if (kind === "text") setText("");
    } catch (error) { setMessage(error.message); }
    finally { writing.current = false; }
  }
  function begin(at, pointerId) {
    if (!at || writing.current || loading) return;
    if (kind === "text") {
      if (!text.trim()) { setMessage("Type the note, then place it on the section."); return; }
      void save([at]); return;
    }
    start.current = { at, pointerId };
    setDraft({ kind, points: [at, at] }); setMessage("");
  }
  function press(event) {
    const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (event.key === "Escape") { event.stopPropagation(); cancel(); return; }
    const here = cursor ?? middle;
    if (Object.hasOwn(moves, event.key)) {
      event.preventDefault(); event.stopPropagation();
      const next = clamp(here.map((value, i) => value + moves[event.key][i] * scale * (event.shiftKey ? 3 : 1)));
      setCursor(next);
      if (start.current?.pointerId === null) setDraft({ kind, points: [start.current.at, next] });
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault(); event.stopPropagation();
      if (start.current) void save([start.current.at, here]);
      else { setCursor(here); begin(here, null); }
    }
  }
  const here = model && section.kind === "section" ? notes.filter(note => note.section.offset === section.offset) : notes;
  const visible = model ? here.filter(note => note.part.shapeFingerprint === model.shapeFingerprint) : here;
  const older = here.length - visible.length;
  return <figure className="rm-tray-section rm-section-board">
    <div className="rm-seg rm-section-tools" role="group" aria-label="Annotation tools">
      {tools.map(([id, label]) => <button key={id} type="button" className="rm-seg-btn" aria-pressed={kind === id}
        onClick={() => { cancel(); setKind(id); setMessage(""); }}>{label}</button>)}
    </div>
    {kind === "text" && <label className="rm-section-text">Note text
      <input value={text} maxLength={SECTION_NOTE_MAX_TEXT} onChange={event => setText(event.target.value)} />
    </label>}
    <svg ref={drawing} role="img" aria-label={section.label} aria-describedby="rack-section-note-controls" tabIndex={0} viewBox={viewBox.join(" ")}
      onKeyDown={press} onBlur={() => setCursor(null)}
      onPointerDown={event => {
        if (event.button !== 0 || !event.isPrimary) return;
        const at = point(event); if (!at) return;
        event.preventDefault(); drawing.current.focus(); setCursor(null);
        begin(at, event.pointerId);
        if (start.current?.pointerId === event.pointerId) drawing.current.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        if (start.current?.pointerId !== event.pointerId) return;
        const at = point(event, true);
        if (at) setDraft({ kind, points: [start.current.at, at] });
      }}
      onPointerUp={event => {
        if (start.current?.pointerId !== event.pointerId) return;
        const at = point(event, true);
        if (at) void save([start.current.at, at]); else cancel();
      }}
      onLostPointerCapture={event => { if (start.current?.pointerId === event.pointerId) cancel(); }}>
      {image && <image href={image} x={minX} y={minY} width={width} height={height} preserveAspectRatio="none" />}
      <path d={lines.map(([a, b]) => `M${a.join(",")}L${b.join(",")}`).join("")} />
      <g className="rm-section-marks">
        {visible.map(note => <Mark key={note.sequence} {...note} points={(note.localPoints ?? note.points).map(project)} scale={scale} middle={middle[0]} />)}
        {draft && <Mark {...draft} scale={scale} middle={middle[0]} />}
        {cursor && <circle cx={cursor[0]} cy={cursor[1]} r={scale * 0.6} />}
      </g>
    </svg>
    <figcaption>{model ? section.kind === "section" ? `${section.axis} = ${section.offset} mm in body coordinates` : section.label
      : `${section.axis} = ${section.offset} mm in print pose`} · {visible.length} saved {visible.length === 1 ? "note" : "notes"}{older > 0 && ` · ${older} from earlier geometry`}</figcaption>
    <p id="rack-section-note-controls" className="rm-note">{kind === "text" ? "Click to place text." : "Drag to place a mark."} With keyboard, use arrows and Enter.</p>
    <p className="rm-note" role="status">{message}</p>
  </figure>;
}
