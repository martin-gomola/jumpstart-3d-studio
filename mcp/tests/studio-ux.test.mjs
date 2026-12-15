// Studio UX, accessibility and layout contracts: Mini rack, Components, Printer & settings, AI
// connection and 3D Notes (DESIGN.md).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { after } from "node:test";
import { initAiSetupPanel } from "../browser/ui/ai-status.js";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const templates = read("../browser/ui/templates.css");
const studio = read("../browser/ui/studio.css");
const rack = read("../browser/ui/rack-workspace.jsx");
const controls = read("../browser/ui/controls.jsx");
const panel = read("../browser/ui/template-panel.jsx");
const components = read("../browser/ui/components-workspace.jsx");
const surface = read("../browser/ui/surface-notes.jsx");

const rgb = hex => { const h = hex.slice(1), full = h.length === 3 ? [...h].map(c => c + c).join("") : h; return [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16)); };
const luminance = ([r, g, b]) => [r, g, b].map(v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; })
  .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [hi, lo] = [luminance(rgb(a)), luminance(rgb(b))].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
// The CSS rule body for a selector written exactly as in the file.
const rule = (css, selector) => {
  const at = css.indexOf(`${selector} {`);
  assert.ok(at >= 0, `rule ${selector}`);
  return css.slice(at, css.indexOf("}", at));
};

test("tertiary ink reaches WCAG AA (4.5:1) on every Studio ground in light and dark", () => {
  for (const name of ["--ink-3", "--rm-ink-3"]) {
    const match = new RegExp(`${name}:\\s*light-dark\\((#[0-9a-f]{6}),\\s*(#[0-9a-f]{6})\\)`, "i").exec(templates);
    assert.ok(match, `${name} is a light-dark() pair`);
    assert.deepEqual([match[1], match[2]], ["#636368", "#98989d"], `${name} matches DESIGN.md`);
    for (const ground of ["#fff", "#f5f5f7", "#ececf0"]) assert.ok(contrast(match[1], ground) >= 4.5, `${name} light on ${ground}: ${contrast(match[1], ground).toFixed(2)}`);
    for (const ground of ["#1c1c1e", "#111113"]) assert.ok(contrast(match[2], ground) >= 4.5, `${name} dark on ${ground}: ${contrast(match[2], ground).toFixed(2)}`);
  }
  assert.doesNotMatch(templates, /#86868b|#8d8d92/);
});

test("Mini rack has explicit high contrast roles", () => {
  const roles = rule(templates, ':root[data-ui="contrast"] .ai-setup-panel .rack-manager');
  for (const role of ["--rm-surface: #000", "--rm-ink: #fff", "--rm-stage-a: #000", "--rm-stage-b: #000", "--rm-line: #fff", "--blue: #ffdf57"]) assert.ok(roles.includes(role), role);
  assert.match(templates, /data-ui="contrast"\] \.ai-setup-panel \.rack-manager :is\(\.rm-stage, \.rm-card[^{]*\{[^}]*background: #000; color: #fff; border: 1px solid #fff;/);
  assert.match(templates, /data-ui="contrast"\][^{]*rm-primary[^{]*\{[^}]*background: #ffdf57; color: #000;/);
  assert.match(templates, /data-ui="contrast"\][^{]*:focus-visible \{ outline: 2px solid #35e7ff;/);
  for (const ink of ["#ffdf57", "#fff"]) assert.ok(contrast(ink, "#000") >= 7, `${ink} on black`);
});

test("Hide settings removes the Mini rack sidebar instead of crushing it", () => {
  const hide = '.ai-setup-panel .rack-manager .drawer-work-area[data-sidebar-open="false"] > .rm-side { display: none; }';
  assert.ok(templates.includes(hide));
  // Two classes and an attribute more than `.ai-setup-panel .rack-manager .rm-side`, so it wins.
  assert.ok(templates.includes(".ai-setup-panel .rack-manager .rm-side { display: flex;"));
});

test("the sidebar rail finds Mini rack cards and is never empty", () => {
  assert.match(controls, /querySelectorAll\(":is\(\.drawer-section, \.rm-card\)\[aria-label\]"\)/);
  assert.match(controls, /if \(open \|\| !sections\.length\) return null;/);
  assert.match(controls, /sidebar-rail-letter/);
  assert.match(templates, /:is\(\.ai-drawer-mode,\.standalone-bin,\.printer-settings,\.rack-workspace,\.components-workspace\) \.drawer-work-area\[data-sidebar-open="false"\]/);
  assert.match(templates, /:is\(\.ai-drawer-mode,\.standalone-bin,\.rack-workspace,\.components-workspace\) \.drawer-work-area\[data-sidebar-open="false"\]:has\(> \.sidebar-rail\)/);
});

test("the Mini rack bar, stage and segment rows wrap and stay inside their stage", () => {
  assert.match(rule(templates, ".ai-setup-panel .rack-manager .rm-bar"), /flex-wrap: wrap/);
  const actions = rule(templates, ".ai-setup-panel .rack-manager .rm-bar .rm-actions");
  assert.match(actions, /flex-wrap: wrap/);
  assert.doesNotMatch(templates, /rm-actions \{[^}]*nowrap/);
  assert.match(rule(templates, ".ai-setup-panel .rack-manager .rm-title"), /min-width: 0/);
  assert.ok(templates.includes(".ai-setup-panel .rack-manager .rm-stage { position: relative; overflow: hidden; }"));
  assert.match(rule(templates, ".ai-setup-panel .rack-manager :is(.rm-sides, .rm-pilot-views)"), /flex-wrap: wrap; max-inline-size: calc\(100% - 28px\)/);
  const narrow = templates.slice(templates.lastIndexOf("@container drawer-workspace (width < 52rem)"));
  // The canvas row takes what the view controls and the hint (auto rows) leave inside the stage,
  // and the padded pilot preview scrolls vertically if wrapped controls exceed a short viewport.
  assert.match(narrow, /\.drawer-work-area > \.rm-stage \{ block-size: clamp\(13rem, 36dvh, 18rem\); \}/);
  assert.match(narrow, /\.rm-stage > \.rm-pilot-preview \{ block-size: 100%; min-block-size: 0; overflow-y: auto; \}/);
  assert.match(narrow, /\.rm-stage \.ai-preview-viewer \{ display: grid; grid-template-rows: minmax\(0, 1fr\); grid-auto-rows: auto; block-size: 100%; min-block-size: 0; \}/);
  assert.match(narrow, /\.rm-stage \.ai-preview-canvas \{ block-size: 100%; min-block-size: 0; \}/);
  // Its 58 px top padding stays inside the 100% height it is given.
  assert.match(rule(templates, ".ai-setup-panel .rack-manager .rm-pilot-preview"), /box-sizing: border-box/);
  assert.match(templates, /\.rm-stage:has\(> \.rm-toast\) \.rm-tray-section \{ padding-block-end: 56px; \}/);
  // Collapsed Components feedback occupies its own stage grid row instead of overlapping 3D controls.
  assert.match(templates, /\.components-workspace \.bin-stage:has\(> \.components-collapsed-feedback:has\(> :not\(:empty\)\)\) \{ grid-template-rows: minmax\(0, 1fr\) auto; \}/);
  assert.doesNotMatch(rule(templates, ".components-workspace .components-collapsed-feedback"), /position:\s*absolute/);
});

test("Mini rack controls use one Builder style and categories keep their names", () => {
  assert.match(rack, /className="rm-btn rm-options-toggle"/);
  assert.doesNotMatch(studio, /rm-part-categories button/);
  assert.doesNotMatch(studio, /rm-part-categories[^}]*studio-action/);
  const pressed = rule(templates, ':root .ai-setup-panel .rack-manager .rm-part-categories .rm-btn[aria-pressed="true"]');
  assert.match(pressed, /box-shadow: none/);
  // The count is aria-hidden, so the accessible name is exactly the group title.
  assert.match(rack, />\{group\.title\}<span className="rm-cat-count" aria-hidden="true">\{count\}<\/span><\/button>/);
  assert.match(rack, /on \? `\$\{on\}\/\$\{group\.rows\.length\}` : String\(group\.rows\.length\)/);
});

test("High Contrast keeps the selected category count and the hovered primary readable", () => {
  const forcedWhite = /data-ui="contrast"\] \.ai-setup-panel \.rack-manager :is\(([^)]*)\) \{ color: #fff; \}/.exec(templates);
  assert.ok(forcedWhite, "contrast ink rule");
  assert.doesNotMatch(forcedWhite[1], /rm-cat-count/, "a selected count inherits black on yellow");
  assert.ok(templates.includes('.ai-setup-panel .rack-manager .rm-btn[aria-pressed="true"] .rm-cat-count { color: inherit; }'));
  assert.ok(contrast("#000", "#ffdf57") >= 7);
  const generic = templates.split("\n").find(line => line.includes(".ai-setup-panel button:not(:disabled):not([aria-pressed=\"true\"])"));
  assert.match(generic, /:not\(\.rm-primary\):hover/);
  assert.match(templates, /@media \(hover: hover\) \{ :root\[data-ui="contrast"\] \.ai-setup-panel \.rack-manager button\.rm-btn\.rm-primary:not\(:disabled\):hover \{ border-color: #fff; background: #fff; color: #000; \} \}/);
  assert.ok(contrast("#000", "#fff") >= 7);
});

function fakeElement(extra = {}) {
  const listeners = {};
  return { hidden: true, dataset: {}, inert: false, attributes: {}, listeners,
    addEventListener(type, fn, options) { (listeners[type] ??= []).push({ fn, options }); }, removeEventListener() {},
    dispatchEvent() {}, setAttribute(key, value) { this.attributes[key] = value; }, getAttribute(key) { return this.attributes[key]; },
    focus() {}, querySelector() { return null; }, querySelectorAll() { return []; }, contains(target) { return target === this || target.parent === this; },
    closest() { return null; }, ...extra };
}
function escape(target, prevented = false) {
  return { key: "Escape", target, ctrlKey: false, metaKey: false, defaultPrevented: prevented, stopped: false,
    preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }, stopImmediatePropagation() { this.stopped = true; } };
}

test("Studio's Escape runs after inner handlers and respects defaultPrevented", () => {
  const trigger = fakeElement(), studioPanel = fakeElement(), close = fakeElement(), windowListeners = [];
  const saved = { document: globalThis.document, window: globalThis.window };
  globalThis.document = { getElementById: id => ({ "ai-status": trigger, "ai-setup-panel": studioPanel, "ai-setup-close": close })[id] ?? null, querySelectorAll: () => [] };
  globalThis.window = { addEventListener: (type, fn, options) => windowListeners.push({ type, fn, options }), removeEventListener() {} };
  try {
    const setup = initAiSetupPanel();
    const inside = { parent: studioPanel, closest: () => null }, outside = { closest: () => null };
    const keydown = event => studioPanel.listeners.keydown.forEach(({ fn }) => fn(event));
    setup.open();
    assert.equal(studioPanel.hidden, false);
    // An inner Studio handler consumed Escape: Studio stays open, the key stays in Studio.
    const consumed = escape(inside, true);
    keydown(consumed);
    assert.equal(studioPanel.hidden, false);
    assert.equal(consumed.stopped, true);
    // The window listener does not act on keys from inside Studio.
    for (const { fn } of windowListeners) fn(escape(inside));
    assert.equal(studioPanel.hidden, false);
    // Nothing consumed it: Studio closes on the bubbling key.
    const plain = escape(inside);
    keydown(plain);
    assert.equal(studioPanel.hidden, true);
    assert.equal(plain.defaultPrevented, true);
    // From outside Studio, the window listener closes it.
    setup.open();
    for (const { fn } of windowListeners) fn(escape(outside));
    assert.equal(studioPanel.hidden, true);
    setup.dispose();
  } finally { Object.assign(globalThis, saved); }
});

test("Studio header keeps one surface and the tool catalog summary fills its card", () => {
  assert.doesNotMatch(studio, /data-active-tab="connection"\] \.ai-setup-header/);
  assert.match(rule(studio, "#ai-setup-panel.studio-ui .ai-setup-header"), /background: var\(--studio-surface\)/);
  assert.match(rule(templates, ".ai-tool-catalog summary"), /inline-size: 100%/);
});

test("a collapsed workflow list keeps a visible title outside Mini rack", () => {
  assert.match(panel, /data-workflows-open=\{workflowsOpen\} data-mode=\{mode\}/);
  assert.match(panel, /const \[workflowsOpen, setWorkflowsOpen\] = useState\(false\);/);
  assert.match(panel, /<h3 id="ai-gridfinity-title" className="ai-workflow-heading">\{title\}<\/h3>/);
  const visible = rule(studio, '.studio-ui .ai-generator[data-workflows-open="false"]:not([data-mode="rack"]) .ai-workflow-heading');
  assert.match(visible, /position: static/);
  assert.match(visible, /clip-path: none/);
});

test("Components shows honest size text, the fan readout, a sidebar toggle and repeatable Add", () => {
  assert.doesNotMatch(components, /Waiting for valid dimensions/);
  assert.match(components, /!plan \? "Enter valid dimensions" : current\?\.error \? "Size unavailable" : "Calculating overall size…"/);
  assert.match(components, /\["Square fan size", `\$\{values\.size\} mm`\], \["Hose inside diameter", `\$\{values\.hose\} mm`\]/);
  assert.match(components, /<dl>\{readout\.map/);
  assert.match(components, /<SidebarToggle open=\{sidebarOpen\} controls="components-settings-sidebar"/);
  assert.match(components, /<SidebarRail open=\{sidebarOpen\} sidebar="components-settings-sidebar"/);
  assert.match(components, /className="drawer-work-area" data-sidebar-open=\{String\(sidebarOpen\)\}/);
  // Status and Retry lead the sidebar, as in Standalone bin; with it hidden they move to the stage.
  assert.match(components, /<aside id="components-settings-sidebar" className="drawer-sidebar" aria-label="Component settings">\s*\{sidebarOpen && feedback\("drawer-readout"\)\}/);
  assert.match(components, /\{!sidebarOpen && feedback\("components-collapsed-feedback"\)\}/);
  assert.match(components, /"Component added\. Undo removes it\."/);
  assert.match(components, /hose diameter from 25 to 160 mm/);
  // A new preview builds after Add, so Add is never locked by a past success.
  assert.match(components, /setNotice\(\{ document: getDocument\(\), key \}\); setResult\(null\);/);
  assert.doesNotMatch(components, /\|\| added\}/);
});

test("Printer & settings explains an empty stage", () => {
  assert.match(panel, /\{!enabled && <p className="printer-empty-note">Turn on Use printer area or pick a nozzle preset, then Save settings\./);
  for (const label of ["Usable area", "Baseplate tile", "Max. bin footprint"]) assert.ok(panel.includes(`<dt>${label}</dt>`), label);
});

test("3D Notes puts mark text with the saved marks and can copy every mark", () => {
  const toolbar = surface.slice(surface.indexOf('<div className="notes-surface-toolbar">'), surface.indexOf('<div className="notes-surface-feedback">'));
  assert.doesNotMatch(toolbar.split("</div>\n    {!sidebarOpen")[0], /textField|What should change\?/);
  assert.match(surface, /\{!sidebarOpen && textField && <div className="notes-surface-text-row">\{textField\}<\/div>\}/);
  assert.match(surface, /<h3 id="notes-saved-marks-title">[^\n]*\n\s*\{sidebarOpen && textField\}/);
  assert.match(surface, /\{notes\.length > 0 && !selectedNote && <button[^>]*studio-primary[^>]*onClick=\{\(\) => void copyForAI\(notes\)\}>Copy all marks for AI<\/button>\}/);
  assert.match(surface, /sectionNoteHandover\(\{ model, section: SURFACE_NOTE_VIEW, notes: list \}\)/);
  assert.match(surface, />Copy for AI<\/button>/);
  assert.match(surface, /"Copied for AI\."/);
});

test("new copy and styles keep DESIGN.md rules", () => {
  for (const source of [rack, components, surface, panel]) assert.doesNotMatch(source, /<select|—|–/);
  assert.doesNotMatch(templates.slice(templates.indexOf("/* Part categories: one Builder state.")), /border-(left|right|top|bottom|inline-start|inline-end|block-start|block-end):/);
});

// Mounted behaviour: the production components, bundled with the pinned React, rendered into a
// minimal DOM. It does what React DOM and these components touch: tree edits, attributes, focus
// (a removed focused node drops focus to body, as browsers do), event capture and bubbling, and
// the few selectors the components query.
// ponytail: hand-rolled DOM, not jsdom; extend it if a component starts using more of the DOM.
function splitTop(text, separator) {
  const parts = []; let depth = 0, quote = null, start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) { if (c === "\\") i++; else if (c === quote) quote = null; }
    else if (c === '"' || c === "'") quote = c;
    else if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (c === separator && !depth) { parts.push(text.slice(start, i)); start = i + 1; }
  }
  return [...parts, text.slice(start)].map(part => part.trim()).filter(Boolean);
}
function matchCompound(el, selector) {
  const token = /^(?:([a-z][\w-]*)|#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:="((?:[^"\\]|\\.)*)")?\]|:(not|is)\(|:(disabled))/i;
  for (let rest = selector; rest;) {
    const m = token.exec(rest);
    if (!m) throw new Error(`Unsupported selector ${selector}`);
    if (m[6]) {
      let depth = 1, i = m[0].length;
      for (; depth; i++) depth += rest[i] === "(" ? 1 : rest[i] === ")" ? -1 : 0;
      if ((m[6] === "not") === matches(el, rest.slice(m[0].length, i - 1))) return false;
      rest = rest.slice(i); continue;
    }
    if (m[1] && el.localName !== m[1].toLowerCase()) return false;
    if (m[2] && el.getAttribute("id") !== m[2]) return false;
    if (m[3] && !(el.getAttribute("class") ?? "").split(/\s+/).includes(m[3])) return false;
    if (m[4] && (!el.hasAttribute(m[4]) || m[5] !== undefined && el.getAttribute(m[4]) !== m[5].replace(/\\(.)/g, "$1"))) return false;
    if (m[7] && !el.hasAttribute("disabled")) return false;
    rest = rest.slice(m[0].length);
  }
  return true;
}
function matches(el, list) {
  return splitTop(list, ",").some(selector => {
    const parts = splitTop(selector, " ");
    if (!matchCompound(el, parts.at(-1))) return false;
    let i = parts.length - 2;
    for (let up = el.parentNode; i >= 0 && up?.nodeType === 1; up = up.parentNode) if (matchCompound(up, parts[i])) i--;
    return i < 0;
  });
}
class FakeNode {
  constructor(doc) { this.ownerDocument = doc; this.childNodes = []; this.parentNode = null; this.listeners = {}; }
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild() { return this.childNodes.at(-1) ?? null; }
  get nextSibling() { const list = this.parentNode?.childNodes; return list?.[list.indexOf(this) + 1] ?? null; }
  get textContent() { return this.nodeType === 3 ? this.nodeValue : this.childNodes.map(child => child.textContent).join(""); }
  set textContent(text) { [...this.childNodes].forEach(child => this.removeChild(child)); if (text) this.appendChild(this.ownerDocument.createTextNode(String(text))); }
  appendChild(node) { return this.insertBefore(node, null); }
  insertBefore(node, ref) {
    node.parentNode?.removeChild(node);
    this.childNodes.splice(ref ? this.childNodes.indexOf(ref) : this.childNodes.length, 0, node);
    node.parentNode = this; return node;
  }
  removeChild(node) {
    this.childNodes.splice(this.childNodes.indexOf(node), 1); node.parentNode = null;
    const doc = this.ownerDocument ?? this;
    if (node.contains(doc.activeElement)) doc.activeElement = doc.body;
    return node;
  }
  remove() { this.parentNode?.removeChild(this); }
  contains(node) { for (; node; node = node.parentNode) if (node === this) return true; return false; }
  getRootNode() { let node = this; while (node.parentNode) node = node.parentNode; return node; }
  addEventListener(type, fn, options) { (this.listeners[type] ??= []).push({ fn, capture: options === true || !!options?.capture }); }
  removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] ?? []).filter(entry => entry.fn !== fn); }
  querySelectorAll(selector) {
    const found = [], walk = node => node.childNodes.forEach(child => { if (child.nodeType === 1) { if (matches(child, selector)) found.push(child); walk(child); } });
    walk(this); return found;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  getElementById(id) { return this.querySelector(`#${id}`); }
}
class FakeElement extends FakeNode {
  constructor(doc, tag, namespaceURI) {
    super(doc); this.nodeType = 1; this.localName = tag.toLowerCase(); this.nodeName = this.tagName = tag.toUpperCase();
    this.namespaceURI = namespaceURI; this.attributes = new Map(); this.innerHTML = "";
    this.style = { setProperty() {}, removeProperty() {} };
  }
  setAttribute(name, value) { this.attributes.set(name.toLowerCase(), String(value)); }
  setAttributeNS(_, name, value) { this.setAttribute(name, value); }
  getAttribute(name) { return this.attributes.get(name.toLowerCase()) ?? null; }
  hasAttribute(name) { return this.attributes.has(name.toLowerCase()); }
  removeAttribute(name) { this.attributes.delete(name.toLowerCase()); }
  get id() { return this.getAttribute("id") ?? ""; }
  get tabIndex() { return Number(this.getAttribute("tabindex") ?? -1); }
  set tabIndex(value) { this.setAttribute("tabindex", value); }
  closest(selector) { for (let node = this; node?.nodeType === 1; node = node.parentNode) if (matches(node, selector)) return node; return null; }
  focus() { this.ownerDocument.activeElement = this; }
  blur() { this.ownerDocument.activeElement = this.ownerDocument.body; }
  scrollIntoView() {}
}
class FakeDocument extends FakeNode {
  constructor() {
    super(null); this.nodeType = 9; this.nodeName = "#document";
    this.documentElement = this.appendChild(this.createElement("html"));
    this.body = this.documentElement.appendChild(this.createElement("body"));
    this.activeElement = this.body;
  }
  createElement(tag) { return new FakeElement(this, tag, "http://www.w3.org/1999/xhtml"); }
  createElementNS(namespaceURI, tag) { return new FakeElement(this, tag, namespaceURI); }
  createTextNode(text) { const node = new FakeNode(this); node.nodeType = 3; node.nodeName = "#text"; node.nodeValue = text; return node; }
}
// Capture from the top down, then bubble from the target up; React listens on its root.
function fire(target, type, init = {}) {
  const event = { type, target, bubbles: true, cancelable: true, defaultPrevented: false, timeStamp: Date.now(), ...init,
    preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }, stopImmediatePropagation() { this.stopped = true; } };
  const path = [];
  for (let node = target; node; node = node.parentNode) path.push(node);
  for (const [nodes, capture] of [[[...path].reverse(), true], [path, false]]) for (const node of nodes) {
    event.currentTarget = node;
    for (const entry of node.listeners[type] ?? []) if (entry.capture === capture) entry.fn.call(node, event);
    if (event.stopped) return event;
  }
  return event;
}
const settle = async (ms = 0) => { for (let i = 0; i < 5; i++) await new Promise(resolve => setTimeout(resolve, ms)); };
// Identity checks on nodes: assert.equal would try to print React's fiber graph on failure.
const same = (actual, expected, message) => assert.ok(actual === expected, message);
const byText = (root, selector, text) => root.querySelectorAll(selector).find(node => node.textContent === text) ?? null;

let kit, kitDir;
after(async () => {
  if (!kitDir) return;
  const { rm } = await import("node:fs/promises");
  await rm(kitDir, { recursive: true, force: true });
});
async function mountKit() {
  if (kit) return kit;
  const { build } = await import("esbuild");
  const { reactBuildOptions } = await import("../../react-build.mjs");
  const { mkdtemp, writeFile } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { fileURLToPath, pathToFileURL } = await import("node:url");
  const doc = new FakeDocument();
  class HTMLIFrameElement {}
  const storage = new Map();
  Object.assign(globalThis, {
    document: doc, window: { document: doc, HTMLIFrameElement, event: undefined, addEventListener() {}, removeEventListener() {} },
    HTMLIFrameElement, CSS: { escape: text => text.replace(/["\\]/g, "\\$&") },
    fetch: async () => ({ ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer }),
  });
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)), removeItem: key => storage.delete(key) } });
  const root = fileURLToPath(new URL("../..", import.meta.url));
  const entry = `export { createRoot } from "react-dom/client"; export { createElement } from "react";
    export { RackWorkspace } from "./mcp/browser/ui/rack-workspace.jsx"; export { ComponentsWorkspace } from "./mcp/browser/ui/components-workspace.jsx";`;
  const bundle = await build({ stdin: { contents: entry, resolveDir: root }, bundle: true, format: "esm", write: false, logLevel: "silent", ...reactBuildOptions(root) });
  kitDir = await mkdtemp(join(tmpdir(), "studio-ux-"));
  const file = join(kitDir, "kit.mjs");
  await writeFile(file, bundle.outputFiles[0].text);
  kit = { ...(await import(pathToFileURL(file).href)), doc };
  return kit;
}
async function mount(Component, props) {
  const { createRoot, createElement, doc } = await mountKit();
  const container = doc.body.appendChild(doc.createElement("div"));
  const root = createRoot(container);
  root.render(createElement(Component, props));
  await settle();
  return { container, unmount: () => { root.unmount(); container.remove(); } };
}
const deferred = () => { let resolve, reject; const promise = new Promise((done, fail) => { resolve = done; reject = fail; }); return { promise, resolve, reject }; };
const ONE_PIECE = { meshValidation: { valid: true, triangleCount: 12, boundaryEdges: 0, nonManifoldEdges: 0, inconsistentWindingEdges: 0, disconnectedComponents: 1, bounds: { dimensions: [10, 10, 10] } } };
const emptyDocument = { id: "studio-ux", bodies: [], builderRecipes: [] };
function rackProps(previews) {
  return { hidden: false, getRevision: () => 0, getDocument: () => emptyDocument, subscribe: () => () => {}, removeBodies() {}, openSectionNotes() {},
    createPreviewView: () => ({ element: globalThis.document.createElement("canvas"), dispose() {} }),
    request: async action => {
      if (action === "preview_model") { const next = deferred(); previews.push(next); return next.promise; }
      if (action === "inspect_geometry") return ONE_PIECE;
      throw new Error(`Unexpected ${action}`);
    } };
}
const rackPreview = id => ({ valid: true, previewId: id, document: { id: "studio-ux" }, revision: 0, bodies: [{ id: "body", name: "Part", volume: 1000, area: 600 }], rebuild: null });

test("Escape in an active Mini rack preview clears it, returns focus to the drawing and keeps Studio open", async () => {
  const previews = [], { container, unmount } = await mount((await mountKit()).RackWorkspace, rackProps(previews));
  try {
    fire(byText(container, "button.rm-btn", "Preview rack"), "click");
    await settle();
    previews.shift().resolve(rackPreview("rack-1"));
    await settle();
    const back = byText(container, "button", "Back to rack");
    assert.ok(back, "the rack preview is on the stage");
    same(container.querySelector(".rm-overview"), null, "the drawing is replaced by the preview");
    back.focus();
    // Escape from the Back button: the overview's own key handler is not mounted while a preview shows.
    const first = fire(back, "keydown", { key: "Escape" });
    await settle();
    assert.equal(first.defaultPrevented, true, "Studio's Escape handler sees the key as handled");
    same(byText(container, "button", "Back to rack"), null, "Escape clears the preview");
    const overview = container.querySelector(".rm-overview");
    assert.ok(overview);
    same(globalThis.document.activeElement, overview,"focus goes back to the drawing, not body");
    // Nothing left to clear: the next Escape bubbles on and closes Studio.
    const second = fire(overview, "keydown", { key: "Escape" });
    assert.equal(second.defaultPrevented, false);
  } finally { unmount(); }
});

test("a Mini rack preview dismissed before it resolves never reaches the stage", async () => {
  const previews = [], { container, unmount } = await mount((await mountKit()).RackWorkspace, rackProps(previews));
  try {
    // Pick a part and let its preview arrive.
    fire(container.querySelector("button.rm-part-open"), "click");
    await settle();
    previews.shift().resolve(rackPreview("part-1"));
    await settle();
    assert.ok(byText(container, "button", "Back to rack"), "the part preview is on the stage");
    // The whole rack starts building, then Escape from the focusable drawing clears the pick before it arrives.
    fire(byText(container, "button.rm-btn", "Preview rack"), "click");
    await settle();
    const overview = container.querySelector(".rm-overview");
    overview.focus();
    const escape = fire(overview, "keydown", { key: "Escape" });
    assert.equal(escape.defaultPrevented, true);
    previews.shift().resolve(rackPreview("rack-late"));
    await settle();
    same(byText(container, "button", "Back to rack"), null, "the late rack preview stays off the stage");
    assert.ok(container.querySelector(".rm-overview"));
    // A part preview cleared by Escape while it builds is dropped too, even if it rejects late.
    fire(container.querySelector("button.rm-part-open"), "click");
    await settle();
    const overview2 = container.querySelector(".rm-overview");
    overview2.focus();
    assert.equal(fire(overview2, "keydown", { key: "Escape" }).defaultPrevented, true);
    previews.shift().reject(new Error("late failure"));
    await settle();
    same(byText(container, "button", "Back to rack"), null, "the late part preview stays off the stage");
    assert.doesNotMatch(container.textContent, /late failure/, "a dismissed preview never publishes a late error");
  } finally { unmount(); }
});

test("a sidebar rail button opens its section and moves keyboard focus into it", async () => {
  const { RackWorkspace, ComponentsWorkspace } = await mountKit();
  // A section with controls: focus lands on its first enabled control.
  const components = await mount(ComponentsWorkspace, { active: false, hidden: false, printArea: null, request: async () => { throw new Error("offline"); },
    subscribe: () => () => {}, getDocument: () => emptyDocument, getRevision: () => 0, createPreviewView() { throw new Error("no view"); } });
  try {
    fire(components.container.querySelector(".sidebar-toggle"), "click");
    await settle();
    const rail = components.container.querySelector('.sidebar-rail-item[aria-label="Show Parameters"]');
    rail.focus();
    fire(rail, "click"); // Enter on a focused button activates it with a click
    await settle();
    const parameters = components.container.querySelector('.drawer-section[aria-label="Parameters"]');
    same(components.container.querySelector(".sidebar-rail"), null, "the rail is gone with the sidebar open");
    same(globalThis.document.activeElement, parameters.querySelector("button"), "focus is on the first fan size");
  } finally { components.unmount(); }
  // A section with nothing to focus: the section itself takes focus, without joining the tab order.
  const rackPanel = await mount(RackWorkspace, rackProps([]));
  try {
    fire(rackPanel.container.querySelector(".sidebar-toggle"), "click");
    await settle();
    const rail = rackPanel.container.querySelector('.sidebar-rail-item[aria-label="Show Selection"]');
    rail.focus();
    fire(rail, "click");
    await settle();
    const selection = rackPanel.container.querySelector('.rm-card[aria-label="Selection"]');
    same(globalThis.document.activeElement, selection, "focus is on the Selection card");
    assert.equal(selection.getAttribute("tabindex"), "-1");
  } finally { rackPanel.unmount(); }
});

test("Components with settings hidden keeps exactly one status and Retry preview on the stage", async () => {
  const { ComponentsWorkspace } = await mountKit();
  let calls = 0;
  const { container, unmount } = await mount(ComponentsWorkspace, { active: true, hidden: false, printArea: null,
    request: async () => { calls++; throw new Error("Preview failed."); },
    subscribe: () => () => {}, getDocument: () => emptyDocument, getRevision: () => 0, createPreviewView() { throw new Error("no view"); } });
  try {
    await settle(60);
    const sidebar = container.querySelector("#components-settings-sidebar");
    assert.equal(container.querySelectorAll('[role="status"]').length, 1);
    assert.ok(sidebar.contains(container.querySelector("#component-status")), "with the sidebar open, the status leads it");
    fire(container.querySelector(".sidebar-toggle"), "click");
    await settle();
    const statuses = container.querySelectorAll('[role="status"]');
    assert.equal(statuses.length, 1, "one status for Playwright strict getByRole");
    assert.equal(container.querySelectorAll("#component-status").length, 1);
    const [status] = statuses;
    assert.equal(status.id, "component-status");
    assert.equal(status.textContent, "Preview failed.");
    assert.ok(!sidebar.contains(status), "not inside the hidden sidebar");
    assert.ok(status.closest(".bin-stage.drawer-stage .components-collapsed-feedback"), "on the visible stage");
    const retry = byText(container.querySelector(".bin-stage"), "button", "Retry preview");
    assert.ok(retry, "Retry stays reachable");
    const before = calls;
    fire(retry, "click");
    await settle(60);
    assert.ok(calls > before, "Retry builds the preview again");
  } finally { unmount(); }
});
