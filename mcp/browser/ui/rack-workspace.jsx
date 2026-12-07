import { useEffect, useRef, useState } from "react";
import { BLANK_UNITS, MATERIALS, PRINT, rackStack, stackAdd, stackMove, stackRemove, stackSorted, CABLE, CALIBRATION, printSide, MAGNET, calibrationPlan, costRows, hardwareRows, shoppingText, partRows, rackPrintName, notchCoverPlan, DEVICES, DEVICE_IDS, FAN, MICROLAB, SHELL, SHELLS, STARTER_TRAY, VENT, VENT_STYLES, shellFootprint, grommetPlan, INLAY_NAME, LID_GRILLE, assemblyFiles, bevelledPlan, chamferedPlan, columnPrintPlan, cornerStripPrintPlan, panelPlan, passthroughPlan, planRack, rackAssemblyPlan, shellPlan, trayFacePanels, trayPlan } from "../../shared/minirack.js";
import { PARTS_URL, partAsset } from "../minirack-assets.js";
import { estimatePrint } from "../../../src/print-estimate.js";
import { numberValid } from "./field-text.js";
import { savedPrintArea } from "../../shared/print-area.js";
import { Labelled, NumberField, PreviewProgress, SidebarRail, SidebarToggle, usePreviewView } from "./controls.jsx";
import { columnFiles, M3_SNAP_SEAT_FILE, m3SnapFramePlan, m4SnapFramePlan } from "../../shared/minirack.js";
import { CAP_FILE, COLUMN_4U_FILE, M4_SNAP_FRAME, MINIRACK_PARTS, SOCKET } from "../../shared/minirack-structure.js";
import { latestRecipe, recipeStatus } from "../plans/builder-recipes.js";

const COUNT_IDS = DEVICE_IDS;
// Catalog groups, in the order the devices are listed.
const GROUPS = [...new Set(COUNT_IDS.map(id => DEVICES[id].group))];
const supplyLabel = id => DEVICES[id].supply ? `${DEVICES[id].supply} W supply` : DEVICES[id].external === "mains" ? "Mains" : DEVICES[id].external === "dc" ? "DC adapter" : "5 V";
const CLEARANCE = { min: 0, max: 3, step: 0.1 };
// Supply, switch, two Pi shelves with a 0.5U gap between them, so the boards do not sit right on top of each other.
const DEFAULT_STACK = stackAdd(rackStack({ rpi4b: 4, flexMini: 1, lrs75: 1 }), { id: "blank", units: 0.5 }, { at: 3 });
const DRAG_TYPE = "text/plain";
const PRICES_KEY = "jumpstart.rackPrices";
const money = value => value.toFixed(2);
function loadPrices() { try { return JSON.parse(localStorage.getItem(PRICES_KEY)) || {}; } catch { return {}; } }
const MATERIAL_KEY = "jumpstart.rackMaterial";
function loadMaterial() { try { const id = localStorage.getItem(MATERIAL_KEY); return MATERIALS[id] ? id : "petg"; } catch { return "petg"; } }

const ELEVATION = { u: 32, top: 14 };
// The rack U a pointer is over, read from where it falls on the front view.
function pointerZ(svg, clientX, clientY, height) {
  const { y } = new DOMPoint(clientX, clientY).matrixTransform(svg.getScreenCTM().inverse());
  return height - (y - ELEVATION.top) / ELEVATION.u;
}
// Where a drop at rack height `z` goes: the gap between shelves nearest to it, or `into` the middle of a
// half-full shelf of the same device (two Pis to a tray).
function dropTarget(plan, z, id) {
  const into = DEVICES[id]?.perTray > 1 && plan.levels.find(level => level.id === id && level.devices < DEVICES[id].perTray
    && z > level.z + level.units / 4 && z < level.z + level.units * 3 / 4);
  return into ? { into: into.at } : { at: plan.levels.filter(level => level.z + level.units / 2 < z).length };
}
const gapZ = (plan, at) => plan.levels[at]?.z ?? plan.used;

// Drag a shelf to move it (mouse, pen or touch: pointer events, since SVG has no native drag); a press
// without a drag takes one out. Arrow keys move the focused shelf, Enter or Space takes one out.
function Elevation({ plan, fan, target, onRemove, onMove }) {
  const { u, top } = ELEVATION, width = 170, height = plan.height * u;
  const [grab, setGrab] = useState(null);
  // Shelves are keyed by position, so focus follows a keyboard move to the shelf's new slot.
  const svgRef = useRef(null), [focusAt, setFocusAt] = useState(null);
  useEffect(() => { if (focusAt !== null) { svgRef.current?.querySelector(`[data-at="${focusAt}"]`)?.focus(); setFocusAt(null); } }, [focusAt]);
  const shown = grab?.to !== undefined ? { at: grab.to } : target;
  const lineY = shown?.at !== undefined && top + (plan.height - gapZ(plan, shown.at)) * u;
  const press = (event, level) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setGrab({ at: level.at, y: event.clientY });
  };
  const slide = event => {
    if (!grab || (grab.to === undefined && Math.abs(event.clientY - grab.y) < 5)) return;
    const z = pointerZ(event.currentTarget.ownerSVGElement, event.clientX, event.clientY, plan.height);
    setGrab({ ...grab, to: dropTarget(plan, z).at });
  };
  // Focus lands on the moved shelf, so the next arrow key or ⌘Z acts on what was just done.
  const moveTo = (from, to) => { onMove(from, to); setFocusAt(to > from ? to - 1 : to); };
  const release = level => {
    if (grab?.to === undefined) onRemove(level.at); else if (grab.to !== level.at && grab.to !== level.at + 1) moveTo(level.at, grab.to);
    setGrab(null);
  };
  const keys = (event, level) => {
    const move = { ArrowUp: level.at + 2, ArrowDown: level.at - 1 }[event.key];
    if (move !== undefined) {
      event.preventDefault();
      if (move >= 0 && move <= plan.levels.length) moveTo(level.at, move);
    }
    else if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onRemove(level.at); }
  };
  return <svg ref={svgRef} className="rack-elevation" viewBox={`0 0 ${width + 20} ${height + top * 2 + 6}`} role="group"
    aria-label={`Front view: ${plan.used}U used of ${plan.height}U`}>
    <rect x="10" y="2" width={width} height={top - 4} rx="2" className="rack-cap" />
    <text x={10 + width / 2} y={top - 4.5} className="rack-label" textAnchor="middle">{fan ? "120 mm fan top" : "Slotted top"}</text>
    {Array.from({ length: plan.height * 2 }, (_, i) => <line key={i} x1="10" x2={10 + width} y1={top + i * u / 2} y2={top + i * u / 2} className="rack-grid" />)}
    {plan.levels.map((level, i) => {
      const y = top + (plan.height - level.z - level.units) * u;
      const moving = grab?.to !== undefined && grab.at === level.at, filling = shown?.into === level.at;
      return <g key={i} className="rack-level" role="button" tabIndex="0" aria-label={`${level.label}: drag or use the arrow keys to move it, press to take one out`}
        data-at={level.at} data-moving={moving ? "true" : undefined} data-filling={filling ? "true" : undefined}
        onPointerDown={event => press(event, level)} onPointerMove={slide} onPointerUp={() => release(level)} onPointerCancel={() => setGrab(null)}
        onKeyDown={event => keys(event, level)}>
        <title>{`${level.label}: drag to move, click to take one out`}</title>
        <rect x="12" y={y + 1} width={width - 4} height={level.units * u - 2} rx="2" className={level.blank ? "rack-tray rack-blank" : level.generated ? "rack-tray rack-tray-generated" : "rack-tray"} />
        <text x={10 + width / 2} y={y + level.units * u / 2 + 3} className="rack-label" textAnchor="middle">{level.label}</text>
        <text x={width - 2} y={y + level.units * u / 2 + 4} className="rack-remove" textAnchor="middle">×</text>
      </g>;
    })}
    {/* The front's empty height is closed with solid panels too; draw them so the 3D rack holds no surprise. */}
    {plan.placements.filter(entry => entry.side === "front" && entry.file?.startsWith("Panel-") && !entry.blank).map((entry, i, fillers) => {
      const y = top + (plan.height - entry.z - entry.units) * u;
      return <g key={`filler-${i}`}>
        <rect x="12" y={y + 1} width={width - 4} height={entry.units * u - 2} rx="2" className="rack-filler" />
        <text x={10 + width / 2} y={y + entry.units * u / 2 + 3} className="rack-label rack-hint" textAnchor="middle">
          {i === fillers.length - 1 ? `Solid panel ${entry.units}U · drop a device here` : `Solid panel ${entry.units}U`}</text>
      </g>;
    })}
    {lineY !== false && <line x1="8" x2={12 + width} y1={lineY} y2={lineY} className="rack-drop-line" />}
    <rect x="10" y={top + height + 2} width={width} height={top - 4} rx="2" className="rack-cap" />
  </svg>;
}

// The id names the part in mcp/shared/minirack.js, so an assistant can find the code that generates it.
function CopyPartId({ row }) {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard.writeText(`Rack part "${rackPrintName(row.name)}" (rack part id ${row.ref}${row.optional ? ", optional" : `, print ${row.qty}`})`)
    .then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
  return <button type="button" className="rack-part-id ai-with-pictogram" title="Copy part reference for AI" aria-label={`Copy reference to ${row.name} for AI`} onClick={copy}>
    <Labelled icon={copied ? "finish" : "copy"}>{copied ? "Copied" : <code>{row.ref}</code>}</Labelled></button>;
}

function CopyShopping({ plan }) {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard.writeText(shoppingText(plan)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
  return <button type="button" className="btn ai-with-pictogram" title="Copy the shopping list as text" onClick={copy}>
    <Labelled icon={copied ? "finish" : "copy"}>{copied ? "Copied" : "Copy list"}</Labelled></button>;
}

// Closed, consistently wound and in one piece. Zero-area triangles are allowed: the stock
// Structure-Cap-v2.step tessellates with a few, and slicers drop them.
const onePiece = mesh => !!mesh?.triangleCount && !mesh.boundaryEdges && !mesh.nonManifoldEdges && !mesh.inconsistentWindingEdges && mesh.disconnectedComponents === 1;

function TrayPreview({ preview, createPreviewView }) {
  const ref = useRef(null), fallback = usePreviewView(ref, preview.previewId, createPreviewView);
  return <div ref={ref} className="ai-preview-content">{fallback && <p className="ai-template-note">The interactive 3D view is unavailable.</p>}</div>;
}

export function RackWorkspace({ hidden, request, getRevision, getDocument, subscribe, createPreviewView }) {
  // The stack with its undo and redo trail; only stack edits are undone, settings stay as set.
  const [history, setHistory] = useState({ stack: DEFAULT_STACK, past: [], future: [] });
  const stack = history.stack;
  // What the palette is dragging, and where it would land: dragover cannot read the drag data.
  const [dragged, setDragged] = useState(null);
  const [target, setTarget] = useState(null);
  const [fan, setFan] = useState(true);
  const [columns, setColumns] = useState("auto");
  const [shell, setShell] = useState("mono");
  const [vents, setVents] = useState(VENT.style);
  const [cables, setCables] = useState(1);
  const [clearance, setClearance] = useState("0.6");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState({ text: "", error: false });
  const [prices, setPrices] = useState(loadPrices);
  const [filament, setFilament] = useState(null);
  const [tests, setTests] = useState(["fit"]); // the cheap material gauge first; the part tests are opt-in
  const [material, setMaterial] = useState(loadMaterial);
  PRINT.material = material; // every plan built from this render sizes its fits for this filament
  const pickMaterial = id => { try { localStorage.setItem(MATERIAL_KEY, id); } catch {} setMaterial(id); };
  const setPrice = (id, text) => setPrices(old => {
    const next = { ...old, [id]: text };
    try { localStorage.setItem(PRICES_KEY, JSON.stringify(next)); } catch {}
    return next;
  });
  // Read fresh each render: Printer & settings writes it to the same storage key.
  const plan = planRack({ stack, fan, columns, shell, cables, printArea: savedPrintArea(globalThis.localStorage) });
  const clearanceValid = numberValid(clearance, CLEARANCE);
  // The recipe is what the document keeps of this planner (design/BUILDERS.md): applying the 3D rack
  // stores it with the parts it made, and opening that document brings these settings back.
  const recipe = { stack, fan, columns, shell, vents, cables, clearance: Number(clearance), material };
  const [, setDocumentTick] = useState(0);
  useEffect(() => subscribe(() => setDocumentTick(tick => tick + 1)), [subscribe]);
  const doc = getDocument();
  const saved = recipeStatus(doc).filter(entry => entry.builder === "rack").at(-1) ?? null;
  const loadedFor = useRef(null);
  useEffect(() => {
    if (loadedFor.current === doc.id) return;
    loadedFor.current = doc.id;
    const settings = latestRecipe(doc, "rack")?.recipe;
    if (!settings || !Array.isArray(settings.stack)) return;
    // A document can come from anywhere: take its recipe only if every shelf is one the planner knows.
    const known = entry => entry?.id === "blank" ? BLANK_UNITS.includes(entry.units) : DEVICES[entry?.id] && Number.isInteger(entry.devices) && entry.devices >= 1 && entry.devices <= DEVICES[entry.id].perTray;
    if (!settings.stack.every(known)) return;
    setHistory({ stack: settings.stack, past: [], future: [] });
    if (typeof settings.fan === "boolean") setFan(settings.fan);
    if (typeof settings.columns === "string") setColumns(settings.columns);
    if (SHELLS[settings.shell]) setShell(settings.shell);
    if (VENT_STYLES[settings.vents]) setVents(settings.vents);
    if (Number.isInteger(settings.cables)) setCables(settings.cables);
    if (Number.isFinite(settings.clearance)) setClearance(String(settings.clearance));
    if (MATERIALS[settings.material]) setMaterial(settings.material);
  });
  const partCount = status => saved?.parts.filter(part => part.status === status).length ?? 0;
  // Parts edited in CAD are kept on update unless the user resets them (design/BUILDERS.md).
  const edited = saved?.parts.filter(part => part.status === "detached")
    .map(part => ({ ...part, name: doc.bodies.find(body => body.id === part.bodyId)?.name ?? part.bodyId })) ?? [];
  const [reset, setReset] = useState([]);
  const toggleReset = bodyId => { setPreview(null); setReset(list => list.includes(bodyId) ? list.filter(id => id !== bodyId) : [...list, bodyId]); };
  const rackKey = JSON.stringify([stack, fan, plan.column, shell, vents, cables, Number(clearance), material]);
  const grams = clearanceValid && filament?.rackKey === rackKey ? filament.grams : 0;
  const densityMaterial = material === "petg" ? "PETG" : "PLA";
  const error = plan.errors[0] || "";
  const counts = plan.counts;
  const sorted = stackSorted(stack), unsorted = sorted.some((entry, i) => entry !== stack[i]);

  const change = fn => { fn(); setPreview(null); setStatus({ text: "", error: false }); };
  // A click adds in weight order; a drop goes where it lands. Shelves move by dragging them in the rack.
  const edit = fn => change(() => setHistory(old => {
    const next = fn(old.stack);
    return next === old.stack ? old : { stack: next, past: [...old.past, old.stack].slice(-50), future: [] };
  }));
  const undo = () => history.past.length && change(() => setHistory(old => old.past.length ? { stack: old.past.at(-1), past: old.past.slice(0, -1), future: [old.stack, ...old.future] } : old));
  const redo = () => history.future.length && change(() => setHistory(old => old.future.length ? { stack: old.future[0], past: [...old.past, old.stack], future: old.future.slice(1) } : old));
  const shortcut = event => {
    const typing = event.target.tagName === "TEXTAREA" || event.target.tagName === "INPUT" && !["checkbox", "radio"].includes(event.target.type);
    if (!(event.ctrlKey || event.metaKey) || typing || busy || !["z", "y"].includes(event.key.toLowerCase())) return;
    // Keep the shortcut off the CAD document behind the panel.
    event.preventDefault(); event.stopPropagation();
    if (event.key.toLowerCase() === "y" || event.shiftKey) redo(); else undo();
  };
  const add = (item, where) => edit(old => stackAdd(old, item, where));
  const remove = at => edit(old => stackRemove(old, at));
  const move = (from, to) => edit(old => stackMove(old, from, to));
  const over = event => {
    if (!dragged) return;
    event.preventDefault(); event.dataTransfer.dropEffect = "copy";
    const svg = event.currentTarget.querySelector(".rack-elevation");
    setTarget(svg ? dropTarget(plan, pointerZ(svg, event.clientX, event.clientY, plan.height), dragged.id) : null);
  };
  const drop = event => {
    const item = dragged;
    setDragged(null); setTarget(null);
    if (!item) return;
    event.preventDefault();
    const svg = event.currentTarget.querySelector(".rack-elevation");
    add(item, svg ? dropTarget(plan, pointerZ(svg, event.clientX, event.clientY, plan.height), item.id) : {});
  };
  const dragProps = item => ({
    draggable: !busy,
    onDragStart: event => { event.dataTransfer.setData(DRAG_TYPE, item.id); event.dataTransfer.effectAllowed = "copy"; setDragged(item); },
    onDragEnd: () => { setDragged(null); setTarget(null); },
  });
  async function previewTray(id) {
    if (busy || !clearanceValid) return;
    setBusy(true); setPreview(null); setStatus({ text: "", error: false });
    try {
      const files = [STARTER_TRAY.file, ...trayFacePanels(id).map(panel => `${panel.file}.step`)];
      const importAssets = await Promise.all(files.map(partAsset));
      const ids = Object.fromEntries(files.map((file, i) => [file, importAssets[i].assetId]));
      const plan = trayPlan(id, ids, Number(clearance));
      const result = await request("preview_model", { plan: { ...plan, name: rackPrintName(`tray-${id}`) }, expectedRevision: getRevision(), includeImage: false, importAssets });
      if (!result.valid) throw new Error(result.errors.map(entry => entry.error).join(". "));
      const inspection = await request("inspect_geometry", { previewId: result.previewId, bodyId: result.bodies[0].id, mesh: true });
      if (!onePiece(inspection.meshValidation)) throw new Error("The tray did not form one valid connected part.");
      setPreview({ id, previewId: result.previewId });
      setStatus({ text: "Tray preview ready.", error: false });
    } catch (failure) { setStatus({ text: failure.message, error: true }); }
    finally { setBusy(false); }
  }
  async function previewCover(cover) {
    if (busy || !clearanceValid) return;
    setBusy(true); setPreview(null); setStatus({ text: "", error: false });
    try {
      const plan = notchCoverPlan(cover.device, Number(clearance));
      const result = await request("preview_model", { plan: { ...plan, name: rackPrintName(cover.id) }, expectedRevision: getRevision(), includeImage: false });
      if (!result.valid) throw new Error(result.errors.map(entry => entry.error).join(". "));
      const inspection = await request("inspect_geometry", { previewId: result.previewId, bodyId: result.bodies[0].id, mesh: true });
      if (!onePiece(inspection.meshValidation)) throw new Error(`${cover.name} did not come out as one connected part.`);
      setPreview({ id: cover.id, previewId: result.previewId, name: cover.name });
      setStatus({ text: `Preview ready. Print ${cover.qty}.`, error: false });
    } catch (failure) { setStatus({ text: failure.message, error: true }); }
    finally { setBusy(false); }
  }
  async function previewShell(run, cables = false) {
    if (busy) return;
    setBusy(true); setPreview(null); setStatus({ text: "", error: false });
    try {
      const plan = cables ? passthroughPlan(run, {}) : shellPlan(run, {}, { vents });
      const result = await request("preview_model", { plan: { ...plan, name: rackPrintName(run.id) }, expectedRevision: getRevision(), includeImage: false });
      if (!result.valid) throw new Error(result.errors.map(entry => entry.error).join(". "));
      const inspection = await request("inspect_geometry", { previewId: result.previewId, bodyId: result.bodies[0].id, mesh: true });
      if (!onePiece(inspection.meshValidation)) throw new Error("The shell did not fuse into one connected part.");
      setPreview({ id: run.id, previewId: result.previewId, name: run.name });
      setStatus({ text: "Shell preview ready.", error: false });
    } catch (failure) { setStatus({ text: failure.message, error: true }); }
    finally { setBusy(false); }
  }
  async function previewCorner(part) {
    if (busy) return;
    setBusy(true); setPreview(null); setStatus({ text: "", error: false });
    try {
      let result;
      if (MINIRACK_PARTS.some(entry => entry.id === part.id && entry.file === part.file)) {
        result = await request("preview_minirack_part", { partId: part.id, expectedRevision: getRevision(), includeImage: false });
      } else {
        const file = `${part.file}.step`;
        const files = part.asset ? [part.asset] : part.grommet || part.panel || part.strip || part.frame ? []
          : part.column ? columnFiles(part.file) : [file];
        const importAssets = await Promise.all(files.map(partAsset));
        const ids = Object.fromEntries(importAssets.map(asset => [asset.name, asset.assetId]));
        const plan = part.id === M4_SNAP_FRAME.id ? m4SnapFramePlan(ids[part.asset]) : part.frame ? m3SnapFramePlan() : part.grommet ? grommetPlan() : part.strip ? cornerStripPrintPlan(part.units) : part.panel ? panelPlan(ids, { vents }) : part.chamfer ? chamferedPlan(part.file, ids, part.units) : part.column ? columnPrintPlan(file, ids) : bevelledPlan(part.file, ids, { accent: part.accent, feet: part.feet });
        result = await request("preview_model", { plan: { ...plan, name: rackPrintName(part.id) }, expectedRevision: getRevision(), includeImage: false, importAssets });
      }
      if (!result.valid) throw new Error(result.errors.map(entry => entry.error).join(". "));
      // The lid's inlay may come in several pieces (ring and scales); the part itself must be one.
      const body = result.bodies.find(entry => entry.name !== INLAY_NAME) ?? result.bodies[0];
      const inspection = await request("inspect_geometry", { previewId: result.previewId, bodyId: body.id, mesh: true });
      if (!onePiece(inspection.meshValidation)) throw new Error(`${part.name} did not come out as one connected part.`);
      setPreview({ id: part.id, previewId: result.previewId, name: part.name });
      setStatus({ text: part.optional ? "Preview ready." : `Preview ready. Print ${part.qty}.`, error: false });
    } catch (failure) { setStatus({ text: failure.message, error: true }); }
    finally { setBusy(false); }
  }
  async function buildTestPlate() {
    // The foot test cuts the floor and cap, the joint test the cap; the others only need the column.
    const files = [`${COLUMN_4U_FILE}.step`, ...(tests.includes("feet") ? ["Top-Panel-Slots.step"] : []), ...(tests.includes("lid") ? [`${LID_GRILLE.file}.step`] : []), ...(tests.includes("feet") || tests.includes("joint") ? [`${CAP_FILE}.step`] : []), ...(tests.includes("joint") ? [M3_SNAP_SEAT_FILE] : [])];
    const importAssets = await Promise.all(files.map(partAsset));
    const ids = Object.fromEntries(files.map((file, i) => [file, importAssets[i].assetId]));
    // Send only the files the plan imports: the server refuses import bytes no operation uses
    // (the fit gauge, tolerance plate and connector coupon import nothing).
    const plan = calibrationPlan(ids, tests), used = new Set(plan.operations.filter(op => op.type === "import").map(op => op.assetId));
    const result = await request("preview_model", { plan, expectedRevision: getRevision(), includeImage: false, importAssets: importAssets.filter(asset => used.has(asset.assetId)) });
    if (!result.valid) throw new Error(result.errors.map(entry => entry.error).join(". "));
    for (const body of result.bodies.filter(entry => entry.name !== INLAY_NAME)) {
      const inspection = await request("inspect_geometry", { previewId: result.previewId, bodyId: body.id, mesh: true });
      if (!onePiece(inspection.meshValidation)) throw new Error(`${body.name} did not come out as one connected part.`);
    }
    return { id: "calibration", previewId: result.previewId, name: "Test prints", noun: "test prints", count: result.bodies.length };
  }
  async function previewTests() {
    if (busy || !tests.length) return;
    setBusy(true); setPreview(null); setStatus({ text: "", error: false });
    try {
      const plate = await buildTestPlate();
      setPreview(plate);
      setStatus({ text: `Plate preview: ${plate.count} ${plate.count === 1 ? "test piece" : "test pieces"}.`, error: false });
    } catch (failure) { setStatus({ text: failure.message, error: true }); }
    finally { setBusy(false); }
  }
  // Adds the plate to the document; the user opens it in the slicer themselves.
  async function addTests() {
    if (busy || !tests.length) return;
    setBusy(true); setStatus({ text: "", error: false });
    try {
      const plate = preview?.id === "calibration" ? preview : await buildTestPlate();
      const applied = await request("apply_model", { previewId: plate.previewId });
      setPreview(null);
      setStatus({ text: `Added ${applied.bodyIds.length} ${applied.bodyIds.length === 1 ? "test piece" : "test pieces"}.`, error: false });
    } catch (failure) { setStatus({ text: failure.message, error: true }); }
    finally { setBusy(false); }
  }
  async function previewRack() {
    if (busy || error || !clearanceValid) return;
    setBusy(true); setPreview(null); setStatus({ text: "", error: false });
    try {
      const files = assemblyFiles(plan), importAssets = await Promise.all(files.map(partAsset));
      const ids = Object.fromEntries(files.map((file, i) => [file, importAssets[i].assetId]));
      const assembly = rackAssemblyPlan(plan, ids, Number(clearance), { vents });
      const result = await request("preview_model", { plan: assembly, expectedRevision: getRevision(), includeImage: false, importAssets,
        recipe: saved ? { id: saved.id, builder: "rack", recipe, reset: reset.filter(id => edited.some(part => part.bodyId === id)) } : { builder: "rack", recipe } });
      if (!result.valid) throw new Error(result.errors.map(entry => entry.error).join(". "));
      setPreview({ id: "rack", previewId: result.previewId, rebuild: result.rebuild });
      const printed = result.bodies.filter(body => body.volume != null && !/size dummy/.test(body.name));
      setFilament({ rackKey, grams: estimatePrint(printed, { material: densityMaterial }).grams });
      const shown = result.bodies.filter(body => /size dummy/.test(body.name)).length;
      setStatus({ text: `Rack preview: ${result.bodies.length - shown} parts${shown ? ` + ${shown} device models` : ""}.`, error: false });
    } catch (failure) { setStatus({ text: failure.message, error: true }); }
    finally { setBusy(false); }
  }
  async function addTray() {
    if (busy || !preview) return;
    setBusy(true);
    try {
      await request("apply_model", { previewId: preview.previewId });
      setPreview(null);
      if (preview.id === "rack") setReset([]);
      setStatus({ text: preview.id === "rack" ? (preview.rebuild ? `Rack updated${preview.rebuild.kept ? `; ${preview.rebuild.kept} ${preview.rebuild.kept === 1 ? "part" : "parts"} edited in CAD kept` : ""}.` : "Rack added to the document.") : `${preview.name ?? `${DEVICES[preview.id].name} tray`} added.`, error: false });
    } catch (failure) { setPreview(null); setStatus({ text: failure.message, error: true }); }
    finally { setBusy(false); }
  }

  const power = plan.power;
  const cornerRow = part => ({ ...part, ref: part.id, open: () => previewCorner(part) });
  const structure = part => part.column || part.strip || part.file === CAP_FILE || part.id === "corner-lid" || part.id === "corner-floor";
  const accessories = part => part.frame || part.grommet;
  const partGroups = [
    { title: "Structure", rows: plan.corners.filter(structure).map(cornerRow) },
    { title: "Device trays", rows: [
      ...plan.trays.map(tray => ({ ...tray, ref: `tray-${tray.id}`, note: "print floor down", blocked: !clearanceValid, open: () => previewTray(tray.id) })),
      ...plan.covers.map(cover => ({ ...cover, ref: cover.id, note: "clips into the device tray, print back face down", blocked: !clearanceValid, open: () => previewCover(cover) })),
    ] },
    { title: "Panels and shells", rows: [
      ...plan.shells.map(run => ({ ...run, ref: run.id, qty: 1, note: "print outer face down", open: () => previewShell(run) })),
      ...(plan.passthrough ? [{ ...plan.passthrough, ref: plan.passthrough.id, qty: 1, note: "print outer face down", open: () => previewShell(plan.passthrough, true) }] : []),
      ...plan.corners.filter(part => !structure(part) && !accessories(part)).map(cornerRow),
    ] },
    { title: "Accessories", rows: [...plan.corners.filter(accessories), M4_SNAP_FRAME].map(cornerRow) },
  ];
  return <form className="ai-template-form rack-workspace gridfinity-workbench single-stage-workbench" hidden={hidden} aria-label="Mini rack" noValidate onSubmit={event => event.preventDefault()} onKeyDown={shortcut}>
    <div className="bin-toolbar">
      <p className="ai-template-note">Microlab 2 · {MICROLAB.opening} mm opening · {plan.size.feet} mm feet</p>
      <div className="bin-toolbar-end">
        <div className="bin-view-switch" role="group" aria-label="Rack view">
          <button type="button" className="ai-with-pictogram" aria-pressed={String(!preview)} disabled={busy} onClick={() => change(() => {})}><Labelled icon="grid">Plan</Labelled></button>
          <button type="button" className="ai-with-pictogram" aria-pressed={String(preview?.id === "rack")} disabled={busy || !!error || !clearanceValid} onClick={previewRack}><Labelled icon="box">3D rack</Labelled></button>
        </div>
        {preview && <button type="button" className="ai-template-primary ai-with-pictogram" disabled={busy} onClick={addTray}><Labelled icon="add">{preview.id === "rack" ? (preview.rebuild ? "Update rack in document" : "Add rack to document") : preview.name ? `Add ${preview.noun ?? "shell"} to document` : "Add tray to document"}</Labelled></button>}
        <div className="bin-view-switch" role="group" aria-label="Stack history">
          <button type="button" className="ai-with-pictogram" title="Undo stack change (⌘Z)" disabled={busy || !history.past.length} onClick={undo}><Labelled icon="undo">Undo</Labelled></button>
          <button type="button" className="ai-with-pictogram" title="Redo (⌘⇧Z)" disabled={busy || !history.future.length} onClick={redo}><Labelled icon="redo">Redo</Labelled></button>
        </div>
        <SidebarToggle open={sidebarOpen} controls="rack-sidebar" onToggle={() => setSidebarOpen(open => !open)} />
      </div>
    </div>
    <div className="drawer-work-area" data-sidebar-open={String(sidebarOpen)}>
      <div className="bin-stage drawer-stage" role="region" aria-label="Rack preview" data-dropping={String(Boolean(dragged))}
        onDragOver={over} onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) setTarget(null); }}
        onDrop={drop}>
        {busy && !preview && <PreviewProgress />}
        {/* The elevation stays up even when the stack is too tall: clicking a shelf is the way back. */}
        {preview ? <TrayPreview key={preview.previewId} preview={preview} createPreviewView={createPreviewView} />
          : <Elevation plan={plan} fan={fan} target={target} onRemove={remove} onMove={move} />}
      </div>
      <aside id="rack-sidebar" className="drawer-sidebar" aria-label="Rack settings">
        <div className="drawer-readout">
          <p id="rack-status" className="ai-template-message" role="status" data-error={error || status.error ? "true" : undefined}>{error || status.text}</p>
          {saved && <p id="rack-recipe" className="ai-template-note">In this document: {partCount("owned")} rack parts from the planner{partCount("detached") ? `, ${partCount("detached")} edited in CAD and kept as they are` : ""}{partCount("deleted") ? `, ${partCount("deleted")} deleted` : ""}.</p>}
          {edited.length > 0 && <ul id="rack-edited" className="rack-edited" aria-label="Parts edited in CAD">
            {edited.map(part => <li key={part.bodyId}><span>{part.name}{part.removed ? <small> no longer in the recipe</small> : null}</span>
              <button type="button" aria-pressed={String(reset.includes(part.bodyId))} disabled={busy} title="Replace it with the generated part on the next update; undo brings the edit back"
                onClick={() => toggleReset(part.bodyId)}>{part.removed ? "Delete on update" : "Reset to generated"}</button></li>)}
          </ul>}
          {!error && <dl className="printer-readout">
            <div><dt>Stack</dt><dd>{plan.used}U of {plan.height}U</dd></div>
            <div><dt>Rack (W × D × H)</dt><dd>{plan.size.width} × {plan.size.depth} × {plan.size.height} mm</dd></div>
            <div><dt>5 V load (busy / worst)</dt><dd>{power.peak.toFixed(0)} / {power.max.toFixed(0)} W</dd></div>
            {power.supply ? <div><dt>Supply</dt><dd>{power.supply} W</dd></div> : null}
            {power.external.max ? <div><dt>Self-powered (busy / worst)</dt><dd>{power.external.peak.toFixed(0)} / {power.external.max.toFixed(0)} W</dd></div> : null}
            {power.outlets ? <div><dt>Outlets needed</dt><dd>{power.outlets}</dd></div> : null}
          </dl>}
        </div>
        <div className="drawer-options">
          <section className="drawer-section" aria-label="Devices">
            <div className="drawer-section-header"><h3 className="ai-with-pictogram"><Labelled icon="box">Devices</Labelled></h3></div>
            <p className="ai-template-note">Click to add by weight. Drag to place or reorder. Click a shelf to remove it.</p>
            {plan.orderWarning && <p className="ai-template-message" role="status" data-error="true">{plan.orderWarning}</p>}
            {unsorted && <button type="button" className="rack-sort" disabled={busy} onClick={() => edit(stackSorted)}>Sort heaviest first</button>}
            {GROUPS.map(group => <div key={group} className="rack-device-group">
              <p className="rack-group-label">{group}</p>
              <div className="rack-palette">
                {COUNT_IDS.filter(id => DEVICES[id].group === group).map(id => {
                  const device = DEVICES[id], count = counts[id], full = count >= device.limit;
                  return <div key={id} className="rack-palette-card">
                    <button type="button" className="rack-palette-add" {...dragProps({ id })} draggable={!busy && !full} disabled={busy || full}
                      aria-label={`Add ${device.name}`} aria-describedby={`rack-quantity-${id} rack-units-${id}`} onClick={() => add({ id })}>
                      <span className="rack-card-name">{device.name}</span>
                      <span id={`rack-quantity-${id}`} aria-label={`${count} in the rack`}>×{count}</span>
                      <span id={`rack-units-${id}`}>{device.units}U</span>
                    </button>
                    <details className="rack-device-details">
                      <summary aria-label={`Details for ${device.name}`} title="Dimensions and power" />
                      <p className="ai-template-note">{device.size.join(" × ")} mm · {supplyLabel(id)}{full ? ` · Limit ${device.limit}` : ""}</p>
                    </details>
                  </div>;
                })}
              </div>
            </div>)}
            <div className="rack-device-group">
              <p className="rack-group-label">Blank panels</p>
              <div className="rack-palette">
                {BLANK_UNITS.map(units => {
                  const count = stack.filter(entry => entry.id === "blank" && entry.units === units).length;
                  return <div key={units} className="rack-palette-card">
                    <button type="button" className="rack-palette-add" {...dragProps({ id: "blank", units })} disabled={busy}
                      aria-label={`Add blank panel ${units}U`} aria-describedby={`rack-quantity-blank-${units}`} onClick={() => add({ id: "blank", units })}>
                      <span className="rack-card-name">Blank panel</span>
                      <span id={`rack-quantity-blank-${units}`} aria-label={`${count} in the rack`}>×{count}</span>
                      <span>{units}U</span>
                    </button>
                  </div>;
                })}
              </div>
            </div>
            <label className="ai-template-field"><input type="checkbox" checked={fan} disabled={busy} onChange={event => change(() => setFan(event.target.checked))} />{FAN.name}</label>
          </section>
          <section className="drawer-section" aria-label="Columns">
            <div className="drawer-section-header"><h3 className="ai-with-pictogram"><Labelled icon="dim">Columns</Labelled></h3></div>
            <div className="ai-template-shapes" role="group" aria-label="Column height">
              {["auto", "4U", "6U"].map(value => <button key={value} type="button" aria-pressed={String(columns === value)} disabled={busy}
                onClick={() => change(() => setColumns(value))}>{value === "auto" ? "Smallest fit" : value}</button>)}
            </div>
          </section>
          <section className="drawer-section" aria-label="Cable passthroughs">
            <div className="drawer-section-header"><h3 className="ai-with-pictogram"><Labelled icon="plug">Cable passthroughs</Labelled></h3></div>
            <div className="ai-template-shapes" role="group" aria-label="Passthrough count">
              {Array.from({ length: CABLE.max }, (_, i) => i + 1).map(count => <button key={count} type="button" className="ai-shape-choice"
                aria-pressed={String(cables === count)} disabled={busy} onClick={() => change(() => setCables(count))}>
                <svg className="ai-shape-icon" viewBox="0 0 60 24" aria-hidden="true" focusable="false">
                  <rect className="ai-shape-outline" x="1" y="1" width="58" height="22" rx="2" />
                  {Array.from({ length: count }, (_, i) => {
                    const cx = 30 + (i - (count - 1) / 2) * 17;
                    return <polygon key={i} className="ai-shape-fill" points={[0, 60, 120, 180, 240, 300].map(a => {
                      const r = 7, rad = (a - 30) * Math.PI / 180;
                      return `${(cx + r * Math.cos(rad)).toFixed(1)},${(12 + r * Math.sin(rad)).toFixed(1)}`;
                    }).join(" ")} />;
                  })}
                </svg>
                <span>{count === 1 ? "1 opening" : `${count} openings`}</span>
              </button>)}
            </div>
            <p className="ai-template-note">{CABLE.width} mm openings behind the supply.</p>
          </section>
          <section className="drawer-section" aria-label="Shell">
            <div className="drawer-section-header"><h3 className="ai-with-pictogram"><Labelled icon="box">Shell</Labelled></h3></div>
            <div className="ai-template-shapes" role="group" aria-label="Shell style">
              {Object.entries(SHELLS).map(([value, label]) => <button key={value} type="button" className="ai-shape-choice" aria-pressed={String(shell === value)} disabled={busy}
                onClick={() => change(() => setShell(value))}>
                <svg className="ai-shape-icon" viewBox="0 0 32 48" aria-hidden="true" focusable="false">
                  <rect className="ai-shape-fill" x="4" y="4" width="24" height="40" rx="2" />
                  {value === "classic" && [14, 24, 34].map(y => <path key={y} className="ai-shape-edge" d={`M4 ${y} h24`} />)}
                </svg>
                <span>{label}</span>
                <small>{value === "classic" ? "Stacked and screwed" : "Sides and back"}</small>
              </button>)}
            </div>
            {shell === "mono" && <p className="ai-template-note">Front uses stock panels. Print shells outer face down on a {SHELL.width} × {shellFootprint({ units: plan.height }).toFixed(0)} mm bed area.</p>}
            <div className="ai-template-shapes" role="group" aria-label="Vent pattern">
              {Object.entries(VENT_STYLES).map(([value, label]) => <button key={value} type="button" className="ai-shape-choice" aria-pressed={String(vents === value)} disabled={busy}
                onClick={() => change(() => setVents(value))}><span>{label}</span></button>)}
            </div>
            {shell === "mono" && <p className="ai-template-note">Mount with Ø{MAGNET.d} × {MAGNET.t} mm magnets or four corner screws.</p>}
          </section>
          {!error && plan.warnings.length > 0 && <section className="drawer-section" aria-label="Power and wiring">
            <div className="drawer-section-header"><h3 className="ai-with-pictogram"><Labelled icon="plug">Power &amp; wiring</Labelled></h3></div>
            <ul className="rack-list">{plan.warnings.map(text => <li key={text}>{text}</li>)}</ul>
            <ul className="rack-list">{COUNT_IDS.filter(id => counts[id] > 0).map(id => <li key={id}><strong>{DEVICES[id].name}:</strong> {DEVICES[id].power}</li>)}
              {fan && <li><strong>Fan:</strong> {FAN.power}</li>}</ul>
          </section>}
          {!error && (plan.corners.length > 0 || plan.trays.length > 0 || plan.shells.length > 0) && <section className="drawer-section" aria-label="Generated parts">
            <div className="drawer-section-header"><h3 className="ai-with-pictogram"><Labelled icon="sketch">Generated parts</Labelled></h3></div>
            <p className="ai-template-note">Measure devices before printing their trays.</p>
            <NumberField id="rack-clearance" label="Fit clearance per side (mm)" text={clearance} limits={CLEARANCE} describedBy="rack-status" disabled={busy}
              invalid={!clearanceValid || undefined} onText={text => change(() => setClearance(text))} />
            {partGroups.filter(group => group.rows.length).map(group => <div key={group.title} className="rack-device-group">
              <h4 className="rack-group-label">{group.title}</h4>
              <ul className="rack-parts" aria-label={group.title}>
                {group.rows.map(row => <li key={row.ref} className="rack-part" data-selected={String(preview?.id === row.id)}>
                    <button type="button" className="rack-part-open" aria-pressed={String(preview?.id === row.id)} disabled={busy || row.blocked} onClick={row.open}>
                      <span className="rack-part-name">{rackPrintName(row.name)}</span>
                      <span className="rack-part-note">{row.note}</span>
                    </button>
                    <span className="rack-part-qty">{row.optional ? "Optional" : `Print ${row.qty}`}</span>
                    <CopyPartId row={row} />
                  </li>)}
              </ul>
            </div>)}
          </section>}
          <section className="drawer-section" aria-label="Calibration prints">
            <div className="drawer-section-header"><h3 className="ai-with-pictogram"><Labelled icon="printsim">Calibration prints</Labelled></h3></div>
            <p className="ai-template-note">Test pieces share one plate. Print without supports.</p>
            <div className="ai-template-shapes" role="group" aria-label="Filament">
              {Object.entries(MATERIALS).map(([id, entry]) => <button key={id} type="button" className="ai-shape-choice" aria-pressed={String(material === id)} disabled={busy}
                onClick={() => change(() => pickMaterial(id))}><span>{entry.name}</span></button>)}
            </div>
            <p className="ai-template-note">In {MATERIALS[material].name} the corner strip and lid accent use {MATERIALS[material].slide.toFixed(3)} mm clearance per side. The 4U column's lower seat is {SOCKET.bottom4U} mm thick.</p>
            <ul className="rack-list rack-tests">
              {Object.entries(CALIBRATION).map(([id, test]) => <li key={id}><label>
                <input type="checkbox" checked={tests.includes(id)} disabled={busy}
                  onChange={event => change(() => setTests(old => event.target.checked ? [...old, id] : old.filter(entry => entry !== id)))} />
                <span><strong>{test.name}</strong> · {test.note}</span>
              </label></li>)}
            </ul>
            <div className="ai-template-actions">
              <button type="button" className="ai-with-pictogram" aria-pressed={String(preview?.id === "calibration")} disabled={busy || !tests.length} onClick={previewTests}><Labelled icon="box">Preview plate</Labelled></button>
              <button type="button" className="ai-template-primary ai-with-pictogram" disabled={busy || !tests.length} onClick={addTests}><Labelled icon="printsim">Add to document</Labelled></button>
            </div>
          </section>
          {!error && (() => {
            const cost = costRows(plan, grams, prices);
            return <section className="drawer-section" aria-label="Cost">
              <div className="drawer-section-header"><h3 className="ai-with-pictogram"><Labelled icon="printsim">Cost</Labelled></h3></div>
              <table className="rack-table rack-sheet rack-cost">
                <thead><tr><th scope="col">Qty</th><th scope="col">Item</th><th scope="col">Unit price</th><th scope="col">Total</th></tr></thead>
                <tbody>{cost.rows.map(row => <tr key={row.id}>
                  <td className="rack-qty">{row.unit === "kg" ? `${row.qty.toFixed(2)} kg` : row.qty}</td>
                  <th scope="row"><span className="rack-sheet-name">{row.name}</span><span className="rack-sheet-detail">{[row.spec, row.use].filter(Boolean).join(" · ")}</span></th>
                  <td><input className="num rack-price" inputMode="decimal" aria-label={`Price per ${row.unit === "kg" ? "kg" : "piece"}: ${row.item}`}
                    value={prices[row.id] ?? ""} placeholder="0.00" onChange={event => setPrice(row.id, event.target.value.replace(",", "."))} /></td>
                  <td>{row.price === null ? "–" : money(row.total)}</td>
                </tr>)}</tbody>
                <tfoot><tr><td /><th scope="row" colSpan="2">{grams ? "Total" : "Subtotal without filament"}</th><td>{money(cost.total)}</td></tr></tfoot>
              </table>
              <p className="ai-template-note">{grams ? `Filament estimate: ${densityMaterial} density, 15 % infill, ±25 %.` : "Preview in 3D to estimate filament."} Prices are saved in this browser. Enter fastener prices per piece.</p>
            </section>;
          })()}
          {!error && <section className="drawer-section" aria-label="Parts to print">
            <div className="drawer-section-header"><h3 className="ai-with-pictogram"><Labelled icon="printsim">Parts to print</Labelled></h3></div>
            <table className="rack-table rack-sheet">
              <thead><tr><th scope="col">Qty</th><th scope="col">Part</th><th scope="col">Print</th></tr></thead>
              <tbody>{partRows(plan).map(row => <tr key={row.id}>
                <td className="rack-qty">{row.qty}</td>
                <th scope="row"><span className="rack-sheet-name">{row.file ? <a href={PARTS_URL + row.file} download>{row.name}</a> : row.name}</span>
                  {row.detail && <span className="rack-sheet-detail">{row.detail}</span>}</th>
                <td className="rack-sheet-detail">{row.pose}</td>
              </tr>)}</tbody>
            </table>
          </section>}
          {!error && plan.hardware.length > 0 && <section className="drawer-section" aria-label="Shopping list">
            <div className="drawer-section-header"><h3 className="ai-with-pictogram"><Labelled icon="measure">Shopping list</Labelled></h3><CopyShopping plan={plan} /></div>
            <table className="rack-table rack-sheet">
              <thead><tr><th scope="col">Buy</th><th scope="col">Qty</th><th scope="col">Item</th><th scope="col">Used for</th></tr></thead>
              <tbody>{hardwareRows(plan).map(row => <tr key={row.id}>
                <td className="rack-qty">{row.buy}</td>
                <td className="rack-sheet-detail">{row.qty}</td>
                <th scope="row"><span className="rack-sheet-name">{row.name}</span>{row.spec && <span className="rack-sheet-detail">{row.spec}</span>}</th>
                <td className="rack-sheet-detail">{row.use}</td>
              </tr>)}</tbody>
            </table>
          </section>}
        </div>
      </aside>
      <SidebarRail open={sidebarOpen} sidebar="rack-sidebar" onOpen={() => setSidebarOpen(true)} />
    </div>
  </form>;
}
