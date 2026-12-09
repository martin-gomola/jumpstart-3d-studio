import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { FAN_ADAPTER_PRESETS, HOSE_DIAMETER, planFanAdapter } from "../../shared/fan-adapter.js";
import { checkPrintFit } from "../../shared/print-area.js";
import { Labelled, LivePreview, NumberField, PreviewProgress } from "./controls.jsx";
import { numberValid } from "./field-text.js";

function Dimensions({ adapter }) {
  const { size, pitch, points, holeRadius, outside, inside, inlet, spigot, height, flange, bedChamfer, footprint } = adapter;
  const scale = 136 / Math.max(footprint, height);
  const half = size * scale / 2, hole = pitch * scale / 2;
  const text = value => Number(value.toFixed(1));
  const section = sign => [[size / 2 - bedChamfer, 0], [size / 2, bedChamfer], [size / 2, flange], ...outside, ...inside.slice().reverse()]
    .map(([r, z]) => `${sign * r * scale},${-z * scale}`).join(" ");
  const sectionY = (176 + height * scale) / 2;
  return <div className="fan-adapter-drawings">
    <svg viewBox="0 0 220 204" role="img" aria-label={`Fan side: ${size} by ${size} mm, ${pitch} mm mounting pitch, four ${2 * holeRadius} mm holes`}>
      <g transform="translate(110 86)">
        <rect className="ai-guide-face" x={-half} y={-half} width={2 * half} height={2 * half} />
        <circle className="ai-guide-opening" r={inlet * scale} />
        {points.map(([x, y]) => <circle key={`${x}/${y}`} className="ai-guide-opening" cx={x * scale} cy={y * scale} r={holeRadius * scale} />)}
        <path className="ai-guide-grid" fill="none" d={`M${-hole} ${hole + 5}V${half + 10}H${hole}V${hole + 5}`} />
        <text y={half + 24}>{pitch} mm pitch</text>
      </g>
      <text x="110" y="194">Fan side · {size} × {size} mm</text>
    </svg>
    <svg viewBox="0 0 220 204" role="img" aria-label={`Side section: spigot outside diameter ${text(spigot * 2)} mm, total height ${height} mm`}>
      <g transform={`translate(99 ${sectionY})`}>
        {[-1, 1].map(sign => <polygon key={sign} className="ai-guide-face" points={section(sign)} />)}
        <path className="ai-guide-grid" fill="none" d={`M${-spigot * scale} ${-height * scale - 2}v-6h${2 * spigot * scale}v6 M${footprint * scale / 2 + 5} ${-height * scale}h6V0h-6`} />
        <text y={-height * scale - 13}>Ø{text(spigot * 2)} mm</text>
        <text x={footprint * scale / 2 + 26} y={-height * scale / 2} transform={`rotate(-90 ${footprint * scale / 2 + 26} ${-height * scale / 2})`}>{height} mm</text>
      </g>
      <text x="110" y="194">Side section · spigot outside diameter</text>
    </svg>
  </div>;
}

export function FanAdapterWorkspace({ active, hidden, printArea, request, subscribe, getDocument, getRevision, createPreviewView }) {
  const document = useSyncExternalStore(subscribe, getDocument);
  const [size, setSize] = useState(120), [hose, setHose] = useState("100");
  const [view, setView] = useState("dimensions"), [result, setResult] = useState(null);
  const [applying, setApplying] = useState(false), [notice, setNotice] = useState(null), [retry, setRetry] = useState(0);
  const lock = useRef(false), camera = useRef({});
  const adapter = useMemo(() => numberValid(hose, HOSE_DIAMETER) ? planFanAdapter(size, Number(hose)) : null, [size, hose]);
  const current = result?.adapter === adapter && result.document === document && result.retry === retry ? result : null;
  const building = active && !!adapter && !current && !applying;
  let fitError = "";
  if (adapter) try { checkPrintFit(printArea, adapter.footprint, adapter.footprint, adapter.height, "Fan adapter"); }
  catch (error) { fitError = error.message.replace("Gridfinity Settings", "Printer & settings"); }

  useEffect(() => {
    if (!building) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (getDocument() !== document) return;
      const context = { adapter, document, retry };
      try {
        const preview = await request("preview_model", { plan: adapter.plan, expectedRevision: getRevision(), includeImage: false });
        if (cancelled) return;
        if (!preview.valid) throw new Error(preview.errors.map(entry => entry.error).join(". "));
        if (preview.bodies.length !== 1) throw new Error("The adapter did not form one part.");
        const inspection = await request("inspect_geometry", { previewId: preview.previewId, bodyId: preview.bodies[0].id, mesh: true });
        if (!inspection.meshValidation?.valid || inspection.meshValidation.disconnectedComponents !== 1) {
          throw new Error("The adapter did not form one connected solid.");
        }
        if (!cancelled) setResult({ ...context, preview });
      } catch (error) { if (!cancelled) setResult({ ...context, error: error.message }); }
    }, 200);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [building, adapter, document, retry, request, getDocument, getRevision]);

  async function add() {
    if (!active || !current?.preview || fitError || lock.current || document !== getDocument()) return;
    lock.current = true;
    setApplying(true);
    try {
      await request("apply_model", { previewId: current.preview.previewId });
      setNotice({ document: getDocument(), adapter });
    } catch (error) {
      setResult({ ...current, preview: null, error: error.message });
    } finally {
      lock.current = false;
      setApplying(false);
    }
  }

  const error = !adapter ? "Enter 25 to 160 mm in 0.1 mm steps." : current?.error || fitError;
  const added = notice?.document === document && notice.adapter === adapter;
  const status = applying ? "Adding adapter…" : error || (added ? "Adapter added. Undo removes it." : building ? "Checking CAD geometry…" : "");
  return <section className="ai-template-form fan-adapter-workspace gridfinity-workbench single-stage-workbench" hidden={hidden} aria-label="Fan adapter">
    <div className="bin-toolbar">
      <div className="bin-view-switch" role="group" aria-label="Adapter preview view">
        <button type="button" aria-pressed={view === "dimensions"} onClick={() => setView("dimensions")}>Dimensions</button>
        <button type="button" aria-pressed={view === "3d"} onClick={() => setView("3d")}>3D</button>
      </div>
      <div className="bin-toolbar-end">
        <button type="button" className="ai-template-primary ai-with-pictogram" onClick={add} disabled={!current?.preview || !!fitError || applying || added}><Labelled icon="add">Add adapter to document</Labelled></button>
      </div>
    </div>
    <div className="drawer-work-area">
      <div className="bin-stage drawer-stage" role="region" aria-label="Adapter preview">
        {view === "dimensions" && adapter && <div className="bin-plan"><Dimensions adapter={adapter} /></div>}
        {view === "3d" && <div className="bin-model">
          {building && <PreviewProgress />}
          {active && current?.preview && <LivePreview preview={current.preview} camera={camera.current} createPreviewView={createPreviewView} />}
        </div>}
      </div>
      <aside className="drawer-sidebar" aria-label="Adapter settings">
        <div className="drawer-section">
          <div id="fan-adapter-size">Square fan size</div>
          <div className="ai-template-shapes" role="group" aria-labelledby="fan-adapter-size">
            {FAN_ADAPTER_PRESETS.map(fan => <button key={fan.size} type="button" aria-pressed={size === fan.size} disabled={applying}
              onClick={() => setSize(fan.size)}>{fan.size} mm</button>)}
          </div>
          <NumberField id="fan-adapter-hose" label="Hose inside diameter (mm)" text={hose} limits={HOSE_DIAMETER}
            describedBy="fan-adapter-hose-note fan-adapter-status" invalid={!adapter} onText={setHose} disabled={applying} />
          <p id="fan-adapter-hose-note" className="ai-template-note">The hose slips over the spigot with 0.4 mm diametral clearance.</p>
        </div>
        <p id="fan-adapter-status" className="ai-template-message" role="status" data-error={error ? "true" : undefined}>{status}</p>
        {current?.error && <button type="button" onClick={() => setRetry(value => value + 1)}>Retry preview</button>}
      </aside>
    </div>
  </section>;
}
