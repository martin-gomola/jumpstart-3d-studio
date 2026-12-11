// Rendered checks for the Rack builder at /rack: layout, keyboard, contrast, tabs, drag and phone.
// Run with: node mcp/tests/rack-builder-ui.live.mjs (it builds the site first).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));
execFileSync(process.execPath, ["build.mjs"], { cwd: root, stdio: "inherit" });
// A sandbox can point this at a cache that does not exist; Playwright then finds no Chromium.
if (process.env.PLAYWRIGHT_BROWSERS_PATH && !existsSync(process.env.PLAYWRIGHT_BROWSERS_PATH)) delete process.env.PLAYWRIGHT_BROWSERS_PATH;
const { chromium } = await import("playwright").catch(() => import("@playwright/test"));

const site = join(root, "build", "site");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".css": "text/css", ".json": "application/json" };
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  const file = path === "/" || path === "/rack" ? "rack.html" : normalize(path).replace(/^[/\\]+/, "");
  try { const body = await readFile(join(site, file)); res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const url = `http://127.0.0.1:${server.address().port}/rack`;

const errors = [];
const watch = page => {
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", error => errors.push(error.message));
};
const box = (page, selector) => page.locator(selector).first().evaluate(el => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height }; });
const view = (page, name) => page.locator(".bar .seg button", { hasText: new RegExp(`^${name}$`) }).click();
const tab = (page, name) => page.getByRole("tab", { name }).click();
// WCAG contrast of an element's text on the nearest opaque background behind it.
const contrastOf = (page, selector) => page.locator(selector).first().evaluate(el => {
  const parse = s => (s.match(/[\d.]+/g) ?? []).map(Number);
  let ground = el, bg;
  while (ground) { bg = parse(getComputedStyle(ground).backgroundColor); if (bg.length === 3 || bg[3] === 1) break; ground = ground.parentElement; }
  if (!ground) bg = parse(getComputedStyle(document.documentElement).backgroundColor);
  const lum = ([r, g, b]) => [r, g, b].map(v => { const c = v / 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }).reduce((s, c, i) => s + c * [.2126, .7152, .0722][i], 0);
  const [a, b] = [lum(parse(getComputedStyle(el).color)), lum(bg)].sort((x, y) => y - x);
  return (a + .05) / (b + .05);
});
const TEXT = [".inspect-sub", ".stat span", ".card h2 small", ".meter-row", ".group", ".row .t span", ".note", ".stage-head .chip"];

const browser = await chromium.launch();
try {
  // Desktop
  const desk = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await desk.newPage(); watch(page);
  await page.goto(url);
  await page.waitForSelector(".rack svg");

  // The Parts tab gets the inspector's height; native summaries keep both readouts reachable.
  const inspectorSections = page.locator(".inspector-section");
  assert.equal(await inspectorSections.count(), 2);
  assert.equal(await page.locator(".inspector-section[open]").count(), 2);
  await page.getByRole("tab", { name: /^Parts/ }).click();
  assert.equal(await page.locator(".inspector-section[open]").count(), 0);
  assert.equal(await page.getByText("Parts to print").isVisible(), true);
  await inspectorSections.first().locator("summary").focus();
  await page.keyboard.press("Enter");
  assert.equal(await inspectorSections.first().evaluate(el => el.open), true, "the selected part opens from the keyboard");
  await page.getByRole("tab", { name: "Rack settings" }).click();
  assert.equal(await page.locator(".inspector-section[open]").count(), 2);

  // DC2: one primary action, in the top bar.
  assert.equal(await page.locator("button.btn.primary").count(), 1);
  assert.equal(await page.locator(".bar button.btn.primary").count(), 1);
  assert.equal(await page.getByText("Test prints").count(), 0);

  // DC5: a truthful chip, a bullet graph, labelled KPIs, no filler.
  // The default rack: 66 W worst case on a 70 W supply, over the 80 % line.
  assert.equal(await page.locator(".stage-head .chip").textContent(), "Fits · 4 W power headroom");
  assert.equal(await page.locator(".stage-head .chip").getAttribute("class"), "chip warn");
  assert.equal(await page.locator(".meter .note:not(.warn)", { hasText: /^Set the LRS-75-5 V\.ADJ trimmer/ }).count(), 1);
  assert.equal(await page.locator(".legend").count(), 0);
  assert.equal(await page.locator(".bullet .mark").count(), 2);
  // The marks sit at 80 % and 100 % of the supply on a scale to the larger of 110 % of it and the worst case.
  const marks = await page.evaluate(() => {
    const track = document.querySelector(".bullet").getBoundingClientRect();
    const supply = Number(document.querySelectorAll(".stat b span")[1].textContent), worst = Number(/(\d+) W worst/.exec(document.querySelector(".readout").textContent)[1]);
    const span = Math.max(supply * 1.1, worst);
    return [...document.querySelectorAll(".bullet .mark")].map((m, i) => { const r = m.getBoundingClientRect(); return { at: (r.left + r.right) / 2 - track.left, want: [.8, 1][i] * supply / span * track.width }; });
  });
  for (const { at, want } of marks) assert.ok(Math.abs(at - want) < 1.5, `mark at ${at} px, want ${want} px`);
  assert.match(await page.locator(".readout").textContent(), /^(\d+ W busy · \d+ W worst · \d+ W left|Over by \d+ W|No supply)$/);
  assert.match(await page.locator(".card", { has: page.locator(".meter") }).locator("h2 small").textContent(), /^(\d+% worst-case|No 5 V supply)$/);
  assert.deepEqual(await page.locator(".stat > span").allTextContents(), ["Rack space", "5 V supply", "AC outlets"]);
  assert.equal(await page.locator(".stat b").first().evaluate(el => getComputedStyle(el).fontVariantNumeric), "tabular-nums");
  assert.equal(await page.getByText("Updated just now").count(), 0);
  assert.equal(await page.getByText("Tap + to add").count(), 0);

  // DC1, Front 4U: the drawing clears the head and the captions clear the hint.
  const flat = async label => {
    const head = await box(page, ".stage-head"), rack = await box(page, ".rack svg"), cap = await box(page, ".rack .cap"), hint = await box(page, ".hint");
    assert.ok(head.bottom < rack.top, `${label}: head ${head.bottom} overlaps rack ${rack.top}`);
    assert.ok(cap.bottom + 12 <= hint.top, `${label}: caption ${cap.bottom} meets hint ${hint.top}`);
  };
  await flat("Front 4U");
  assert.match(await page.locator(".hint").textContent(), /Delete/);

  // DC4: unused devices (the default rack has no Mac Mini) stay readable; text reaches 4.5:1 in light mode.
  assert.ok(await page.locator(".row.off").count() > 0, "the default rack has unused devices");
  for (const selector of [".row.off", ".row.off .t b"]) assert.deepEqual([...new Set(await page.locator(selector).evaluateAll(els => els.map(el => getComputedStyle(el).opacity)))], ["1"], selector);
  for (const selector of TEXT) assert.ok(await contrastOf(page, selector) >= 4.5, `light ${selector}`);

  // DC1, 3D 4U: the caption sits under the turned cube.
  const cubeClear = async label => {
    await view(page, "3D");
    await page.waitForSelector(".scene .face");
    const cubeBottom = await page.evaluate(() => Math.max(...[...document.querySelectorAll(".scene .face, .scene .box3d i")].map(el => el.getBoundingClientRect().bottom)));
    const cap = await box(page, ".rack .cap");
    assert.ok(cubeBottom < cap.top, `${label}: cube ${cubeBottom} under caption ${cap.top}`);
    assert.match(await page.locator(".hint").textContent(), /Drag to turn/);
  };
  await cubeClear("3D 4U");
  // DC3: Delete does nothing outside the Front view.
  const shelves = async () => (await page.evaluate(() => JSON.parse(localStorage.getItem("jumpstart3d.rackBuilder")).stack.length));
  const before = await shelves();
  await page.locator(".stage-head h1").click();
  await page.keyboard.press("Delete");
  assert.equal(await shelves(), before);
  await view(page, "Left");
  assert.match(await page.locator(".hint").textContent(), /Switch to Front/);

  // Dark mode: the same text still reaches 4.5:1.
  await page.getByRole("button", { name: "Switch light or dark" }).click();
  await view(page, "Front");
  for (const selector of TEXT) assert.ok(await contrastOf(page, selector) >= 4.5, `dark ${selector}`);
  await page.getByRole("button", { name: "Switch light or dark" }).click();

  // DC6: one task card at a time under the selection and the overview.
  const asideOrder = await page.locator("aside > *:visible").evaluateAll(els => els.map(el => el.getAttribute("role") ?? el.querySelector("h2")?.textContent ?? ""));
  assert.equal(asideOrder[2], "tablist");
  assert.match(asideOrder[1], /^Overview/);
  for (const [name, panel] of [["Devices", "#panel-devices"], ["Build", "#panel-build"], [/^Parts \(\d+\)$/, "#panel-parts"]]) {
    await tab(page, name);
    assert.equal(await page.getByRole("tab", { name }).getAttribute("aria-selected"), "true");
    assert.equal(await page.locator("[role=tabpanel]:visible").count(), 1);
    assert.ok(await page.locator(panel).isVisible());
    const aside = await box(page, "aside");
    assert.ok(aside.height < 1500, `${panel}: sidebar ${aside.height} px`);
  }
  // Parts: poses without "print", in their own column.
  for (const g of await page.locator("#panel-parts summary").all()) if (!(await g.evaluate(el => el.parentElement.open))) await g.click();
  const poses = await page.locator("#panel-parts .bom li em").allTextContents();
  assert.ok(poses.length > 0 && poses.every(t => !/^print /.test(t)), poses.join("|"));
  const collide = await page.locator("#panel-parts .bom li").evaluateAll(lis => lis.filter(li => {
    const kids = [...li.children].map(el => el.getBoundingClientRect());
    return kids.length > 1 && kids.some((a, i) => kids.some((b, j) => i < j && a.right > b.left + .5 && b.right > a.left + .5 && a.bottom > b.top + .5 && b.bottom > a.top + .5));
  }).length);
  assert.equal(collide, 0);
  // Build: colour names on the group headings, one filament count, the magnets hint.
  await tab(page, "Build");
  assert.deepEqual(await page.locator("#panel-build .group.split span").allTextContents().then(t => t.length), 3);
  assert.match(await page.locator("#panel-build .group.split").first().textContent(), /^Body color(Black|White|Gray|Red|Orange|Yellow|Green|Blue)$/);
  assert.ok(await page.locator("#panel-build .note", { hasText: /^\d+ filaments?$/ }).count() === 1);
  // Every wall is a list of panels, each with its own height and mount; the back's port panel has its own choice.
  assert.ok(await page.locator("#panel-build .panel-row").count() >= 3); // left, right and back, each with its mount
  assert.ok(await page.locator(`#panel-build [aria-label^="back panel"][aria-label$="mount"]`).count() >= 1);
  assert.ok(await page.locator('#panel-build [aria-label="Back port panel"]').isVisible());
  // Desktop: scrolling the Build panel to its last controls leaves the Overview in view.
  await page.locator("#panel-build .group", { hasText: /^Material$/ }).scrollIntoViewIfNeeded();
  await page.locator("#panel-build .seg", { hasText: "PETG" }).hover();
  await page.mouse.wheel(0, 2000);
  await page.waitForTimeout(200);
  assert.ok(await page.locator("#panel-build").evaluate(el => el.scrollTop > 0), "the Build panel scrolls on its own");
  assert.ok(await page.locator("#panel-build .seg", { hasText: "PETG" }).isVisible());
  const overview = await box(page, ".card:has(.meter)");
  assert.ok(overview.top >= 0 && overview.bottom <= 900, `Overview at ${overview.top} to ${overview.bottom} px`);
  const material = await box(page, "#panel-build .seg:has-text('PETG')");
  assert.ok(material.bottom <= 900, `Material controls at ${material.bottom} px`);

  // DC1: only 4U prints on a 25 cm bed, so 6U stays off.
  assert.ok(await page.locator("#panel-build .seg button", { hasText: /^6U$/ }).isDisabled());
  await view(page, "Front");

  // DC3: keyboard. Tab reaches a shelf; Enter selects; ArrowUp moves it and keeps focus; Delete removes it.
  await page.locator(".bar .crumb").click();
  let focused = null;
  for (let i = 0; i < 40 && !focused; i++) { await page.keyboard.press("Tab"); focused = await page.evaluate(() => document.activeElement?.matches(".lbl:not(.free)") ? document.activeElement.dataset.slot : null); }
  assert.ok(focused !== null, "Tab reaches a shelf");
  assert.equal(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), "solid");
  await page.keyboard.press("Enter");
  assert.equal(await page.locator(`.lbl[data-slot="${focused}"]`).getAttribute("aria-pressed"), "true");
  const name = await page.locator(`.lbl[data-slot="${focused}"] b`).textContent();
  await page.keyboard.press("ArrowUp");
  const moved = await page.evaluate(() => ({ slot: document.activeElement.dataset.slot, name: document.activeElement.querySelector("b").textContent }));
  assert.equal(moved.slot, String(Number(focused) + 1));
  assert.equal(moved.name, name);
  await page.keyboard.press("ArrowDown");
  const back = await page.evaluate(() => ({ slot: document.activeElement.dataset.slot, name: document.activeElement.querySelector("b").textContent }));
  assert.deepEqual(back, { slot: focused, name });
  await page.keyboard.press("ArrowUp");
  const count = await shelves();
  // Delete leaves the rack alone while a button has the focus.
  await page.getByRole("tab", { name: "Build" }).focus();
  for (const key of ["Delete", "Backspace"]) await page.keyboard.press(key);
  assert.equal(await shelves(), count);
  await page.locator(`.lbl[data-slot="${moved.slot}"]`).focus();
  await page.keyboard.press("Delete");
  assert.equal(await shelves(), count - 1);
  // Space on the slot that opened selects it and shows what can fill it.
  await page.locator(".lbl.free").focus();
  await page.keyboard.press(" ");
  assert.equal(await page.locator(".lbl.free").getAttribute("aria-pressed"), "true");
  assert.match(await page.locator("aside > .card").first().locator("h2").textContent(), /^Empty slot/);
  await page.keyboard.press("Control+z");
  assert.equal(await shelves(), count);

  // DC3: a click selects, a vertical drag moves a shelf to where it is dropped.
  await page.locator('.lbl[data-slot="1"]').click();
  assert.equal(await page.locator('.lbl[data-slot="1"]').getAttribute("aria-pressed"), "true");
  const first = await page.locator('.lbl[data-slot="0"] b').textContent();
  const from = await box(page, '.lbl[data-slot="0"]'), to = await box(page, '.hit[data-slot="2"]');
  await page.mouse.move(from.left + 20, (from.top + from.bottom) / 2);
  await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(from.left + 20, (from.top + from.bottom) / 2 + ((to.top + to.bottom) / 2 - (from.top + from.bottom) / 2) * k / 8);
  await page.mouse.up();
  assert.equal(await page.locator('.lbl[data-slot="2"] b').textContent(), first);
  assert.equal(await page.locator('.lbl[data-slot="2"]').getAttribute("aria-pressed"), "true");
  await desk.close();

  // DC5: the chip names the worst problem, and is green only when there is none.
  const states = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const rackPage = await states.newPage(); watch(rackPage);
  await rackPage.goto(url);
  const chipFor = async recipe => {
    await rackPage.evaluate(r => localStorage.setItem("jumpstart3d.rackBuilder", JSON.stringify(r)), recipe);
    await rackPage.reload();
    await rackPage.waitForSelector(".rack svg");
    const chipNode = rackPage.locator(".stage-head .chip");
    return { text: await chipNode.textContent(), cls: await chipNode.getAttribute("class") };
  };
  const pis = n => ({ id: "rpi4b", devices: n });
  for (const [label, recipe, text, cls] of [
    ["healthy", { stack: [{ id: "lrs75", devices: 1 }, { id: "flexMini", devices: 1 }, pis(2)] }, /^Everything fits$/, "chip"],
    ["overloaded", { stack: [{ id: "lrs75", devices: 1 }, pis(2), pis(2), pis(2), pis(2)] }, /^Over by \d+ W$/, "chip warn"],
    ["top-heavy", { stack: [pis(2), { id: "lrs75", devices: 1 }] }, /^Fits · check notes$/, "chip warn"],
    ["too tall", { columns: "4U", stack: [{ id: "lrs75", devices: 1 }, { id: "macMiniM4", devices: 1 }, { id: "macMiniM4", devices: 1 }] }, /^Does not fit$/, "chip warn"],
  ]) {
    const got = await chipFor(recipe);
    assert.match(got.text, text, label);
    assert.equal(got.cls, cls, label);
  }
  await states.close();

  // DC7: phone.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const small = await phone.newPage(); watch(small);
  await small.goto(url);
  await small.waitForSelector(".rack svg");
  for (const label of ["Undo", "Redo"]) assert.ok(await small.getByRole("button", { name: label }).isVisible(), `${label} visible`);
  const stack = () => small.evaluate(() => localStorage.getItem("jumpstart3d.rackBuilder") && JSON.stringify(JSON.parse(localStorage.getItem("jumpstart3d.rackBuilder")).stack));
  const start = await stack();
  // The default stack fills the 4U rack, so the edit takes a shelf away.
  await small.locator("#panel-devices .step button[aria-label='One fewer']:not([disabled])").first().click();
  const added = await stack();
  assert.notEqual(added, start);
  await small.getByRole("button", { name: "Undo" }).click();
  assert.equal(await stack(), start);
  assert.ok(await small.getByRole("button", { name: "Redo" }).isEnabled());
  await small.getByRole("button", { name: "Redo" }).click();
  assert.equal(await stack(), added);
  // The contextual hint stays on a phone, inside the stage.
  const phoneHint = await box(small, ".hint"), phoneStage = await box(small, ".stage");
  assert.ok(phoneHint.height > 0 && phoneHint.left >= phoneStage.left && phoneHint.right <= phoneStage.right && phoneHint.bottom <= phoneStage.bottom, JSON.stringify({ phoneHint, phoneStage }));
  // A shelf takes the touch drag; the page scrolls elsewhere.
  assert.equal(await small.locator(".lbl:not(.free)").first().evaluate(el => getComputedStyle(el).touchAction), "none");
  const overflow = async () => assert.ok(await small.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll");
  await overflow();
  for (const b of await small.locator(".bar .seg button").all()) assert.ok((await b.boundingBox()).height >= 34);
  for (const b of await small.locator("#panel-devices .step button").all()) { const r = await b.boundingBox(); assert.ok(r.width >= 36 && r.height >= 34, JSON.stringify(r)); }
  await small.getByRole("tab", { name: "Build" }).click();
  for (const b of await small.locator("#panel-build .colors button").all()) { const r = await b.boundingBox(); assert.ok(r.width >= 32 && r.height >= 32); }
  await overflow();
  await small.getByRole("tab", { name: /^Parts/ }).click();
  await overflow();
  await phone.close();

  assert.deepEqual(errors, []);
  console.log("rack-builder-ui.live: all checks passed");
} finally {
  await browser.close();
  server.close();
}
