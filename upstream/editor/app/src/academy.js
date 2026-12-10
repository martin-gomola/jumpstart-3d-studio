// JumpStart 3D Academy (v3.0.8.3): a student profile (name, grade, avatar) that follows the
// JumpStart curriculum for grades 4–5, 6–8 or 9–10. Each lesson is a tutorial; when a student
// finishes one, "Check my work" checks the design against every step of the tutorial, explains
// anything that isn't right and lets them go back and fix it. A tutorial that passes is mastered:
// the student earns XP (levels and badges like Class Quest's) and gets a QR code with their
// name, grade and the tutorial, which their teacher scans into Class Quest. Profiles are kept in
// this browser, and can be downloaded and opened again (or on another computer). Nothing is
// sent anywhere.
import { el } from "./util.js";
import { store } from "./store.js";
import { ICON } from "./icons.js";
import { qrEncode, qrCanvas } from "./qr.js";

// ------------------------------------------------------------------ the curriculum (the same as Class Quest's)
// each lesson: [title, tutorial id] (null: checked by the teacher, no tutorial)
export const BANDS = {
  "45": { name: "Grades 4–5", course: "Design Explorers", color: "#ea580c",
    levels: ["Sprout Maker", "Shape Shaper", "Hole Hunter", "Pattern Pal", "Print Pilot", "Sculptor", "Builder", "Inventor", "Master Maker", "Legend Maker"],
    units: [["Welcome to 3D design", "🧊"], ["Size and position", "📏"], ["Holes, hollows and soft edges", "🕳️"], ["Copy, mirror and patterns", "🪞"], ["Measure, fit and print", "🖨️"], ["Sculpting characters", "🗿"], ["Buildings and landscapes", "🏡"]],
    lessons: [["Gem trophy", "b-t-gem"], ["Bookmark with your name", "b-bookmark"], ["Garden plant marker", "b-marker"], ["Pyramid paperweight", "b-t-pyramid"], ["Name keychain", "b-keychain"], ["Toy barn", "b-t-barn"], ["Planter pot", "b-t-planter"], ["Soap dish", "b-t-soap"], ["Coaster with drainage channels", "b-coaster"], ["Direction sign", "b-t-arrow"], ["Tic-tac-toe game", "b-tictac"], ["Lighthouse", "b-t-lighthouse"], ["Phone stand (measure and lock)", "b-t-measure"], ["Get it ready to print", "b-printprep"], ["Measure your print", null], ["Pebble pet", "c-pebble"], ["Monster head", "c-monster"], ["Hollow egg ornament", "c-t-egg"], ["Garden shed", "h-shed"], ["Landscape basics: a yard", "l-yard"], ["Will it flood?", "l-flood"]] },
  "68": { name: "Grades 6–8", course: "Design Engineers", color: "#2563eb",
    levels: ["Apprentice", "Technician", "Modeler", "Designer", "Prototyper", "Engineer", "Lead Engineer", "Chief Engineer", "Innovator", "Visionary"],
    units: [["How things get made", "🧊"], ["Precision and angles", "📐"], ["Fit and printing", "🖨️"], ["Sketch-based CAD", "✏️"], ["Mechanisms", "⚙️"], ["Characters and joints", "🗿"], ["Buildings and scale", "🏢"]],
    lessons: [["Name keychain", "b-keychain"], ["Star cookie cutter", "b-cutter"], ["Rocket with fins", "b-rocket"], ["Trinket tray with dividers", "b-tray"], ["Phone stand", "b-phone"], ["Desk organizer with your name", "b-desk"], ["Clearance test gauge", "b-fitgauge"], ["Box with a lid that fits", "b-lidbox"], ["Get it ready to print", "b-printprep"], ["Coaster with drainage channels", "a-coaster"], ["Washers and spacers", "a-washers"], ["Chess pawn (revolve)", "a-pawn"], ["Gear pair", "a-t-gears"], ["Hinged trinket box", "b-t-hinge"], ["Rubber-band racer", "b-proj-racer"], ["Monster head", "c-monster"], ["Hollow egg ornament", "c-t-egg"], ["Your first action figure", "c-fig1"], ["Two-room cabin", "h-cabin"], ["Floor plan drawing", "h-t-plan"], ["Will it flood?", "l-flood"]] },
  "910": { name: "Grades 9–10", course: "Product Design and Engineering", color: "#7c3aed",
    levels: ["Intern", "Associate", "Drafter", "Engineer I", "Engineer II", "Senior Engineer", "Lead Engineer", "Principal", "Chief Engineer", "Fellow"],
    units: [["Sketch-based modelling", "✏️"], ["Parametric shapes", "🏺"], ["Strength and orientation", "🪝"], ["Design for manufacturing", "🖨️"], ["Mechanisms", "🔩"], ["Products and documentation", "📦"], ["Architecture and site", "🏘️"]],
    lessons: [["Washers and spacers", "a-washers"], ["Phone stand from a side profile", "a-phone"], ["Desk name plate", "a-plate"], ["Revolved plant pot", "a-pot"], ["Lofted vase", "a-vase"], ["Cable organizer", "a-cables"], ["Wall hook with screw holes", "a-hook"], ["Shelf bracket with gussets", "a-bracket"], ["Get it ready to print", "b-printprep"], ["Clearance test gauge", "b-fitgauge"], ["Box with a press-fit lid", "a-snapbox"], ["Snug-fit lid", "a-t-lid"], ["Bolt and nut (threads)", "a-bolt"], ["Toy car with spinning wheels", "a-car"], ["Link bracelet", "a-chain"], ["Electronics case", "a-enclosure"], ["Two-colour badge", "a-t-badge"], ["Documentation pack", null], ["L-shaped ranch", "h-ranch"], ["Two-storey house at 1:48", "h-twostory"], ["Will it flood?", "l-flood"]] },
};
export const LEVEL_XP = [0, 100, 250, 450, 700, 1000, 1350, 1750, 2200, 2700];
export const XP_LESSON = 30, XP_EXTRA = 15;
export const bandOf = (grade) => (grade <= 5 ? "45" : grade <= 8 ? "68" : "910");
const AVATARS = ["🦊", "🐼", "🐯", "🐸", "🐙", "🦉", "🐢", "🦄", "🐝", "🦖", "🐬", "🦁", "🐧", "🐨", "🦋", "🐳", "🦜", "🐲", "🦔", "🐻", "🐰", "🐮", "🐵", "🦩", "🤖", "👾", "🚀", "🛸", "⚡", "🔥", "🌟", "🌈", "🎨", "🎸", "⚽", "🏀", "🎮", "🧩", "💎", "🍕"];
const AV_COLORS = ["#fde68a", "#bbf7d0", "#bfdbfe", "#fecaca", "#ddd6fe", "#fbcfe8", "#a5f3fc", "#fed7aa", "#e9d5ff", "#d9f99d"];

// the QR code's text: JS3DQ1|first|last|grade|tutorial id|lesson|title|date|check
export function qrText(p, tutId, title, lesson, date) {
  const clean = (s) => String(s || "").replace(/[|\n\r]/g, " ").trim().slice(0, 40);
  const body = ["JS3DQ1", clean(p.first), clean(p.last), p.grade, tutId, lesson || 0, clean(title).slice(0, 60), date].join("|");
  return body + "|" + checksum(body);
}
export function checksum(s) { let h = 0x811c9dc5; for (const ch of new TextEncoder().encode(s)) { h ^= ch; h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, "0").slice(0, 6); }

export function initAcademy(app) {
  const KEY = "jumpstart3d.academy.v1";
  let S = { profiles: [], active: null };
  try { const t = localStorage.getItem(KEY); if (t) S = { profiles: [], active: null, ...JSON.parse(t) }; } catch (e) {}
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
  const profile = () => S.profiles.find((p) => p.id === S.active) || null;
  const xpOf = (p) => Object.values(p.mastered || {}).reduce((a, m) => a + (m.xp || 0), 0);
  const levelOf = (p) => { const xp = xpOf(p); let i = 0; while (i < LEVEL_XP.length - 1 && xp >= LEVEL_XP[i + 1]) i++; return { n: i + 1, title: BANDS[bandOf(p.grade)].levels[i], xp, cur: LEVEL_XP[i], next: LEVEL_XP[i + 1], pct: LEVEL_XP[i + 1] ? (xp - LEVEL_XP[i]) / (LEVEL_XP[i + 1] - LEVEL_XP[i]) : 1 }; };
  const lessonOf = (p, tutId) => { const L = BANDS[bandOf(p.grade)].lessons; const k = L.findIndex((l) => l[1] === tutId); return k >= 0 ? k + 1 : 0; };
  const badges = (p) => {
    const B = BANDS[bandOf(p.grade)], m = p.mastered || {}, has = (id) => !!m[id], lv = levelOf(p);
    const out = [["🎉", "First Build", "Master your first tutorial", Object.keys(m).length >= 1]];
    B.units.forEach((u, i) => { const ids = B.lessons.slice(i * 3, i * 3 + 3).map((l) => l[1]).filter(Boolean); out.push([u[1], u[0], `Master every tutorial in Unit ${i + 1}`, ids.length > 0 && ids.every(has)]); });
    out.push(["🧭", "Explorer", "Master 5 tutorials from outside your course", Object.values(m).filter((x) => !x.lesson).length >= 5]);
    out.push(["🏃", "Halfway There", "Master 10 lessons of your course", Object.values(m).filter((x) => x.lesson).length >= 10]);
    out.push(["💎", "1,000 XP Club", "Reach 1,000 XP", lv.xp >= 1000], ["👑", "2,000 XP Club", "Reach 2,000 XP", lv.xp >= 2000]);
    return out;
  };
  const tutTitle = (id) => { const t = app.tutorials && app.tutorials.list.find((x) => x.id === id); return t ? t.title : id; };
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const download = (name, blobOrUrl) => { const a = document.createElement("a"); a.href = typeof blobOrUrl === "string" ? blobOrUrl : URL.createObjectURL(blobOrUrl); a.download = name; document.body.append(a); a.click(); setTimeout(() => a.remove(), 1500); };

  // ------------------------------------------------------------------ the window
  let back = null;
  function shell(title, body) {
    closeWin();
    back = el("div", { class: "modal-back", id: "academy", onclick: (e) => { if (e.target === back) closeWin(); } });
    back.append(el("div", { class: "modal tut-modal ac-modal", role: "dialog", "aria-label": title },
      el("header", {}, el("h2", {}, "🎓 " + title), el("button", { class: "xbtn", "aria-label": "Close", html: ICON.close, onclick: () => closeWin() })),
      el("div", { class: "mbody" }, body)));
    back.addEventListener("keydown", (e) => { if (e.key === "Escape") closeWin(); });
    document.body.append(back);
  }
  function closeWin() { if (back) back.remove(); back = null; }
  function open() { const p = profile(); if (p) home(p); else welcome(); }

  function welcome() {
    shell("JumpStart Academy", el("div", { class: "ac-col" },
      el("p", { class: "tut-intro" }, "Make your Academy profile, pick an avatar, and work through your grade's course one tutorial at a time. When you finish a tutorial, JumpStart checks your work. Get it right and you master it: you earn XP and a QR code your teacher scans to put you on the class leaderboard."),
      S.profiles.length ? el("div", {}, el("small", { class: "bk-ph" }, "Profiles on this computer"), el("div", { class: "ac-plist" }, ...S.profiles.map((p) => el("button", { class: "ac-pick", onclick: () => { S.active = p.id; persist(); home(p); } }, avatar(p), el("b", {}, `${p.first} ${p.last}`), el("span", {}, `Grade ${p.grade}`))))) : "",
      el("div", { class: "ac-row" },
        el("button", { class: "btn primary", id: "ac-new", onclick: () => editProfile(null) }, "➕ New profile"),
        el("label", { class: "btn", id: "ac-openfile" }, "📂 Open a profile file", el("input", { type: "file", accept: ".json,application/json", style: { display: "none" }, onchange: (e) => openFile(e.target.files[0]) }))),
      el("p", { class: "hint" }, "Your profile stays on this computer (nothing is sent anywhere). Download it to keep it safe or to use it on another computer.")));
  }
  const avatar = (p, big) => el("span", { class: "ac-av" + (big ? " big" : ""), style: { background: p.color || "#eee" } }, p.avatar || "🙂");

  function editProfile(p) {
    const isNew = !p;
    const d = p ? { ...p } : { id: "ap" + Math.random().toString(36).slice(2, 9), first: "", last: "", grade: 5, avatar: AVATARS[Math.floor(Math.random() * AVATARS.length)], color: AV_COLORS[Math.floor(Math.random() * AV_COLORS.length)], mastered: {}, created: Date.now() };
    const first = el("input", { type: "text", id: "ac-first", value: d.first, placeholder: "First name", maxlength: 30 });
    const last = el("input", { type: "text", id: "ac-last", value: d.last, placeholder: "Last name", maxlength: 30 });
    const grade = el("select", { id: "ac-grade" }, ...[4, 5, 6, 7, 8, 9, 10].map((g) => el("option", { value: g, selected: d.grade === g }, `Grade ${g}`)));
    const prev = el("div", { class: "ac-prev" });
    const drawPrev = () => { prev.innerHTML = ""; prev.append(avatar(d, true), el("div", {}, el("b", {}, `${first.value || "First"} ${last.value || "Last"}`), el("div", { class: "hint" }, BANDS[bandOf(+grade.value)].name + " · " + BANDS[bandOf(+grade.value)].course))); };
    const avs = el("div", { class: "ac-avs" }, ...AVATARS.map((a) => el("button", { class: "ac-avb" + (a === d.avatar ? " on" : ""), "aria-label": "Avatar " + a, onclick: (e) => { d.avatar = a; avs.querySelectorAll(".ac-avb").forEach((b) => b.classList.remove("on")); e.currentTarget.classList.add("on"); drawPrev(); } }, a)));
    const cols = el("div", { class: "ac-avs" }, ...AV_COLORS.map((c) => el("button", { class: "ac-col-b" + (c === d.color ? " on" : ""), style: { background: c }, "aria-label": "Colour", onclick: (e) => { d.color = c; cols.querySelectorAll(".ac-col-b").forEach((b) => b.classList.remove("on")); e.currentTarget.classList.add("on"); drawPrev(); } })));
    [first, last, grade].forEach((i) => i.addEventListener("input", drawPrev));
    drawPrev();
    shell(isNew ? "New Academy profile" : "Edit your profile", el("div", { class: "ac-col" }, prev,
      el("div", { class: "ac-row" }, first, last, grade),
      el("small", { class: "bk-ph" }, "Pick your avatar"), avs, el("small", { class: "bk-ph" }, "And its colour"), cols,
      el("p", { class: "hint" }, "Use your real first and last name: they go on your QR codes so your teacher knows they're yours."),
      el("div", { class: "ac-row" },
        el("button", { class: "btn", onclick: () => (isNew ? (S.profiles.length ? welcome() : closeWin()) : home(p)) }, "Cancel"),
        el("button", { class: "btn primary", id: "ac-save", onclick: () => {
          const f = first.value.trim(), l = last.value.trim();
          if (!f || !l) { app.toast("Type your first and last name.", "err"); return; }
          d.first = f; d.last = l; d.grade = +grade.value;
          if (isNew) S.profiles.push(d); else Object.assign(p, d);
          S.active = d.id; persist(); home(isNew ? d : p);
          if (isNew) app.toast(`Welcome to the Academy, ${f}!`);
        } }, isNew ? "Make my profile" : "Save"))));
    setTimeout(() => first.focus(), 50);
  }

  function home(p) {
    const b = bandOf(p.grade), B = BANDS[b], lv = levelOf(p), m = p.mastered || {};
    const lessons = el("div", { class: "ac-units" });
    B.units.forEach((u, i) => {
      const box = el("div", { class: "ac-unit" }, el("div", { class: "ac-unit-h" }, el("span", {}, u[1]), el("b", {}, `Unit ${i + 1}: ${u[0]}`)));
      B.lessons.slice(i * 3, i * 3 + 3).forEach(([title, tid], j) => {
        const n = i * 3 + j + 1, done = tid && m[tid];
        box.append(el("div", { class: "ac-lesson" + (done ? " done" : ""), id: "ac-l" + n },
          el("span", { class: "ac-ln" }, done ? "✓" : n),
          el("div", { class: "ac-lt" }, el("b", {}, title), el("span", { class: "hint" }, tid ? (done ? `Mastered ${done.date} · +${done.xp} XP` : tutTitle(tid) !== title ? "Tutorial: " + tutTitle(tid) : "Tutorial") : "Your teacher checks this one")),
          tid ? el("div", { class: "ac-lb" },
            done ? el("button", { class: "btn", title: "Show the QR code again", onclick: () => showQR(p, tid) }, "QR") : "",
            el("button", { class: "btn" + (done ? "" : " primary"), onclick: () => { closeWin(); app.tutorials.start(tid); } }, done ? "Again" : "Start")) : ""));
      });
      lessons.append(box);
    });
    const extras = Object.entries(m).filter(([, x]) => !x.lesson);
    const board = S.profiles.map((q) => ({ q, xp: xpOf(q) })).sort((a, z) => z.xp - a.xp);
    shell("JumpStart Academy", el("div", { class: "ac-col" },
      el("div", { class: "ac-me" }, avatar(p, true),
        el("div", { class: "ac-me-t" }, el("b", { class: "ac-name" }, `${p.first} ${p.last}`), el("span", {}, `Grade ${p.grade} · ${B.name}: ${B.course}`),
          el("span", { class: "ac-lvl" }, `Level ${lv.n} · ${lv.title} · ${lv.xp} XP`), el("div", { class: "ac-bar" }, el("i", { style: { width: Math.min(100, lv.pct * 100) + "%" } })),
          el("span", { class: "hint" }, lv.next ? `${lv.next - lv.xp} XP to Level ${lv.n + 1}` : "Top level!")),
        el("div", { class: "ac-me-b" },
          el("button", { class: "btn", id: "ac-edit", onclick: () => editProfile(p) }, "✏️ Edit"),
          el("button", { class: "btn", id: "ac-download", title: "Save your profile as a file (keep it safe, or open it on another computer)", onclick: () => download(`JumpStart Academy - ${p.first} ${p.last}.json`, new Blob([JSON.stringify({ app: "jumpstart-academy", v: 1, profile: p }, null, 1)], { type: "application/json" })) }, "⬇️ Download"),
          el("button", { class: "btn", id: "ac-switch", onclick: () => { S.active = null; persist(); welcome(); } }, "Switch"),
          el("button", { class: "btn primary", id: "ac-send", title: "Send your design (STL, 3MF or the project) to your teacher's Class Quest as codes on the screen", onclick: () => { closeWin(); app.beamSend && app.beamSend.open(); } }, "📡 Send design"))),
      el("div", { class: "ac-badges" }, ...badges(p).map(([ic, nm, how, got]) => el("span", { class: "ac-badge" + (got ? "" : " off"), title: `${nm}: ${how}` }, ic))),
      el("p", { class: "tut-intro" }, "Start a lesson's tutorial. When you're done, click 🎓 Check my work (or Finish). If anything isn't right, it tells you what to fix. Master it to earn XP and a QR code for your teacher."),
      lessons,
      extras.length ? el("div", {}, el("small", { class: "bk-ph" }, "Extra tutorials mastered (+" + XP_EXTRA + " XP each)"), el("div", { class: "ac-extra" }, ...extras.map(([id, x]) => el("button", { class: "btn", title: "Show its QR code", onclick: () => showQR(p, id) }, "✓ " + (x.title || tutTitle(id)))))) : el("p", { class: "hint" }, `Any other tutorial counts too: master it for ${XP_EXTRA} XP.`),
      board.length > 1 ? el("div", {}, el("small", { class: "bk-ph" }, "Leaderboard on this computer"), el("ol", { class: "ac-board" }, ...board.map(({ q, xp }) => el("li", { class: q === p ? "me" : "" }, avatar(q), el("b", {}, `${q.first} ${q.last[0] || ""}.`), el("span", {}, `${xp} XP`))))) : "",
      el("p", { class: "hint" }, "Your class leaderboard is in your teacher's Class Quest: they scan your QR codes to add your XP.")));
  }
  function openFile(f) {
    if (!f) return;
    f.text().then((t) => {
      const d = JSON.parse(t);
      if (!d || d.app !== "jumpstart-academy" || !d.profile || !d.profile.id) throw new Error("bad");
      const i = S.profiles.findIndex((p) => p.id === d.profile.id);
      if (i >= 0) S.profiles[i] = d.profile; else S.profiles.push(d.profile);
      S.active = d.profile.id; persist(); home(d.profile);
      app.toast(`Opened ${d.profile.first}'s profile.`);
    }).catch(() => app.toast("That isn't a JumpStart Academy profile file.", "err"));
  }

  // ------------------------------------------------------------------ checking work and mastering
  // rep: { tut, steps: [{ k, title, status, how, when }], ok } from the tutorial runner
  function report(rep, opts = {}) {
    const p = profile(); if (!p) return;
    const extra = [];
    // the design should carry the student's name (the tutorials name it "Last, First, Item")
    const nm = (store.doc.name || "").toLowerCase();
    const nameOk = nm.includes(p.first.toLowerCase()) && nm.includes(p.last.toLowerCase());
    if (!nameOk && rep.tut.mode !== "plan") extra.push({ title: "Your name on the design", status: "bad", why: `The design is named "${store.doc.name || "Untitled"}". It must include your name (${p.last}, ${p.first}) so the work is yours.`, fix: `Name it ${p.last}, ${p.first}, ${rep.tut.item}.`, k: 0 });
    const bad = [...rep.steps.filter((s) => s.status === "todo" || s.status === "changed"), ...extra];
    const ok = bad.length === 0;
    if (ok) { master(p, rep.tut); return true; }
    const list = el("ol", { class: "ac-check" });
    for (const s of rep.steps) {
      const good = s.status === "ok" || s.status === "auto" || s.status === "manual";
      list.append(el("li", { class: good ? "good" : "bad" }, el("span", { class: "ac-tick" }, good ? "✓" : "✗"), el("div", {}, el("b", {}, `${s.k + 1}. ${s.title}`),
        !good ? el("div", { class: "ac-why" }, s.status === "changed" ? "This was done, but your design has changed since and it isn't right any more." : "This isn't done yet, or isn't quite right.") : "",
        !good && s.how ? el("div", { class: "ac-fix" }, el("b", {}, "How: "), s.how) : "",
        !good && s.when ? el("div", { class: "hint" }, s.when) : "",
        !good ? el("button", { class: "btn", onclick: () => { closeWin(); opts.fix && opts.fix(s.k); } }, "Go to this step") : "",
        good && s.status === "manual" ? el("div", { class: "hint" }, "Checked by you (the app can't check this one).") : "")));
    }
    for (const e of extra) list.append(el("li", { class: "bad" }, el("span", { class: "ac-tick" }, "✗"), el("div", {}, el("b", {}, e.title), el("div", { class: "ac-why" }, e.why), el("div", { class: "ac-fix" }, el("b", {}, "How: "), e.fix), el("button", { class: "btn", onclick: () => { closeWin(); opts.fix && opts.fix(e.k); } }, "Go to the naming step"))));
    const first = bad[0];
    shell("Check my work", el("div", { class: "ac-col" },
      el("div", { class: "ac-verdict bad" }, el("b", {}, `Almost! ${bad.length} thing${bad.length === 1 ? "" : "s"} to fix in "${rep.tut.title}"`), el("span", {}, "Fix them, then click 🎓 Check my work again.")),
      list,
      el("div", { class: "ac-row" }, el("button", { class: "btn primary", id: "ac-fixfirst", onclick: () => { closeWin(); opts.fix && opts.fix(first.k); } }, "Go fix it"))));
    return false;
  }
  function master(p, tut) {
    p.mastered = p.mastered || {};
    const was = p.mastered[tut.id], lesson = lessonOf(p, tut.id), lv0 = levelOf(p).n, b0 = badges(p).filter((x) => x[3]).length;
    if (!was) { p.mastered[tut.id] = { date: today(), xp: lesson ? XP_LESSON : XP_EXTRA, lesson, title: tut.title }; persist(); }
    const lv = levelOf(p), newB = badges(p).filter((x) => x[3]).length > b0;
    showQR(p, tut.id, { fresh: !was, levelUp: lv.n > lv0 ? lv : null, newBadge: newB });
  }
  function showQR(p, tutId, o = {}) {
    const m = (p.mastered || {})[tutId]; if (!m) return;
    const title = m.title || tutTitle(tutId), text = qrText(p, tutId, title, m.lesson, m.date);
    const q = qrEncode(text), qc = qrCanvas(q, 7, 4);
    // a picture with the code and who / what it's for (for printing or saving)
    const W = Math.max(qc.width, 420), H = qc.height + 120, c = document.createElement("canvas"); c.width = W; c.height = H;
    const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, W, H); x.drawImage(qc, (W - qc.width) / 2, 0);
    x.fillStyle = "#111"; x.textAlign = "center"; x.font = "700 22px system-ui, sans-serif"; x.fillText(`${p.first} ${p.last} · Grade ${p.grade}`, W / 2, qc.height + 30);
    x.font = "600 17px system-ui, sans-serif"; x.fillText((m.lesson ? `Lesson ${m.lesson}: ` : "Extra: ") + title, W / 2, qc.height + 60, W - 20);
    x.font = "15px system-ui, sans-serif"; x.fillStyle = "#555"; x.fillText(`Mastered ${m.date} · +${m.xp} XP · JumpStart 3D Academy`, W / 2, qc.height + 88, W - 20);
    const url = c.toDataURL("image/png");
    shell(o.fresh ? "Mastered! 🎉" : "Your QR code", el("div", { class: "ac-col ac-center" },
      o.fresh ? el("div", { class: "ac-verdict good" }, el("b", {}, `You mastered "${title}"!`), el("span", {}, `+${m.xp} XP${o.levelUp ? ` · Level up: ${o.levelUp.title}!` : ""}${o.newBadge ? " · New badge!" : ""}`)) : "",
      el("img", { src: url, alt: `QR code: ${p.first} ${p.last}, grade ${p.grade}, ${title}`, class: "ac-qr", id: "ac-qr" }),
      el("p", { class: "tut-intro" }, "Show this to your teacher to scan with Class Quest. It puts your XP on the class leaderboard."),
      el("details", { class: "ac-codebox" }, el("summary", {}, "No camera? The code to type or paste"), el("code", { id: "ac-code" }, text),
        el("button", { class: "btn", onclick: () => { (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => app.toast("Copied"), () => app.toast("Select the code and copy it")); } }, "Copy")),
      el("div", { class: "ac-row" },
        el("button", { class: "btn", id: "ac-qrdl", onclick: () => download(`${p.first} ${p.last} - ${title}.png`, url) }, "⬇️ Download QR"),
        el("button", { class: "btn primary", onclick: () => home(p) }, "Academy"))));
    back.querySelector(".ac-modal").dataset.qr = text;
  }
  return { open, profile, report, home: () => { const p = profile(); if (p) home(p); else welcome(); }, _state: () => S, _qrText: qrText };
}
