import { useEffect, useRef, useState } from "react";
import { BACK_PORTS, LAN_MAX, FANS, MAGNETS, PI_LAYOUTS, fanSpec, piTrayRef, setPiLayout, MATERIALS, MOUNTS, PRINT, VENT_STYLES, readRackRecipe, setPanelMount, DEFAULT_STACK, TRAY_FIT, DEVICES, INLAY_NAME, assemblyFiles, planRack, rackAssemblyPlan } from "../../shared/minirack.js";
import { partAsset } from "../minirack-assets.js";
import { estimatePrint } from "../../../src/print-estimate.js";
import { numberValid } from "./field-text.js";
import { savedPrintArea } from "../../shared/print-area.js";
import { Labelled, NumberField, PreviewProgress, SidebarRail, SidebarToggle, usePreviewView } from "./controls.jsx";
import { latestRecipe, recipeStatus } from "../plans/builder-recipes.js";
import { rackDrawing, shelvesOf } from "./rack-builder-draw.js";
import { platedParts, rackPartAt, rackPartFiles, rackPartGroups, rackPartPlan, rackPartRows, rackPartTitle } from "../plans/rack-parts.js";
import { finishHandoff, onOffer, putHandoff, takeOffered } from "../builder-handoff.js";
import { STUDIO_VERSION } from "../../../src/product-info.js";
import { LRS75_SECTIONS } from "../../shared/lrs75-pilot.js";
import { Lrs75PrintPilot } from "./lrs75-pilot.jsx";
import { TraySectionPreview } from "./tray-section.jsx";

const CLEARANCE = { min: 0, max: 6, step: 0.1 };   // the total, both sides
const MATERIAL_KEY = "jumpstart.rackMaterial";
function loadMaterial() { try { const id = localStorage.getItem(MATERIAL_KEY); return MATERIALS[id] ? id : "petg"; } catch { return "petg"; } }

// The id names the part in mcp/shared/minirack.js, so an assistant can find the code that generates it.
function CopyPartId({ row }) {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard.writeText(`Rack part "${rackPartTitle(row)}" (rack part id ${row.ref}${row.optional ? ", optional" : `, print ${row.qty}`})`)
    .then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
  return <button type="button" className="rack-part-id ai-with-pictogram" title="Copy part reference for AI" aria-label={`Copy reference to ${row.name} for AI`} onClick={copy}>
    <Labelled icon={copied ? "finish" : "copy"}>{copied ? "Copied" : <code>{row.ref}</code>}</Labelled></button>;
}

// Closed, consistently wound and in one piece. Zero-area triangles are allowed: the stock
// Structure-Cap-v2.step tessellates with a few, and slicers drop them.
const onePiece = mesh => !!mesh?.triangleCount && !mesh.boundaryEdges && !mesh.nonManifoldEdges && !mesh.inconsistentWindingEdges && mesh.disconnectedComponents === 1;

function TrayCanvas({ preview, createPreviewView, mountedTray }) {
  const ref = useRef(null), fallback = usePreviewView(ref, preview.previewId,
    id => createPreviewView(id, undefined, { mountedTray }));
  return <div ref={ref} className="ai-preview-content">{fallback && <p className="ai-template-note">The interactive 3D view is unavailable.</p>}</div>;
}

function TrayPreview({ preview, createPreviewView, openSectionNotes }) {
  const [view, setView] = useState("print");
  if (!preview.sections) return <TrayCanvas preview={preview} createPreviewView={createPreviewView} />;
  const section = preview.sections.find(entry => entry.id === view);
  return <div className="rm-pilot-preview">
    <div className="rm-seg rm-pilot-views" role="group" aria-label="Tray views">
      {[["print", "Print pose"], ["mounted", "Mounted pose"], ...preview.sections.map(s => [s.id, s.label])].map(([id, label]) =>
        <button key={id} type="button" className="rm-seg-btn" aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>)}
    </div>
    {section ? <TraySectionPreview section={section} openNotes={event => openSectionNotes(preview, section, event.currentTarget)} />
      : <TrayCanvas key={view} preview={preview} createPreviewView={createPreviewView} mountedTray={view === "mounted"} />}
  </div>;
}

// The editor's Mini rack panel manages the rack's parts: pick one on the drawing or in the list, then
// switch its variants, add it to the plate or take it off (Undo, no confirmation), look at it alone or
// copy its id for an agent; the whole rack into the document, edited parts and the tray fit. What goes in the
// rack (devices, shelves, walls, colours) is planned in the Rack builder at /rack (design/BUILDERS.md).
export function RackWorkspace({ hidden, request, getRevision, getDocument, subscribe, createPreviewView, removeBodies, openSectionNotes }) {
  const [settings, setSettings] = useState(() => readRackRecipe({ stack: DEFAULT_STACK }));
  // The tray fit as people think of it: the total around a device. Plans take half of it per side.
  const [clearance, setClearance] = useState(String(TRAY_FIT * 2));
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [partCategory, setPartCategory] = useState("Structure");
  const [preview, setPreview] = useState(null);
  // The part picked on the drawing or in the list (its rack part id), and the side the drawing shows.
  const [picked, setPicked] = useState(null);
  const [side, setSide] = useState("front");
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
    setSettings(next); setClearance(String(Math.round(next.clearance * 2 * 1000) / 1000)); setMaterial(next.material); dismissPreview();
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
  const toggleReset = bodyId => { dismissPreview(); setReset(list => list.includes(bodyId) ? list.filter(id => id !== bodyId) : [...list, bodyId]); };
  const rackKey = JSON.stringify(recipe);
  const grams = clearanceValid && filament?.rackKey === rackKey ? filament.grams : 0;
  const densityMaterial = material === "petg" ? "PETG" : "PLA";
  const error = plan.errors[0] || "";
  // Picks can come faster than a preview builds: only the latest shown preview reaches the stage,
  // and one dismissed before it resolves never does.
  const previewSeq = useRef(0);
  const dismissPreview = () => { previewSeq.current++; setPreview(null); };
  const change = fn => { fn(); dismissPreview(); setStatus({ text: "", error: false }); };
  // One part alone, built the way MCP builds it for an agent (rack-parts.js), checked to be one piece.
  // replace rebuilds bodies already on the plate in one undoable edit; show:false keeps the stage as it is.
  async function previewPart(row, { use = settings, replace = [], show = true } = {}) {
    if (row.fits && !clearanceValid) return null;
    const seq = show ? ++previewSeq.current : 0;
    setBusy(true); if (show) setPreview(null); setStatus({ text: "", error: false });
    try {
      const importAssets = await Promise.all(rackPartFiles(row).map(partAsset));
      const ids = Object.fromEntries(importAssets.map(asset => [asset.name, asset.assetId]));
      const plan = rackPartPlan(row, ids, { clearance: perSide, vents: use.vents, magnet: use.magnet });
      const used = new Set((plan.operations || []).filter(op => op.type === "import").map(op => op.assetId));
      const result = await request("preview_model", { plan, expectedRevision: getRevision(), includeImage: false, importAssets: importAssets.filter(asset => used.has(asset.assetId)), colors: use.colors, replaceBodyIds: replace });
      if (!result.valid) throw new Error(result.errors.map(entry => entry.error).join(". "));
      // The lid's inlay may come in several pieces (ring and scales); the part itself must be one.
      const body = result.bodies.find(entry => entry.name !== INLAY_NAME && !replace.includes(entry.id)) ?? result.bodies[0];
      const pilot = row.kind === "lrs75" && show;
      const inspection = await request("inspect_geometry", { previewId: result.previewId, bodyId: body.id, mesh: true,
        ...(pilot ? { sections: LRS75_SECTIONS } : {}) });
      if (!onePiece(inspection.meshValidation)) throw new Error(`${row.name} did not come out as one connected part.`);
      const shown = { id: row.ref, previewId: result.previewId, documentId: result.document.id, revision: result.revision, name: rackPartTitle(row) };
      if (pilot) Object.assign(shown, { sections: inspection.sections, bodyId: body.id, assetId: importAssets[0].assetId });
      if (show && seq !== previewSeq.current) return null;
      if (show) { setPreview(shown); setStatus({ text: row.optional ? "Preview ready." : `Preview ready. Print ${row.qty}.`, error: false }); }
      return shown;
    } catch (failure) { if (!show || seq === previewSeq.current) setStatus({ text: failure.message, error: true }); return null; }
    finally { setBusy(false); }
  }
  async function previewRack() {
    if (busy || error || !clearanceValid) return;
    const seq = ++previewSeq.current;
    setBusy(true); setPreview(null); setStatus({ text: "", error: false });
    try {
      const files = assemblyFiles(plan), importAssets = await Promise.all(files.map(partAsset));
      const ids = Object.fromEntries(files.map((file, i) => [file, importAssets[i].assetId]));
      const assembly = rackAssemblyPlan(plan, ids, perSide, { vents: settings.vents, magnet: settings.magnet });
      const result = await request("preview_model", { plan: assembly, expectedRevision: getRevision(), includeImage: false, importAssets,
        recipe: saved ? { id: saved.id, builder: "rack", recipe, reset: reset.filter(id => edited.some(part => part.bodyId === id)) } : { builder: "rack", recipe } });
      if (!result.valid) throw new Error(result.errors.map(entry => entry.error).join(". "));
      const shownRack = { id: "rack", previewId: result.previewId, rebuild: result.rebuild };
      if (seq !== previewSeq.current) return null;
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
    } catch (failure) { if (seq === previewSeq.current) setStatus({ text: failure.message, error: true }); return null; }
    finally { setBusy(false); }
  }
  // Puts a preview on the plate. The user's click is the explicit apply; Undo takes it back.
  async function applyPreview(target) {
    setBusy(true);
    try { await request("apply_model", { previewId: target.previewId }); return true; }
    catch (failure) { setStatus({ text: failure.message, error: true }); return false; }
    finally { setBusy(false); }
  }
  async function addRackToPlate(target = preview) {
    if (!target || !await applyPreview(target)) { setPreview(null); return; }
    setPreview(null); setReset([]);
    setStatus({ error: false, text: target.rebuild ? `Rack updated on the plate${target.rebuild.kept ? `; ${target.rebuild.kept} ${target.rebuild.kept === 1 ? "part" : "parts"} edited in CAD kept` : ""}. ⌘Z undoes it.` : "Rack added to the plate. ⌘Z undoes it." });
  }
  const addRack = async () => { const shown = await previewRack(); if (shown) await addRackToPlate(shown); };

  // What the panel can take back: its own last changes to the plate and to the part variants. Each
  // entry knows the revision it left, so it never undoes an edit made elsewhere since.
  const [history, setHistory] = useState([]);
  const remember = (text, steps, before = null) => setHistory(list => [...list.slice(-19), { text, steps, before, revision: getRevision(), at: Date.now() }]);
  async function undoLast() {
    const last = history.at(-1);
    if (!last || busy) return;
    if (last.steps && last.revision !== getRevision()) {
      setHistory([]);
      setStatus({ text: "The plate changed since. Use ⌘Z in the editor to go back further.", error: true });
      return;
    }
    setBusy(true);
    try {
      for (let i = 0; i < last.steps; i++) await request("undo", { expectedRevision: getRevision() });
      if (last.before) setSettings(last.before);
      setHistory(list => list.slice(0, -1).map(entry => ({ ...entry, at: 0 }))); // the older entries stay in Undo, without their notes
      setStatus({ text: "", error: false });
    } catch (failure) { setStatus({ text: failure.message, error: true }); }
    finally { setBusy(false); }
  }

  const groups = rackPartGroups(plan);
  const rows = groups.flatMap(group => group.rows), plated = platedParts(doc, plan);
  const activeGroup = groups.find(group => group.title === partCategory) ?? groups[0];
  const pickedRow = rows.find(row => row.ref === picked) ?? null;
  const onPlate = row => plated.has(row.ref);
  async function addPart(row) {
    const shown = await previewPart(row, { show: false });
    if (shown && await applyPreview(shown)) remember(`${shown.name} added to the plate.`, 1);
  }
  function removePart(row) {
    const ids = plated.get(row.ref);
    if (!ids || busy) return;
    removeBodies(ids, `Remove ${rackPartTitle(row)}`);
    remember(`${rackPartTitle(row)} removed from the plate.`, 1);
  }
  const togglePlate = row => onPlate(row) ? removePart(row) : addPart(row);
  // A variant changes the recipe; every part on the plate whose build changes with it is rebuilt there.
  const buildKey = (row, use) => JSON.stringify(rackPartPlan(row, Object.fromEntries(rackPartFiles(row).map(file => [file, file])), { clearance: perSide, vents: use.vents, magnet: use.magnet }));
  async function setVariant(row, variant, next, follow = row.ref) {
    if (busy) return;
    const showing = preview && preview.id !== "rack";
    const before = settings, nextRows = rackPartRows(planRack({ ...next, printArea: savedPrintArea(globalThis.localStorage) }));
    const stale = rows.filter(old => plated.has(old.ref)).map(old => [old, nextRows.find(entry => entry.ref === old.ref)])
      .filter(([old, now]) => now && buildKey(old, before) !== buildKey(now, next));
    setSettings(next); dismissPreview();
    const seq = previewSeq.current;
    let steps = 0;
    for (const [, now] of stale) {
      const shown = await previewPart(now, { use: next, replace: plated.get(now.ref), show: false });
      if (!shown || !await applyPreview(shown)) break;
      steps++;
    }
    remember(steps ? `${variant} changed; ${steps === 1 ? `${rackPartTitle(stale[0][1])} rebuilt` : `${steps} parts rebuilt`} on the plate.` : `${variant} changed.`, steps, before);
    // The part on the stage is shown again as it now builds, unless dismissed mid-rebuild.
    const shownRow = showing && seq === previewSeq.current && nextRows.find(entry => entry.ref === follow);
    if (shownRow) await previewPart(shownRow, { use: next });
  }
  // The variants a part has, as segmented choices. scope says which other parts follow the same choice.
  function variantsOf(row, { all = true } = {}) {
    const list = [], seg = (label, options, value, set, scope, follow) => list.push({ label, options: Object.entries(options), value, set, scope, follow });
    if (all && row.part.io) {
      const counts = Object.fromEntries(Array.from({ length: LAN_MAX + 1 }, (_, count) => [count, String(count)]));
      seg("LAN openings", counts, String(settings.back.lan),
        count => ({ ...settings, back: { ...settings.back, lan: Number(count) } }));
    }
    // Every Pi tray card sets every Pi shelf: a shelf moves to another part when its layout changes.
    const piShelves = plan.levels.filter(level => level.layout);
    if (all && ["chamfer-Tray-0.5U-RPi4x2", "chamfer-Tray-0.5U-RPi4", "pi-tray-plain"].includes(row.ref)) for (const level of piShelves)
      seg(piShelves.length > 1 ? `Pi shelf at ${level.z}U` : "Pi shelf", Object.fromEntries(Object.entries(PI_LAYOUTS).map(([id, l]) => [id, l.short])), level.layout,
        id => ({ ...settings, stack: settings.stack.map((entry, i) => i === level.at ? setPiLayout(entry, id) : entry) }), null, piTrayRef);
    if (row.ref === "corner-lid") seg("Lid", { fan: "Fan", slots: "Slots" }, settings.fan ? "fan" : "slots", id => ({ ...settings, fan: id === "fan" }));
    if (row.ref === "corner-lid" && settings.fan) seg("Fan size", Object.fromEntries(Object.keys(FANS).map(size => [size, `${size} mm`])), String(settings.fanSize), id => ({ ...settings, fanSize: Number(id) }));
    if (row.kind === "shell" && setPanelMount(settings, plan, row.part, "both")) seg("Mount", MOUNTS, row.part.mount, id => setPanelMount(settings, plan, row.part, id));
    if (row.kind === "shell" && (row.part.side === "left" || row.part.side === "right")) seg("Finger notch", { on: "On", off: "Off" }, settings.grip ? "on" : "off", id => ({ ...settings, grip: id === "on" }), "Both side panels, top and bottom edge");
    if (row.kind === "shell" && row.part.side !== "front") seg("Vents", VENT_STYLES, settings.vents, id => ({ ...settings, vents: id }), "Every side and back panel");
    if (row.kind === "passthrough" || row.part.ports) seg("Back", BACK_PORTS, settings.back.kind, id => ({ ...settings, back: { ...settings.back, kind: id } }));
    if (row.part.column || row.kind === "shell" || row.kind === "passthrough") seg("Magnets", Object.fromEntries(Object.entries(MAGNETS).map(([id, m]) => [id, m.name])), settings.magnet, id => ({ ...settings, magnet: id }), "Every column and panel");
    return list;
  }

  const shelves = shelvesOf(plan, plan.height ?? 4);
  const sides = ["front", ...["left", "right", "back"].filter(side => plan.placements?.some(entry => entry.side === side)), "top", "bottom"];
  const drawing = !error && rackDrawing({ height: plan.height, shelves, placements: plan.placements,
    view: { sel: -1, solo: null, show: {}, vents: settings.vents, fan: settings.fan, fanSize: settings.fanSize, grip: settings.grip, clearance: perSide, pick: region => rackPartAt(plan, region), picked } });
  const shownSide = sides.includes(side) ? side : "front";
  const partsOn = kind => drawing ? [...new Set([...drawing.flat(kind).matchAll(/data-part="([^"]+)"/g)].map(m => m[1]))] : [];
  const pickable = partsOn(shownSide);
  // A part picked in the list shows on the side the drawing is on when it is there, else on the first side that has it.
  // This panel is for the parts (the whole rack's look is the Rack builder's): a pick on the drawing
  // or in the list shows that part alone in 3D, in its print pose. Back to rack returns to the
  // drawing on the side that has it, still picked.
  function pickPart(ref) {
    setPicked(ref);
    if (ref !== picked) setOptionsOpen(false);
    const group = groups.find(entry => entry.rows.some(row => row.ref === ref));
    if (group) setPartCategory(group.title);
  }
  const select = row => {
    pickPart(row?.ref ?? null); dismissPreview();
    if (!row) return;
    if (!pickable.includes(row.ref)) { const other = sides.find(kind => partsOn(kind).includes(row.ref)); if (other) setSide(other); }
    previewPart(row);
  };
  // Escape anywhere in the panel clears a pick or preview first, and keyboard focus returns to the
  // drawing; with nothing to clear it bubbles on and closes Studio.
  const overviewRef = useRef(null), restoreOverview = useRef(false);
  useEffect(() => { if (restoreOverview.current) { restoreOverview.current = false; overviewRef.current?.focus(); } });
  function rackEscape(event) {
    if (event.key !== "Escape" || event.defaultPrevented || !(picked || preview)) return;
    event.preventDefault();
    restoreOverview.current = true;
    select(null);
  }
  function stageKey(event) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const i = pickable.indexOf(picked), next = event.key === "ArrowDown" ? Math.min(pickable.length - 1, i + 1) : Math.max(0, i - 1);
      pickPart(pickable[i < 0 ? 0 : next] ?? null);
      return;
    }
    if (!pickedRow) return;
    if ((event.key === "Backspace" || event.key === "Delete") && onPlate(pickedRow)) { event.preventDefault(); removePart(pickedRow); }
    if (event.key === "Enter" && !onPlate(pickedRow)) { event.preventDefault(); addPart(pickedRow); }
  }
  // A short note on the stage after each change the panel made, with its Undo, for a few seconds.
  const last = history.at(-1), [, tick] = useState(0);
  useEffect(() => { if (!last) return; const timer = setTimeout(() => tick(n => n + 1), 6000); return () => clearTimeout(timer); }, [last]);
  const toast = last && Date.now() - last.at < 6000 ? last : null;

  const colors = settings.colors;
  const primaryLabel = saved ? "Update rack on plate" : "Add rack to plate";
  const primary = () => preview?.id === "rack" ? addRackToPlate(preview) : addRack();
  const blocked = row => busy || (row.fits && !clearanceValid);
  return <form className="ai-template-form rack-workspace rack-manager gridfinity-workbench single-stage-workbench" hidden={hidden} aria-label="Mini rack parts" noValidate onSubmit={event => event.preventDefault()} onKeyDown={rackEscape}    style={{ "--print": colors.body, "--print-2": `color-mix(in srgb, ${colors.body} 86%, black)`, "--strip": colors.strip, "--pattern": colors.pattern }}>
    <div className="rm-bar">
      <div className="rm-title"><b>Microlab 2</b><span>{error ? error : `${plan.height}U · ${plan.size.width} × ${plan.size.depth} × ${Math.round(plan.size.height)} mm · ${shelves.filter(e => e.kind !== "free").map(e => e.name).join(", ")}`}</span></div>
      <div className="rm-actions">
        <button type="button" className="rm-btn rm-icon" aria-label="Undo" title={last ? `Undo: ${last.text}` : "Undo"} disabled={!last || busy} onClick={undoLast}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M5 3 2 6l3 3M2 6h7.5a4 4 0 0 1 0 8H7" /></svg></button>
        <button type="button" className="rm-btn" aria-pressed={String(preview?.id === "rack")} disabled={busy || !!error || !clearanceValid} onClick={previewRack} title="See the whole rack in 3D before putting it on the plate">Preview rack</button>
        <button type="button" className="rm-btn" disabled={busy} onClick={openBuilder} title="Plan devices, walls and colours in the Rack builder">{saved ? "Edit in Rack builder" : "Plan a rack"}</button>
        <button type="button" className={pickedRow && preview?.id !== "rack" ? "rm-btn" : "rm-btn rm-primary"} disabled={busy || !!error || !clearanceValid} onClick={primary}>{primaryLabel}</button>
        <SidebarToggle open={sidebarOpen} controls="rack-sidebar" onToggle={() => setSidebarOpen(open => !open)} />
      </div>
    </div>
    <div className="drawer-work-area" data-sidebar-open={String(sidebarOpen)}>
      <div className="bin-stage drawer-stage rm-stage" role="region" aria-label="Rack">
        {busy && !preview && <PreviewProgress />}
        {preview ? <>
          <button type="button" className="rm-btn rm-back" onClick={dismissPreview}>Back to rack</button>
          <TrayPreview key={preview.previewId} preview={preview} createPreviewView={createPreviewView} openSectionNotes={openSectionNotes} />
        </> : <div className="rm-empty">
          {sides.length > 1 && <div className="rm-seg rm-sides" role="group" aria-label="Side">
            {sides.map(id => <button key={id} type="button" className="rm-seg-btn" aria-pressed={String(shownSide === id)} onClick={() => setSide(id)}>{id[0].toUpperCase() + id.slice(1)}</button>)}</div>}
          {drawing && <div ref={overviewRef} className="rm-overview" tabIndex={0} role="group" aria-label={`Rack ${shownSide}. Click a part to select it; arrow keys move, Delete removes it from the plate.`}
            aria-describedby="rack-selection" onKeyDown={stageKey}
            onClick={event => { const ref = event.target.closest?.("[data-part]")?.dataset.part; select(ref ? rows.find(row => row.ref === ref) : null); }}
            dangerouslySetInnerHTML={{ __html: drawing.flat(shownSide) }} />}
          <p hidden={!!toast}>{saved || plated.size ? "Click a part to see it on its own." : "This design has no rack yet. Plan one in the Rack builder; this is the example rack."}</p>
        </div>}
        {toast && <div className="rm-toast" role="status"><span>{toast.text}</span><button type="button" className="rm-btn" disabled={busy} onClick={undoLast}>Undo</button></div>}
      </div>
      <aside id="rack-sidebar" className="drawer-sidebar rm-side" aria-label="Rack parts">
        <section className="rm-card" id="rack-selection" data-details-open={!!pickedRow && optionsOpen} aria-label="Selection" aria-live="polite">
          <p id="rack-status" className={error || status.error ? "rm-note rm-warn" : "rm-note"} role="status">{error || status.text}</p>
          {!pickedRow ? <><h2>Nothing selected</h2><p className="rm-note">Click a part on the rack or in the list.</p></> : <>
            <div className="rm-selection-head">
              <div className="rm-selection-title">
                <h2>{rackPartTitle(pickedRow)}</h2>
                <span className={onPlate(pickedRow) ? "rm-chip rm-on" : "rm-chip"}>{onPlate(pickedRow) ? "On the plate" : "Not on the plate"}</span>
              </div>
              <button type="button" className="rm-btn rm-options-toggle" aria-expanded={optionsOpen} aria-controls="rack-options" onClick={() => setOptionsOpen(open => !open)}>
                {optionsOpen ? "Hide details" : "Details"}
              </button>
            </div>
            {pickedRow.fits && !clearanceValid && <p className="rm-note rm-warn">Set a tray fit between {CLEARANCE.min} and {CLEARANCE.max} mm first.</p>}
            <div className="rm-inspect-actions">
              <button type="button" className={onPlate(pickedRow) ? "rm-btn" : "rm-btn rm-primary"} disabled={blocked(pickedRow)} onClick={() => togglePlate(pickedRow)}>{onPlate(pickedRow) ? "Remove from plate" : "Add to plate"}</button>
              <button type="button" className="rm-btn rm-icon" aria-label="Show alone" title="Show alone, in its print pose" aria-pressed={String(preview?.id === pickedRow.ref)} disabled={blocked(pickedRow)} onClick={() => previewPart(pickedRow)}>
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true"><path d="M8 1.8 13.5 5v6L8 14.2 2.5 11V5zM2.5 5 8 8.2 13.5 5M8 8.2v6" /></svg></button>
            </div>
            <div id="rack-options" className="rm-options" hidden={!optionsOpen}>
              <div className="rm-part-reference"><CopyPartId row={pickedRow} /></div>
              {preview?.sections && preview.id === pickedRow.ref && <Lrs75PrintPilot key={preview.previewId} preview={preview} request={request} />}
              <p className="rm-note">{pickedRow.optional ? "Optional" : `Print ${pickedRow.qty}`}, {pickedRow.note}.</p>
              {pickedRow.ref === "corner-lid" && settings.fan && <p className="rm-note">Fan: {fanSpec(settings.fanSize).name.replace(/ \(.*\)$/, "")}, {fanSpec(settings.fanSize).size.join(" × ")} mm, {fanSpec(settings.fanSize).max} W, screwed through the lid at a {fanSpec(settings.fanSize).pitch} mm hole pitch.</p>}
              {variantsOf(pickedRow).map(variant => <div key={variant.label} className="rm-variant">
                <span id={`rack-variant-${variant.label}`}>{variant.label}</span>
                <div className="rm-seg" role="group" aria-labelledby={`rack-variant-${variant.label}`}>
                  {variant.options.map(([id, name]) => <button key={id} type="button" className="rm-seg-btn" aria-pressed={String(variant.value === id)} disabled={busy}
                    onClick={() => { if (variant.value === id) return; const follow = variant.follow?.(id); setVariant(pickedRow, variant.label, variant.set(id), follow); if (follow) setPicked(follow); }}>{name}</button>)}</div>
                {variant.scope && <small>{variant.scope}</small>}
              </div>)}
            </div>
          </>}
        </section>
        {(saved || grams > 0) && <section className="rm-card" aria-label="This rack">
          <h2>This rack {saved ? <small>In this document</small> : <small>Not in this document yet</small>}</h2>
          {saved && <p id="rack-recipe" className="rm-note">{partCount("owned")} parts from the planner{partCount("detached") ? `, ${partCount("detached")} edited in CAD and kept as they are` : ""}{partCount("deleted") ? `, ${partCount("deleted")} deleted` : ""}.</p>}
          {edited.length > 0 && <ul id="rack-edited" className="rm-edited" aria-label="Parts edited in CAD">
            {edited.map(part => <li key={part.bodyId}><span>{part.name}{part.removed ? <small>no longer in the recipe</small> : null}</span>
              <button type="button" className="rm-btn" aria-pressed={String(reset.includes(part.bodyId))} disabled={busy} title="Replace it with the generated part on the next update; undo brings the edit back"
                onClick={() => toggleReset(part.bodyId)}>{part.removed ? "Delete on update" : "Reset to generated"}</button></li>)}
          </ul>}
          {grams > 0 && <p className="rm-note">Filament for the whole rack: about {Math.round(grams)} g of {densityMaterial} (15 % infill, ±25 %).</p>}
        </section>}
        {!error && <section className="rm-card" aria-label="Parts">
          <h2>Parts <small>{plated.size} of {rows.length} on the plate</small></h2>
          <div className="rm-part-categories" role="group" aria-label="Part category">
            {groups.map(group => {
              // The count is visual only, so the button's name stays the category title.
              const on = group.rows.filter(onPlate).length, count = on ? `${on}/${group.rows.length}` : String(group.rows.length);
              return <button key={group.title} type="button" className="rm-btn" aria-controls="rack-category-parts"
                aria-pressed={activeGroup === group} onClick={() => setPartCategory(group.title)}>{group.title}<span className="rm-cat-count" aria-hidden="true">{count}</span></button>;
            })}
          </div>
          {activeGroup && <ul id="rack-category-parts" className="rm-parts" aria-label={activeGroup.title}>
            {activeGroup.rows.map(row => <li key={row.ref} className="rm-part" data-selected={String(picked === row.ref)}>
              <button type="button" className="rm-part-open" aria-pressed={String(picked === row.ref)} onClick={() => select(picked === row.ref ? null : row)}>
                <b>{rackPartTitle(row)}</b><span>{[row.optional ? "Optional" : `Print ${row.qty}`, ...variantsOf(row, { all: false }).map(v => v.options.find(([id]) => id === v.value)?.[1])].filter(Boolean).join(", ")}</span>
              </button>
              {onPlate(row) && <span className="rm-plated">On plate</span>}
            </li>)}
          </ul>}
          {activeGroup?.title === "Trays" && <>
            <NumberField id="rack-clearance" label="Tray fit, total around a device (mm)" text={clearance} limits={CLEARANCE} describedBy="rack-status" disabled={busy}
              invalid={!clearanceValid || undefined} onText={text => change(() => setClearance(text))} />
            <p className="rm-note">Measure devices before printing their trays.</p>
          </>}
        </section>}
      </aside>
      <SidebarRail open={sidebarOpen} sidebar="rack-sidebar" onOpen={() => setSidebarOpen(true)} />
    </div>
  </form>;
}
