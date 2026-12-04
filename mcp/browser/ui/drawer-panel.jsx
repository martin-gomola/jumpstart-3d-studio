import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { BIN_SIDES } from "../../shared/gridfinity-walls.js";
import { evenDividerPositions } from "../../shared/gridfinity-dividers.js";
import { partEnvelope, partPrintFit } from "../../shared/gridfinity-envelope.js";
import { placementError, drawerBinBaseZ, binFloor, binWall } from "../../shared/drawer-layout.js";
import { normalizeBinLimits } from "../../shared/gridfinity-limits.js";
import { normalizeCornerSpacers } from "../../shared/drawer-spacers.js";
import { DividerPositionEditor } from "./divider-position-editor.jsx";
import { PART_LIMITS } from "./part-planner.js";
import { normalizePrintArea } from "../../shared/print-area.js";
import { drawerStatus } from "./drawer-planner.js";
import { numberValid } from "./field-text.js";
import { DimensionGuide, Labelled, NumberField, TextField, MagnetControls, WallControls, LabelWallControl, PreviewProgress, SidebarRail, SidebarToggle, usePreviewView } from "./controls.jsx";
import { BinDimensions, FingerScoopControl, PocketForm, CompartmentFields, ThicknessFields, THICKNESS_LIMITS } from "./part-options.jsx";
import { COMPARTMENT_LIMITS, MAX_POCKETS, newPocketDraft, nextPocketIndex, pocketDraftValid, pocketFromDraft, draftFromPocket, referencePatch } from "./pocket-draft.js";

const DRAWER_LIMITS = { width: { min: 42, max: 881.99 }, depth: { min: 42, max: 881.99 }, height: { min: 14, max: 10000 }, floor: { min: 0.8, max: 6 }, wall: { min: 0.8, max: 4 } };
const SPACER_LIMITS = { clearance: { min: 0, max: 1, step: 0.1 }, spacerHeight: { min: 1, max: 12, step: 0.5 }, leg: { min: 5, max: 60, step: 1 } };
const fieldTexts = draft => {
  const spacers = normalizeCornerSpacers(draft.cornerSpacers || true);
  return { width: draft.width ? String(draft.width) : "", depth: draft.depth ? String(draft.depth) : "", height: draft.height ? String(draft.height) : "",
    floor: String(draft.floor), wall: String(draft.wall), clearance: String(spacers.clearance), spacerHeight: String(spacers.height), leg: String(spacers.legLength) };
};

export function DrawerPlanner({ planner, hidden, createPreviewView, references = [] }) {
  const state = useSyncExternalStore(planner.subscribe, planner.getState);
  const { draft, busy, selectedId, view, preview } = state;
  const status = drawerStatus(draft), { ready, error } = status, metrics = status.metrics;
  const hasGrid = ready || draft.bins.length > 0 && metrics.columns > 0 && metrics.rows > 0;
  const measuring = !hasGrid && view === "layout";
  const bin = draft.bins.find(entry => entry.id === selectedId);
  const selectedHeight = bin && partEnvelope({ ...bin, floor: binFloor(draft, bin) }).height;
  const [compartmentBinId, setCompartmentBinId] = useState(null);
  const editingCompartments = ready && view === "layout" && bin?.kind === "bin" && bin.id === compartmentBinId;
  const [texts, setTexts] = useState(() => fieldTexts(draft)), [touched, setTouched] = useState({});
  const [baseMagnetsValid, setBaseMagnetsValid] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [gesture, setGesture] = useState(null), [ghost, setGhost] = useState(null);
  const rootRef = useRef(null), layoutRef = useRef(null), boardRef = useRef(null), widthRef = useRef(null), undoRef = useRef(null), redoRef = useRef(null);
  const addBinRef = useRef(null), inspectorRef = useRef(null);
  const compartmentButtonRef = useRef(null), compartmentTitleRef = useRef(null);
  const showSidebar = measuring || sidebarOpen;

  function showCompartments(open) {
    flushSync(() => setCompartmentBinId(open ? bin.id : null));
    (open ? compartmentTitleRef : compartmentButtonRef).current?.focus();
  }

  function openBinEditor(id, focus = false) {
    flushSync(() => {
      setSidebarOpen(true);
      planner.select(id, true);
    });
    const heading = inspectorRef.current;
    heading?.scrollIntoView({ block: "start", inline: "nearest" });
    if (focus) heading?.focus({ preventScroll: true });
  }

  useLayoutEffect(() => { setTexts(fieldTexts(planner.getState().draft)); setTouched({}); }, [state.fieldsVersion]);
  useLayoutEffect(() => { if (!ready) layoutRef.current?.scrollTo(0, 0); }, [ready]);

  // Reordering the measurements or rebuilding a bin inspector can blur its control.
  function history(kind) {
    const active = document.activeElement;
    if (!flushSync(() => planner[kind]())) return;
    const target = rootRef.current.contains(active) && active.getClientRects().length && !active.disabled ? active : undoRef.current.disabled ? redoRef.current : undoRef.current;
    if (!target.disabled) target.focus({ preventScroll: true });
  }
  const keydown = event => {
    if (event.key === "Escape") return;
    const typing = event.target.tagName === "TEXTAREA" || event.target.tagName === "INPUT" && !["checkbox", "radio"].includes(event.target.type);
    if ((event.ctrlKey || event.metaKey) && !typing && ["z", "y"].includes(event.key.toLowerCase())) {
      event.preventDefault();
      history(event.key.toLowerCase() === "y" || event.shiftKey ? "redo" : "undo");
    }
    // Draft navigation must not nudge or undo selected native CAD bodies behind the panel.
    event.stopPropagation();
  };

  const setText = name => text => setTexts(current => ({ ...current, [name]: text }));
  const focusBin = id => [...boardRef.current.querySelectorAll("[data-bin-id]")].find(button => button.dataset.binId === id)?.focus();
  const dimension = (key, label, inputRef) => <NumberField id={`drawer-${key}`} label={label} text={texts[key]} onText={setText(key)} limits={DRAWER_LIMITS[key]} inputRef={inputRef}
    disabled={busy} invalid={touched[key] ? !numberValid(texts[key], DRAWER_LIMITS[key]) : undefined}
    onCommit={text => { setTouched(current => ({ ...current, [key]: true })); if (planner.setDimension(key, Number(text)) === false) setText(key)(String(planner.getState().draft[key])); }} />;

  const spacerValues = values => ({ clearance: Number(values.clearance), height: Number(values.spacerHeight), legLength: Number(values.leg) });
  const spacersValid = Object.entries(SPACER_LIMITS).every(([key, limits]) => numberValid(texts[key], limits));
  const spacerField = (key, id, label) => <NumberField id={`drawer-${id}`} label={label} text={texts[key]} onText={setText(key)} limits={SPACER_LIMITS[key]}
    disabled={busy || !draft.cornerSpacers} onEdit={planner.markEditing}
    onCommit={text => { const next = { ...texts, [key]: text }; if (Object.entries(SPACER_LIMITS).every(([name, limits]) => numberValid(next[name], limits))) planner.setSpacers(spacerValues(next)); }} />;

  const swapDisabled = busy || !!gesture || ![draft.width, draft.depth].every(value => Number.isFinite(value) && value >= 42 && value <= 881.99);
  const dimensionFields = <>
    {dimension("width", "Inside width (mm)", widthRef)}
    {dimension("depth", "Inside depth (mm)")}
    {dimension("height", "Usable height (mm)")}
  </>;
  const drawerCard = <section className="drawer-section" aria-label="Drawer">
    <div className="drawer-section-header">
      <h3 className="ai-with-pictogram"><Labelled icon="dim">Drawer</Labelled></h3>
      <button type="button" disabled={busy} onClick={() => {
        setGesture(null); setGhost(null); setCompartmentBinId(null); setSidebarOpen(true);
        if (flushSync(() => planner.newDrawer())) widthRef.current?.focus();
      }}>New drawer</button>
    </div>
    {measuring ? dimensionFields : <details className="ai-template-group drawer-measurements" open={state.measureOpen}
      onToggle={event => { if (event.currentTarget.open !== planner.getState().measureOpen) planner.setMeasureOpen(event.currentTarget.open); }}>
      <summary className="ai-with-pictogram" aria-label={`Drawer dimensions: ${draft.width} by ${draft.depth} by ${draft.height} millimetres`}>
        <Labelled icon="dim">{`${draft.width} × ${draft.depth} × ${draft.height} mm`}</Labelled>
      </summary>
      {dimensionFields}
    </details>}
    <TextField id="drawer-name" label="Drawer name" value={draft.name} disabled={busy} onCommit={planner.setName} />
    <button id="drawer-swap-dimensions" type="button" className="drawer-swap-dimensions ai-with-pictogram" disabled={swapDisabled}
      title="Swap width and depth, rotating the drawer and its bins 90° clockwise. Usable height stays the same." onClick={() => { if (!gesture) planner.swap(); }}>
      <Labelled icon="rotate">Swap width &amp; depth</Labelled>
    </button>
  </section>;
  const saved = <section key="saved" className="drawer-section drawer-saved" hidden={!state.savedLayouts.length} aria-label="Saved drawer layouts">
    {state.savedLayouts.length > 0 && <h3>Saved drawer layouts</h3>}
    <div className="ai-template-actions">
      {state.savedLayouts.map(entry => <button key={entry.definition.layoutId} type="button" disabled={busy} onClick={() => planner.loadLayout(entry)}>{entry.definition.name}</button>)}
    </div>
  </section>;
  const fit = <p key="fit" id="drawer-fit" className="ai-template-note" aria-live="polite">{status.fit}</p>;
  const baseplateCard = ready && <section key="baseplates" className="drawer-section" aria-label="Baseplates and spacers">
    <div className="drawer-section-header">
      <h3 className="ai-with-pictogram"><Labelled icon="grid">Baseplates &amp; spacers</Labelled></h3>
    </div>
    <label className="ai-template-field" htmlFor="drawer-baseplate">
      <input id="drawer-baseplate" type="checkbox" checked={draft.includeBaseplate} disabled={busy} onChange={event => planner.setBaseplate(event.target.checked)} />
      <span>Include matching baseplates</span>
    </label>
    <label className="ai-template-field" htmlFor="drawer-baseplate-clips">
      <input id="drawer-baseplate-clips" type="checkbox" checked={!!status.clips} disabled={busy || !status.canJoinBaseplates} aria-describedby="drawer-clip-note" onChange={event => planner.setClips(event.target.checked)} />
      <span>Join baseplate tiles with top clips</span>
    </label>
    <p id="drawer-clip-note" className="ai-template-note" role="status" hidden={!status.clipNote}>{status.clipNote}</p>
    <label className="ai-template-field" htmlFor="drawer-corner-spacers">
      <input id="drawer-corner-spacers" type="checkbox" checked={!!draft.cornerSpacers} disabled={busy || !draft.includeBaseplate || !ready}
        onChange={event => planner.setSpacers(event.target.checked ? spacerValues(texts) : false)} />
      <span>Corner spacers</span>
    </label>
    <div className="ai-template-fields" hidden={!draft.cornerSpacers}>
      {spacerField("clearance", "spacer-clearance", "Outer-edge clearance (mm)")}{spacerField("spacerHeight", "spacer-height", "Spacer height (mm)")}{spacerField("leg", "spacer-leg", "Contact leg length (mm)")}
    </div>
    {draft.cornerSpacers && <label className="ai-template-field" htmlFor="drawer-integrated-spacers"><input id="drawer-integrated-spacers" type="checkbox" checked={!!draft.cornerSpacers.integrated} disabled={busy} onChange={event => planner.setSpacers({ ...draft.cornerSpacers, integrated: event.target.checked })} /><span>Join spacers to baseplate</span></label>}
    <p className="ai-template-note" role="status" hidden={!status.spacerNote}>{status.spacerNote}</p>
    <MagnetControls id="drawer-baseplate-magnets" label="Baseplate magnet pockets" value={draft.baseplateMagnets || false} disabled={busy || !draft.includeBaseplate}
      onInput={planner.markEditing} onChange={planner.setBaseMagnets} onValid={valid => setBaseMagnetsValid(valid)} />
    <p className="ai-template-note" hidden={!draft.baseplateMagnets}>{status.carrierNote}</p>
  </section>;
  const inspector = bin && ready && <section className="drawer-section drawer-inspector" aria-label="Selected bin" data-selected-bin-id={bin.id}><BinInspector key={bin.id} planner={planner} draft={draft} bin={bin} busy={busy} references={references}
    headingRef={inspectorRef} compartmentButtonRef={compartmentButtonRef} editingCompartments={editingCompartments} onCompartments={() => {
      if (view !== "layout") planner.setView("layout");
      showCompartments(!editingCompartments);
    }} onRemoved={() => addBinRef.current?.focus()} /></section>;
  const defaultsCard = ready && <section key="defaults" className="drawer-section" aria-label="Bin defaults">
    <div className="drawer-section-header">
      <h3 className="ai-with-pictogram"><Labelled icon="sketch">Bin defaults</Labelled></h3>
    </div>
    <ThicknessFields id="drawer" texts={texts} disabled={busy} invalid={name => touched[name] ? !numberValid(texts[name], DRAWER_LIMITS[name]) : undefined}
      onText={(name, text) => setText(name)(text)} onCommit={(name, text) => { setTouched(current => ({ ...current, [name]: true })); planner.setDimension(name, Number(text)); }} />
    <p className="ai-template-note">Defaults for every bin. A bin can override them in its construction settings.</p>
  </section>;
  const message = <p key="message" id="drawer-message" className="ai-template-message" role="status" aria-live="polite" data-error={state.message.error ? "true" : undefined}>{state.message.text}</p>;

  const previewDisabled = !ready || busy || !!error || !baseMagnetsValid || !!draft.cornerSpacers && !spacersValid || state.editing;
  const showGrid = () => { setCompartmentBinId(null); planner.setView("layout"); };
  const showPreview = () => {
    if (preview && !state.stale) planner.setView("preview");
    else void planner.preview();
  };
  const addBins = action => { showGrid(); action(); };

  const cell = event => {
    const rect = boardRef.current.getBoundingClientRect();
    return { x: Math.floor((event.clientX - rect.left) / rect.width * metrics.columns), y: metrics.rows - 1 - Math.floor((event.clientY - rect.top) / rect.height * metrics.rows) };
  };
  const candidate = (active, point) => {
    const { start, bin: moving } = active;
    if (active.type === "draw") return { x: Math.min(start.x, point.x), y: Math.min(start.y, point.y), columns: Math.abs(start.x - point.x) + 1, rows: Math.abs(start.y - point.y) + 1 };
    if (active.type === "move") return { ...moving, x: moving.x + point.x - start.x, y: moving.y + point.y - start.y };
    return { ...moving, columns: Math.max(1, point.x - moving.x + 1), rows: Math.max(1, moving.y + moving.rows - point.y), y: Math.min(point.y, moving.y + moving.rows - 1) };
  };
  const board = {
    onPointerDown(event) {
      if (busy || event.button !== 0 || !ready) return;
      const target = event.target.closest("[data-bin-id]"), hit = target && draft.bins.find(entry => entry.id === target.dataset.binId);
      if (hit) planner.select(hit.id);
      setGesture({ pointerId: event.pointerId, start: cell(event), bin: hit && structuredClone(hit), type: !hit ? "draw" : event.target.closest("[data-resize]") ? "resize" : "move" });
      boardRef.current.setPointerCapture(event.pointerId); event.preventDefault();
    },
    onPointerMove(event) {
      if (!gesture || gesture.pointerId !== event.pointerId) return;
      const next = candidate(gesture, cell(event)), failure = placementError(draft, next, gesture.bin?.id);
      setGhost({ rect: next, invalid: !!failure, text: failure ? "Doesn’t fit" : `${next.columns} × ${next.rows}` });
    },
    onPointerUp(event) {
      if (!gesture || gesture.pointerId !== event.pointerId) return;
      const active = gesture, next = candidate(active, cell(event));
      setGesture(null); setGhost(null);
      if (boardRef.current.hasPointerCapture(event.pointerId)) boardRef.current.releasePointerCapture(event.pointerId);
      const unchanged = active.type === "move" && next.x === active.bin.x && next.y === active.bin.y;
      if (unchanged) {
        openBinEditor(active.bin.id);
        return;
      }
      flushSync(() => planner.gestureEnd(active.type, next));
      focusBin(planner.getState().selectedId);
    },
    onPointerCancel() { setGesture(null); setGhost(null); },
  };
  const position = rect => ({ left: `${rect.x / metrics.columns * 100}%`, bottom: `${rect.y / metrics.rows * 100}%`, width: `${rect.columns / metrics.columns * 100}%`, height: `${rect.rows / metrics.rows * 100}%` });
  const binKeyDown = (entry, event) => {
    if (busy) return;
    const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowDown: [0, -1], ArrowUp: [0, 1] }[event.key];
    if (direction) {
      event.preventDefault();
      const change = event.shiftKey ? { columns: entry.columns + direction[0], rows: entry.rows + direction[1] } : { x: entry.x + direction[0], y: entry.y + direction[1] };
      flushSync(() => { planner.select(entry.id); planner.updateBin(change); });
      focusBin(entry.id);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openBinEditor(entry.id, true);
    }
  };

  return <div ref={rootRef} className="ai-drawer-mode gridfinity-workbench single-stage-workbench" hidden={hidden} aria-busy={String(busy)} onKeyDown={keydown}>
      <div className="bin-toolbar">
        <div className="bin-view-switch" role="group" aria-label="Drawer view">
          <button type="button" className="ai-with-pictogram" aria-pressed={view === "layout"} disabled={busy} onClick={showGrid}><Labelled icon="grid">2D</Labelled></button>
          <button type="button" className="ai-with-pictogram" aria-pressed={view === "preview"} disabled={previewDisabled} onClick={showPreview}><Labelled icon="box">3D</Labelled></button>
        </div>
        <div className="ai-template-actions drawer-bin-actions">
          <button ref={addBinRef} type="button" className="ai-with-pictogram" disabled={busy || !ready || draft.bins.length >= 16} onClick={() => addBins(planner.addBin)}><Labelled icon="add">Add bin</Labelled></button>
          <button type="button" className="ai-with-pictogram" disabled={busy || !ready} onClick={() => addBins(planner.fill)}><Labelled icon="pattern">Fill gaps</Labelled></button>
        </div>
        <div className="ai-template-actions">
          <button ref={undoRef} type="button" className="ai-with-pictogram" disabled={busy || !state.undo.length} onClick={() => history("undo")}><Labelled icon="undo">Undo layout</Labelled></button>
          <button ref={redoRef} type="button" className="ai-with-pictogram" disabled={busy || !state.redo.length} onClick={() => history("redo")}><Labelled icon="redo">Redo</Labelled></button>
        </div>
        <div className="bin-toolbar-end">
          {view === "preview" && (state.continueVisible
            ? <button type="button" className="ai-template-primary" onClick={() => document.getElementById("ai-setup-close").click()}>Continue in editor</button>
            : state.cached
              ? <button type="button" className="ai-template-primary" disabled={previewDisabled} onClick={planner.apply}>{preview.replaceExisting ? "Update layout in document" : "Add layout to document"}</button>
              : <button type="button" className="ai-template-primary" disabled={previewDisabled} onClick={planner.preview}>Refresh 3D</button>)}
          {measuring && <button type="button" className="drawer-example" disabled={busy} onClick={planner.example}>Use example (336 × 252 mm)</button>}
          {!measuring && <SidebarToggle open={sidebarOpen} controls="drawer-settings-sidebar" onToggle={() => setSidebarOpen(open => !open)} />}
        </div>
      </div>
    <div className="drawer-work-area" data-setup={measuring} data-sidebar-open={String(showSidebar)}>
    <div className="bin-stage drawer-stage" role="region" aria-label="Drawer preview">
      {busy && !state.cached && <PreviewProgress />}
      {editingCompartments && <section className="bin-plan drawer-compartment-view" aria-label="Compartment design">
        <div className="drawer-view-toolbar">
          <h3 ref={compartmentTitleRef} tabIndex={-1}>Compartment layout</h3>
          <button type="button" onClick={() => showCompartments(false)}>Back to drawer grid</button>
        </div>
        <DividerPositionEditor key={bin.id} id="drawer-bin-divider" message="drawer-message" bin={bin} wall={binWall(draft, bin)}
          showEmptyPlan quiet disabled={busy} onCommit={dividerPositions => planner.updateBin({ dividerPositions })} />
      </section>}
      <div ref={layoutRef} className="drawer-layout-view" hidden={view !== "layout" || editingCompartments}>
        <div className="drawer-board-area">
          <div className="drawer-empty" hidden={!measuring}>
            <DimensionGuide kind="drawer" title="Inside measurements"
              width={Number(texts.width)} depth={Number(texts.depth)} height={Number(texts.height)}
              note="Height: floor to lowest obstruction with the drawer closed." />
          </div>
          <div ref={boardRef} id="drawer-board" className="drawer-board" role="group" aria-label="Drawer layout. Drag empty cells to draw a bin; drag a bin to move it." hidden={!hasGrid}
            style={hasGrid ? { "--drawer-columns": metrics.columns, "--drawer-rows": metrics.rows, aspectRatio: `${metrics.columns} / ${metrics.rows}` } : undefined} {...board}>
            {hasGrid && draft.bins.map((entry, index) => <BinButton key={entry.id} bin={entry} index={index} selected={selectedId === entry.id} invalid={!!placementError(draft, entry, entry.id)} busy={busy || !ready} style={position(entry)}
              onKeyDown={event => binKeyDown(entry, event)} onClick={event => { if (event.detail === 0) openBinEditor(entry.id, true); }} />)}
            <div className="drawer-ghost" hidden={!ghost} aria-hidden="true" data-invalid={ghost ? String(ghost.invalid) : undefined} style={ghost ? position(ghost.rect) : undefined}>{ghost?.text}</div>
          </div>
          <p className="drawer-front" hidden={!hasGrid}>
            {bin ? `${bin.label} · ${bin.columns} × ${bin.rows} cells · ${selectedHeight.toFixed(1)} mm tall` : "Front of drawer"}
          </p>
        </div>
      </div>
      <section className="bin-model drawer-3d" hidden={view !== "preview"} aria-label="Drawer 3D preview">
        {preview && <PreviewContent key={preview.seq} preview={preview} createPreviewView={createPreviewView} />}
      </section>
    </div>
    <aside id="drawer-settings-sidebar" className="drawer-sidebar" aria-label="Drawer settings">
    <div className="drawer-readout">
      {ready && fit}
      {view === "layout" && ready && <p id="drawer-summary" className="ai-template-note" aria-live="polite">{status.summary}</p>}
      {view === "preview" && preview && <p className="ai-template-note">{preview.parts} parts{preview.rotated > 0 ? ` · ${preview.rotated} require a 90° print-bed turn` : ""}</p>}
      {state.stale && view === "preview" && <p className="ai-template-note">Preview out of date.</p>}
      {busy && state.cached && <p role="status" className="ai-template-note">Applying layout…</p>}
      {message}
    </div>
    <div className="drawer-options">
      {inspector}
      {drawerCard}
      {baseplateCard}
      {defaultsCard}
      {saved}
    </div>
    </aside>
    <SidebarRail open={showSidebar} sidebar="drawer-settings-sidebar" onOpen={() => setSidebarOpen(true)} />
    </div>
  </div>;
}

function BinButton({ bin, index, selected, invalid, busy, style, onKeyDown, onClick }) {
  const openSides = bin.openSides || [];
  const dividers = bin.dividerPositions || evenDividerPositions(bin.dividers);
  let title = `${bin.label} · ${bin.columns} × ${bin.rows}`, label = `${bin.label}, ${bin.columns} by ${bin.rows} cells. Arrow keys move; Shift and arrows resize.`;
  if (bin.closeGaps) { title += ". Flush joining ends"; label += " Flush joining ends."; }
  if (openSides.length) { title += `. Open sides: ${openSides.join(", ")}.`; label += ` Open sides: ${openSides.join(", ")}.`; }
  const sides = Object.fromEntries(BIN_SIDES.map(side => [`data-open-${side}`, String(openSides.includes(side))]));
  return <button type="button" className="drawer-bin" data-bin-id={bin.id} data-compact={String(bin.columns === 1 && bin.rows === 1)} aria-pressed={String(selected)}
    title={title} aria-label={label} disabled={busy} {...sides} data-open-sides={String(openSides.length > 0)} data-close-gaps={String(bin.closeGaps === true)}
    data-invalid={invalid ? "true" : undefined} style={style} onKeyDown={onKeyDown} onClick={onClick}>
    <span className="drawer-bin-dividers" aria-hidden="true">
      {dividers.x.map(value => <span key={value} className="drawer-bin-divider-x" style={{ left: `${value * 100}%` }} />)}
      {dividers.y.map(value => <span key={value} className="drawer-bin-divider-y" style={{ bottom: `${value * 100}%` }} />)}
    </span>
    <span className="drawer-bin-index">{String(index + 1)}</span>
    <strong>{bin.label}</strong>
    <small>{`${bin.columns} × ${bin.rows}`}</small>
    {selected && <span className="drawer-resize" data-resize="true" aria-hidden="true" />}
  </button>;
}

function PreviewContent({ preview, createPreviewView }) {
  const contentRef = useRef(null), fallback = usePreviewView(contentRef, preview.previewId, createPreviewView);
  return <div ref={contentRef} className="ai-preview-content">
    {fallback && preview.image && <>
      <img src={preview.image.dataUrl} alt="3D preview of the proposed drawer bins and baseplates" />
      <p className="ai-template-note">Interactive view unavailable. Showing the preview image.</p>
    </>}
  </div>;
}

function useDetails(initial) {
  const [open, setOpen] = useState(initial);
  return { open, onToggle: event => setOpen(event.currentTarget.open) };
}

function BinInspector({ planner, draft, bin, busy, references, headingRef, onRemoved, compartmentButtonRef, editingCompartments, onCompartments }) {
  const names = (bin.openSides || []).map(side => side[0].toUpperCase() + side.slice(1));
  const rooms = useBinTexts(planner, { x: String(bin.dividers.x + 1), y: String(bin.dividers.y + 1) }, { x: COMPARTMENT_LIMITS, y: COMPARTMENT_LIMITS });
  const thickness = useBinTexts(planner, { floor: String(binFloor(draft, bin)), wall: String(binWall(draft, bin)) }, THICKNESS_LIMITS);
  const height = useBinTexts(planner, { heightUnits: String(bin.heightUnits) }, { heightUnits: PART_LIMITS.heightUnits });
  const ownThickness = bin.floor !== undefined || bin.wall !== undefined;
  const access = useDetails(names.length > 0 || !!bin.labelWall || !!bin.fingerScoop), more = useDetails(false);
  const accessSummary = [names.length && `Open: ${names.join(", ")}`, bin.labelWall && "Label wall", bin.fingerScoop && `Finger scoop: ${bin.fingerScoop[0].toUpperCase() + bin.fingerScoop.slice(1)}`].filter(Boolean).join(" · ") || "Open sides & access";
  const printHeight = normalizePrintArea(draft.printArea)?.height ?? Infinity;
  const canIncrease = (key, value) => {
    try { partPrintFit({ ...bin, [key]: value, floor: binFloor(draft, bin) }, draft.printArea, bin.label); return true; }
    catch { return false; }
  };
  const canUseHeight = heightUnits => {
    const { height } = partEnvelope({ ...bin, heightUnits, floor: binFloor(draft, bin) });
    return height + drawerBinBaseZ(draft) <= draft.height && height <= printHeight;
  };
  const envelope = partEnvelope({ ...bin, floor: binFloor(draft, bin) }), total = envelope.height;
  const stackingNote = bin.openSides?.length === 4 ? "All walls are open; the stacking rim is removed." : bin.lip
    ? `Rim: +4.4 mm. Bin body: ${total.toFixed(1)} mm. Check the full stack against drawer height.`
    : "Adds a 4.4 mm rim for stacking another bin.";
  return <>
    <div className="drawer-inspector-header">
      <div className="drawer-section-header">
        <h3 ref={headingRef} tabIndex={-1} className="ai-with-pictogram"><Labelled icon="box">{bin.label}</Labelled></h3>
      </div>
      <div className="ai-template-actions">
        <button type="button" className="ai-with-pictogram" disabled={busy} onClick={planner.rotateBin}><Labelled icon="rotate">Rotate</Labelled></button>
        <button type="button" className="ai-with-pictogram" disabled={busy} onClick={planner.duplicateBin}><Labelled icon="duplicate">Duplicate</Labelled></button>
        <button type="button" className="ai-template-remove ai-with-pictogram" disabled={busy}
          onClick={() => { flushSync(() => planner.removeBin()); onRemoved(); }}><Labelled icon="del">Remove bin</Labelled></button>
      </div>
    </div>
    <TextField id="drawer-bin-label" label="Name" value={bin.label} disabled={busy} onCommit={label => planner.updateBin({ label })} />
    <BinDimensions bin={bin} envelope={envelope} limits={normalizeBinLimits(draft.binLimits)} disabled={busy}
      canIncrease={canIncrease} canUseHeight={canUseHeight} onChange={(key, value) => planner.updateBin({ [key]: value })}
      heightField={<NumberField id="drawer-bin-height-units" label="Body height (7 mm steps)" text={height.texts.heightUnits} limits={PART_LIMITS.heightUnits}
        disabled={busy} invalid={height.invalid("heightUnits")} onText={value => height.setText("heightUnits", value)}
        onEdit={height.edit} onCommit={() => height.commit(texts => ({ heightUnits: Number(texts.heightUnits) }))("heightUnits")}
        result={numberValid(height.texts.heightUnits, PART_LIMITS.heightUnits) ? `${partEnvelope({ ...bin, heightUnits: Number(height.texts.heightUnits), floor: binFloor(draft, bin) }).height.toFixed(1)} mm` : undefined} />} />
    {bin.kind === "bin" && <>
      <div className="ai-template-group">
        <label className="ai-template-field" htmlFor="drawer-bin-stackable">
          <input id="drawer-bin-stackable" type="checkbox" checked={bin.lip} disabled={busy} aria-describedby="drawer-bin-stacking-note" onChange={event => planner.updateBin({ lip: event.target.checked })} />
          <span>Stackable rim</span>
        </label>
        <p id="drawer-bin-stacking-note" className="ai-template-note">{stackingNote}</p>
      </div>
      <fieldset className="gridfinity-compartment-fields">
        <legend>Compartments</legend>
        <CompartmentFields id="drawer-bin-compartments" texts={rooms.texts} disabled={busy} invalid={rooms.invalid} onText={rooms.setText} onEdit={rooms.edit}
          onCommit={rooms.commit(texts => ({ dividers: { x: Number(texts.x) - 1, y: Number(texts.y) - 1 } }))} />
        <button ref={compartmentButtonRef} type="button" aria-pressed={editingCompartments} disabled={busy}
          onClick={onCompartments}>Edit compartment layout</button>
      </fieldset>
      <details className="drawer-wall-options" open={access.open} onToggle={access.onToggle}>
        <summary className="ai-with-pictogram"><Labelled icon="shell">{accessSummary}</Labelled></summary>
        <WallControls id="drawer-close-gaps" heading="Open sides" value={bin.openSides} closeGaps={bin.closeGaps} disabled={busy}
          onChange={(openSides, closeGaps) => planner.updateBin({ openSides, closeGaps })} onCloseGaps={closeGaps => planner.updateBin({ closeGaps })} />
        <LabelWallControl id="drawer-bin-label-wall" value={bin.labelWall} disabled={busy} frontOpen={bin.openSides?.includes("front")} onChange={labelWall => planner.updateBin({ labelWall: labelWall || undefined })} />
        <FingerScoopControl value={bin.fingerScoop} slope={bin.fingerScoopSlope} openSides={bin.openSides || []} disabled={busy}
          onChange={(fingerScoop, fingerScoopSlope) => planner.updateBin({ fingerScoop, fingerScoopSlope })} />
      </details>
    </>}
    {bin.kind === "insert" && <BinPockets planner={planner} bin={bin} busy={busy} references={references} />}
    <details className="drawer-advanced" open={more.open} onToggle={more.onToggle}>
      <summary className="ai-with-pictogram"><Labelled icon="sketch">Construction &amp; part type</Labelled></summary>
      <div className="ai-template-shapes" role="group" aria-label="Part type">
        {[["bin", "Storage bin"], ["insert", "Insert blank"]].map(([kind, text]) => <button key={kind} type="button" disabled={busy} aria-pressed={String(bin.kind === kind)}
          onClick={() => planner.updateBin({ kind, ...(kind === "insert" ? { dividers: { x: 0, y: 0 }, lip: false, openSides: [], closeGaps: false } : { pockets: undefined }) })}>{text}</button>)}
      </div>
      <label className="ai-template-field" htmlFor="drawer-bin-own-thickness">
        <input id="drawer-bin-own-thickness" type="checkbox" checked={ownThickness} disabled={busy}
          onChange={event => planner.updateBin(event.target.checked ? { floor: draft.floor, wall: draft.wall } : { floor: undefined, wall: undefined })} />
        <span>Own floor and wall thickness</span>
      </label>
      {ownThickness && <ThicknessFields id="drawer-bin" texts={thickness.texts} disabled={busy} invalid={thickness.invalid} onText={thickness.setText} onEdit={thickness.edit}
        onCommit={thickness.commit(texts => ({ floor: Number(texts.floor), wall: Number(texts.wall) }))} />}
      <p className="ai-template-note">{ownThickness ? "This bin keeps its own values when the drawer defaults change." : `Uses the drawer defaults: ${draft.floor} mm floor, ${draft.wall} mm wall.`}</p>
      <MagnetControls id="drawer-bin-magnets" label="Magnet pockets under this part" value={bin.magnets || false} disabled={busy} onInput={planner.markEditing} onChange={planner.setBinMagnets} />
      <button type="button" disabled={busy || !bin.magnets} onClick={planner.magnetsForAll}>Use this magnet fit in all bins</button>
    </details>
  </>;
}

// Texts follow the committed bin; a complete valid set commits on change, otherwise the preview waits.
function useBinTexts(planner, values, limits) {
  const key = JSON.stringify(values), latest = useRef(values);
  const [texts, setTexts] = useState(values), [touched, setTouched] = useState({});
  useLayoutEffect(() => { latest.current = values; setTexts(values); setTouched({}); }, [key]);
  const valid = () => Object.entries(limits).every(([field, range]) => numberValid(latest.current[field], range));
  return {
    texts,
    invalid: name => touched[name] ? !numberValid(texts[name], limits[name]) : undefined,
    setText: (name, text) => { latest.current = { ...latest.current, [name]: text }; setTexts(latest.current); },
    edit: () => valid() ? planner.settle() : planner.markEditing(),
    commit: change => name => {
      setTouched(current => ({ ...current, [name]: true }));
      if (valid()) planner.updateBin(change(latest.current));
    },
  };
}

function BinPockets({ planner, bin, busy, references }) {
  const key = JSON.stringify(bin.pockets || []), fromBin = () => (bin.pockets || []).map((pocket, i) => draftFromPocket(pocket, i + 1));
  const [drafts, setDrafts] = useState(fromBin), [bad, setBad] = useState(() => new Set());
  const latest = useRef(drafts), addRef = useRef(null);
  useLayoutEffect(() => { latest.current = fromBin(); setDrafts(latest.current); setBad(new Set()); }, [key]);
  const save = () => { if (latest.current.every(pocketDraftValid)) planner.updateBin({ pockets: latest.current.map(pocketFromDraft) }); else planner.markEditing(); };
  const replace = (next, commit) => {
    latest.current = next; setDrafts(next);
    if (commit) save(); else if (next.every(pocketDraftValid)) planner.settle(); else planner.markEditing();
  };
  const change = (index, edit, commit) => replace(latest.current.map(draft => draft.index === index ? edit(draft) : draft), commit);
  const add = () => {
    const ids = new Set(latest.current.map(draft => draft.id ?? `pocket-${draft.index}`));
    let n = 1; while (ids.has(`pocket-${n}`)) n++;
    replace([...latest.current, { ...newPocketDraft(nextPocketIndex(latest.current)), id: `pocket-${n}` }], true);
  };
  return <section className="ai-template-group drawer-bin-pockets" aria-label="Insert pockets">
    <h4>Pockets</h4>
    <p className="ai-template-note">Pockets are cut into this insert when you preview. Clearance is per side; suggested values need a fit test on your printer.</p>
    <div className="ai-template-pockets">
      {drafts.map(draft => <PocketForm key={draft.index} pocket={draft} id={name => `drawer-pocket-${draft.index}-${name}`} titleId={`drawer-pocket-title-${draft.index}`}
        disabled={busy} references={references} invalid={id => bad.has(id) || undefined}
        onValidity={(id, valid) => setBad(current => { const next = new Set(current); if (valid) next.delete(id); else next.add(id); return next; })}
        onPatch={(patch, commit) => change(draft.index, current => ({ ...current, ...patch }), commit)}
        onField={(name, text) => change(draft.index, current => ({ ...current, fields: { ...current.fields, [name]: text } }), false)} onCommit={save}
        onReference={body => change(draft.index, current => ({ ...current, ...referencePatch(current, body) }), true)}
        onRemove={() => { replace(latest.current.filter(entry => entry.index !== draft.index), true); addRef.current?.focus(); }} />)}
    </div>
    <button ref={addRef} type="button" disabled={busy || drafts.length >= MAX_POCKETS} onClick={add}>Add pocket</button>
  </section>;
}
