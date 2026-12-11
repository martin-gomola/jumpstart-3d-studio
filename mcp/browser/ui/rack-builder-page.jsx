// The Rack builder at /rack, built to design/minirack-mockup.html: its layout, look and interactions.
// Every number comes from planRack (mcp/shared/minirack.js), the planner the editor and MCP use; the
// drawings come from rack-builder-draw.js, fed by the plan. Nothing here builds CAD: "Open in CAD"
// hands the settings to the editor, which previews and applies them (design/BUILDERS.md).
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { BACK_PORTS, CABLE, FANS, PI_LAYOUTS, RACK_PRESETS, SCREW_FINISH, fanSpec, setPiLayout, DEFAULT_STACK, DEVICES, DEVICE_IDS, IEC, LAN_MAX, MAGNETS, MATERIALS, MICROLAB, MOUNTS, VENT_STYLES, editWall, hardwareRows, partRows, planRack, readRackRecipe, stackAdd, stackDrop, stackMove, stackOpen } from "../../shared/minirack.js";
import { CAP_FILE } from "../../shared/minirack-structure.js";
import { savedPrintArea } from "../../shared/print-area.js";
import { finishHandoff, putHandoff, readHandoff } from "../builder-handoff.js";
import { KIND, NOTE, SHORT, U, pictogram, rackDrawing, shelvesOf, units, ventSwatch } from "./rack-builder-draw.js";

const SAVED = "jumpstart3d.rackBuilder"; // this page's work in progress, so a reload keeps it: one per design
const ORIGIN = "jumpstart3d.rackBuilder.origin"; // per tab: which design and rack this page works for
const draftKey = documentId => documentId ? `${SAVED}:${documentId}` : SAVED;
const NO_ORIGIN = { documentId: null, recipeId: null, base: null, returnTo: "/" };
const fresh = () => readRackRecipe({ stack: DEFAULT_STACK });
function savedSettings(documentId) { try { return readRackRecipe(JSON.parse(localStorage.getItem(draftKey(documentId)))); } catch { return null; } }
const safePath = path => typeof path === "string" && path.startsWith("/") && !path.startsWith("//") ? path : "/";
function savedOrigin() {
  try {
    const o = JSON.parse(sessionStorage.getItem(ORIGIN));
    if (!o || typeof o !== "object") return NO_ORIGIN;
    const text = v => typeof v === "string" && v ? v : null;
    return { documentId: text(o.documentId), recipeId: text(o.recipeId), base: text(o.base), returnTo: safePath(o.returnTo) };
  } catch { return NO_ORIGIN; }
}
const FILAMENTS = { "#1d1d1f": "Black", "#f2f2f2": "White", "#8e959d": "Gray", "#c12e1f": "Red", "#ff6a13": "Orange", "#f4c430": "Yellow", "#2f8f4e": "Green", "#0a5bd8": "Blue" };
const SWATCH = { lrs75: "#2c2c2e", rpi4b: "#2f6f4f", macMiniM4: "#d1d1d6", zboxCI325: "#1c1c1e", flexMini: "#f4f4f6", blank: "#e4e4e9", fan: "#8e8e93" };
// A device row's second line, worded as the mockup words it.
function deviceNote(id) {
  const d = DEVICES[id], use = d.supply ? "5 V, 14 A" : d.external === "mains" ? "mains powered" : d.external === "dc" ? "DC adapter" : `${d.peak} W busy`;
  return [`${units(d.units)}${d.perTray > 1 ? ` for ${d.perTray}` : ""}`, use, d.limit < 8 ? `max ${d.limit}` : ""].filter(Boolean).join(" · ");
}
// The parts list in the mockup's groups, from planRack's parts and hardware.
function partGroups(plan) {
  const structure = part => part.column || part.strip || part.file === CAP_FILE || part.id === "corner-lid" || part.id === "corner-floor" || part.frame;
  const frame = new Set(plan.corners.filter(structure).map(part => part.id));
  const walls = new Set([...plan.shells.map(run => run.id), plan.passthrough?.id, ...plan.corners.filter(part => part.panel || part.grommet).map(part => part.id)]);
  const rows = partRows(plan).map(row => ({ qty: row.qty, name: row.name, note: row.pose || row.detail, id: row.id }));
  return [
    { group: "Frame", rows: rows.filter(row => frame.has(row.id)) },
    { group: "Trays and panels", rows: rows.filter(row => !frame.has(row.id) && !walls.has(row.id)) },
    { group: "Walls", rows: rows.filter(row => walls.has(row.id)) },
    { group: "Hardware", hardware: true, rows: hardwareRows(plan).filter(row => row.buy !== null).map(row => ({ qty: row.buy, name: row.spec ? `${row.name} (${row.spec})` : row.name, note: row.use, id: row.id })) },
  ];
}
const svg16 = d => <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const ICON = { up: "M8 13V3M3.5 7.5 8 3l4.5 4.5", down: "M8 3v10M3.5 8.5 8 13l4.5-4.5", bin: "M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4M6.8 6.5v4.5M9.2 6.5v4.5",
  plus: "M8 3v10M3 8h10", copy: "M5.5 5.5h8v8h-8z M10.5 5.5v-3h-8v8h3", cube: "M8 1.8 13.5 5v6L8 14.2 2.5 11V5z M2.5 5 8 8.2 13.5 5 M8 8.2v6" };
// A round pictogram button; its name is the tooltip and the accessible label.
const Act = ({ label, icon, ...rest }) => <button type="button" className="act" aria-label={label} title={label} {...rest}>{svg16(ICON[icon])}</button>;
const Seg = ({ value, options, onChange, label }) => <div className="seg" style={{ display: "flex" }} role="group" aria-label={label}>
  {options.map(([id, name, off]) => <button key={id} type="button" style={{ flex: 1 }} aria-pressed={String(value === id)} disabled={!!off} title={off} onClick={() => onChange(id)}>{name}</button>)}</div>;

function Builder() {
  // A reload keeps where this tab came from (sessionStorage) and that design's draft (localStorage).
  const [origin, setOrigin] = useState(savedOrigin);
  const [history, setHistory] = useState(() => ({ now: savedSettings(origin.documentId) ?? fresh(), past: [], future: [] }));
  const settings = history.now;
  const [view, setView] = useState({ view: "front", sel: 4, solo: null, show: { left: true, right: true, back: true, lid: true }, rx: -20, ry: 32 });
  const [message, setMessage] = useState("");
  const [open, setOpen] = useState(() => new Set(["Frame"]));
  const [tab, setTab] = useState("build");
  const [dragging, setDragging] = useState(false);
  const [vh, setVh] = useState(() => innerHeight);
  useEffect(() => { const resize = () => setVh(innerHeight); addEventListener("resize", resize); return () => removeEventListener("resize", resize); }, []);
  // After a keyboard move the moved shelf keeps the focus.
  const refocus = useRef(null);
  useEffect(() => { if (refocus.current === null) return; document.querySelector(`.lbl[data-slot="${refocus.current}"]`)?.focus(); refocus.current = null; });
  const ui = patch => setView(old => ({ ...old, ...patch }));
  // Every settings change is one undo step.
  const change = patch => setHistory(old => ({ now: { ...old.now, ...(typeof patch === "function" ? patch(old.now) : patch) }, past: [...old.past.slice(-49), old.now], future: [] }));
  const undo = () => setHistory(old => old.past.length ? { now: old.past.at(-1), past: old.past.slice(0, -1), future: [old.now, ...old.future] } : old);
  const redo = () => setHistory(old => old.future.length ? { now: old.future[0], past: [...old.past, old.now], future: old.future.slice(1) } : old);

  useEffect(() => {
    const address = new URL(location.href), id = address.searchParams.get("handoff");
    if (!id) return;
    // The record stays until the settings are in, so a reload before then reads it again.
    readHandoff(id).then(handoff => {
      const loaded = handoff?.builder === "rack" && readRackRecipe(handoff.recipe);
      void finishHandoff(id);
      if (!loaded) { setMessage("Those settings have expired; this is the last rack you planned here."); return; }
      const next = { documentId: handoff.documentId ?? null, recipeId: handoff.recipeId ?? null, base: typeof handoff.base === "string" ? handoff.base : null, returnTo: safePath(handoff.returnTo) };
      try { sessionStorage.setItem(ORIGIN, JSON.stringify(next)); } catch {}
      setOrigin(next);
      setHistory({ now: loaded, past: [], future: [] });
    }, error => setMessage(`The editor's settings could not be read: ${error.message}`));
  }, []);
  useEffect(() => { try { localStorage.setItem(draftKey(origin.documentId), JSON.stringify(settings)); } catch {} }, [settings, origin.documentId]);

  // Same origin as the editor, so the printer set there decides the column split here too.
  const planFor = stack => planRack({ ...settings, stack, printArea: savedPrintArea(globalThis.localStorage) });
  const plan = planFor(settings.stack);
  const height = plan.height ?? Math.max(4, Math.ceil(plan.used));
  const shelves = shelvesOf(plan, height);
  const sel = Math.min(view.sel, shelves.length - 1), entry = shelves[sel];
  const solo = view.solo !== null && shelves[view.solo]?.kind !== "free" ? view.solo : null;
  const drawing = rackDrawing({ height, shelves, placements: plan.placements, view: { ...view, sel, solo, vents: settings.vents, fan: settings.fan, fanSize: settings.fanSize, grip: settings.grip, clearance: settings.clearance } });
  const editStack = (next, select) => { if (next !== settings.stack) { change({ stack: next }); if (select !== undefined) ui({ sel: select }); } };
  const blocked = next => next === settings.stack ? "limit" : planFor(next).errors[0] ?? "";

  // Stack edits, as the mockup's inspector and Devices card make them.
  // A removed shelf leaves its slot open; nothing above drops down to fill it.
  const remove = at => editStack(stackOpen(settings.stack, at), Math.max(0, at - 1));
  // One step up or down past its neighbour (an open gap included); the top shelf rises half a U into free height.
  const moved = (at, step) => {
    const to = at + step, level = plan.levels.find(l => l.at === at);
    if (to >= 0 && to < settings.stack.length) return stackMove(settings.stack, at, step > 0 ? at + 2 : at - 1);
    return step > 0 && level && level.z + level.units + 0.5 <= height ? stackDrop(settings.stack, at, level.z + 0.5) : settings.stack;
  };
  const move = (at, step) => { const next = moved(at, step), to = next.indexOf(settings.stack[at]); editStack(next, to); return to; };
  // Another shelf like this one, right above it; null when the rack has no room or the device its limit.
  const duplicated = at => { const next = [...settings.stack.slice(0, at + 1), { ...settings.stack[at] }, ...settings.stack.slice(at + 1)]; return blocked(next) ? null : next; };
  const count = id => settings.stack.reduce((n, e) => n + (e.id === id ? (id === "blank" ? 1 : e.devices) : 0), 0);
  const lessOf = id => { const at = settings.stack.map(e => e.id).lastIndexOf(id); if (at < 0) return settings.stack;
    return id !== "blank" && settings.stack[at].devices > 1 ? settings.stack.map((e, k) => k === at ? { ...e, devices: e.devices - 1 } : e) : settings.stack.filter((_, k) => k !== at); };
  const moreOf = id => id === "blank" ? stackAdd(settings.stack, { id: "blank", units: 0.5 }) : stackAdd(settings.stack, { id });
  // What an empty slot can take: added at `at`, an open gap's place in the stack, or on top.
  const FILL = [
    { id: "rpi4b", units: .5, name: "2 × Raspberry Pi 4", note: "0.5U stock tray", next: (s, at) => { const one = stackAdd(s, { id: "rpi4b" }, { at }); return one === s ? s : stackAdd(one, { id: "rpi4b" }, { into: at }); } },
    { id: "blank", units: .5, name: "Blank panel", note: "0.5U", next: (s, at) => stackAdd(s, { id: "blank", units: .5 }, { at }) },
    { id: "blank", units: 1, name: "Blank panel", note: "1U", next: (s, at) => stackAdd(s, { id: "blank", units: 1 }, { at }) },
    ...["flexMini", "lrs75", "macMiniM4", "zboxCI325"].map(id => ({ id, units: DEVICES[id].units, name: SHORT[id], note: `${units(DEVICES[id].units)} · ${NOTE[KIND[id] ?? "device"]}`, next: (s, at) => stackAdd(s, { id }, { at }) })),
  ];
  // Filling a gap shrinks it by what went in, so the shelves above stay where they are.
  const fill = (item, at = settings.stack.length) => {
    const s = settings.stack, next = item.next(s, at), gap = next[at + 1];
    if (next === s || at === s.length || gap?.id !== "gap") return next;
    return gap.units - item.units > 1e-9 ? next.map((e, k) => k === at + 1 ? { ...gap, units: gap.units - item.units } : e) : next.filter((_, k) => k !== at + 1);
  };

  useEffect(() => {
    const keys = event => {
      if (event.target.closest?.("input, textarea")) return;
      // Delete acts on the rack's selection: from the Front view, and not while a button has the focus.
      if ((event.key === "Delete" || event.key === "Backspace") && view.view === "front" && !event.target.closest?.("button") && entry?.at !== undefined) { event.preventDefault(); remove(entry.at); }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") { event.preventDefault(); if (event.shiftKey) redo(); else undo(); }
    };
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  });

  async function openInCad() {
    try {
      const id = await putHandoff({ builder: "rack", recipe: settings, documentId: origin.documentId, recipeId: origin.recipeId, base: origin.base, returnTo: origin.returnTo });
      const back = new URL(origin.returnTo, location.origin);
      back.searchParams.set("builder", "rack"); back.searchParams.set("handoff", id);
      location.assign(back.pathname + back.search);
    } catch (error) { setMessage(`The editor could not be opened: ${error.message}`); }
  }
  const toggleTheme = () => { const root = document.documentElement.style, dark = root.colorScheme ? root.colorScheme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches; root.colorScheme = dark ? "light" : "dark"; };

  // Drag turns the 3D rack; only the cube's transform changes while dragging. On the front, a
  // vertical drag moves a shelf to the slot it is dropped on; under 4 px it stays a click.
  const drag = useRef(null), shelfDrag = useRef(null);
  const down = event => {
    if (view.view === "front") {
      const slot = event.target.closest("[data-slot]"), i = Number(slot?.dataset.slot);
      if (slot && shelves[i]?.kind !== "free") shelfDrag.current = { from: i, y: event.clientY, id: event.pointerId, rack: event.currentTarget, on: false };
      return;
    }
    const scene = event.target.closest(".scene"); if (!scene) return; drag.current = { x: event.clientX, y: event.clientY, rx: view.rx, ry: view.ry, scene }; scene.setPointerCapture(event.pointerId); };
  const moveDrag = event => {
    const s = shelfDrag.current;
    if (s) { if (!s.on && Math.abs(event.clientY - s.y) > 4) { s.on = true; s.rack.setPointerCapture(s.id); setDragging(true); } return; }
    const d = drag.current; if (!d) return;
    d.ry2 = d.ry + (event.clientX - d.x) * .4; d.rx2 = Math.max(-60, Math.min(-5, d.rx - (event.clientY - d.y) * .3));
    d.scene.style.setProperty("--ry", `${d.ry2}deg`); d.scene.style.setProperty("--rx", `${d.rx2}deg`); };
  const up = event => {
    const s = shelfDrag.current; shelfDrag.current = null;
    if (s?.on) {
      setDragging(false);
      const hit = [...s.rack.querySelectorAll(".hit")].find(h => { const b = h.getBoundingClientRect(); return event.clientY >= b.top && event.clientY <= b.bottom; });
      if (event.type === "pointercancel" || !hit) return;
      // Onto an open slot the shelf goes to that height and leaves its own slot open; onto a shelf it swaps in.
      const to = Number(hit.dataset.slot), a = shelves[s.from].at, b = shelves[to].at;
      const next = shelves[to].kind === "free" ? stackDrop(settings.stack, a, shelves[to].z) : b !== a ? stackMove(settings.stack, a, b > a ? b + 1 : b) : settings.stack;
      if (next !== settings.stack) editStack(next, next.indexOf(settings.stack[a])); else ui({ sel: s.from });
      return;
    }
    const d = drag.current; drag.current = null; if (d?.ry2 !== undefined) ui({ rx: d.rx2, ry: d.ry2 }); };
  // In the single-shelf view a pick shows the picked shelf instead, and an empty slot leaves the view.
  const pick = i => ui({ sel: i, solo: view.solo !== null && shelves[i].kind !== "free" ? i : null });
  const clickRack = event => {
    const slot = event.target.closest("[data-slot]"), wall = event.target.closest("[data-show]");
    if (wall) { const k = wall.dataset.show; setView(old => ({ ...old, show: { ...old.show, [k]: !old.show[k] } })); return; }
    if (slot) pick(Number(slot.dataset.slot));
  };
  const slotKey = (event, i) => {
    const e = shelves[i];
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); pick(i); }
    if ((event.key === "ArrowUp" || event.key === "ArrowDown") && e.kind !== "free") {
      event.preventDefault();
      const step = event.key === "ArrowUp" ? 1 : -1;
      if (moved(e.at, step) !== settings.stack) refocus.current = move(e.at, step);
    }
  };

  const is3d = view.view === "3d", phone = matchMedia("(max-width: 640px)").matches, desk = matchMedia("(min-width: 1081px)").matches;
  // On a desktop the stage is the window's height: the drawing shrinks to fit it with room for the captions.
  const room = Math.max(vh - 100, 640) - 144;
  const scale = solo !== null ? (phone ? 1.15 : 2.45) : (phone ? .95 : Math.min(1.45, desk ? (room - 150) / (drawing.HEIGHT + 150) : 1.45));
  const flatWidth = desk ? Math.min(420, (room - 64) * 216 / (drawing.HEIGHT + 15)) : undefined;
  const wallName = VENT_STYLES[settings.vents].toLowerCase();
  const cables = plan.placements.find(e => e.cables)?.cables ?? 0, sockets = plan.placements.find(e => e.io)?.io;
  const socketText = io => [io.iec !== "none" ? IEC[io.iec] : "", io.lan ? `${io.lan} × LAN` : ""].filter(Boolean).join(" · ");
  const caption = { front: "Front · drawn to scale", left: `Left side · ${wallName} · front edge on the right`, right: `Right side · ${wallName} · front edge on the left`,
    back: `Back · ${cables ? `${cables} × 22 mm cable notch on the seam` : sockets ? socketText(sockets) : "no port panel"} · solid panels`,
    top: `Top · ${settings.fan ? `${settings.fanSize} mm fan grille` : "slotted lid"} · bevelled corners`, bottom: "Bottom · floor grille and rubber feet · bevelled corners" }[view.view];
  const mountText = mount => MOUNTS[mount].toLowerCase();
  const backLabels = view.view !== "back" ? [] : plan.placements.filter(e => e.side === "back").map(e => ({ z: (e.z + e.units / 2) * U,
    name: e.cables ? "Cable passthrough" : e.io ? "Sockets" : "Back panel", note: `${units(e.units)} · ${e.cables ? `${e.cables} × 22 mm hex notch · ` : e.io ? `${socketText(e.io)} · ` : ""}${mountText(e.mount)}` }));
  // The chosen wall's panels as planRack laid them, bottom up; the port panel is set apart below.
  // Each wall's panels as planRack laid them, bottom up, listed top first like the drawing; the port panel is set apart.
  const wallRows = side => {
    const runs = plan.placements.filter(e => e.side === side && e.shell && !e.io).sort((a, b) => a.z - b.z);
    const edit = (i, step, mount) => { const list = editWall(runs, i, step, mount); if (list) change(old => ({ walls: { ...old.walls, [side]: list } })); };
    return runs.map((run, i) => ({ run, i })).reverse().map(({ run, i }) => <div key={`${side}-${run.z}-${run.units}`} className="row panel-row">
      <div className="t"><b>{units(run.units)} panel</b><span>{units(run.z)} to {units(run.z + run.units)}</span></div>
      <div className="step" role="group" aria-label={`${side} panel ${units(run.z)} height`}>
        <button type="button" aria-label="Half a U lower" disabled={!editWall(runs, i, "shrink")} onClick={() => edit(i, "shrink")}>−</button><output>{units(run.units)}</output>
        <button type="button" aria-label="Half a U taller" disabled={!editWall(runs, i, "grow")} onClick={() => edit(i, "grow")}>+</button></div>
      {run.units > 0.5 && <Seg label={`${side} panel ${units(run.z)} mount`} value={run.mount} options={Object.entries(MOUNTS)} onChange={mount => edit(i, "mount", mount)} />}
    </div>);
  };
  const back = settings.back, setBack = patch => change(old => ({ back: { ...old.back, ...patch } }));
  const portLevel = plan.placements.some(e => e.cables || e.io) || plan.levels.some(l => l.id === "lrs75" || DEVICES[l.id]?.external);
  // The 5 V bullet graph: 0 to the larger of 110 % of the supply and the worst case.
  const p = plan.power, span = Math.max(p.supply * 1.1, p.max, 1), pct = w => `${Math.min(100, w / span * 100).toFixed(1)}%`;
  const left = p.supply - p.max;
  const readout = !p.supply ? "No supply" : left >= 0 ? `${p.peak.toFixed(0)} W busy · ${p.max.toFixed(0)} W worst · ${left.toFixed(0)} W left` : `Over by ${(-left).toFixed(0)} W`;
  // planRack always adds the supply's setup note: it is advice, not a problem, so it neither colours the chip nor reads as a warning.
  const setupNote = text => /^Set the LRS-75-5 V\.ADJ trimmer/.test(text);
  const actionable = plan.warnings.filter(text => !setupNote(text));
  const status = plan.errors.length ? ["chip warn", "Does not fit"]
    : p.supply > 0 && left < 0 ? ["chip warn", `Over by ${(-left).toFixed(0)} W`]
    : p.supply > 0 && p.peak > p.supply * .8 ? ["chip warn", "Fits · power tight"]
    : p.supply > 0 && p.max > p.supply * .8 ? ["chip warn", `Fits · ${left.toFixed(0)} W power headroom`]
    : actionable.length ? ["chip warn", "Fits · check notes"]
    : ["chip", "Everything fits"];
  const groups = partGroups(plan), printed = groups.filter(g => !g.hardware).reduce((n, g) => n + g.rows.reduce((m, r) => m + r.qty, 0), 0);
  const colors = settings.colors, uses = {};
  for (const [key, what] of [["body", "body"], ["strip", "strips"], ["pattern", "accent"]]) (uses[colors[key]] ??= []).push(what);
  const material = MATERIALS[settings.material], filaments = new Set(Object.values(colors)).size;
  const tabs = [["build", "Rack settings"], ["parts", `Parts (${printed})`]];
  // The picked shelf's facts, as a list of what it is: where it sits, its size, power and what prints.
  const level = entry && plan.levels.find(l => l.at === entry.at), device = DEVICES[entry?.id];
  const facts = !level ? [] : [
    ["Position", `${level.z}U to ${level.z + level.units}U`],
    ["Height", units(level.units)],
    ...(device ? [["Size", `${device.size.map(v => +v.toFixed(1)).join(" × ")} mm`]] : []),
    ["Power", !device || !level.devices ? "None" : device.external ? "Own adapter" : `${(device.peak * level.devices).toFixed(1)} W busy, ${(device.max * level.devices).toFixed(1)} W worst`],
    ["Prints", level.blank ? `Printed cover, ${mountText(level.mount)}` : level.generated ? "Generated tray" : (level.part ?? "").replace(/-/g, " ")],
    ["Fits", "Microlab 2"],
  ];
  const dup = entry && entry.kind !== "free" ? duplicated(entry.at) : null;
  const showParts = () => { setTab("parts"); requestAnimationFrame(() => document.getElementById("tab-parts")?.focus()); };

  return <div className="page" style={{ "--print": colors.body, "--print-2": `color-mix(in srgb, ${colors.body} 86%, black)`, "--strip": colors.strip, "--pattern": colors.pattern, ...(settings.screws === "black" ? { "--screw": "#2c2c2e" } : {}) }}>
    <header className="bar">
      <div className="crumb" title="Saved in this browser"><b>Home lab rack</b> Saved</div>
      <span />
      <div className="actions">
        <button type="button" className="icon-btn" aria-label="Undo" title="Undo (⌘Z)" disabled={!history.past.length} onClick={undo}><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M5 3 2 6l3 3M2 6h7.5a4 4 0 0 1 0 8H7" /></svg></button>
        <button type="button" className="icon-btn" aria-label="Redo" title="Redo (⌘⇧Z)" disabled={!history.future.length} onClick={redo}><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="m11 3 3 3-3 3m3-3H6.5a4 4 0 0 0 0 8H9" /></svg></button>
        <button type="button" className="icon-btn theme" aria-label="Switch light or dark" onClick={toggleTheme}><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="8" cy="8" r="6" /><path d="M8 2a6 6 0 0 1 0 12z" fill="currentColor" /></svg></button>
        <button type="button" className="btn primary" disabled={plan.errors.length > 0} onClick={openInCad}>{origin.documentId ? "Back to CAD" : "Open in CAD"}</button>
      </div>
    </header>

    <main>
      {/* The library: the frame, the parts to add and racks to start from (PrintableRacks' left column). */}
      <section className="library" aria-label="Rack library">
        <div className="card">
          <div className="group first">Frame</div>
          <h2>Microlab 2 <small>{units(height)}</small></h2>
          <p className="inspect-sub">{plan.size.width} × {plan.size.depth} × {Math.round(plan.size.height)} mm · {MICROLAB.opening} mm opening</p>
          <div className="group">Rack height</div>
          <Seg label="Rack height" value={settings.columns} options={[["4U", "4U"], ["6U", "6U", "Not yet: the 6U corner column needs a joint to print on a 25 x 25 cm bed"]]} onChange={columns => change({ columns })} />
        </div>
        <div className="card" id="panel-devices">
          <h2>Add parts <small>where the planner puts them</small></h2>
          {[...new Set(DEVICE_IDS.map(id => DEVICES[id].group))].map(group => <div key={group}>
            <div className="group">{group}</div>
            {DEVICE_IDS.filter(id => DEVICES[id].group === group).map(id => {
              const n = count(id), next = moreOf(id), why = blocked(next);
              return <div key={id} className={n ? "row" : "row off"}><span className="swatch" style={{ background: SWATCH[id] }} />
                <div className="t"><b>{SHORT[id] ?? DEVICES[id].name}</b><span>{deviceNote(id)}</span></div>
                <div className="step" role="group" aria-label={DEVICES[id].name}>
                  <button type="button" aria-label="One fewer" disabled={!n} onClick={() => editStack(lessOf(id))}>−</button><output>{n}</output>
                  <button type="button" aria-label="One more" disabled={!!why} title={why === "limit" ? `Max ${DEVICES[id].limit}` : why || "Add one where the planner puts it"} onClick={() => editStack(next)}>+</button></div></div>;
            })}</div>)}
          <div className="group">Panels and cooling</div>
          <div className={count("blank") ? "row" : "row off"}><span className="swatch" style={{ background: SWATCH.blank }} /><div className="t"><b>Blank panel</b><span>+ adds 0.5U; pick 1U from an empty slot</span></div>
            <div className="step" role="group" aria-label="Blank panels"><button type="button" aria-label="One fewer" disabled={!count("blank")} onClick={() => editStack(lessOf("blank"))}>−</button><output>{count("blank")}</output>
              <button type="button" aria-label="One more" disabled={!!blocked(moreOf("blank"))} onClick={() => editStack(moreOf("blank"))}>+</button></div></div>
          <div className="row"><span className="swatch" style={{ background: SWATCH.fan }} /><div className="t"><b>{fanSpec(settings.fanSize).name.replace(/ \(.*\)$/, "")}</b><span>{settings.fanSize} mm lid fan · {fanSpec(settings.fanSize).max} W</span></div>
            <button type="button" className="switch" role="switch" aria-checked={String(settings.fan)} aria-label="Lid fan" onClick={() => change({ fan: !settings.fan })} /></div>
          {settings.fan && <Seg label="Lid fan size" value={settings.fanSize} options={Object.keys(FANS).map(size => [Number(size), `${size} mm`])} onChange={size => change({ fanSize: size })} />}
        </div>
        <div className="card">
          <h2>Starting points</h2>
          {RACK_PRESETS.map(preset => <button key={preset.id} type="button" className="preset" aria-pressed={String(JSON.stringify(preset.stack) === JSON.stringify(settings.stack))}
            onClick={() => { change({ stack: preset.stack }); ui({ sel: 0, solo: null }); }}><b>{preset.name}</b><span>{preset.note}</span></button>)}
          <p className="note">Replaces the shelves; Undo brings yours back.</p>
        </div>
      </section>

      <section className="stage">
        <div className="stage-head">
          <div><h1>Microlab 2</h1><p>{units(height)} · {plan.size.width} × {plan.size.depth} × {Math.round(plan.size.height)} mm · {MICROLAB.opening} mm opening · {plan.size.feet} mm feet</p></div>
          <span className={status[0]}>{status[1]}</span>
        </div>
        <div className={`rack${is3d ? " is3d" : ""}${dragging ? " dragging" : ""}`} style={is3d ? { "--s": scale } : { width: flatWidth }} aria-label="Rack view" onClick={clickRack} onPointerDown={down} onPointerMove={moveDrag} onPointerUp={up} onPointerCancel={up}>
          {is3d ? <>
            {solo !== null
              ? <div className="solo-bar"><span><b>{shelves[solo].name}</b> on its own</span><button type="button" className="btn" onClick={() => ui({ solo: null })}>Show whole rack</button></div>
              : <div className="view-tools" role="group" aria-label="Walls">{["left", "right", "back", "lid"].map(k =>
                <button key={k} type="button" className="tool" data-show={k} aria-pressed={String(view.show[k])} title={`${view.show[k] ? "Hide" : "Show"} the ${k === "lid" ? "lid" : `${k} wall`}`}>
                  <span dangerouslySetInnerHTML={{ __html: pictogram(k) }} style={{ display: "contents" }} />{k[0].toUpperCase() + k.slice(1)}</button>)}</div>}
            <div dangerouslySetInnerHTML={{ __html: drawing.cube(scale) }} style={{ display: "contents" }} />
            <div className="cap">Drag to turn · {solo !== null ? "face plate, tray and device to scale" : "hide walls to see the trays inside"}</div>
          </> : <>
            <div dangerouslySetInnerHTML={{ __html: drawing.flat(view.view) }} style={{ display: "contents" }} />
            {!["top", "bottom"].includes(view.view) && Array.from({ length: height }, (_, n) => <span key={n} className="u" style={{ top: drawing.pct((n + .5) * U) }}>{n + 1}U</span>)}
            {view.view === "front" && shelves.map((e, i) => <div key={i} role="button" tabIndex={0} aria-pressed={String(i === sel)} onKeyDown={event => slotKey(event, i)}
              aria-label={e.kind === "free" ? `Empty slot, ${units(e.units)} at ${e.z}U` : `${e.name}, ${e.z}U to ${e.z + e.units}U. Arrow up or down moves it`}
              className={`lbl${i === sel ? " sel" : ""}${e.kind === "free" ? " free" : ""}`} data-slot={i} style={{ top: drawing.pct((e.z + e.units / 2) * U) }}><b>{e.name}</b>{e.note}</div>)}
            {backLabels.map(l => <div key={l.name} className="lbl" style={{ top: drawing.pct(l.z), cursor: "default" }}><b>{l.name}</b>{l.note}</div>)}
            {/* The picked shelf's actions, floating just above it on the drawing. */}
            {view.view === "front" && entry && entry.kind !== "free" && !dragging && <div className="shelf-tools" role="toolbar" aria-label={`${entry.name} actions`}
              style={{ top: drawing.pct((entry.z + entry.units) * U) }} onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()}>
              <Act label="Move up (arrow up)" icon="up" disabled={moved(entry.at, 1) === settings.stack} onClick={() => move(entry.at, 1)} />
              <Act label="Move down (arrow down)" icon="down" disabled={moved(entry.at, -1) === settings.stack} onClick={() => move(entry.at, -1)} />
              <Act label="Duplicate" icon="copy" disabled={!dup} onClick={() => editStack(dup, sel + 1)} />
              <Act label="View on its own in 3D" icon="cube" onClick={() => ui({ solo: sel, view: "3d", rx: -16, ry: 28 })} />
              <Act label="Remove (Delete)" icon="bin" onClick={() => { remove(entry.at); ui({ solo: null }); }} />
            </div>}
            <div className="cap">{caption}</div>
          </>}
        </div>
        {/* The stage's bottom bar: the views and the parts list (the rack's size and space are in the head and the Overview). */}
        <div className="stage-bar">
          <span />
          <div className="seg" role="group" aria-label="View">
            {[["front", "Front"], ["left", "Left"], ["right", "Right"], ["back", "Back"], ["top", "Top"], ["bottom", "Bottom"], ["3d", "3D"]].map(([id, name]) =>
              <button key={id} type="button" aria-pressed={String(view.view === id)} onClick={() => ui({ view: id })}>{name}</button>)}
          </div>
          <button type="button" className="btn" onClick={showParts}>Parts list <span className="count">{printed}</span></button>
        </div>
      </section>

      <aside className="inspector">
        <details className="card inspector-section" aria-live="polite" open={tab !== "parts"}>
          <summary>{!entry ? <h2>Nothing selected</h2> : entry.kind !== "free" ? <h2>{entry.name} <small>{units(entry.units)}</small></h2> : <h2>Empty slot <small>{units(entry.units)}</small></h2>}</summary>
          <div className="inspector-section-content">
            {!entry ? <p className="inspect-sub">Click a shelf or an empty slot in the rack.</p>
              : entry.kind !== "free" ? <>
                <p className="inspect-sub">{entry.note === units(entry.units) ? "" : `${entry.note} · `}{entry.z}U to {entry.z + entry.units}U from the floor</p>
                {entry.layout && <div style={{ marginTop: 12 }}><Seg label="Pi shelf" value={entry.layout} options={Object.entries(PI_LAYOUTS).map(([id, l]) => [id, l.short])}
                  onChange={id => editStack(settings.stack.map((e, i) => i === entry.at ? setPiLayout(e, id) : e))} /></div>}
                <dl className="details">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
                <div className="inspect-actions">
                  <div><Act label={solo === sel && is3d ? "Show whole rack" : "View on its own in 3D"} icon="cube" aria-pressed={String(solo === sel && is3d)}
                    onClick={() => solo === sel && is3d ? ui({ solo: null }) : ui({ solo: sel, view: "3d", rx: -16, ry: 28 })} />
                    <Act label="Duplicate" icon="copy" disabled={!dup} onClick={() => editStack(dup, sel + 1)} />
                    <Act label="Remove" icon="bin" onClick={() => { remove(entry.at); ui({ solo: null }); }} /></div>
                  <div><Act label="Move up" icon="up" disabled={moved(entry.at, 1) === settings.stack} onClick={() => move(entry.at, 1)} />
                    <Act label="Move down" icon="down" disabled={moved(entry.at, -1) === settings.stack} onClick={() => move(entry.at, -1)} /></div>
                </div>
              </> : <>
                <p className="inspect-sub">{entry.z}U to {entry.z + entry.units}U from the floor · fill it with</p>
                {entry.at !== undefined && <div className="inspect-actions"><div><Act label="Close the gap: shelves above move down" icon="bin" onClick={() => remove(entry.at)} /></div></div>}
                {FILL.map((item, i) => {
                  const next = fill(item, entry.at), why = blocked(next);
                  const need = why === "limit" ? `Max ${DEVICES[item.id]?.limit ?? ""}` : why ? `Needs ${units(item.units)}` : "";
                  return <div key={i} className={need ? "row off" : "row"}><span className="swatch" style={{ background: SWATCH[item.id] }} />
                    <div className="t"><b>{item.name}</b><span>{item.note}</span></div>
                    {need ? <span className="need" title={why === "limit" ? undefined : why}>{need}</span>
                      : <Act label={`Add ${item.name} ${units(item.units)}`} icon="plus" onClick={() => editStack(next, entry.at ?? settings.stack.length)} />}</div>;
                })}
              </>}
          </div>
        </details>

        <details className="card inspector-section" open={tab !== "parts"}>
          <summary><h2>Overview <small>{p.supply > 0 ? `${Math.round(p.max / p.supply * 100)}% worst-case` : "No 5 V supply"}</small></h2></summary>
          <div className="inspector-section-content">
            <div className="stats">
              <div className="stat"><span>Rack space</span><b><span>{plan.used}</span><em> / {units(height)}</em></b></div>
              <div className="stat"><span>5 V supply</span><b><span>{p.supply}</span><em> W</em></b></div>
              <div className="stat"><span>AC outlets</span><b>{p.outlets}</b></div>
            </div>
            <div className="meter">
              <div className="meter-row"><span>5 V load</span><span className="readout">{readout}</span></div>
              <div className="bullet" role="img" aria-label={`5 V load: ${readout}.${p.supply ? ` Marks at 80 % derating, ${(p.supply * .8).toFixed(0)} W, and the ${p.supply} W rating.` : ""}`}>
                {p.supply > 0 && <><i className="zone" style={{ width: pct(p.supply * .8) }} /><i className="zone caution" style={{ left: pct(p.supply * .8), width: `calc(${pct(p.supply)} - ${pct(p.supply * .8)})` }} /></>}
                <i className="range" style={{ width: pct(p.max) }} /><i className="bar" style={{ width: pct(p.peak) }} />
                {p.supply > 0 && <><i className="mark" style={{ left: pct(p.supply * .8) }} /><i className="mark rating" style={{ left: pct(p.supply) }} /></>}
              </div>
              {[...plan.errors, ...actionable, ...plan.warnings.filter(setupNote)].map(text => <p key={text} className={setupNote(text) ? "note" : "note warn"}>{text}</p>)}
              {message && <p className="note warn" role="status">{message}</p>}
            </div>
          </div>
        </details>

        <div className="seg tabs" role="tablist" aria-label="Rack settings" onKeyDown={event => {
          const k = { ArrowRight: 1, ArrowLeft: -1 }[event.key]; if (!k) return;
          const ids = tabs.map(t => t[0]), next = ids[(ids.indexOf(tab) + k + ids.length) % ids.length];
          setTab(next); document.getElementById(`tab-${next}`)?.focus(); }}>
          {tabs.map(([id, name]) => <button key={id} type="button" role="tab" id={`tab-${id}`} aria-controls={`panel-${id}`} aria-selected={String(tab === id)} tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)}>{name}</button>)}
        </div>

        <div className="card" role="tabpanel" id="panel-build" aria-labelledby="tab-build" hidden={tab !== "build"}>
          <h2>Rack settings</h2>
          <div className="group">Side vents</div>
          <div className="options" style={{ marginTop: 0 }}>
            {Object.entries(VENT_STYLES).map(([id, name]) => <button key={id} type="button" className="opt" aria-pressed={String(settings.vents === id)} onClick={() => change({ vents: id })}>
              <svg viewBox="-100 -89 200 178" dangerouslySetInnerHTML={{ __html: ventSwatch(id) }} /><b>{name}</b></button>)}
          </div>
          <div className="group">Finger notches</div>
          <Seg label="Finger notches in the side panels" value={settings.grip ? "on" : "off"} options={[["on", "On"], ["off", "Off"]]} onChange={id => change({ grip: id === "on" })} />
          <div className="group">Magnets</div>
          <Seg label="Magnet size" value={settings.magnet} options={Object.entries(MAGNETS).map(([id, m]) => [id, `${m.name} mm`])} onChange={magnet => change({ magnet })} />
          <div className="group">Left wall</div>
          {wallRows("left")}
          <div className="group">Right wall</div>
          {wallRows("right")}
          <div className="group">Back wall</div>
          {wallRows("back")}
          <p className="note">− hands half a U to the panel above, or starts a new one; + takes it back. Screws: four M3 at the corners. Magnets: magnets on the U lines, no screw holes. Both: screws and magnets. The port panel carries the leads, so it always takes both.</p>
          <div className="group">Back port panel</div>
          <Seg label="Back port panel" value={back.kind} options={Object.entries(BACK_PORTS)} onChange={kind => setBack({ kind })} />
          {back.kind === "cables" ? <div className="options">
            {Array.from({ length: CABLE.max }, (_, i) => i + 1).map(n => <button key={n} type="button" className="opt" aria-pressed={String(back.cables === n)} onClick={() => setBack({ cables: n })}>
              <div className="holes">{Array.from({ length: n }, (_, k) => <i key={k} />)}</div><b>{n} {n === 1 ? "cable" : "cables"}</b></button>)}
          </div> : <>
            <div className="group split">Mains inlet<span>IEC C14</span></div>
            <Seg label="Mains inlet" value={back.iec} options={Object.entries(IEC)} onChange={iec => setBack({ iec })} />
            <div className="row"><div className="t"><b>LAN sockets</b><span>RJ45 keystone couplers</span></div>
              <div className="step" role="group" aria-label="LAN sockets"><button type="button" aria-label="One fewer" disabled={back.lan <= 0} onClick={() => setBack({ lan: back.lan - 1 })}>−</button><output>{back.lan}</output>
                <button type="button" aria-label="One more" disabled={back.lan >= LAN_MAX} onClick={() => setBack({ lan: back.lan + 1 })}>+</button></div></div>
          </>}
          {!portLevel && <p className="note">No supply or external device in the stack, so the back has no port panel.</p>}
          {[["body", "Body color"], ["strip", "Corner strips"], ["pattern", "Lid pattern, second color"]].map(([key, title]) => <div key={key}>
            <div className="group split">{title}<span>{FILAMENTS[colors[key]]}</span></div>
            <div className="colors">{Object.entries(FILAMENTS).map(([c, n]) => <button key={c} type="button" style={{ "--c": c }} aria-label={n} title={n} aria-pressed={String(colors[key] === c)} onClick={() => change(old => ({ colors: { ...old.colors, [key]: c } }))} />)}</div>
          </div>)}
          <p className="note">{filaments} {filaments === 1 ? "filament" : "filaments"}</p>
          <div className="group">Screw color</div>
          <Seg label="Screw color" value={settings.screws} options={Object.entries(SCREW_FINISH).map(([id, f]) => [id, f.name])} onChange={screws => change({ screws })} />
          <p className="note">The heads that show: walls, cap flanges, lid and fan. {SCREW_FINISH[settings.screws].spec[0].toUpperCase() + SCREW_FINISH[settings.screws].spec.slice(1)} on the shopping list.</p>
          <div className="group">Material</div>
          <Seg label="Material" value={settings.material} options={Object.entries(MATERIALS).map(([id, m]) => [id, m.name])} onChange={material => change({ material })} />
          <p className="note">{material.name} fit is {material.measured ? "measured" : "estimated"}: {material.slide} mm sliding, {material.seat} mm seated.</p>
        </div>

        <div className="card" role="tabpanel" id="panel-parts" aria-labelledby="tab-parts" hidden={tab !== "parts"}>
          <h2>Parts to print <small>{printed} printed parts</small></h2>
          <div>{groups.map(g => <details key={g.group} open={open.has(g.group)} onToggle={event => { const on = event.currentTarget.open; setOpen(old => { const next = new Set(old); if (on) next.add(g.group); else next.delete(g.group); return next; }); }}>
            <summary>{g.group} <span>{g.rows.reduce((n, r) => n + r.qty, 0)}</span></summary>
            <ul className="bom">{g.rows.map(r => <li key={`${r.id}-${r.name}`}><b>{r.qty}</b><span>{r.name}</span><em>{r.note}</em></li>)}</ul></details>)}</div>
          <div className="group">Filament by color</div>
          <ul className="bom">{Object.entries(uses).map(([c, what]) => <li key={c}><i style={{ "--c": c }} /><span>{FILAMENTS[c]}</span><em>{what.join(", ")}</em></li>)}</ul>
          <p className="note">Grams per color come from the CAD parts: open the rack in CAD for the estimate.</p>
        </div>
      </aside>
    </main>
  </div>;
}

createRoot(document.getElementById("rack-builder")).render(<Builder />);
