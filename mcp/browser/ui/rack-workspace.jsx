import { useRef, useState } from "react";
import { DEVICES, FAN, MICROLAB, STARTER_TRAY, assemblyFiles, planRack, rackAssemblyPlan, trayPlan } from "../../shared/minirack.js";
import { toB64 } from "../../../src/meshimport.js";
import { numberValid } from "./field-text.js";
import { Labelled, NumberField, PreviewProgress, SidebarToggle, usePreviewView } from "./controls.jsx";

const PARTS_URL = "microlab/";
const COUNT_IDS = ["rpi4b", "flexMini", "lrs75"];
const CLEARANCE = { min: 0, max: 3, step: 0.1 };
const limits = id => ({ min: 0, max: DEVICES[id].limit, step: 1 });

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

function Elevation({ plan, fan }) {
  const u = 32, width = 170, top = 14, height = plan.height * u;
  return <svg className="rack-elevation" viewBox={`0 0 ${width + 20} ${height + top * 2 + 6}`} role="img"
    aria-label={`Front view: ${plan.used}U used of ${plan.height}U`}>
    <rect x="10" y="2" width={width} height={top - 4} rx="2" className="rack-cap" />
    <text x={10 + width / 2} y={top - 4.5} className="rack-label" textAnchor="middle">{fan ? "120 mm fan top" : "Slotted top"}</text>
    {Array.from({ length: plan.height * 2 }, (_, i) => <line key={i} x1="10" x2={10 + width} y1={top + i * u / 2} y2={top + i * u / 2} className="rack-grid" />)}
    {plan.levels.map((level, i) => {
      const y = top + (plan.height - level.z - level.units) * u;
      return <g key={i}>
        <rect x="12" y={y + 1} width={width - 4} height={level.units * u - 2} rx="2" className={level.generated ? "rack-tray rack-tray-generated" : "rack-tray"} />
        <text x={10 + width / 2} y={y + level.units * u / 2 + 3} className="rack-label" textAnchor="middle">{level.label}</text>
      </g>;
    })}
    <rect x="10" y={top + height + 2} width={width} height={top - 4} rx="2" className="rack-cap" />
  </svg>;
}

function TrayPreview({ preview, createPreviewView }) {
  const ref = useRef(null), fallback = usePreviewView(ref, preview.previewId, createPreviewView);
  return <div ref={ref} className="ai-preview-content">{fallback && <p className="ai-template-note">The interactive 3D view is unavailable.</p>}</div>;
}

export function RackWorkspace({ hidden, request, getRevision, createPreviewView }) {
  const [counts, setCounts] = useState({ rpi4b: "4", flexMini: "1", lrs75: "1" });
  const [fan, setFan] = useState(true);
  const [columns, setColumns] = useState("auto");
  const [clearance, setClearance] = useState("0.6");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState({ text: "", error: false });
  const valid = COUNT_IDS.every(id => numberValid(counts[id], limits(id)));
  const plan = planRack({ counts: Object.fromEntries(COUNT_IDS.map(id => [id, Number(counts[id])])), fan, columns });
  const clearanceValid = numberValid(clearance, CLEARANCE);
  const error = !valid ? "Enter whole device counts within the limits." : plan.errors[0] || "";

  const change = fn => { fn(); setPreview(null); setStatus({ text: "", error: false }); };
  async function previewTray(id) {
    if (busy || !clearanceValid) return;
    setBusy(true); setPreview(null); setStatus({ text: "", error: false });
    try {
      const asset = await partAsset(STARTER_TRAY.file);
      const result = await request("preview_model", { plan: trayPlan(id, asset.assetId, Number(clearance)), expectedRevision: getRevision(), includeImage: false, importAssets: [asset] });
      if (!result.valid) throw new Error(result.errors.map(entry => entry.error).join(". "));
      const inspection = await request("inspect_geometry", { previewId: result.previewId, bodyId: result.bodies[0].id, mesh: true });
      if (!inspection.meshValidation?.valid || inspection.meshValidation.disconnectedComponents !== 1) throw new Error("The tray did not form one valid connected part.");
      setPreview({ id, previewId: result.previewId });
      setStatus({ text: "Tray preview ready. The document is unchanged.", error: false });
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
      setStatus({ text: preview.id === "rack" ? "Rack added as separate bodies. Undo removes it." : `${DEVICES[preview.id].name} tray added. Undo removes it; export it as STL or 3MF to print.`, error: false });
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
        {preview && <button type="button" className="ai-template-primary ai-with-pictogram" disabled={busy} onClick={addTray}><Labelled icon="add">{preview.id === "rack" ? "Add rack to document" : "Add tray to document"}</Labelled></button>}
        <SidebarToggle open={sidebarOpen} controls="rack-sidebar" onToggle={() => setSidebarOpen(open => !open)} />
      </div>
    </div>
    <div className="drawer-work-area" data-sidebar-open={String(sidebarOpen)}>
      <div className="bin-stage drawer-stage" role="region" aria-label="Rack preview">
        {busy && !preview && <PreviewProgress />}
        {preview ? <TrayPreview key={preview.previewId} preview={preview} createPreviewView={createPreviewView} />
          : !error && <Elevation plan={plan} fan={fan} />}
      </div>
      <aside id="rack-sidebar" className="drawer-sidebar" aria-label="Rack settings">
        <div className="drawer-readout">
          <p id="rack-status" className="ai-template-message" role="status" data-error={error || status.error ? "true" : undefined}>{error || status.text}</p>
          {!error && <dl className="printer-readout">
            <div><dt>Stack</dt><dd>{plan.used}U of {plan.height}U</dd></div>
            <div><dt>5 V load (busy / worst)</dt><dd>{power.peak.toFixed(0)} / {power.max.toFixed(0)} W</dd></div>
            {power.supply ? <div><dt>Supply</dt><dd>{power.supply} W</dd></div> : null}
          </dl>}
        </div>
        <div className="drawer-options">
          <section className="drawer-section" aria-label="Devices">
            <div className="drawer-section-header"><h3 className="ai-with-pictogram"><Labelled icon="box">Devices</Labelled></h3></div>
            {COUNT_IDS.map(id => <NumberField key={id} id={`rack-count-${id}`} label={DEVICES[id].name} text={counts[id]} limits={limits(id)} describedBy="rack-status"
              disabled={busy} invalid={!numberValid(counts[id], limits(id)) || undefined} onText={text => change(() => setCounts(old => ({ ...old, [id]: text })))} />)}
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
          {!error && plan.warnings.length > 0 && <section className="drawer-section" aria-label="Power and wiring">
            <div className="drawer-section-header"><h3 className="ai-with-pictogram"><Labelled icon="plug">Power &amp; wiring</Labelled></h3></div>
            <ul className="rack-list">{plan.warnings.map(text => <li key={text}>{text}</li>)}</ul>
            <ul className="rack-list">{COUNT_IDS.filter(id => Number(counts[id]) > 0).map(id => <li key={id}><strong>{DEVICES[id].name}:</strong> {DEVICES[id].power}</li>)}
              {fan && <li><strong>Fan:</strong> {FAN.power}</li>}</ul>
          </section>}
          {!error && plan.trays.length > 0 && <section className="drawer-section" aria-label="Generated trays">
            <div className="drawer-section-header"><h3 className="ai-with-pictogram"><Labelled icon="sketch">Generated trays</Labelled></h3></div>
            <p className="ai-template-note">No stock Microlab tray exists for these. Each is the 1U starter tray with device stops; measure your unit first.</p>
            <NumberField id="rack-clearance" label="Fit clearance per side (mm)" text={clearance} limits={CLEARANCE} describedBy="rack-status" disabled={busy}
              invalid={!clearanceValid || undefined} onText={text => change(() => setClearance(text))} />
            {plan.trays.map(tray => <button key={tray.id} type="button" className="ai-with-pictogram" aria-pressed={String(preview?.id === tray.id)} disabled={busy || !clearanceValid}
              onClick={() => previewTray(tray.id)}><Labelled icon="box">{`Preview ${tray.name}${tray.qty > 1 ? ` (print ${tray.qty})` : ""}`}</Labelled></button>)}
          </section>}
          {!error && <section className="drawer-section" aria-label="Parts to print">
            <div className="drawer-section-header"><h3 className="ai-with-pictogram"><Labelled icon="printsim">Parts to print</Labelled></h3></div>
            <ul className="rack-list">
              {plan.parts.map(part => <li key={part.file}>{part.qty} × <a href={PARTS_URL + part.file} download>{part.file.replace(/\.step$/, "")}</a></li>)}
              {plan.trays.map(tray => <li key={tray.id}>{tray.qty} × {tray.name} (generated)</li>)}
            </ul>
            <ul className="rack-list">{plan.hardware.map(entry => <li key={entry.item}>{entry.qty} × {entry.item}</li>)}</ul>
            <p className="ai-template-note">Parts: Microlab 2 by Can Berk Durmus, MIT License. Feet are untested by the author.</p>
          </section>}
        </div>
      </aside>
    </div>
  </form>;
}
