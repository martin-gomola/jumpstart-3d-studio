import { useEffect, useRef, useState } from "react";
import { MATERIALS, MOUNTS, PRINT, readRackRecipe, setPanelMount, DEFAULT_STACK, TRAY_FIT, rackPrintName, DEVICES, INLAY_NAME, assemblyFiles, planRack, rackAssemblyPlan } from "../../shared/minirack.js";
import { partAsset } from "../minirack-assets.js";
import { estimatePrint } from "../../../src/print-estimate.js";
import { numberValid } from "./field-text.js";
import { savedPrintArea } from "../../shared/print-area.js";
import { Labelled, NumberField, PreviewProgress, SidebarRail, SidebarToggle, usePreviewView } from "./controls.jsx";
import { latestRecipe, recipeStatus } from "../plans/builder-recipes.js";
import { rackDrawing, shelvesOf } from "./rack-builder-draw.js";
import { rackPartFiles, rackPartGroups, rackPartPlan } from "../plans/rack-parts.js";
import { finishHandoff, onOffer, putHandoff, takeOffered } from "../builder-handoff.js";
import { STUDIO_VERSION } from "../../../src/product-info.js";

const CLEARANCE = { min: 0, max: 6, step: 0.1 };   // the total, both sides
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
// agent's edit, the whole rack into the document, edited parts and the tray fit. What goes in the
// rack (devices, shelves, walls, colours) is planned in the Rack builder at /rack (design/BUILDERS.md).
export function RackWorkspace({ hidden, request, getRevision, getDocument, subscribe, createPreviewView }) {
  const [settings, setSettings] = useState(() => readRackRecipe({ stack: DEFAULT_STACK }));
  // The tray fit as people think of it: the total around a device. Plans take half of it per side.
  const [clearance, setClearance] = useState(String(TRAY_FIT * 2));
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState({ text: "", error: false });
  // An error shows at the top of the sidebar; bring it into view when it comes from a part further down.
  useEffect(() => { if (status.error) document.getElementById("rack-status")?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [status]);
  const [filament, setFilament] = useState(null);
  const [material, setMaterial] = useState(loadMaterial);
  PRINT.material = material; // every plan built from this render sizes its fits for this filament
  // Read fresh each render: Printer & settings writes it to the same storage key.
  const plan = planRack({ ...settings, printArea: savedPrintArea(globalThis.localStorage) });
  const clearanceValid = numberValid(clearance, CLEARANCE), perSide = Number(clearance) / 2;
  // The recipe is what the document keeps (design/BUILDERS.md): applying the 3D rack stores it with
  // the parts it made. Fit clearance and material are set here; the rest comes from the Rack builder.
  const recipe = { ...settings, clearance: perSide, material };
  const [, setDocumentTick] = useState(0);
  useEffect(() => subscribe(() => setDocumentTick(tick => tick + 1)), [subscribe]);
  const doc = getDocument();
  const saved = recipeStatus(doc).filter(entry => entry.builder === "rack").at(-1) ?? null;
  // Settings come from the document's recipe, or from the Rack builder page (a hand-off); either way
  // they pass readRackRecipe, so a document from anywhere cannot load a shelf the planner does not know.
  const load = input => {
    const next = readRackRecipe(input);
    if (!next) return false;
    setSettings(next); setClearance(String(Math.round(next.clearance * 2 * 1000) / 1000)); setMaterial(next.material); setPreview(null);
    return true;
  };
  // The panel follows the rack the document holds: when that recipe changes (another design, an
  // update, an undo of one) the settings, the preview and the reset choices go back to it. A design
  // without a rack starts from the default rack. Draft edits here (fit, a hand-off) stay until then.
  const committedKey = d => { const rack = latestRecipe(d, "rack"); return `${d.id}|${rack ? JSON.stringify(rack.recipe) : ""}`; };
  const loadedFor = useRef(null);
  useEffect(() => {
    const key = committedKey(doc);
    if (loadedFor.current === key) return;
    loadedFor.current = key;
    setReset([]);
    if (!load(latestRecipe(doc, "rack")?.recipe)) load({ stack: DEFAULT_STACK });
  });
  useEffect(() => {
    const take = () => {
      const handoff = takeOffered("rack");
      if (!handoff) return;
      const current = getDocument(), has = latestRecipe(current, "rack");
      loadedFor.current = committedKey(current); // the hand-off wins over the document's own recipe, until that recipe changes
      const ok = load(handoff.recipe);
      void finishHandoff(handoff.id);
      if (!ok) { setStatus({ text: "The Rack builder sent settings this panel cannot read.", error: true }); return; }
      // Say what previewing will do to this design, before anything is built.
      const changed = has && handoff.recipeId === has.id && handoff.base && handoff.base !== JSON.stringify(has.recipe);
      const otherRack = has && handoff.recipeId && handoff.recipeId !== has.id;
      setStatus(handoff.missing ? { error: true, text: "The design these settings were made for is not in this browser. Preview in 3D to add the rack to the open one instead." }
        : changed ? { error: true, text: "This design's rack changed while you were in the Rack builder. Updating replaces it with the builder's settings; parts edited in CAD stay." }
        : otherRack ? { error: true, text: "These settings are for another rack. Updating replaces this design's rack with them; parts edited in CAD stay." }
        : { error: false, text: has ? "Settings from the Rack builder. Preview in 3D, then update the rack." : "Settings from the Rack builder. Preview in 3D, then add the rack." });
    };
    take();
    return onOffer(take);
  }, []);
  // Opens the Rack builder page on these settings, in this tab; the document is kept in this browser.
  async function openBuilder() {
    try {
      const has = latestRecipe(doc, "rack");
      const id = await putHandoff({ builder: "rack", recipe, documentId: doc.id, recipeId: has?.id ?? null, base: has ? JSON.stringify(has.recipe) : null, returnTo: location.pathname + location.search });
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
  // One part alone, built the way MCP builds it for an agent (rack-parts.js), checked to be one piece.
  async function previewPart(row) {
    if (busy || (row.fits && !clearanceValid)) return;
    setBusy(true); setPreview(null); setStatus({ text: "", error: false });
    try {
      const importAssets = await Promise.all(rackPartFiles(row).map(partAsset));
      const ids = Object.fromEntries(importAssets.map(asset => [asset.name, asset.assetId]));
      const plan = rackPartPlan(row, ids, { clearance: perSide, vents: settings.vents, magnet: settings.magnet });
      const used = new Set((plan.operations || []).filter(op => op.type === "import").map(op => op.assetId));
      const result = await request("preview_model", { plan, expectedRevision: getRevision(), includeImage: false, importAssets: importAssets.filter(asset => used.has(asset.assetId)), colors: settings.colors });
      if (!result.valid) throw new Error(result.errors.map(entry => entry.error).join(". "));
      // The lid's inlay may come in several pieces (ring and scales); the part itself must be one.
      const body = result.bodies.find(entry => entry.name !== INLAY_NAME) ?? result.bodies[0];
      const inspection = await request("inspect_geometry", { previewId: result.previewId, bodyId: body.id, mesh: true });
      if (!onePiece(inspection.meshValidation)) throw new Error(`${row.name} did not come out as one connected part.`);
      const shown = { id: row.ref, previewId: result.previewId, name: rackPrintName(row.name) };
      setPreview(shown);
      setStatus({ text: row.optional ? "Preview ready." : `Preview ready. Print ${row.qty}.`, error: false });
      return shown;
    } catch (failure) { setStatus({ text: failure.message, error: true }); return null; }
    finally { setBusy(false); }
  }
  async function previewRack() {
    if (busy || error || !clearanceValid) return;
    setBusy(true); setPreview(null); setStatus({ text: "", error: false });
    try {
      const files = assemblyFiles(plan), importAssets = await Promise.all(files.map(partAsset));
      const ids = Object.fromEntries(files.map((file, i) => [file, importAssets[i].assetId]));
      const assembly = rackAssemblyPlan(plan, ids, perSide, { vents: settings.vents, magnet: settings.magnet });
      const result = await request("preview_model", { plan: assembly, expectedRevision: getRevision(), includeImage: false, importAssets,
        recipe: saved ? { id: saved.id, builder: "rack", recipe, reset: reset.filter(id => edited.some(part => part.bodyId === id)) } : { builder: "rack", recipe } });
      if (!result.valid) throw new Error(result.errors.map(entry => entry.error).join(". "));
      const shownRack = { id: "rack", previewId: result.previewId, rebuild: result.rebuild };
      setPreview(shownRack);
      const printed = result.bodies.filter(body => body.volume != null && !/size dummy/.test(body.name));
      setFilament({ rackKey, grams: estimatePrint(printed, { material: densityMaterial }).grams });
      const shown = result.bodies.filter(body => /size dummy/.test(body.name)).length;
      // An update says what it will do before it is applied: parts rebuilt, edited ones kept, and a
      // change of the Studio version the rack was built with.
      const rebuild = result.rebuild, parts = result.bodies.length - shown;
      const version = saved && saved.core !== STUDIO_VERSION ? ` Built with Studio ${saved.core}; this update uses ${STUDIO_VERSION}.` : "";
      setStatus({ error: false, text: rebuild
        ? `Update preview: ${parts} parts from the planner${rebuild.kept ? `, ${rebuild.kept} edited in CAD kept${rebuild.removed ? ` (${rebuild.removed} no longer in the recipe)` : ""}` : ""}. Colours follow the Rack builder.${version}`
        : `Rack preview: ${parts} parts${shown ? ` + ${shown} device models` : ""}.` });
      return shownRack;
    } catch (failure) { setStatus({ text: failure.message, error: true }); return null; }
    finally { setBusy(false); }
  }
  // Puts a preview on the plate. The user's click on Add is the explicit apply; ⌘Z takes it back.
  async function addToPlate(target = preview) {
    if (!target) return;
    setBusy(true);
    try {
      await request("apply_model", { previewId: target.previewId });
      setPreview(null);
      if (target.id === "rack") setReset([]);
      const undo = " ⌘Z undoes it.";
      setStatus({ error: false, text: target.id === "rack"
        ? (target.rebuild ? `Rack updated on the plate${target.rebuild.kept ? `; ${target.rebuild.kept} ${target.rebuild.kept === 1 ? "part" : "parts"} edited in CAD kept` : ""}.${undo}` : `Rack added to the plate.${undo}`)
        : `${target.name} added to the plate.${undo}` });
    } catch (failure) { setPreview(null); setStatus({ text: failure.message, error: true }); }
    finally { setBusy(false); }
  }
  // One click from the list or the bar: build it, then put it on the plate.
  const addRack = async () => { const shown = await previewRack(); if (shown) await addToPlate(shown); };
  const addPart = async row => { const shown = await previewPart(row); if (shown) await addToPlate(shown); };


  const partGroups = rackPartGroups(plan).map(group => ({ ...group, rows: group.rows.map(row => ({ ...row, id: row.ref, blocked: row.fits && !clearanceValid, open: () => previewPart(row) })) }));
  const shelves = shelvesOf(plan, plan.height ?? 4);
  const overview = !error && rackDrawing({ height: plan.height, shelves, placements: plan.placements,
    view: { sel: -1, solo: null, show: {}, vents: settings.vents, fan: settings.fan, clearance: perSide } }).flat("front");
  const colors = settings.colors;
  // The one primary action: put what is shown on the plate. A part on its own, or else the whole rack.
  const partShown = preview && preview.id !== "rack";
  const primaryLabel = partShown ? `Add ${preview.name} to plate` : saved ? "Update rack on plate" : "Add rack to plate";
  const primary = () => partShown || preview?.id === "rack" ? addToPlate(preview) : addRack();
  return <form className="ai-template-form rack-workspace rack-manager gridfinity-workbench single-stage-workbench" hidden={hidden} aria-label="Mini rack parts" noValidate onSubmit={event => event.preventDefault()}
    style={{ "--print": colors.body, "--print-2": `color-mix(in srgb, ${colors.body} 86%, black)`, "--strip": colors.strip, "--pattern": colors.pattern }}>
    <div className="rm-bar">
      <div className="rm-title"><b>Microlab 2</b><span>{error ? error : `${plan.height}U · ${plan.size.width} × ${plan.size.depth} × ${Math.round(plan.size.height)} mm · ${shelves.filter(e => e.kind !== "free").map(e => e.name).join(", ")}`}</span></div>
      <div className="rm-actions">
        <button type="button" className="rm-btn" aria-pressed={String(preview?.id === "rack")} disabled={busy || !!error || !clearanceValid} onClick={previewRack} title="See the whole rack in 3D before putting it on the plate">Preview rack</button>
        <button type="button" className="rm-btn" disabled={busy} onClick={openBuilder} title="Plan devices, walls and colours in the Rack builder">{saved ? "Edit in Rack builder" : "Plan a rack"}</button>
        <button type="button" className="rm-btn rm-primary" disabled={busy || (!partShown && (!!error || !clearanceValid))} onClick={primary}>{primaryLabel}</button>
        <SidebarToggle open={sidebarOpen} controls="rack-sidebar" onToggle={() => setSidebarOpen(open => !open)} />
      </div>
    </div>
    <div className="drawer-work-area" data-sidebar-open={String(sidebarOpen)}>
      <div className="bin-stage drawer-stage rm-stage" role="region" aria-label="Part preview">
        {busy && !preview && <PreviewProgress />}
        {preview ? <TrayPreview key={preview.previewId} preview={preview} createPreviewView={createPreviewView} />
          : <div className="rm-empty">
            {overview && <div className="rm-overview" dangerouslySetInnerHTML={{ __html: overview }} />}
            <p>{saved ? "Pick a part to see it on its own, or preview the whole rack in 3D." : "This design has no rack yet. Plan one in the Rack builder; the parts below are the example rack."}</p>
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
          <h2>Parts <small>Click to see one alone, + to add it</small></h2>
          <NumberField id="rack-clearance" label="Tray fit, total around a device (mm)" text={clearance} limits={CLEARANCE} describedBy="rack-status" disabled={busy}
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
                <button type="button" className="rm-add" aria-label={`Add ${rackPrintName(row.name)} to plate`} title={`Add ${rackPrintName(row.name)} to plate`} disabled={busy || row.blocked} onClick={() => addPart(row)}>
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg></button>
                {row.kind === "shell" && setPanelMount(settings, plan, row.part, "both") && <div className="rm-seg" role="group" aria-label={`${rackPrintName(row.name)} mount`}>
                  {Object.entries(MOUNTS).map(([id, name]) => <button key={id} type="button" aria-pressed={String(row.part.mount === id)} disabled={busy}
                    onClick={() => change(() => setSettings(setPanelMount(settings, plan, row.part, id)))}>{name}</button>)}</div>}
              </li>)}
            </ul>
          </div>)}
        </section>}
      </aside>
      <SidebarRail open={sidebarOpen} sidebar="rack-sidebar" onOpen={() => setSidebarOpen(true)} />
    </div>
  </form>;
}
