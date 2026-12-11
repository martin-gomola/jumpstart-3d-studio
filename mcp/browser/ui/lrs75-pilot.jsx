import { useEffect, useRef, useState } from "react";

export function TraySection({ section }) {
  const axes = section.axis === "X" ? [2, 1] : section.axis === "Y" ? [0, 2] : [0, 1];
  if (!section.segments.length) return <p className="rm-note">This plane does not cut the tray.</p>;
  const lines = section.segments.map(segment => segment.map(point => [point[axes[0]], -point[axes[1]]]));
  const points = lines.flat();
  const x = points.map(point => point[0]), y = points.map(point => point[1]);
  const minX = Math.min(...x), minY = Math.min(...y);
  const width = Math.max(...x) - minX, height = Math.max(...y) - minY;
  const margin = Math.max(width, height) * 0.08;
  return <figure className="rm-tray-section">
    <svg role="img" aria-label={section.label} viewBox={`${minX - margin} ${minY - margin} ${width + 2 * margin} ${height + 2 * margin}`}>
      <path d={lines.map(([a, b]) => `M${a.join(",")}L${b.join(",")}`).join("")} />
    </svg>
    <figcaption>{section.label} · {section.axis} = {section.offset} mm in print pose</figcaption>
  </figure>;
}

export function Lrs75PrintPilot({ preview, request }) {
  const [result, setResult] = useState(null);
  const [active, setActive] = useState(false);
  const [message, setMessage] = useState("");
  const pending = useRef(null);
  const url = `/__mcp/rack-print?asset=${preview.assetId}`;
  const physicalKey = `jumpstart.rack-physical.${preview.assetId}`;
  const [physical, setPhysical] = useState(() => {
    try { return localStorage.getItem(physicalKey); } catch { return null; }
  });
  useEffect(() => {
    const abort = new AbortController();
    fetch(url, { signal: abort.signal }).then(response => response.json()).then(body => {
      if (!abort.signal.aborted && !pending.current && body.status === "sliced") setResult(body);
    }).catch(() => {});
    return () => { abort.abort(); pending.current?.abort(); };
  }, [url]);

  function recordPhysical(value) {
    try {
      if (value) localStorage.setItem(physicalKey, value);
      else localStorage.removeItem(physicalKey);
      setPhysical(value); setMessage("");
    } catch { setMessage("The browser could not save the physical test result."); }
  }

  async function checkPrint() {
    const abort = new AbortController();
    pending.current = abort;
    setActive(true); setMessage(""); setResult(null);
    const check = async method => {
      const response = await fetch(url, { method, signal: abort.signal });
      const body = await response.json();
      if (!response.ok || body.error) throw new Error(body.error || "Could not verify the print.");
      return body;
    };
    try {
      let state = await check("POST");
      const deadline = Date.now() + 150_000;
      while (state.status === "queued" && Date.now() < deadline && !abort.signal.aborted) {
        await new Promise(resolve => setTimeout(resolve, 750));
        state = await check("GET");
      }
      if (state.status !== "sliced" || !state.download) throw new Error("Print verification timed out. Retry to check the result.");
      if (!abort.signal.aborted) setResult(state);
    } catch (error) {
      if (!abort.signal.aborted) setMessage(error.message);
    } finally {
      if (!abort.signal.aborted) setActive(false);
    }
  }
  async function backup() {
    setMessage("");
    try {
      await request("download_tray_project", { previewId: preview.previewId, bodyId: preview.bodyId, name: preview.name });
    } catch (error) { setMessage(error.message); }
  }
  const time = result ? Math.round(result.seconds / 60) : 0;
  return <div className="rm-print-pilot">
    <p className="rm-note">CAD checked · {result ? "Sliced" : "Slice unverified"} · {physical === "pass" ? "Physical test passed" : physical === "issue" ? "Physical issue recorded" : "Physical test unrecorded"}</p>
    <div className="rm-inspect-actions">
      <button type="button" className="rm-btn" onClick={backup}>Save editable project</button>
      <button type="button" className="rm-btn" disabled={active} onClick={checkPrint}>{active ? "Checking print…" : "Verify print"}</button>
      {result && <a className="rm-btn" href={result.download} download>Download sliced 3MF</a>}
    </div>
    <p className="rm-note">X2D · PETG · 0.20 mm · front face down</p>
    {result && <p className="rm-note" role="status">{time} min · {result.grams.toFixed(1)} g · supports off{result.warnings ? ` · ${result.warnings}` : ""}</p>}
    {result?.overhangLayers?.length > 0 && <details className="rm-note">
      <summary>Slicer-marked bridge and overhang layers ({result.overhangLayers.length})</summary>
      <p>Z · {result.overhangLayers.join(", ")} mm</p>
    </details>}
    <details className="rm-note">
      <summary>Record physical test</summary>
      <div className="rm-inspect-actions">
        <button type="button" className="rm-btn" aria-pressed={physical === "pass"} onClick={() => recordPhysical("pass")}>Passed</button>
        <button type="button" className="rm-btn" aria-pressed={physical === "issue"} onClick={() => recordPhysical("issue")}>Issue observed</button>
        {physical && <button type="button" className="rm-btn" onClick={() => recordPhysical(null)}>Clear</button>}
      </div>
    </details>
    {message && <p className="rm-note rm-warn" role="status">{message}</p>}
  </div>;
}
