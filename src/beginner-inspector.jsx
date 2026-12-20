import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import * as THREE from "three";
import { store, findBody } from "./store.js";
import { transformBodies, setBodyProps } from "./ops.js";
import { fmt, PALETTE, parseLength } from "./util.js";
import { getUnit, parseLen, showLen } from "./units.js";
import { ICON } from "./icons.js";
import { FONT_GROUPS, FONT_NAMES } from "./fonts.js";
import { LIB, textureThumb } from "./texture.js";
import { FACEPAT } from "./facepat.js";
import { snap } from "./rotationui.js";
import { estimatePrint, meshArea, MATERIALS } from "./print-estimate.js";
import { printPoses } from "./print-pose.js";

const AXES = ["X", "Y", "Z"];

export function mountBeginnerInspector(host, app, actions) {
  const root = createRoot(host);
  let lastKey = "";
  return function render(force) {
    const selected = app.selected();
    host.hidden = app.mode !== "beginner" || !selected.length;
    if (host.hidden) {
      if (lastKey) root.render(null);
      lastKey = "";
      return;
    }
    const key = JSON.stringify(selected.map(body => [
      body.id, body.node, body.hole, body.color, body.name, body.m, body.locked, body.textures,
      app.scene.views.get(body.id)?.key, !!app.scene.views.get(body.id)?.data,
    ]));
    if (key === lastKey && !force) return;
    lastKey = key;
    root.render(<Inspector key={JSON.stringify([store.doc.id, app.sel])} app={app} actions={actions} selected={selected} />);
  };
}

function Glyph({ name }) {
  return <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICON[name] }} />;
}

function DraftText({ id, label, value, onCommit }) {
  const [draft, setDraft] = useState(null);
  return <input className="num insp-text" id={id} aria-label={label} value={draft ?? value}
    onChange={event => setDraft(event.target.value)}
    onBlur={event => {
      const next = event.target.value;
      setDraft(null);
      if (next !== value && next.trim()) onCommit(next);
    }}
    onKeyDown={event => { event.stopPropagation(); if (event.key === "Enter") event.currentTarget.blur(); }} />;
}

function Numeric({ id, value, length = false, min = -Infinity, step = 1, onCommit, sliderValue }) {
  const [draft, setDraft] = useState(null);
  const [invalid, setInvalid] = useState(false);
  const cancelBlur = useRef(false);
  const show = next => length ? showLen(next, 3) : fmt(next, 3);
  const parse = length ? parseLen : parseLength;
  const typed = draft ?? show(sliderValue ?? value);
  function commit(next) {
    const valid = Number.isFinite(next) && next >= min;
    setInvalid(!valid);
    if (!valid) return;
    setDraft(null);
    if (Math.abs(next - value) > 1e-12) onCommit(next);
  }
  return <input id={id} className={invalid ? "num bad" : "num"} value={typed} spellCheck={false} autoComplete="off"
    inputMode={min >= 0 ? "decimal" : undefined} aria-invalid={invalid || undefined}
    onChange={event => setDraft(event.target.value)} onFocus={event => event.target.select()}
    onBlur={event => {
      if (!cancelBlur.current && draft !== null) commit(parse(event.target.value));
      cancelBlur.current = false;
    }}
    onKeyDown={event => {
      event.stopPropagation();
      const field = event.currentTarget;
      if (event.key === "Enter") {
        if (draft !== null) commit(parse(field.value));
        field.select();
      } else if (event.key === "Escape") {
        cancelBlur.current = true;
        setDraft(null);
        setInvalid(false);
        field.blur();
      } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        event.preventDefault();
        const current = parse(field.value);
        const amount = length && getUnit() === "in" ? 25.4 / (step >= 1 ? 16 : 64) : step;
        const direction = event.key === "ArrowUp" ? 1 : -1;
        const multiplier = event.shiftKey ? 10 : event.altKey ? 0.1 : 1;
        commit(parse(show(Math.max(min, (Number.isFinite(current) ? current : value) + amount * direction * multiplier))));
      }
    }} />;
}

function Disclosure({ label, count, children }) {
  return <details className="insp-section">
    <summary>{label}{count > 0 && <span className="insp-count">{count}</span>}</summary>
    <div className="insp-section-content">{children}</div>
  </details>;
}

function Inspector({ app, actions, selected }) {
  const one = selected.length === 1 ? selected[0] : null;
  const allHole = selected.every(body => body.hole);
  const allLocked = selected.every(body => body.locked);
  const mods = one?.node.mods || [];
  const textures = one?.textures || [];
  const shapeFeatures = mods.filter(mod => ["facepat", "shell", "fillet", "chamfer"].includes(mod.t));
  const otherFeatures = mods.filter(mod => mod.t !== "scale").length - shapeFeatures.length;
  const plainPrim = one?.node.t === "prim" && !mods.some(mod => mod.t === "scale");
  const box = one && !allLocked ? app.scene.bodyTightBox(one.id) : null;
  return <>
    <header>
      {one
        ? <DraftText id="insp-name" label="Shape name" value={one.name} onCommit={name => setBodyProps([one.id], { name: name.trim() }, "Rename")} />
        : <h4>{selected.length} shapes</h4>}
      <button type="button" className="xbtn" aria-label="Deselect" title="Deselect" onClick={() => app.select([])}><Glyph name="close" /></button>
    </header>
    <div className="body">
      {selected.some(body => body.locked) && <div className="lockbar">
        <Glyph name="lock" />
        <span>{one ? "Locked: it can't be moved, resized or deleted." : "Some of these shapes are locked."}</span>
        <button type="button" className="btn" id="insp-unlock" onClick={() => {
          setBodyProps(selected.filter(body => body.locked).map(body => body.id), { locked: false }, "Unlock");
          app.toast("Unlocked");
        }}>Unlock</button>
      </div>}
      {!allLocked && <>
        <div className="solidhole" role="group" aria-label="Shape type">
          <button type="button" aria-pressed={selected.every(body => !body.hole)} onClick={() => actions.setHole(false)}>
            <span className="chip" style={{ background: (selected.find(body => !body.hole) || selected[0]).color }} />Solid
          </button>
          <button type="button" aria-pressed={allHole} onClick={() => actions.setHole(true)}><span className="chip hole" />Hole</button>
        </div>
        {one && <SizeControls app={app} body={one} plainPrim={plainPrim} actions={actions} />}
        {box && <TransformControls app={app} body={one} box={box} actions={actions} />}
        {one?.node.t === "group" && <button type="button" className="btn" onClick={actions.ungroup}>Ungroup</button>}
        {!one && <button type="button" className="btn primary" onClick={actions.group}>Group {selected.length} shapes</button>}
        {plainPrim && <ShapeOptions app={app} body={one} updatePrim={actions.updatePrim} />}
        {!allHole && <Disclosure label="Appearance" count={textures.length}>
          <div className="colors" role="group" aria-label="Color">
            {PALETTE.map(color => <button type="button" key={color} style={{ background: color }} aria-label={"Color " + color}
              aria-pressed={selected.every(body => body.color === color)}
              onClick={() => setBodyProps(app.sel, { color, hole: false }, "Color")} />)}
          </div>
          {one && <TextureControls app={app} body={one} textures={textures} />}
        </Disclosure>}
        {!allHole && <Disclosure label="Print estimate"><PrintEstimate app={app} selected={selected} /></Disclosure>}
        {one && !one.hole && <Disclosure label="Print pose"><PrintPose app={app} body={one} /></Disclosure>}
        {one && !one.hole && <Disclosure label="Shape tools" count={shapeFeatures.length}>
          <div className="insp-actions" role="group" aria-label="Shape tools">
            <button type="button" className="btn" id="insp-fillet" onClick={() => app.advanced.fillet()}>Round edges</button>
            <button type="button" className="btn" id="insp-shell" onClick={() => app.advanced.shell({ type: "hollow" })}>Hollow shape</button>
          </div>
          <button type="button" className="btn" id="insp-facepat" onClick={() => app.advanced.facePattern()}>Add face pattern</button>
          {shapeFeatures.map(mod => <FeatureRow key={mod.id} app={app} body={one} mod={mod} />)}
        </Disclosure>}
        {otherFeatures > 0 && <button type="button" className="btn insp-timeline" onClick={() => app.switchMode("advanced")}>
          View {otherFeatures} {otherFeatures === 1 ? "feature" : "features"} in Advanced
        </button>}
      </>}
    </div>
  </>;
}

// Read-only: ranks the poses on demand, because ranking a large mesh is slow.
function PrintPose({ app, body }) {
  const [state, setState] = useState(null);
  const view = app.scene.views.get(body.id);
  const fresh = state && state.data === view?.data;
  const rank = () => {
    try {
      const mesh = { vertices: view.data.vertices, triangles: view.data.triangles, matrix: Array.from(view.group.matrix.elements) };
      setState({ data: view.data, ...printPoses(mesh) });
    } catch (error) { setState({ data: view?.data, error: error.message }); }
  };
  return <section className="insp-fields">
    {!fresh && <button type="button" className="btn" id="insp-pose-rank" disabled={!view?.data?.triangles?.length} onClick={rank}>Find the face to print on</button>}
    {fresh && state.error && <p className="hint" role="alert">{state.error}</p>}
    {fresh && state.poses && <>
      <ol className="insp-poses" id="insp-pose-list">
        {state.poses.map(pose => <li key={pose.rank} aria-current={pose.current ? "true" : undefined}>
          <span className="pose-face">{pose.rank}. {pose.face} on bed{pose.current && " (as placed)"}</span>
          <span className="pose-metrics">overhang {fmt(pose.overhangArea, 0)}{"\u00a0"}mm² · contact {fmt(pose.bedContactArea, 0)}{"\u00a0"}mm² · {fmt(pose.height, 1)}{"\u00a0"}mm tall</span>
        </li>)}
      </ol>
      <p className="hint">{state.note}</p>
    </>}
  </section>;
}

const ESTIMATE_KEY = "jumpstart.printEstimate";

function PrintEstimate({ app, selected }) {
  const [opts, setOpts] = useState(() => {
    try { return { material: "PLA", infill: 0.15, flow: 10, ...JSON.parse(localStorage.getItem(ESTIMATE_KEY)) }; }
    catch { return { material: "PLA", infill: 0.15, flow: 10 }; }
  });
  const set = patch => {
    const next = { ...opts, ...patch };
    setOpts(next);
    try { localStorage.setItem(ESTIMATE_KEY, JSON.stringify(next)); } catch {}
  };
  const solids = selected.filter(body => !body.hole);
  const parts = solids.map(body => app.scene.views.get(body.id)?.data).filter(data => data?.volume != null)
    .map(data => ({ volume: data.volume, area: meshArea(data.vertices, data.triangles) }));
  const e = estimatePrint(parts, opts);
  const minutes = Math.round(e.seconds / 60);
  return <section className="insp-fields">
    <div className="row3">
      <label>Material<select id="insp-est-material" value={opts.material} onChange={event => set({ material: event.target.value })}>
        {Object.keys(MATERIALS).map(name => <option key={name}>{name}</option>)}
      </select></label>
      <label>Infill %<Numeric id="insp-est-infill" value={opts.infill * 100} min={0} step={5} onCommit={next => set({ infill: Math.min(next, 100) / 100 })} /></label>
      <label title="Average printer throughput in mm³/s, travel included. Match it to one sliced plate.">Flow<Numeric id="insp-est-flow" value={opts.flow} min={0.5} step={1} onCommit={next => set({ flow: next })} /></label>
    </div>
    <p className="hint" id="insp-est-result">
      {parts.length < solids.length && <>Measuring {solids.length - parts.length} of {solids.length} shapes…<br /></>}
      <strong>{fmt(e.grams, 0)} g</strong> · {fmt(e.meters, 1)} m filament · about {minutes >= 60 && `${Math.floor(minutes / 60)} h `}{minutes % 60} min
    </p>
    <p className="hint">Rough guess from volume, ±25 %. Supports, brim and color changes are not included.</p>
  </section>;
}

function SizeControls({ app, body, plainPrim, actions }) {
  const data = app.scene.views.get(body.id)?.data;
  const bb = data?.kbbox || data?.bbox;
  if (!plainPrim && !bb) return null;
  const p = body.node.p;
  const dims = plainPrim && body.node.kind === "text"
    ? [["Letter size", "size"], ["Height", "h"]]
    : plainPrim && body.node.kind === "torus" ? [["Diameter", "w"]] : [["Width", "w"], ["Depth", "d"], ["Height", "h"]];
  return <section className="insp-fields">
    <h5>Size</h5>
    {plainPrim && body.node.kind === "text" && <DraftText id="insp-text" label="Text" value={p.text || ""}
      onCommit={text => actions.updatePrim(body.id, { text }, "Edit text")} />}
    <div className="row3">
      {dims.map(([label, key], index) => {
        const size = plainPrim ? p[key] : bb.max[index] - bb.min[index];
        return <label key={key}>{label}<Numeric length value={plainPrim ? size : +size.toFixed(3)} id={plainPrim ? "insp-" + key : "insp-s" + index}
          min={key === "size" ? 0.5 : plainPrim && body.node.kind === "text" ? 0.1 : 0.01}
          step={plainPrim && body.node.kind !== "text" ? Math.max(app.gridStep(), 0.1) : 1}
          onCommit={next => {
            if (plainPrim) actions.updatePrim(body.id, { [key]: next }, "Resize");
            else actions.scaleBody(body.id, AXES.map((_, axis) => axis === index ? next / (size || 1) : 1), bb);
          }} /></label>;
      })}
    </div>
  </section>;
}

function TransformControls({ app, body, box, actions }) {
  const center = box.getCenter(new THREE.Vector3());
  const position = [center.x, center.y, box.min.z];
  const [free, setFree] = useState(snap.free);
  return <>
    <section className="insp-fields">
      <h5>Position</h5>
      <div className="row3">{AXES.map((axis, index) => <label key={axis}>{axis === "Z" ? "Z (bottom)" : axis}
        <Numeric length value={position[index]} id={"insp-pos" + index} step={Math.max(app.gridStep(), 0.1)}
          onCommit={next => {
            const delta = [0, 0, 0];
            delta[index] = next - position[index];
            transformBodies([body.id], new THREE.Matrix4().makeTranslation(...delta), "Move");
          }} />
      </label>)}</div>
    </section>
    <section className="insp-fields">
      <h5>Rotate 90°</h5>
      <div className="seg rot-btn" role="group" aria-label="Rotate 90 degrees">
        {AXES.map(axis => <button type="button" key={axis} aria-label={`Rotate 90 degrees around ${axis}`}
          onClick={() => actions.rotate90(body.id, axis.toLowerCase())}>{axis}</button>)}
      </div>
    </section>
    <Disclosure label="Rotation options">
      <section className="insp-fields">
        <h5>Turn by (°)</h5>
        <div className="row3">{AXES.map((axis, index) => <label key={axis}>{axis}
          <Numeric value={0} id={"insp-turn" + index} step={15} onCommit={next => actions.turnBy(body.id, axis.toLowerCase(), next)} />
        </label>)}</div>
      </section>
      <div className="seg rot-btn" role="group" aria-label="Rotation arc snapping">
        <button type="button" id="rot-snap" aria-pressed={!free} onClick={() => { snap.free = false; setFree(false); }}>Snap 15°</button>
        <button type="button" id="rot-free" aria-pressed={free} onClick={() => { snap.free = true; setFree(true); }}>Free</button>
      </div>
    </Disclosure>
  </>;
}

function ShapeOptions({ app, body, updatePrim }) {
  const { kind, p } = body.node;
  const radius = +(Math.min(p.w, p.d, p.h) / 2 * 0.96).toFixed(2);
  const sliders = {
    box: [["Radius", "r", 0, radius, 0.1], ["Bevel", "c", 0, radius, 0.1]],
    cone: [["Top", "top", 0, p.w, 0.5, p.w]],
    pyramid: [["Sides", "sides", 3, 12, 1]], prism: [["Sides", "sides", 3, 24, 1]],
    tube: [["Wall", "wall", 0.2, +(Math.min(p.w, p.d) / 2 - 0.1).toFixed(2), 0.1]],
    torus: [["Tube", "tube", 0.5, +(p.w / 2 - 0.1).toFixed(2), 0.1]],
    star: [["Points", "points", 3, 16, 1], ["Inner %", "inner", 15, 90, 1, 100]],
    spring: [["Turns", "turns", 1, 30, 0.5], ["Wire", "wire", 0.4, +(Math.min(p.w, p.d) / 4).toFixed(2), 0.1]],
    text: [["Curve °", "curve", -340, 340, 5]],
  };
  const fields = ["wedge", "cylinder", "prism"].includes(kind)
    ? [...sliders.box, ...(sliders[kind] || [])] : sliders[kind];
  if (!fields) return null;
  return <Disclosure label={kind === "text" ? "Text options" : "Shape options"}>
    {kind === "text" && <FontOptions font={p.font || "sans"} onCommit={font => updatePrim(body.id, { font }, "Font")} />}
    {fields.map(([label, key, min, max, step, scale = 1]) => <ShapeSlider key={key} id={"insp-" + key}
      label={label} value={(p[key] ?? 0) * scale} min={min} max={max} step={step}
      onCommit={next => updatePrim(body.id, { [key]: next / scale }, label)} />)}
    {kind === "text" && <button type="button" className="btn primary" id="insp-wrap"
      title="Click a face of another shape to wrap the letters around it"
      onClick={() => app.advanced.emboss({ str: p.text || "TEXT", font: p.font || "sans", size: p.size || 10,
        depth: Math.max(0.4, Math.min(p.h || 1, 2)), mode: "emboss", removeId: body.id })}>Wrap onto a shape…</button>}
  </Disclosure>;
}

function ShapeSlider({ id, label, value, min, max, step, onCommit }) {
  const [draft, setDraft] = useState(null);
  const commit = () => {
    if (draft !== null && draft !== value) onCommit(draft);
    setDraft(null);
  };
  return <div className="row">
    <label htmlFor={id}>{label}</label>
    <div className="slider">
      <input type="range" id={id + "-r"} aria-label={label + " slider"} min={min} max={max} step={step} value={draft ?? value}
        onChange={event => setDraft(event.target.valueAsNumber)} onPointerUp={commit} onKeyUp={commit}
        onBlur={commit} onPointerCancel={() => setDraft(null)} />
      <Numeric id={id} value={value} sliderValue={draft} step={step} onCommit={onCommit} />
    </div>
  </div>;
}

function FontOptions({ font, onCommit }) {
  return <Disclosure label={"Font: " + (FONT_NAMES[font] || font)}>
    <div id="insp-font" className="insp-fonts" role="group" aria-label="Font">
      {FONT_GROUPS.map(([group, fonts]) => <section className="insp-fields" key={group}>
        <h5>{group}</h5>
        {fonts.map(key => <label key={key}><input type="radio" name="insp-font" checked={key === font}
          onChange={() => onCommit(key)} /> {FONT_NAMES[key] || key}</label>)}
      </section>)}
    </div>
  </Disclosure>;
}

function EditRow({ label, thumb, onEdit, onRemove }) {
  return <div className="texrow">
    {thumb && <img src={thumb} alt="" width="24" height="24" />}
    <span title={label}>{label}</span>
    <button type="button" className="btn" aria-label={"Edit " + label} onClick={onEdit}>Edit</button>
    <button type="button" className="xbtn" aria-label={"Remove " + label} onClick={onRemove}><Glyph name="close" /></button>
  </div>;
}

function TextureControls({ app, body, textures }) {
  return <>
    {textures.map(texture => {
      const name = LIB.find(item => item.key === texture.tex)?.name || texture.tex;
      const faces = texture.faces === "all" ? "whole shape" : texture.faces.length + (texture.faces.length === 1 ? " face" : " faces");
      return <EditRow key={texture.id} label={name + " · " + faces} thumb={textureThumb(texture.tex, 48)}
        onEdit={() => app.advanced.texture({ body: body.id, tex: texture.id })}
        onRemove={() => store.update(doc => {
          const current = findBody(doc, body.id);
          current.textures = (current.textures || []).filter(item => item.id !== texture.id);
        }, "Remove texture")} />;
    })}
    <button type="button" className="btn" id="insp-texture" onClick={() => app.advanced.texture()}>
      {textures.length ? "Add another texture" : "Add texture…"}
    </button>
  </>;
}

function FeatureRow({ app, body, mod }) {
  const pattern = mod.t === "facepat";
  const sets = mod.sets?.length ? mod.sets : [{ edges: mod.edges || [], r: mod.t === "fillet" ? mod.r : mod.d }];
  const edges = sets.reduce((count, set) => count + (set.edges || []).length, 0);
  const faces = mod.faces?.length || 0;
  const label = pattern ? `${FACEPAT[mod.kind]?.name || "Pattern"} · ${mod.mode === "cut" ? "cut in" : "raised"} ${mod.depth} mm`
    : mod.t === "shell" ? (faces ? `Shell · ${mod.th} mm wall, ${faces} ${faces === 1 ? "opening" : "openings"}` : `Hollow · ${mod.th} mm wall`)
    : `${mod.t === "fillet" ? "Fillet" : "Chamfer"} · ${sets[0].r} mm, ${edges} ${edges === 1 ? "edge" : "edges"}`;
  return <EditRow label={label}
    onEdit={() => pattern ? app.advanced.facePattern({ body: body.id, mod: mod.id }) : app.advanced.editFeature(body.id, mod.id)}
    onRemove={() => store.update(doc => {
      const current = findBody(doc, body.id);
      current.node.mods = (current.node.mods || []).filter(item => item.id !== mod.id);
    }, "Remove " + (pattern ? "pattern" : mod.t))} />;
}
