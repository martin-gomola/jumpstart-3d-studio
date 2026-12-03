import { useRef, useState } from "react";
import { CABLE, DEVICES, DEVICE_IDS, FAN, MICROLAB, SHELL, SHELLS, STARTER_TRAY, shellFootprint, assemblyFiles, bevelledPlan, columnPlan, planRack, rackAssemblyPlan, shellPanels, shellPlan, trayFacePanels, trayPlan } from "../../shared/minirack.js";
import { toB64 } from "../../../src/meshimport.js";
import { numberValid } from "./field-text.js";
import { savedPrintArea } from "../../shared/print-area.js";
import { Labelled, NumberField, PreviewProgress, SidebarToggle, usePreviewView } from "./controls.jsx";

const PARTS_URL = "microlab/";
const COUNT_IDS = DEVICE_IDS;
// Catalog groups, in the order the devices are listed.
const GROUPS = [...new Set(COUNT_IDS.map(id => DEVICES[id].group))];
const supplyLabel = id => DEVICES[id].supply ? `${DEVICES[id].supply} W supply` : DEVICES[id].external === "mains" ? "own mains lead" : DEVICES[id].external === "dc" ? "own DC brick" : "5 V rail";
const summary = id => `${DEVICES[id].size.join(" × ")} mm · ${DEVICES[id].units}U · ${supplyLabel(id)}`;
const CLEARANCE = { min: 0, max: 3, step: 0.1 };
const DEFAULT_COUNTS = { rpi4b: 4, flexMini: 1, lrs75: 1 };
const DRAG_TYPE = "text/plain";

// Front view of one device, to scale against the 172 mm clear opening and its own slot height,
// so the palette shows the real proportions instead of a name in a list.
function DeviceShape({ id }) {
  const [w, , h] = DEVICES[id].size, slot = DEVICES[id].units * MICROLAB.unit;
  return <svg className="rack-card-shape" viewBox={`0 0 ${MICROLAB.opening} ${slot}`} style={{ height: `${DEVICES[id].units * 26}px` }} aria-hidden="true">
    <rect x="0" y="0" width={MICROLAB.opening} height={slot} className="rack-card-slot" />
    <rect x={(MICROLAB.opening - w) / 2} y={slot - h} width={w} height={h} rx="2" className="rack-card-body" />
  </svg>;
}

const assets = new Map();
// Bundled parts never change within a build, so each is fetched and hashed once.
function partAsset(file) {
  if (!assets.has(file)) assets.set(file, (async () => {
    const response = await fetch(PARTS_URL + file);
    if (!response.ok) throw new Error(`${file} is missing from this build. Run npm run build.`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const assetId = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), value => value.toString(16).padStart(2, "0")).join("");
    return { assetId, name: file, format: "step", sizeBytes: bytes.byteLength, base64: toB64(bytes) };
  })().catch(error => { assets.delete(file); throw error; }));
  return assets.get(file);
}

function Elevation({ plan, fan, onRemove }) {
  const u = 32, width = 170, top = 14, height = plan.height * u;
  return <svg className="rack-elevation" viewBox={`0 0 ${width + 20} ${height + top * 2 + 6}`} role="group"
    aria-label={`Front view: ${plan.used}U used of ${plan.height}U`}>
    <rect x="10" y="2" width={width} height={top - 4} rx="2" className="rack-cap" />
    <text x={10 + width / 2} y={top - 4.5} className="rack-label" textAnchor="middle">{fan ? "120 mm fan top" : "Slotted top"}</text>
    {Array.from({ length: plan.height * 2 }, (_, i) => <line key={i} x1="10" x2={10 + width} y1={top + i * u / 2} y2={top + i * u / 2} className="rack-grid" />)}
    {plan.levels.map((level, i) => {
      const y = top + (plan.height - level.z - level.units) * u;
      return <g key={i} className="rack-level" role="button" tabIndex="0" aria-label={`Remove ${level.label}`}
        onClick={() => onRemove(level.id)} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onRemove(level.id); } }}>
        <title>{`Remove ${level.label}`}</title>
        <rect x="12" y={y + 1} width={width - 4} height={level.units * u - 2} rx="2" className={level.generated ? "rack-tray rack-tray-generated" : "rack-tray"} />
        <text x={10 + width / 2} y={y + level.units * u / 2 + 3} className="rack-label" textAnchor="middle">{level.label}</text>
        <text x={width - 2} y={y + level.units * u / 2 + 4} className="rack-remove" textAnchor="middle">×</text>
      </g>;
    })}
    {plan.used < plan.height && <text x={10 + width / 2} y={top + (plan.height - plan.used) * u / 2 + 4} className="rack-label rack-hint" textAnchor="middle">Drop a device here</text>}
    <rect x="10" y={top + height + 2} width={width} height={top - 4} rx="2" className="rack-cap" />
  </svg>;
}

function TrayPreview({ preview, createPreviewView }) {
  const ref = useRef(null), fallback = usePreviewView(ref, preview.previewId, createPreviewView);
  return <div ref={ref} className="ai-preview-content">{fallback && <p className="ai-template-note">The interactive 3D view is unavailable.</p>}</div>;
}

export function RackWorkspace({ hidden, request, getRevision, createPreviewView }) {
  const [counts, setCounts] = useState(Object.fromEntries(COUNT_IDS.map(id => [id, DEFAULT_COUNTS[id] ?? 0])));
  const [dropping, setDropping] = useState(false);
  const [fan, setFan] = useState(true);
  const [columns, setColumns] = useState("auto");
  const [shell, setShell] = useState("classic");
  const [cables, setCables] = useState(1);
  const [clearance, setClearance] = useState("0.6");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState({ text: "", error: false });
  // Read fresh each render: Printer & settings writes it to the same storage key.
  const plan = planRack({ counts, fan, columns, shell, cables, printArea: savedPrintArea(globalThis.localStorage) });
  const clearanceValid = numberValid(clearance, CLEARANCE);
  const error = plan.errors[0] || "";

  const change = fn => { fn(); setPreview(null); setStatus({ text: "", error: false }); };
  // The stack orders itself, so a drop anywhere in the rack adds one device.
  const add = id => change(() => setCounts(old => old[id] >= DEVICES[id].limit ? old : { ...old, [id]: old[id] + 1 }));
  const remove = id => change(() => setCounts(old => ({ ...old, [id]: Math.max(0, old[id] - 1) })));
  const drop = event => {
    const id = event.dataTransfer.getData(DRAG_TYPE);
    setDropping(false);
    if (!DEVICES[id]) return;
    event.preventDefault();
    add(id);
  };
  async function previewTray(id) {
    if (busy || !clearanceValid) return;
    setBusy(true); setPreview(null); setStatus({ text: "", error: false });
    try {
      const files = [STARTER_TRAY.file, ...trayFacePanels(id).map(panel => `${panel.file}.step`)];
      const importAssets = await Promise.all(files.map(partAsset));
      const ids = Object.fromEntries(files.map((file, i) => [file, importAssets[i].assetId]));
      const result = await request("preview_model", { plan: trayPlan(id, ids, Number(clearance)), expectedRevision: getRevision(), includeImage: false, importAssets });
      if (!result.valid) throw new Error(result.errors.map(entry => entry.error).join(". "));
      const inspection = await request("inspect_geometry", { previewId: result.previewId, bodyId: result.bodies[0].id, mesh: true });
      if (!inspection.meshValidation?.valid || inspection.meshValidation.disconnectedComponents !== 1) throw new Error("The tray did not form one valid connected part.");
      setPreview({ id, previewId: result.previewId });
      setStatus({ text: "Tray preview ready. The document is unchanged.", error: false });
    } catch (failure) { setStatus({ text: failure.message, error: true }); }
    finally { setBusy(false); }
  }
  async function previewShell(run) {
    if (busy) return;
    setBusy(true); setPreview(null); setStatus({ text: "", error: false });
    try {
      const files = [...new Set(shellPanels(run).map(panel => `${panel.file}.step`))], importAssets = await Promise.all(files.map(partAsset));
      const ids = Object.fromEntries(files.map((file, i) => [file, importAssets[i].assetId]));
      const result = await request("preview_model", { plan: shellPlan(run, ids), expectedRevision: getRevision(), includeImage: false, importAssets });
      if (!result.valid) throw new Error(result.errors.map(entry => entry.error).join(". "));
      const inspection = await request("inspect_geometry", { previewId: result.previewId, bodyId: result.bodies[0].id, mesh: true });
      if (!inspection.meshValidation?.valid || inspection.meshValidation.disconnectedComponents !== 1) throw new Error("The shell did not fuse into one connected part.");
      setPreview({ id: run.id, previewId: result.previewId, name: run.name });
      setStatus({ text: `${run.name}: one piece. The document is unchanged.`, error: false });
    } catch (failure) { setStatus({ text: failure.message, error: true }); }
    finally { setBusy(false); }
  }
  async function previewCorner(part) {
    if (busy) return;
    setBusy(true); setPreview(null); setStatus({ text: "", error: false });
    try {
      const file = `${part.file}.step`, importAsset = await partAsset(file), ids = { [file]: importAsset.assetId };
      const result = await request("preview_model", { plan: part.column ? columnPlan(file, ids) : bevelledPlan(part.file, ids, { accent: part.accent }), expectedRevision: getRevision(), includeImage: false, importAssets: [importAsset] });
      if (!result.valid) throw new Error(result.errors.map(entry => entry.error).join(". "));
      const inspection = await request("inspect_geometry", { previewId: result.previewId, bodyId: result.bodies[0].id, mesh: true });
      if (!inspection.meshValidation?.valid || inspection.meshValidation.disconnectedComponents !== 1) throw new Error(`${part.name} did not come out as one connected part.`);
      setPreview({ id: part.id, previewId: result.previewId, name: part.name });
      setStatus({ text: `${part.name}: one piece, print ${part.qty}. The document is unchanged.`, error: false });
    } catch (failure) { setStatus({ text: failure.message, error: true }); }
    finally { setBusy(false); }
  }
  async function previewRack() {
    if (busy || error || !clearanceValid) return;
    setBusy(true); setPreview(null); setStatus({ text: "", error: false });
    try {
      const files = assemblyFiles(plan), importAssets = await Promise.all(files.map(partAsset));
      const ids = Object.fromEntries(files.map((file, i) => [file, importAssets[i].assetId]));
      const result = await request("preview_model", { plan: rackAssemblyPlan(plan, ids, Number(clearance)), expectedRevision: getRevision(), includeImage: false, importAssets });
      if (!result.valid) throw new Error(result.errors.map(entry => entry.error).join(". "));
      setPreview({ id: "rack", previewId: result.previewId });
      setStatus({ text: `Rack preview: ${result.bodies.length} parts. The document is unchanged.`, error: false });
    } catch (failure) { setStatus({ text: failure.message, error: true }); }
    finally { setBusy(false); }
  }
  async function addTray() {
    if (busy || !preview) return;
    setBusy(true);
    try {
      await request("apply_model", { previewId: preview.previewId });
      setPreview(null);
      setStatus({ text: preview.id === "rack" ? "Rack added as separate bodies. Undo removes it." : `${preview.name ?? `${DEVICES[preview.id].name} tray`} added. Undo removes it; export it as STL or 3MF to print.`, error: false });
    } catch (failure) { setPreview(null); setStatus({ text: failure.message, error: true }); }
    finally { setBusy(false); }
  }

  const power = plan.power;
  return <form className="ai-template-form rack-workspace gridfinity-workbench single-stage-workbench" hidden={hidden} aria-label="Mini rack" noValidate onSubmit={event => event.preventDefault()}>
    <div className="bin-toolbar">
      <p className="ai-template-note">Microlab 2 · {MICROLAB.footprint} × {MICROLAB.footprint} mm footprint · {MICROLAB.opening} mm clear opening</p>
      <div className="bin-toolbar-end">
        <div className="bin-view-switch" role="group" aria-label="Rack view">
          <button type="button" className="ai-with-pictogram" aria-pressed={String(!preview)} disabled={busy} onClick={() => change(() => {})}><Labelled icon="grid">Plan</Labelled></button>
          <button type="button" className="ai-with-pictogram" aria-pressed={String(preview?.id === "rack")} disabled={busy || !!error || !clearanceValid} onClick={previewRack}><Labelled icon="box">3D rack</Labelled></button>
        </div>
        {preview && <button type="button" className="ai-template-primary ai-with-pictogram" disabled={busy} onClick={addTray}><Labelled icon="add">{preview.id === "rack" ? "Add rack to document" : preview.name ? "Add shell to document" : "Add tray to document"}</Labelled></button>}
        <SidebarToggle open={sidebarOpen} controls="rack-sidebar" onToggle={() => setSidebarOpen(open => !open)} />
      </div>
    </div>
    <div className="drawer-work-area" data-sidebar-open={String(sidebarOpen)}>
      <div className="bin-stage drawer-stage" role="region" aria-label="Rack preview" data-dropping={String(dropping)}
        onDragOver={event => { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; setDropping(true); }}
        onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) setDropping(false); }}
        onDrop={drop}>
        {busy && !preview && <PreviewProgress />}
        {/* The elevation stays up even when the stack is too tall: clicking a shelf is the way back. */}
        {preview ? <TrayPreview key={preview.previewId} preview={preview} createPreviewView={createPreviewView} />
          : <Elevation plan={plan} fan={fan} onRemove={remove} />}
      </div>
      <aside id="rack-sidebar" className="drawer-sidebar" aria-label="Rack settings">
        <div className="drawer-readout">
          <p id="rack-status" className="ai-template-message" role="status" data-error={error || status.error ? "true" : undefined}>{error || status.text}</p>
          {!error && <dl className="printer-readout">
            <div><dt>Stack</dt><dd>{plan.used}U of {plan.height}U</dd></div>
            <div><dt>5 V load (busy / worst)</dt><dd>{power.peak.toFixed(0)} / {power.max.toFixed(0)} W</dd></div>
            {power.supply ? <div><dt>Supply</dt><dd>{power.supply} W</dd></div> : null}
            {power.external.max ? <div><dt>Self-powered (busy / worst)</dt><dd>{power.external.peak.toFixed(0)} / {power.external.max.toFixed(0)} W</dd></div> : null}
            {power.outlets ? <div><dt>Outlets needed</dt><dd>{power.outlets}</dd></div> : null}
          </dl>}
        </div>
        <div className="drawer-options">
          <section className="drawer-section" aria-label="Devices">
            <div className="drawer-section-header"><h3 className="ai-with-pictogram"><Labelled icon="box">Devices</Labelled></h3></div>
            <p className="ai-template-note">Drag a device into the rack, or click it. Click a shelf to take one out. The stack orders itself, heaviest at the bottom.</p>
            {GROUPS.map(group => <div key={group} className="rack-device-group">
              <p className="rack-group-label">{group}</p>
              <div className="rack-palette">
                {COUNT_IDS.filter(id => DEVICES[id].group === group).map(id => {
                  const full = counts[id] >= DEVICES[id].limit;
                  return <button key={id} type="button" className="rack-card" draggable={!busy && !full} disabled={busy || full}
                    aria-describedby={`rack-spec-${id}`} onClick={() => add(id)}
                    onDragStart={event => { event.dataTransfer.setData(DRAG_TYPE, id); event.dataTransfer.effectAllowed = "copy"; }}
                    onDragEnd={() => setDropping(false)}>
                    <DeviceShape id={id} />
                    <span className="rack-card-name">{DEVICES[id].name}</span>
                    <span id={`rack-spec-${id}`} className="ai-template-note">{full ? `${summary(id)} · max ${DEVICES[id].limit}` : summary(id)}</span>
                    {counts[id] > 0 && <span className="rack-card-count" aria-label={`${counts[id]} in the rack`}>{counts[id]}</span>}
                  </button>;
                })}
              </div>
            </div>)}
            <label className="ai-template-field"><input type="checkbox" checked={fan} disabled={busy} onChange={event => change(() => setFan(event.target.checked))} />{FAN.name}</label>
            <p className="ai-template-note">A 140 mm fan has no stock Microlab mount; the top fan panel takes 120 mm.</p>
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
            <p className="ai-template-note">A stock panel with {CABLE.width} mm hex notches cut through its top edge, so a moulded plug passes and the panel above closes them. Screwed down like every other panel, behind the supply.</p>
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
                <small>{value === "classic" ? "stacked, screwed" : "side walls in one piece"}</small>
              </button>)}
            </div>
            <p className="ai-template-note">Only the front stays stock panels: trays open to it, so it gets re-cut whenever you add or move a device. Nothing mounts to the other three walls, so they go one piece, and the back keeps just the passthrough panel under the supply.</p>
            <p className="ai-template-note">A side shell prints flat, skin side down, so the bed face is the one you see. It needs {SHELL.width} × {shellFootprint({ units: plan.height }).toFixed(0)} mm of bed for these {plan.height}U columns, checked against Printer &amp; settings.</p>
          </section>
          {!error && plan.warnings.length > 0 && <section className="drawer-section" aria-label="Power and wiring">
            <div className="drawer-section-header"><h3 className="ai-with-pictogram"><Labelled icon="plug">Power &amp; wiring</Labelled></h3></div>
            <ul className="rack-list">{plan.warnings.map(text => <li key={text}>{text}</li>)}</ul>
            <ul className="rack-list">{COUNT_IDS.filter(id => counts[id] > 0).map(id => <li key={id}><strong>{DEVICES[id].name}:</strong> {DEVICES[id].power}</li>)}
              {fan && <li><strong>Fan:</strong> {FAN.power}</li>}</ul>
          </section>}
          {!error && (plan.corners.length > 0 || plan.trays.length > 0 || plan.shells.length > 0) && <section className="drawer-section" aria-label="Generated parts">
            <div className="drawer-section-header"><h3 className="ai-with-pictogram"><Labelled icon="sketch">Generated parts</Labelled></h3></div>
            <p className="ai-template-note">No stock Microlab tray exists for these. Each is the 1U starter tray with device stops; measure your unit first.</p>
            <NumberField id="rack-clearance" label="Fit clearance per side (mm)" text={clearance} limits={CLEARANCE} describedBy="rack-status" disabled={busy}
              invalid={!clearanceValid || undefined} onText={text => change(() => setClearance(text))} />
            {plan.trays.map(tray => <button key={tray.id} type="button" className="ai-with-pictogram" aria-pressed={String(preview?.id === tray.id)} disabled={busy || !clearanceValid}
              onClick={() => previewTray(tray.id)}><Labelled icon="box">{`Preview ${tray.name}${tray.qty > 1 ? ` (print ${tray.qty})` : ""}`}</Labelled></button>)}
            {plan.shells.map(run => <button key={run.id} type="button" className="ai-with-pictogram" aria-pressed={String(preview?.id === run.id)} disabled={busy}
              onClick={() => previewShell(run)}><Labelled icon="box">{`Preview ${run.name}`}</Labelled></button>)}
            {plan.corners.map(part => <button key={part.id} type="button" className="ai-with-pictogram" aria-pressed={String(preview?.id === part.id)} disabled={busy}
              onClick={() => previewCorner(part)}><Labelled icon="box">{`Preview ${part.name} (print ${part.qty})`}</Labelled></button>)}
          </section>}
          {!error && <section className="drawer-section" aria-label="Parts to print">
            <div className="drawer-section-header"><h3 className="ai-with-pictogram"><Labelled icon="printsim">Parts to print</Labelled></h3></div>
            <ul className="rack-list">
              {plan.parts.map(part => <li key={part.file}>{part.qty} × <a href={PARTS_URL + part.file} download>{part.file.replace(/\.step$/, "")}</a></li>)}
              {plan.corners.map(part => <li key={part.id}>{part.qty} × {part.name} (generated)</li>)}
              {plan.trays.map(tray => <li key={tray.id}>{tray.qty} × {tray.name} (generated)</li>)}
              {plan.shells.map(run => <li key={run.id}>1 × {run.name} (generated)</li>)}
              {plan.passthrough && <li>1 × {plan.passthrough.name} (generated)</li>}
            </ul>
            <ul className="rack-list">{plan.hardware.map(entry => <li key={entry.item}>{entry.qty} × {entry.item}</li>)}</ul>
            <p className="ai-template-note">Parts: Microlab 2 by Can Berk Durmus, MIT License. Feet are untested by the author.</p>
          </section>}
        </div>
      </aside>
    </div>
  </form>;
}
