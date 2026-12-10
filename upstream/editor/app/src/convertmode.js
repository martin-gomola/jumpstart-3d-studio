// Convert mode (v3.0.8.4): Class Quest 1.2 loads this app, invisibly, in a frame with
// "#js3d-convert" and sends it students' project files; the app rebuilds each design with the
// geometry engine and sends back the STL and/or 3MF, the same files Open/Export would save. Nothing
// is shown, saved or remembered: this module is imported first, so before any other code runs it
// turns this copy's browser storage into a no-op (local files can share storage with the
// teacher's own JumpStart 3D, whose designs and settings must not change).
//
// Messages (window.postMessage between Class Quest and this frame):
//   → parent  { js3d: "hello", version }            as soon as the app's code runs
//   → parent  { js3d: "ready" }                      the geometry engine has started
//   ← parent  { js3d: "convert", id, text, formats: ["stl","3mf"], quality: "standard"|"fine"|"extra" }
//   → parent  { js3d: "result", id, ok, files: [{ fmt, name, bytes }], bodies, errors, error }
import { VERSION } from "./version.js";

export const CONVERT = (() => {
  try { return window.parent !== window && /(^#|[#&])js3d-convert\b/.test(location.hash); } catch (e) { return false; }
})();

if (CONVERT) {
  try {
    const noop = function () {};
    Storage.prototype.setItem = noop; Storage.prototype.removeItem = noop; Storage.prototype.clear = noop;
  } catch (e) {}
  try { indexedDB.open = () => { throw new Error("storage is off in convert mode"); }; } catch (e) {}
  try { window.parent.postMessage({ js3d: "hello", version: VERSION }, "*"); } catch (e) {}
}

// started by app.js once the app is up
export function startConvertService(app) {
  if (!CONVERT) return;
  const reply = (m, transfer) => { try { window.parent.postMessage(m, "*", transfer || []); } catch (e) {} };
  let ready = false, chain = Promise.resolve();
  const waitReady = () => new Promise((res) => { const t = setInterval(() => { if (app.kernel && app.kernel.ready) { clearInterval(t); res(); } }, 200); });
  waitReady().then(() => { ready = true; reply({ js3d: "ready", version: VERSION }); });
  window.addEventListener("message", (e) => {
    const m = e.data;
    if (!m || m.js3d !== "convert" || typeof m.text !== "string") return;
    if (m.js3d === "convert" && !ready) reply({ js3d: "busy", id: m.id, note: "starting" });
    // one design at a time
    chain = chain.then(async () => {
      await waitReady();
      try {
        const r = await app.convertProject(m.text, Array.isArray(m.formats) && m.formats.length ? m.formats : ["stl"], m.quality);
        reply({ js3d: "result", id: m.id, ok: !!r.files.length, files: r.files, bodies: r.bodies, errors: r.errors, error: r.files.length ? null : "There was nothing to print in this design." }, r.files.map((f) => f.bytes.buffer));
      } catch (err) {
        reply({ js3d: "result", id: m.id, ok: false, files: [], error: (err && err.message) || String(err) });
      }
    });
  });
}
