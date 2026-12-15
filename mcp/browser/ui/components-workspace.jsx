import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { FAN_ADAPTER_PRESETS, HOSE_DIAMETER, planFanAdapter } from "../../shared/fan-adapter.js";
import { defaultVentilationValues, planVentilationComponent, VENTILATION_COMPONENTS } from "../../shared/ventilation-components.js";
import { checkPrintFit } from "../../shared/print-area.js";
import { numberValid } from "./field-text.js";
import { Labelled, LivePreview, NumberField, PreviewProgress, SidebarRail, SidebarToggle } from "./controls.jsx";

const FAN = { id: "fan-adapter", name: "Fan adapter", fields: [] };
const COMPONENTS = [FAN, ...VENTILATION_COMPONENTS];
const defaults = component => component.id === FAN.id ? { size: 120, hose: "100" } : defaultVentilationValues(component.id);

export function ComponentsWorkspace({ active, hidden, printArea, request, subscribe, getDocument, getRevision, createPreviewView }) {
  const [selected, setSelected] = useState(FAN.id), [query, setQuery] = useState(""), [chooserOpen, setChooserOpen] = useState(false);
  const currentDef = COMPONENTS.find(component => component.id === selected) || FAN;
  const [values, setValues] = useState(() => defaults(FAN));
  const document = useSyncExternalStore(subscribe, getDocument);
  const [view, setView] = useState("dimensions"), [result, setResult] = useState(null);
  const [applying, setApplying] = useState(false), [notice, setNotice] = useState(null), [retry, setRetry] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const lock = useRef(false), camera = useRef({});
  const adapter = selected === FAN.id && numberValid(values.hose, HOSE_DIAMETER)
    ? planFanAdapter(values.size, Number(values.hose)) : null;
  const partState = useMemo(() => {
    if (selected === FAN.id) return {};
    try { return { part: planVentilationComponent(selected, Object.fromEntries(Object.entries(values).map(([key, value]) => [key, Number(value)]))) }; }
    catch (error) { return { error: error.message }; }
  }, [selected, values]);
  const part = partState.part;
  const plan = adapter?.plan || part?.plan;
  const key = `${selected}:${JSON.stringify(values)}`;
  const current = result?.key === key && result.document === document && result.retry === retry ? result : null;
  const building = active && !!plan && !current && !applying;
  let fitError = "";
  if (current?.dimensions) try {
    checkPrintFit(printArea, ...current.dimensions, currentDef.name);
  } catch (error) { fitError = error.message.replace("Gridfinity Settings", "Printer & settings"); }

  useEffect(() => {
    if (!building) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (getDocument() !== document) return;
      const context = { key, document, retry };
      try {
        const preview = await request("preview_model", { plan, expectedRevision: getRevision(), includeImage: false });
        if (cancelled) return;
        if (!preview.valid) throw new Error(preview.errors.map(entry => entry.error).join(". "));
        if (preview.bodies.length !== 1) throw new Error("The component must form one part.");
        const inspection = await request("inspect_geometry", { previewId: preview.previewId, bodyId: preview.bodies[0].id, mesh: true });
        if (!inspection.meshValidation?.valid || inspection.meshValidation.disconnectedComponents !== 1) throw new Error("The component must form one connected solid.");
        if (!cancelled) setResult({ ...context, preview, dimensions: inspection.meshValidation.bounds.dimensions });
      } catch (error) { if (!cancelled) setResult({ ...context, error: error.message }); }
    }, 200);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [building, key, plan, document, retry, request, getDocument, getRevision]);

  function choose(component) {
    if (component.id === selected) { setChooserOpen(false); return; }
    setSelected(component.id); setValues(defaults(component)); setResult(null); setNotice(null); setChooserOpen(false);
    setQuery("");
  }
  function update(name, value) { setValues(current => ({ ...current, [name]: value })); setNotice(null); }
  async function add() {
    if (!active || !current?.preview || fitError || lock.current || document !== getDocument()) return;
    lock.current = true; setApplying(true); setNotice(null);
    try {
      await request("apply_model", { previewId: current.preview.previewId });
      // A fresh preview builds for the next copy; the notice stays until an input changes or Add runs again.
      setNotice({ document: getDocument(), key }); setResult(null);
    } catch (error) { setResult({ ...current, preview: null, error: error.message }); }
    finally { lock.current = false; setApplying(false); }
  }

  const filtered = COMPONENTS.filter(component => component.name.toLowerCase().includes(query.trim().toLowerCase()));
  const error = !plan ? partState.error || "Choose a supported fan size and enter a hose diameter from 25 to 160 mm." : current?.error || fitError;
  const added = notice?.document === document && notice.key === key;
  const status = applying ? "Adding component…" : error || (added ? "Component added. Undo removes it." : building ? "Checking CAD geometry…" : "");
  const sizeText = current?.dimensions?.map(value => `${Number(value.toFixed(1))} mm`).join(" × ")
    || (!plan ? "Enter valid dimensions" : current?.error ? "Size unavailable" : "Calculating overall size…");
  // The fan adapter has no field list; its readout shows the two choices it is built from.
  const readout = selected === FAN.id ? [["Square fan size", `${values.size} mm`], ["Hose inside diameter", `${values.hose} mm`]]
    : currentDef.fields.map(field => [field.label, `${values[field.id]} ${field.unit}`]);
  // One status at a time: in the sidebar, or on the stage while the sidebar is hidden.
  const feedback = place => <div className={`${place} bin-feedback`}>
    <p id="component-status" className="ai-template-message" role="status" data-error={error ? "true" : undefined}>{status}</p>
    {current?.error && <button type="button" onClick={() => setRetry(value => value + 1)}>Retry preview</button>}
  </div>;

  return <section className="ai-template-form components-workspace gridfinity-workbench single-stage-workbench" hidden={hidden} aria-label="Components">
    <div className="bin-toolbar">
      <div className="bin-view-switch" role="group" aria-label="Component preview view">
        <button type="button" aria-pressed={view === "dimensions"} onClick={() => setView("dimensions")}>Dimensions</button>
        <button type="button" aria-pressed={view === "3d"} onClick={() => setView("3d")}>3D</button>
      </div>
      <div className="bin-toolbar-end">
        <button type="button" className="ai-template-primary ai-with-pictogram" onClick={add} disabled={!current?.preview || !!fitError || applying}><Labelled icon="add">Add component to document</Labelled></button>
        <SidebarToggle open={sidebarOpen} controls="components-settings-sidebar" onToggle={() => setSidebarOpen(open => !open)} />
      </div>
    </div>
    <div className="drawer-work-area" data-sidebar-open={String(sidebarOpen)}>
      <div className="bin-stage drawer-stage" role="region" aria-label="Component preview">
        {view === "dimensions" && <div className="component-dimensions">
          <h4>{currentDef.name}</h4>
          <p>Overall size</p><strong>{sizeText}</strong>
          <dl>{readout.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        </div>}
        {view === "3d" && <div className="bin-model">
          {building && <PreviewProgress />}
          {active && current?.preview && <LivePreview preview={current.preview} camera={camera.current} createPreviewView={createPreviewView} />}
        </div>}
        {!sidebarOpen && feedback("components-collapsed-feedback")}
      </div>
      <aside id="components-settings-sidebar" className="drawer-sidebar" aria-label="Component settings">
        {sidebarOpen && feedback("drawer-readout")}
        <div className="drawer-section component-picker" aria-label="Choose component">
          <div className="component-picker-heading"><h4>Component</h4><button type="button" onClick={() => setChooserOpen(open => !open)} aria-expanded={chooserOpen}>{chooserOpen ? "Hide list" : "Change"}</button></div>
          <p className="component-selected">{currentDef.name}</p>
          {chooserOpen && <>
            <label className="ai-template-field" htmlFor="component-search"><span>Search ventilation parts</span><input id="component-search" type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
            <p className="component-family-label">Ventilation</p>
            <div id="component-options" className="component-options" role="group" aria-label="Ventilation parts">
              {filtered.map(component => <button key={component.id} type="button" aria-pressed={selected === component.id} onClick={() => choose(component)}>{component.name}</button>)}
              {!filtered.length && <p>No matching components.</p>}
            </div>
          </>}
        </div>
        <div className="drawer-section" aria-label="Parameters">
          <h4>Parameters</h4>
          {selected === FAN.id ? <>
            <div id="component-fan-size">Square fan size</div>
            <div className="ai-template-shapes" role="group" aria-labelledby="component-fan-size">
              {FAN_ADAPTER_PRESETS.map(fan => <button key={fan.size} type="button" aria-pressed={values.size === fan.size} disabled={applying} onClick={() => update("size", fan.size)}>{fan.size} mm</button>)}
            </div>
            <NumberField id="component-fan-hose" label="Hose inside diameter (mm)" text={values.hose} limits={HOSE_DIAMETER}
              describedBy="component-status" invalid={!numberValid(values.hose, HOSE_DIAMETER)} onText={value => update("hose", value)} disabled={applying} />
          </> : currentDef.fields.map(field => <NumberField key={field.id} id={`component-${currentDef.id}-${field.id}`} label={`${field.label} (${field.unit})`}
            text={values[field.id]} limits={field} describedBy="component-status" invalid={!numberValid(values[field.id], field)}
            onText={value => update(field.id, value)} disabled={applying} />)}
          {currentDef.printNote && <p className="ai-template-note">{currentDef.printNote}</p>}
        </div>
      </aside>
      <SidebarRail open={sidebarOpen} sidebar="components-settings-sidebar" onOpen={() => setSidebarOpen(true)} />
    </div>
  </section>;
}
