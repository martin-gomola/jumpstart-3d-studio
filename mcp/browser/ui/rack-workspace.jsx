import { useEffect, useRef, useState } from "react";
import { MATERIALS, PRINT, CALIBRATION, calibrationPlan, readRackRecipe, DEFAULT_STACK, rackPrintName, notchCoverPlan, DEVICES, STARTER_TRAY, grommetPlan, INLAY_NAME, LID_GRILLE, assemblyFiles, bevelledPlan, chamferedPlan, columnPrintPlan, cornerStripPrintPlan, panelPlan, passthroughPlan, planRack, rackAssemblyPlan, shellPlan, trayFacePanels, trayPlan } from "../../shared/minirack.js";
import { partAsset } from "../minirack-assets.js";
import { estimatePrint } from "../../../src/print-estimate.js";
import { numberValid } from "./field-text.js";
import { savedPrintArea } from "../../shared/print-area.js";
import { Labelled, NumberField, PreviewProgress, SidebarRail, SidebarToggle, usePreviewView } from "./controls.jsx";
import { columnFiles, M3_SNAP_SEAT_FILE, m3SnapFramePlan, m4SnapFramePlan } from "../../shared/minirack.js";
import { CAP_FILE, COLUMN_4U_FILE, M4_SNAP_FRAME, MINIRACK_PARTS, SOCKET } from "../../shared/minirack-structure.js";
import { latestRecipe, recipeStatus } from "../plans/builder-recipes.js";
import { rackDrawing, shelvesOf } from "./rack-builder-draw.js";
import { onOffer, putHandoff, takeOffered } from "../builder-handoff.js";

const CLEARANCE = { min: 0, max: 3, step: 0.1 };
const MATERIAL_KEY = "jumpstart.rackMaterial";
function loadMaterial() { try { const id = localStorage.getItem(MATERIAL_KEY); return MATERIALS[id] ? id : "petg"; } catch { return "petg"; } }

// The id names the part in mcp/shared/minirack.js, so an assistant can find the code that generates it.
function CopyPartId({ row }) {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard.writeText(`Rack part "${rackPrintName(row.name)}" (rack part id ${row.ref}${row.optional ? ", optional" : `, print ${row.qty}`})`)
    .then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
  return <button type="button" className="rack-part-id ai-with-pictogram" title="Copy part reference for AI" aria-label={`Copy reference to ${row.name} for AI`} onClick={copy}>
    <Labelled icon={copied ? "finish" : "copy"}>{copied ? "Copied" : <code>{row.ref}</code>}</Labelled></button>;
}

// Closed, consistently wound and in one piece. Zero-area triangles are allowed: the stock
// Structure-Cap-v2.step tessellates with a few, and slicers drop them.
const onePiece = mesh => !!mesh?.triangleCount && !mesh.boundaryEdges && !mesh.nonManifoldEdges && !mesh.inconsistentWindingEdges && mesh.disconnectedComponents === 1;

function TrayPreview({ preview, createPreviewView }) {
  const ref = useRef(null), fallback = usePreviewView(ref, preview.previewId, createPreviewView);
  return <div ref={ref} className="ai-preview-content">{fallback && <p className="ai-template-note">The interactive 3D view is unavailable.</p>}</div>;
}

// The editor's Mini rack panel manages the rack's parts: each one on its own for a closer look or an
// agent's edit, the whole rack into the document, edited parts, fits and test prints. What goes in the
// rack (devices, shelves, walls, colours) is planned in the Rack builder at /rack (design/BUILDERS.md).
export function RackWorkspace({ hidden, request, getRevision, getDocument, subscribe, createPreviewView }) {
  const [settings, setSettings] = useState(() => readRackRecipe({ stack: DEFAULT_STACK }));
  const [clearance, setClearance] = useState("0.6");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState({ text: "", error: false });
  // An error shows at the top of the sidebar; bring it into view when it comes from a part further down.
  useEffect(() => { if (status.error) document.getElementById("rack-status")?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [status]);
  const [filament, setFilament] = useState(null);
  const [tests, setTests] = useState(["fit"]); // the cheap material gauge first; the part tests are opt-in
  const [material, setMaterial] = useState(loadMaterial);
  PRINT.material = material; // every plan built from this render sizes its fits for this filament
  const pickMaterial = id => { try { localStorage.setItem(MATERIAL_KEY, id); } catch {} setMaterial(id); };
  // Read fresh each render: Printer & settings writes it to the same storage key.
  const plan = planRack({ ...settings, printArea: savedPrintArea(globalThis.localStorage) });
  const clearanceValid = numberValid(clearance, CLEARANCE);
  // The recipe is what the document keeps (design/BUILDERS.md): applying the 3D rack stores it with
  // the parts it made. Fit clearance and material are set here; the rest comes from the Rack builder.
  const recipe = { ...settings, clearance: Number(clearance), material };
  const [, setDocumentTick] = useState(0);
  useEffect(() => subscribe(() => setDocumentTick(tick => tick + 1)), [subscribe]);
  const doc = getDocument();
  const saved = recipeStatus(doc).filter(entry => entry.builder === "rack").at(-1) ?? null;
  // Settings come from the document's recipe, or from the Rack builder page (a hand-off); either way
  // they pass readRackRecipe, so a document from anywhere cannot load a shelf the planner does not know.
  const load = input => {
    const next = readRackRecipe(input);
    if (!next) return false;
    setSettings(next); setClearance(String(next.clearance)); setMaterial(next.material); setPreview(null);
    return true;
  };
  const loadedFor = useRef(null);
  useEffect(() => {
    if (loadedFor.current === doc.id) return;
    loadedFor.current = doc.id;
    load(latestRecipe(doc, "rack")?.recipe);
  });
  useEffect(() => {
    const take = () => {
      const handoff = takeOffered("rack");
      if (!handoff) return;
      const current = getDocument();
      loadedFor.current = current.id; // the hand-off wins over the document's own recipe
      if (!load(handoff.recipe)) { setStatus({ text: "The Rack builder sent settings this panel cannot read.", error: true }); return; }
      const other = handoff.documentId && handoff.documentId !== current.id;
      const has = latestRecipe(current, "rack");
      setStatus({ error: false, text: other ? "Settings from the Rack builder, made for another design. Preview in 3D to add the rack to this one."
        : has ? "Settings from the Rack builder. Preview in 3D, then update the rack." : "Settings from the Rack builder. Preview in 3D, then add the rack." });
    };
    take();
    return onOffer(take);
  }, []);
  // Opens the Rack builder page on these settings, in this tab; the document is kept in this browser.
  async function openBuilder() {
    try {
      const id = await putHandoff({ builder: "rack", recipe, documentId: doc.id, returnTo: location.pathname + location.search });
      location.assign(`/rack?handoff=${encodeURIComponent(id)}`);
    } catch (failure) { setStatus({ text: `The Rack builder could not open: ${failure.message}`, error: true }); }
  }
  const partCount = state => saved?.parts.filter(part => part.status === state).length ?? 0;
  // Parts edited in CAD are kept on update unless the user resets them (design/BUILDERS.md).
  const edited = saved?.parts.filter(part => part.status === "detached")
    .map(part => ({ ...part, name: doc.bodies.find(body => body.id === part.bodyId)?.name ?? part.bodyId })) ?? [];
  const [reset, setReset] = useState([]);
  const toggleReset = bodyId => { setPreview(null); setReset(list => list.includes(bodyId) ? list.filter(id => id !== bodyId) : [...list, bodyId]); };
  const rackKey = JSON.stringify(recipe);
  const grams = clearanceValid && filament?.rackKey === rackKey ? filament.grams : 0;
  const densityMaterial = material === "petg" ? "PETG" : "PLA";
  const error = plan.errors[0] || "";
  const change = fn => { fn(); setPreview(null); setStatus({ text: "", error: false }); };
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
      const plan = cables ? passthroughPlan(run, {}) : shellPlan(run, {}, { vents: settings.vents });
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
        const plan = part.id === M4_SNAP_FRAME.id ? m4SnapFramePlan(ids[part.asset]) : part.frame ? m3SnapFramePlan() : part.grommet ? grommetPlan() : part.strip ? cornerStripPrintPlan(part.units) : part.panel ? panelPlan(ids, { vents: settings.vents }) : part.chamfer ? chamferedPlan(part.file, ids, part.units) : part.column ? columnPrintPlan(file, ids) : bevelledPlan(part.file, ids, { accent: part.accent, feet: part.feet });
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
      const assembly = rackAssemblyPlan(plan, ids, Number(clearance), { vents: settings.vents });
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
  const shelves = shelvesOf(plan, plan.height ?? 4);
  const overview = !error && rackDrawing({ height: plan.height, shelves, placements: plan.placements,
    view: { sel: -1, solo: null, show: {}, shell: settings.shell, vents: settings.vents, mount: settings.mount, fan: settings.fan } }).flat("front");
  const colors = settings.colors;
  const addLabel = preview?.id === "rack" ? (preview.rebuild ? "Update rack in document" : "Add rack to document") : preview?.name ? `Add ${preview.noun ?? "part"} to document` : "Add tray to document";
  return <form className="ai-template-form rack-workspace rack-manager gridfinity-workbench single-stage-workbench" hidden={hidden} aria-label="Mini rack parts" noValidate onSubmit={event => event.preventDefault()}
    style={{ "--print": colors.body, "--print-2": `color-mix(in srgb, ${colors.body} 86%, black)`, "--strip": colors.strip, "--pattern": colors.pattern }}>
    <div className="rm-bar">
      <div className="rm-title"><b>Microlab 2</b><span>{error ? error : `${plan.height}U · ${plan.size.width} × ${plan.size.depth} × ${Math.round(plan.size.height)} mm · ${shelves.filter(e => e.kind !== "free").map(e => e.name).join(", ")}`}</span></div>
      <div className="rm-actions">
        <button type="button" className="rm-btn" aria-pressed={String(preview?.id === "rack")} disabled={busy || !!error || !clearanceValid} onClick={previewRack}>3D rack</button>
        {preview && <button type="button" className="rm-btn rm-primary" disabled={busy} onClick={addTray}>{addLabel}</button>}
        <button type="button" className={preview ? "rm-btn" : "rm-btn rm-primary"} disabled={busy} onClick={openBuilder} title="Plan devices, walls and colours in the Rack builder">Edit in Rack builder</button>
        <SidebarToggle open={sidebarOpen} controls="rack-sidebar" onToggle={() => setSidebarOpen(open => !open)} />
      </div>
    </div>
    <div className="drawer-work-area" data-sidebar-open={String(sidebarOpen)}>
      <div className="bin-stage drawer-stage rm-stage" role="region" aria-label="Part preview">
        {busy && !preview && <PreviewProgress />}
        {preview ? <TrayPreview key={preview.previewId} preview={preview} createPreviewView={createPreviewView} />
          : <div className="rm-empty">
            {overview && <div className="rm-overview" dangerouslySetInnerHTML={{ __html: overview }} />}
            <p>Pick a part to see it on its own, or preview the whole rack in 3D.</p>
          </div>}
      </div>
      <aside id="rack-sidebar" className="drawer-sidebar rm-side" aria-label="Rack parts">
        <section className="rm-card" aria-label="This rack">
          <h2>This rack {saved ? <small>In this document</small> : <small>Not in this document yet</small>}</h2>
          <p id="rack-status" className={error || status.error ? "rm-note rm-warn" : "rm-note"} role="status">{error || status.text}</p>
          {saved && <p id="rack-recipe" className="rm-note">{partCount("owned")} parts from the planner{partCount("detached") ? `, ${partCount("detached")} edited in CAD and kept as they are` : ""}{partCount("deleted") ? `, ${partCount("deleted")} deleted` : ""}.</p>}
          {edited.length > 0 && <ul id="rack-edited" className="rm-edited" aria-label="Parts edited in CAD">
            {edited.map(part => <li key={part.bodyId}><span>{part.name}{part.removed ? <small>no longer in the recipe</small> : null}</span>
              <button type="button" className="rm-btn" aria-pressed={String(reset.includes(part.bodyId))} disabled={busy} title="Replace it with the generated part on the next update; undo brings the edit back"
                onClick={() => toggleReset(part.bodyId)}>{part.removed ? "Delete on update" : "Reset to generated"}</button></li>)}
          </ul>}
          {grams > 0 && <p className="rm-note">Filament for the whole rack: about {Math.round(grams)} g of {densityMaterial} (15 % infill, ±25 %).</p>}
        </section>
        {!error && <section className="rm-card" aria-label="Parts">
          <h2>Parts <small>Click one to see it alone</small></h2>
          <NumberField id="rack-clearance" label="Tray fit clearance per side (mm)" text={clearance} limits={CLEARANCE} describedBy="rack-status" disabled={busy}
            invalid={!clearanceValid || undefined} onText={text => change(() => setClearance(text))} />
          <p className="rm-note">Measure devices before printing their trays. Copy a part's id to hand it to an agent.</p>
          {partGroups.filter(group => group.rows.length).map(group => <div key={group.title}>
            <h3 className="rm-group">{group.title}</h3>
            <ul className="rm-parts" aria-label={group.title}>
              {group.rows.map(row => <li key={row.ref} className="rm-part" data-selected={String(preview?.id === row.id)}>
                <button type="button" className="rm-part-open" aria-pressed={String(preview?.id === row.id)} disabled={busy || row.blocked} onClick={row.open}>
                  <b>{rackPrintName(row.name)}</b><span>{row.optional ? "Optional" : `Print ${row.qty}`} · {row.note}</span>
                </button>
                <CopyPartId row={row} />
              </li>)}
            </ul>
          </div>)}
        </section>}
        <section className="rm-card" aria-label="Test prints">
          <h2>Test prints <small>One plate, no supports</small></h2>
          <div className="rm-seg" role="group" aria-label="Filament">
            {Object.entries(MATERIALS).map(([id, entry]) => <button key={id} type="button" aria-pressed={String(material === id)} disabled={busy}
              onClick={() => change(() => pickMaterial(id))}>{entry.name}</button>)}
          </div>
          <p className="rm-note">In {MATERIALS[material].name} the corner strip and lid accent use {MATERIALS[material].slide.toFixed(3)} mm clearance per side. The 4U column's lower seat is {SOCKET.bottom4U} mm thick.</p>
          <ul className="rm-tests">
            {Object.entries(CALIBRATION).map(([id, test]) => <li key={id}><label>
              <input type="checkbox" checked={tests.includes(id)} disabled={busy}
                onChange={event => change(() => setTests(old => event.target.checked ? [...old, id] : old.filter(entry => entry !== id)))} />
              <span><b>{test.name}</b>{test.note}</span>
            </label></li>)}
          </ul>
          <div className="rm-actions">
            <button type="button" className="rm-btn" aria-pressed={String(preview?.id === "calibration")} disabled={busy || !tests.length} onClick={previewTests}>Preview plate</button>
            <button type="button" className="rm-btn rm-primary" disabled={busy || !tests.length} onClick={addTests}>Add to document</button>
          </div>
        </section>
      </aside>
      <SidebarRail open={sidebarOpen} sidebar="rack-sidebar" onOpen={() => setSidebarOpen(true)} />
    </div>
  </form>;
}
