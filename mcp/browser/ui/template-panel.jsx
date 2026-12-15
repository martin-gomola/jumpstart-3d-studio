import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { GRIDFINITY_LIMITS } from "../../shared/gridfinity-limits.js";
import { PRINT_AREA_PRESETS, normalizePrintArea, baseplateTileLimits } from "../../shared/print-area.js";
import { createDrawerPlanner } from "./drawer-planner.js";
import { numberValid } from "./field-text.js";
import { useInvalidMarks } from "./part-form.jsx";
import { DrawerPlanner } from "./drawer-panel.jsx";
import { BinWorkspace } from "./bin-workspace.jsx";
import { RackWorkspace } from "./rack-workspace.jsx";
import { ComponentsWorkspace } from "./components-workspace.jsx";
import { Labelled, NumberField, DimensionGuide, SidebarToggle, revealInvalid } from "./controls.jsx";
import { iconLabel } from "./pictograms.js";
import { initAiConnectionTools } from "./ai-connection-tools.jsx";

const MODES = [["drawer", "Drawer layout", "grid"], ["bin", "Standalone bin", "box"], ["rack", "Mini rack", "group"], ["components", "Components", "pipe"], ["settings", "Printer & settings", "gear"]];
const HEADINGS = Object.fromEntries(MODES.map(([key, title]) => [key, title]));
const PRINTER_FIELDS = [["width", "Print width (mm)", 1, 2000], ["depth", "Print depth (mm)", 1, 2000], ["height", "Print height (mm)", 1, 2000], ["edgeMargin", "Reserve per bed edge (mm)", 0, 20]];
const BIN_LIMITS = { columns: { min: 1, max: GRIDFINITY_LIMITS.columns, step: 1 }, rows: { min: 1, max: GRIDFINITY_LIMITS.rows, step: 1 } };

export function initTemplatePanel({ request, subscribe, createPreviewView, getDocument, getRevision, removeBodies, openSectionNotes }) {
  const root = document.getElementById("ai-templates-panel");
  const tabs = [...document.querySelectorAll('.ai-workspace-tabs [role="tab"]')];
  if (!root || !tabs.length) return;
  initAiConnectionTools();
  for (const [id, name] of [["ai-templates-tab", "add"], ["ai-connection-tab", "plug"]]) iconLabel(document.getElementById(id), name);
  iconLabel(document.getElementById("ai-setup-close"), "arrowLeft");
  // Commit each planner change before returning, so chained clicks see current controls.
  const drawer = createDrawerPlanner({ request, notify: flushSync });
  const view = { choose: null, activate: null };
  subscribe(kind => { if (!["preview", "version"].includes(kind)) drawer.deactivate(); });
  flushSync(() => createRoot(root).render(<Workspace root={root} drawer={drawer} createPreviewView={createPreviewView} view={view} openSectionNotes={openSectionNotes}
    binServices={{ request, subscribe, getDocument, getRevision, createPreviewView, removeBodies }} />));

  function select(tab, resetScroll = false) {
    const panel = document.getElementById("ai-setup-panel");
    panel.dataset.activeTab = tab.id === "ai-templates-tab" ? "templates" : "connection";
    if (panel.dataset.activeTab === "connection") panel.dispatchEvent(new Event("makercontextchange"));
    for (const entry of tabs) {
      const active = entry === tab; entry.setAttribute("aria-selected", String(active)); entry.tabIndex = active ? 0 : -1;
      const panel = document.getElementById(entry.getAttribute("aria-controls"));
      panel.hidden = !active;
      if (active && resetScroll) panel.scrollTop = 0;
    }
  }
  async function activate(tab, resetScroll = false) {
    select(tab, resetScroll);
    view.activate?.(tab.id === "ai-templates-tab" && !document.getElementById("ai-setup-panel").hidden);
    if (tab.id === "ai-templates-tab") {
      try { await drawer.refreshDocument(await request("get_document", {})); }
      catch (error) { drawer.announce(error.message, true); }
    }
  }
  tabs.forEach((tab, index) => {
    tab.onclick = () => { void activate(tab, true); };
    tab.onkeydown = event => {
      const offset = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      const target = event.key === "Home" ? tabs[0] : event.key === "End" ? tabs.at(-1) : offset ? tabs[(index + offset + tabs.length) % tabs.length] : null;
      if (target) { event.preventDefault(); target.focus(); void activate(target, true); }
    };
  });
  document.getElementById("ai-setup-panel").addEventListener("workspaceopen", () => {
    const selected = tabs.find(tab => tab.getAttribute("aria-selected") === "true");
    if (selected) void activate(selected);
  });
  document.getElementById("ai-setup-panel").addEventListener("workspaceclose", () => view.activate?.(false));
  return {
    show(mode) {
      select(document.getElementById("ai-templates-tab"), true);
      if (!document.getElementById("ai-setup-panel").hidden) view.activate?.(true);
      view.choose?.(mode);
    },
  };
}

function Workspace({ root, drawer, createPreviewView, view, binServices, openSectionNotes }) {
  const [mode, setMode] = useState("drawer");
  const [active, setActive] = useState(false);
  const [workflowsOpen, setWorkflowsOpen] = useState(false);
  const drawerBusy = useSyncExternalStore(drawer.subscribe, () => drawer.getState().busy);
  const references = useSyncExternalStore(drawer.subscribe, () => drawer.getState().references);
  const documentId = useSyncExternalStore(drawer.subscribe, () => drawer.getState().documentId);
  useEffect(() => { root.setAttribute("aria-busy", String(drawerBusy)); }, [drawerBusy]);
  const title = HEADINGS[mode];
  const choose = next => {
    if (next === mode) return;
    if (mode === "rack") root.closest("#ai-setup-panel").dispatchEvent(new Event("makercontextchange"));
    flushSync(() => setMode(next));
    root.scrollTop = 0;
  };
  useEffect(() => { view.choose = choose; view.activate = setActive; });
  return <section className="ai-generator" aria-label="Maker templates" data-workflows-open={workflowsOpen} data-mode={mode}>
    <aside className="maker-workflow-sidebar" aria-label="Create navigation">
      <button type="button" className="maker-workflow-toggle ai-with-pictogram"
        aria-label={workflowsOpen ? "Collapse workflows" : "Expand workflows"}
        aria-expanded={workflowsOpen} aria-controls="maker-workflows"
        title={workflowsOpen ? "Collapse workflows" : "Expand workflows"} onClick={() => setWorkflowsOpen(open => !open)}>
        <Labelled icon="panelRight"><span className="maker-workflow-label">Workflows</span></Labelled>
      </button>
      <div id="maker-workflows" className="maker-workflow-list" role="group" aria-label="Maker workflow">
        {MODES.map(([key, text, icon]) => <button key={key} type="button" className="ai-with-pictogram"
          aria-label={text} title={workflowsOpen ? undefined : text} aria-pressed={mode === key} data-workspace-view={key}
          disabled={drawerBusy} onClick={() => {
            choose(key);
            if (window.matchMedia("(max-width: 640px)").matches) setWorkflowsOpen(false);
          }}>
          <Labelled icon={icon}><span className="maker-workflow-label">{text}</span></Labelled>
        </button>)}
      </div>
    </aside>
    <div className="maker-workflow-content">
      <h3 id="ai-gridfinity-title" className="ai-workflow-heading">{title}</h3>
      <DrawerPlanner planner={drawer} hidden={mode !== "drawer"} createPreviewView={createPreviewView} references={references} />
      <BinWorkspace active={active && mode === "bin"} hidden={mode !== "bin"} printArea={drawer.getPrintArea()} {...binServices} />
      <RackWorkspace hidden={mode !== "rack"} {...binServices} openSectionNotes={openSectionNotes} />
      <ComponentsWorkspace active={active && mode === "components"} hidden={mode !== "components"} printArea={drawer.getPrintArea()} {...binServices} />
      <PrinterSettings key={documentId} drawer={drawer} hidden={mode !== "settings"} />
    </div>
  </section>;
}

const printerTexts = area => Object.fromEntries(PRINTER_FIELDS.map(([key]) => [key, String(area[key])]));

function PrinterSettings({ drawer, hidden }) {
  const [limits, setLimits] = useState(() => { const saved = drawer.getBinLimits(); return { columns: String(saved.columns), rows: String(saved.rows) }; });
  const [enabled, setEnabled] = useState(() => !!drawer.getPrintArea());
  const [printer, setPrinter] = useState(() => printerTexts(drawer.getPrintArea() || PRINT_AREA_PRESETS[0]));
  const [status, setStatus] = useState({ text: "", error: false });
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const marks = useInvalidMarks(), formRef = useRef(null);
  const sameSize = preset => ["width", "depth", "height"].every(key => Number(printer[key]) === preset[key]);
  const readPrinterArea = () => {
    if (!enabled) return false;
    const preset = PRINT_AREA_PRESETS.find(sameSize);
    return normalizePrintArea({ ...Object.fromEntries(PRINTER_FIELDS.map(([key]) => [key, Number(printer[key])])), ...(preset ? { name: preset.name } : {}) });
  };
  let area = false, tile, areaError = "";
  try {
    area = readPrinterArea();
    if (area && PRINTER_FIELDS.some(([key]) => printer[key].trim() === "")) {
      area = false;
      throw new Error("Enter all four print area values.");
    }
    tile = baseplateTileLimits(area);
  } catch (error) { areaError = error.message; }
  const limitsValid = numberValid(limits.columns, BIN_LIMITS.columns) && numberValid(limits.rows, BIN_LIMITS.rows);
  const submit = event => {
    event.preventDefault();
    if (!formRef.current.checkValidity()) flushSync(() => setSidebarOpen(true));
    if (!revealInvalid(formRef.current, marks.mark)) return;
    try { setStatus({ text: drawer.setBinLimits({ columns: Number(limits.columns), rows: Number(limits.rows) }, readPrinterArea()), error: false }); }
    catch (error) { setStatus({ text: error.message, error: true }); }
  };
  const input = (id, label, text, fieldLimits, onText, disabled = false) => <NumberField key={id} id={id} label={label} text={text} limits={fieldLimits} describedBy="printer-settings-status"
    disabled={disabled} invalid={marks.has(id)} onText={next => { onText(next); setStatus({ text: "", error: false }); }}
    onEdit={next => marks.edit(id, numberValid(next, fieldLimits))} />;
  const size = (...values) => `${values.map(value => Number(value.toFixed(1))).join(" × ")} mm`;
  return <form ref={formRef} className="ai-template-form printer-settings gridfinity-workbench single-stage-workbench" noValidate hidden={hidden} aria-label="Gridfinity settings" onSubmit={submit}>
    <div className="drawer-work-area" data-sidebar-open={String(sidebarOpen)}>
      <section className="bin-stage printer-stage" aria-label="Print area preview">
        {area && <DimensionGuide title="Print area" kind="printer" {...area} />}
        {!enabled && <p className="printer-empty-note">Turn on Use printer area or pick a nozzle preset, then Save settings. Studio then checks that each part fits the bed and sizes baseplate tiles to it.</p>}
        <dl className="printer-readout">
          <div><dt>Usable area</dt><dd>{area ? size(area.width - 2 * area.edgeMargin, area.depth - 2 * area.edgeMargin, area.height) : enabled ? "Unavailable" : "Printer area off"}</dd></div>
          <div><dt>Baseplate tile</dt><dd>{tile ? `${tile.columns} × ${tile.rows} cells` : "Unavailable"}</dd></div>
          <div><dt>Max. bin footprint</dt><dd>{limitsValid ? size(Number(limits.columns) * 42 - 0.5, Number(limits.rows) * 42 - 0.5) : "Invalid limit"}</dd></div>
        </dl>
      </section>
      <div id="printer-settings-sidebar" className="drawer-sidebar printer-sidebar">
        <fieldset>
        <legend className="ai-with-pictogram"><Labelled icon="printer3d">Print area</Labelled></legend>
        <label className="ai-template-field" htmlFor="ai-print-area-enabled">
          <input id="ai-print-area-enabled" type="checkbox" checked={enabled} onChange={event => { setEnabled(event.target.checked); setStatus({ text: "", error: false }); }} />
          <span>Use printer area</span>
        </label>
        <div className="ai-template-shapes" role="group" aria-label="Nozzle printing area presets">
          {PRINT_AREA_PRESETS.map(preset => <button key={preset.name} type="button" aria-pressed={String(enabled && sameSize(preset) && Number(printer.edgeMargin) === preset.edgeMargin)}
            onClick={() => { setEnabled(true); setPrinter(printerTexts(preset)); setStatus({ text: "", error: false }); }}>{preset.name}</button>)}
        </div>
        <div className="ai-template-fields">
          {PRINTER_FIELDS.map(([key, label, min, max]) => input(`ai-template-print-${key}`, label, printer[key], { min, max, step: 0.1 },
            text => setPrinter(current => ({ ...current, [key]: text })), !enabled))}
        </div>
        </fieldset>
        <fieldset>
          <legend className="ai-with-pictogram"><Labelled icon="box">Bin size limits</Labelled></legend>
          <div className="ai-template-fields">
            {input("ai-template-max-bin-width", "Max. width (cells)", limits.columns, BIN_LIMITS.columns, text => setLimits(current => ({ ...current, columns: text })))}
            {input("ai-template-max-bin-depth", "Max. depth (cells)", limits.rows, BIN_LIMITS.rows, text => setLimits(current => ({ ...current, rows: text })))}
          </div>
        </fieldset>
      </div>
    </div>
    <div className="bin-toolbar printer-toolbar">
      <p id="printer-settings-status" className="ai-template-message" role="status" data-error={status.error || areaError ? "true" : undefined}>{areaError || status.text}</p>
      <div className="bin-toolbar-end">
        <button type="submit" className="ai-template-primary ai-with-pictogram"><Labelled icon="finish">Save settings</Labelled></button>
        <SidebarToggle open={sidebarOpen} controls="printer-settings-sidebar" onToggle={() => setSidebarOpen(open => !open)} />
      </div>
    </div>
  </form>;
}
