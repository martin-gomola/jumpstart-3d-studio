// The Rack builder's colours reach WCAG AA, and its copy keeps the honest labels (DESIGN.md).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const css = readFileSync(new URL("../browser/ui/rack-builder.css", import.meta.url), "utf8");
const jsx = readFileSync(new URL("../browser/ui/rack-builder-page.jsx", import.meta.url), "utf8");

// A variable's light and dark values from `--name: light-dark(a, b)`.
function pair(name) {
  const match = new RegExp(`${name}:\\s*light-dark\\((#[0-9a-f]{3,6}),\\s*(#[0-9a-f]{3,6})\\)`, "i").exec(css);
  assert.ok(match, `${name} is a light-dark() pair`);
  return { light: match[1], dark: match[2] };
}
const rgb = hex => { const h = hex.slice(1), full = h.length === 3 ? [...h].map(c => c + c).join("") : h; return [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16)); };
const luminance = ([r, g, b]) => [r, g, b].map(v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; })
  .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const over = ([r, g, b, alpha], base) => [r, g, b].map((v, i) => v * alpha + base[i] * (1 - alpha));

test("tertiary ink reaches 4.5:1 on cards and the page in both themes", () => {
  const ink = pair("--ink-3"), surface = pair("--surface"), bg = pair("--bg");
  for (const theme of ["light", "dark"]) for (const ground of [surface, bg]) {
    const ratio = contrast(rgb(ink[theme]), rgb(ground[theme]));
    assert.ok(ratio >= 4.5, `${theme} --ink-3 ${ink[theme]} on ${ground[theme]}: ${ratio.toFixed(2)}`);
  }
});

test("the green chip's text reaches 4.5:1 on its tint", () => {
  const ink = pair("--chip-ink"), surface = pair("--surface");
  const tint = /\.chip\s*\{[^}]*background:\s*rgba\((\d+),\s*(\d+),\s*(\d+),\s*([.\d]+)\)/.exec(css);
  assert.ok(tint, ".chip has an rgba() tint");
  const chip = over(tint.slice(1).map(Number), rgb(surface.light));
  const ratio = contrast(rgb(ink.light), chip);
  assert.ok(ratio >= 4.5, `light --chip-ink ${ink.light} on the chip: ${ratio.toFixed(2)}`);
});

// The stage gradient's darker end, light theme: the hardest ground for text drawn on the stage.
test("warning chip text reaches 4.5:1 over the stage", () => {
  const ink = pair("--warn-ink"), stage = pair("--stage-b");
  const tint = /\.chip\.warn\s*\{[^}]*background:\s*rgba\((\d+),\s*(\d+),\s*(\d+),\s*([.\d]+)\)/.exec(css);
  assert.ok(tint, ".chip.warn has an rgba() tint");
  assert.match(css, /\.chip\.warn\s*\{[^}]*color:\s*var\(--warn-ink\)/);
  assert.match(css, /\.note\.warn\s*\{[^}]*color:\s*var\(--warn-ink\)/);
  for (const ground of [stage.light, pair("--surface").light]) {
    const ratio = contrast(rgb(ink.light), over(tint.slice(1).map(Number), rgb(ground)));
    assert.ok(ratio >= 4.5, `light --warn-ink ${ink.light} on the chip over ${ground}: ${ratio.toFixed(2)}`);
  }
});

test("the selected shelf label reaches 4.5:1 over the stage", () => {
  assert.match(css, /\.rack \.lbl\.sel b\s*\{[^}]*color:\s*var\(--blue-ink\)/);
  const ink = pair("--blue-ink"), stage = { a: pair("--stage-a"), b: pair("--stage-b") };
  for (const theme of ["light", "dark"]) for (const ground of [stage.a[theme], stage.b[theme]]) {
    const ratio = contrast(rgb(ink[theme]), rgb(ground));
    assert.ok(ratio >= 4.5, `${theme} --blue-ink ${ink[theme]} on ${ground}: ${ratio.toFixed(2)}`);
  }
});

test("unused devices are not dimmed", () => {
  assert.doesNotMatch(css, /\.row\.off[^{]*\{[^}]*opacity/);
});

test("the page has one honest call to action and no filler copy", () => {
  assert.doesNotMatch(jsx, /Test prints/);
  assert.equal(jsx.match(/onClick=\{openInCad\}/g)?.length, 1);
  assert.doesNotMatch(jsx, /Updated just now/);
  assert.doesNotMatch(jsx, /Tap \+ to add/);
});

test("the selection and overview cards collapse by default on the Parts tab", () => {
  assert.equal(jsx.match(/className="card inspector-section"[^>]*open=\{tab !== "parts"\}/g)?.length, 2);
  assert.equal(jsx.match(/<summary>[\s\S]*?<\/summary>/g)?.length >= 2, true);
  assert.match(css, /\.inspector-section > summary:focus-visible/);
});

test("every starting point in the Rack builder's library is a rack that fits the 4U columns", async () => {
  const { RACK_PRESETS, planRack, readRackRecipe } = await import("../shared/minirack.js");
  assert.ok(RACK_PRESETS.length >= 3);
  for (const preset of RACK_PRESETS) {
    assert.ok(readRackRecipe({ stack: preset.stack }), `${preset.id} reads as a recipe`);
    const plan = planRack({ stack: preset.stack });
    assert.deepEqual(plan.errors, [], preset.id);
    assert.equal(plan.height, 4, `${preset.id} fits 4U`);
  }
});

test("the picked shelf's actions float on the stage and the views sit in the stage's bar", () => {
  assert.match(jsx, /className="shelf-tools" role="toolbar"/);
  assert.match(jsx, /className="stage-bar"[\s\S]*aria-label="View"/);
  assert.ok(!/<header className="bar">[\s\S]*aria-label="View"[\s\S]*<\/header>/.test(jsx), "no view switcher in the top bar");
});
