import { useEffect, useRef, useState } from "react";
import { DEVICES } from "../../shared/minirack.js";

// The rack's front view, drawn from planRack's levels and placements. The editor's Mini rack panel and
// the /rack builder page both use it, so the two never draw a different rack.
const ELEVATION = { u: 32, top: 14 };
// The rack U a pointer is over, read from where it falls on the front view.
export function pointerZ(svg, clientX, clientY, height) {
  const { y } = new DOMPoint(clientX, clientY).matrixTransform(svg.getScreenCTM().inverse());
  return height - (y - ELEVATION.top) / ELEVATION.u;
}
// Where a drop at rack height `z` goes: the gap between shelves nearest to it, or `into` the middle of a
// half-full shelf of the same device (two Pis to a tray).
export function dropTarget(plan, z, id) {
  const into = DEVICES[id]?.perTray > 1 && plan.levels.find(level => level.id === id && level.devices < DEVICES[id].perTray
    && z > level.z + level.units / 4 && z < level.z + level.units * 3 / 4);
  return into ? { into: into.at } : { at: plan.levels.filter(level => level.z + level.units / 2 < z).length };
}
const gapZ = (plan, at) => plan.levels[at]?.z ?? plan.used;

// Drag a shelf to move it (mouse, pen or touch: pointer events, since SVG has no native drag); a press
// without a drag takes one out. Arrow keys move the focused shelf, Enter or Space takes one out.
export function Elevation({ plan, fan, target, onRemove, onMove }) {
  const { u, top } = ELEVATION, width = 170, height = plan.height * u;
  const [grab, setGrab] = useState(null);
  // Shelves are keyed by position, so focus follows a keyboard move to the shelf's new slot.
  const svgRef = useRef(null), [focusAt, setFocusAt] = useState(null);
  useEffect(() => { if (focusAt !== null) { svgRef.current?.querySelector(`[data-at="${focusAt}"]`)?.focus(); setFocusAt(null); } }, [focusAt]);
  const shown = grab?.to !== undefined ? { at: grab.to } : target;
  const lineY = shown?.at !== undefined && top + (plan.height - gapZ(plan, shown.at)) * u;
  const press = (event, level) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setGrab({ at: level.at, y: event.clientY });
  };
  const slide = event => {
    if (!grab || (grab.to === undefined && Math.abs(event.clientY - grab.y) < 5)) return;
    const z = pointerZ(event.currentTarget.ownerSVGElement, event.clientX, event.clientY, plan.height);
    setGrab({ ...grab, to: dropTarget(plan, z).at });
  };
  // Focus lands on the moved shelf, so the next arrow key or ⌘Z acts on what was just done.
  const moveTo = (from, to) => { onMove(from, to); setFocusAt(to > from ? to - 1 : to); };
  const release = level => {
    if (grab?.to === undefined) onRemove(level.at); else if (grab.to !== level.at && grab.to !== level.at + 1) moveTo(level.at, grab.to);
    setGrab(null);
  };
  const keys = (event, level) => {
    const move = { ArrowUp: level.at + 2, ArrowDown: level.at - 1 }[event.key];
    if (move !== undefined) {
      event.preventDefault();
      if (move >= 0 && move <= plan.levels.length) moveTo(level.at, move);
    }
    else if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onRemove(level.at); }
  };
  return <svg ref={svgRef} className="rack-elevation" viewBox={`0 0 ${width + 20} ${height + top * 2 + 6}`} role="group"
    aria-label={`Front view: ${plan.used}U used of ${plan.height}U`}>
    <rect x="10" y="2" width={width} height={top - 4} rx="2" className="rack-cap" />
    <text x={10 + width / 2} y={top - 4.5} className="rack-label" textAnchor="middle">{fan ? "120 mm fan top" : "Slotted top"}</text>
    {Array.from({ length: plan.height * 2 }, (_, i) => <line key={i} x1="10" x2={10 + width} y1={top + i * u / 2} y2={top + i * u / 2} className="rack-grid" />)}
    {plan.levels.map((level, i) => {
      const y = top + (plan.height - level.z - level.units) * u;
      const moving = grab?.to !== undefined && grab.at === level.at, filling = shown?.into === level.at;
      return <g key={i} className="rack-level" role="button" tabIndex="0" aria-label={`${level.label}: drag or use the arrow keys to move it, press to take one out`}
        data-at={level.at} data-moving={moving ? "true" : undefined} data-filling={filling ? "true" : undefined}
        onPointerDown={event => press(event, level)} onPointerMove={slide} onPointerUp={() => release(level)} onPointerCancel={() => setGrab(null)}
        onKeyDown={event => keys(event, level)}>
        <title>{`${level.label}: drag to move, click to take one out`}</title>
        <rect x="12" y={y + 1} width={width - 4} height={level.units * u - 2} rx="2" className={level.blank ? "rack-tray rack-blank" : level.generated ? "rack-tray rack-tray-generated" : "rack-tray"} />
        <text x={10 + width / 2} y={y + level.units * u / 2 + 3} className="rack-label" textAnchor="middle">{level.label}</text>
        <text x={width - 2} y={y + level.units * u / 2 + 4} className="rack-remove" textAnchor="middle">×</text>
      </g>;
    })}
    {/* The front's empty height is closed with solid panels too; draw them so the 3D rack holds no surprise. */}
    {plan.placements.filter(entry => entry.side === "front" && entry.file?.startsWith("Panel-") && !entry.blank).map((entry, i, fillers) => {
      const y = top + (plan.height - entry.z - entry.units) * u;
      return <g key={`filler-${i}`}>
        <rect x="12" y={y + 1} width={width - 4} height={entry.units * u - 2} rx="2" className="rack-filler" />
        <text x={10 + width / 2} y={y + entry.units * u / 2 + 3} className="rack-label rack-hint" textAnchor="middle">
          {i === fillers.length - 1 ? `Solid panel ${entry.units}U · drop a device here` : `Solid panel ${entry.units}U`}</text>
      </g>;
    })}
    {lineY !== false && <line x1="8" x2={12 + width} y1={lineY} y2={lineY} className="rack-drop-line" />}
    <rect x="10" y={top + height + 2} width={width} height={top - 4} rx="2" className="rack-cap" />
  </svg>;
}

