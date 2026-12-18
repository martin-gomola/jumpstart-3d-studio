import { Group } from "three";
import { store } from "../../src/store.js";

function signatureFor(kind, info) {
  if (kind === "edge") {
    const { a, b, m, n, t } = info;
    return { a, b, m, n, t };
  }
  const { c, t, n } = info;
  return { c, t, ...(t === "PLANE" && n ? { n } : {}) };
}

const samePoint = (a, b) => Array.isArray(a) && a.length === 3 && a.every((value, axis) => value === b?.[axis]);
const nearPoint = (a, b) => a?.length === 3 && b?.length === 3 &&
  a.every((value, axis) => Math.abs(value - b[axis]) <= 1e-7);

export function validateViewportModifier(plan, selected, replaceBodyIds) {
  if (selected.kind === "body") throw new Error("An attached part only names a body. Target viewportSelection.bodyId directly and leave viewportSelectionId out.");
  const [operation] = plan.operations || [];
  if (plan.operations?.length !== 1 || operation.type !== "modifier" || operation.target !== selected.bodyId ||
      replaceBodyIds.length || plan.primitives?.length || plan.sketches?.length || plan.features?.length || plan.planes?.length) {
    throw new Error("A viewport selection requires one modifier on the attached body.");
  }
  const { modifier } = operation;
  const wanted = selected.signature;
  if (selected.kind === "edge") {
    const [edge] = modifier.edges || [];
    if (!["fillet", "chamfer"].includes(modifier.type) || modifier.chain !== false || modifier.edges?.length !== 1 ||
        edge.t !== wanted.t || !["a", "b", "m", "n"].every(key => samePoint(edge[key], wanted[key]))) {
      throw new Error("Use the attached edge signature as the only edge and set chain to false.");
    }
  } else {
    const [face] = modifier.faces || [];
    if (!["offset", "shell"].includes(modifier.type) || modifier.faces?.length !== 1 ||
        !samePoint(face.c, wanted.c) ||
        (modifier.type === "offset" && (face.t !== wanted.t || (wanted.n && !samePoint(face.n, wanted.n))))) {
      throw new Error("Use the attached face signature as the only face for Offset or Shell.");
    }
  }
}

export function createViewportSelection(app, { revision, geometryFingerprint, id, assertIdle, canRebase }) {
  const { vp } = app;
  const highlight = new Group();
  vp.world.add(highlight);
  const listeners = new Set();
  let state = { kind: null, selection: null, message: "" };
  let previousHandler, pickingDocument, click;

  function update(changes) {
    state = { ...state, ...changes };
    for (const notify of listeners) notify();
  }

  function removeHighlight() {
    for (const object of [...highlight.children]) {
      highlight.remove(object);
      object.geometry.dispose();
      object.material.dispose();
    }
    vp.request();
  }

  function stopPicking(changes = {}) {
    if (vp.handler === picker) vp.handler = previousHandler;
    vp.canvas.classList.remove("ai-picking");
    click = null;
    pickingDocument = null;
    update({ kind: null, ...changes });
  }

  function clear(message = "") {
    stopPicking({ selection: null, message });
    removeHighlight();
  }

  function assertPickable() {
    assertIdle();
    if (store.rollTo != null || app.section?.on) throw new Error("Return to the finished, unsectioned model to attach geometry.");
  }

  function eligible(body) {
    const view = app.scene.views.get(body.id);
    return !body.hidden && !body.locked && !body.hole && !body.cutPreview && !body.cmdPreview &&
      view?.group.visible && view.data && !view.pending && !app.scene.errors.has(body.id);
  }

  function read() {
    const { selection } = state;
    if (!selection || store.doc.id !== selection.documentId) return null;
    const current = revision();
    if (current !== selection.revision && !canRebase?.(selection)) return null;
    const body = store.doc.bodies.find(entry => entry.id === selection.bodyId);
    if (!body || !eligible(body) || geometryFingerprint(body, store.doc) !== selection.geometryFingerprint) return null;
    selection.revision = current;
    return selection;
  }

  const picker = {
    wantsTouch: () => true,
    down(event) { click = [event.clientX, event.clientY]; },
    cancel() { click = null; },
    up(event) {
      if (!click || event.type === "pointercancel" || Math.hypot(event.clientX - click[0], event.clientY - click[1]) > 8) return;
      click = null;
      try { assertPickable(); }
      catch (error) { stopPicking({ message: error.message }); return; }
      const kind = state.kind;
      // A part is picked through any of its faces; only the body matters.
      const pick = kind === "body" ? "face" : kind;
      const hit = app.advanced.pickNativeGeometry(event, pick, eligible);
      if (!hit?.info || hit[pick] < 0) {
        update({ message: kind === "body" ? "No part there. Click a visible, unlocked solid." : `No selectable ${kind} there. Pick a visible ${kind} on an unlocked solid.` });
        return;
      }
      const { body, data } = hit.base;
      if (kind === "body") { attachBase(hit.base); return; }
      const point = kind === "edge" ? "m" : "c";
      const entities = kind === "edge" ? data.edgeInfo : data.faceInfo;
      if (entities.some((entry, index) => index !== hit[kind] && nearPoint(entry[point], hit.info[point]))) {
        update({ message: `That ${kind} is ambiguous. Pick another ${kind}.` });
        return;
      }
      const selection = {
        id: id(), kind, editorMode: app.mode, documentId: store.doc.id, revision: revision(),
        bodyId: body.id, bodyName: body.name, geometryFingerprint: geometryFingerprint(body, store.doc),
        signature: signatureFor(kind, hit.info),
      };
      removeHighlight();
      app.advanced.highlightNativeGeometry(highlight, hit, kind);
      stopPicking({ selection, message: "" });
    },
  };

  // A whole part: no signature, just the body, lit on every face.
  function attachBase(base) {
    const { body, data } = base;
    const selection = { id: id(), kind: "body", editorMode: app.mode, documentId: store.doc.id, revision: revision(),
      bodyId: body.id, bodyName: body.name, geometryFingerprint: geometryFingerprint(body, store.doc) };
    removeHighlight();
    data.faceInfo.forEach((_, face) => app.advanced.highlightNativeGeometry(highlight, { base, face }, "face"));
    stopPicking({ selection, message: "" });
  }

  // The selected body from the Browser, without picking it again in the viewport.
  function attachBody(bodyId) {
    try { assertPickable(); }
    catch (error) { update({ message: error.message }); return false; }
    const body = store.doc.bodies.find(entry => entry.id === bodyId), base = body && eligible(body) && app.advanced.nativeBase(bodyId);
    if (!base) { update({ message: "Only a visible, unlocked, built solid can be attached." }); return false; }
    attachBase(base);
    return true;
  }

  function start(kind) {
    try { assertPickable(); }
    catch (error) { update({ message: error.message }); return false; }
    if (vp.handler !== picker) previousHandler = vp.handler;
    pickingDocument = store.doc;
    vp.handler = picker;
    vp.canvas.classList.add("ai-picking");
    removeHighlight();
    update({ kind, selection: null, message: "" });
    return true;
  }

  function sync(kind) {
    if (state.kind && (vp.handler !== picker || pickingDocument !== store.doc || kind === "load" || kind === "mode")) stopPicking();
    if (state.selection && (kind === "load" || kind === "mode" || (!store.preview && !read()))) {
      clear("Selection cleared. Attach geometry again.");
    }
    highlight.visible = !store.preview && !app.command && !app.sketcher.active && !app.section?.on && !app.simLock && store.rollTo == null;
  }

  return {
    start, read, clear, sync, attachBody,
    cancel() { if (state.kind) { stopPicking({ message: "" }); return true; } return false; },
    getState: () => state,
    subscribe(notify) { listeners.add(notify); return () => listeners.delete(notify); },
  };
}
