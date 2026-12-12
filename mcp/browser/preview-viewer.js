import * as THREE from "three";
import { el } from "../../src/util.js";

// Classify in bin-local coordinates so the highlight follows a rotated baseplate.
function markScoopWall(geometry, { fingerScoop, width, depth, wall }) {
  const axis = fingerScoop === "left" || fingerScoop === "right" ? "getX" : "getY";
  const sign = fingerScoop === "left" || fingerScoop === "front" ? -1 : 1;
  const boundary = (axis === "getX" ? width : depth) / 2 - Math.max(wall, 2.6) - 0.4;
  const position = geometry.getAttribute("position"), indices = geometry.getIndex().array;
  const plain = [], highlighted = [];
  const atWall = i => sign * position[axis](i) >= boundary && position.getZ(i) >= 4.74;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    (atWall(a) && atWall(b) && atWall(c) ? highlighted : plain).push(a, b, c);
  }
  geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(plain.concat(highlighted)), 1));
  if (plain.length) geometry.addGroup(0, plain.length, 0);
  if (highlighted.length) geometry.addGroup(plain.length, highlighted.length, 1);
}

// Read-only view of cached preview meshes; never connects to the editor scene.
export function previewViewer(meshes, cameraState = {}, { focusDetail = false, onPick, onDraw, canFocusDetail, controlsHost } = {}) {
  const controlsLabel = "Interactive 3D preview. Drag or use arrow keys to rotate. Scroll or use plus and minus to zoom. Press zero to reset."
    + (focusDetail ? " Double-click the body to focus on that point." : "");
  const canvas = el("canvas", { tabindex: "0", role: "region", "aria-label": controlsLabel });
  const frame = el("div", { class: "ai-preview-canvas" }, canvas);
  const reset = el("button", { type: "button" }, "Reset view");
  const top = el("button", { type: "button" }, "Top view");
  const closer = el("button", { type: "button" }, "Zoom in"), further = el("button", { type: "button" }, "Zoom out");
  const controls = el("div", { class: "ai-template-actions", role: "group", "aria-label": "3D view controls" },
    reset, top, ...(focusDetail ? [closer, further] : []));
  const element = el("div", { class: "ai-preview-viewer" }, frame);
  if (!controlsHost) element.append(controls, el("p", { class: "ai-template-note" },
    focusDetail ? "Drag to rotate. Double-click a spot to focus and zoom." : "Drag to rotate. Scroll to zoom. X width · Y depth · Z up."));
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera();
  camera.up.set(0, 0, 1);
  const material = new THREE.MeshStandardMaterial({ roughness: 1 });
  const scoopMaterial = new THREE.MeshStandardMaterial({ roughness: 1 });
  const contextMaterial = new THREE.MeshStandardMaterial({ roughness: 1 });
  const edgeMaterial = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.45 });
  const models = new THREE.Group();
  scene.add(models);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xffffff, 2));
  const light = new THREE.DirectionalLight(0xffffff, 2); light.position.set(1, -2, 4); scene.add(light);
  const center = new THREE.Vector3(), homeCenter = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  const sameSurface = (point, hit) =>
    hit && Math.hypot(...point.map((value, i) => value - hit.point.getComponent(i))) <= 0.01;
  function hitAt(point) {
    ray.setFromCamera(point, camera);
    return ray.intersectObjects(models.children.filter(object => object.isMesh), false)[0];
  }
  function projectVisible(point) {
    const projected = new THREE.Vector3(...point).project(camera);
    if ([projected.x, projected.y, projected.z].some(value => Math.abs(value) > 1)) return null;
    // Stored surface points are rounded to 0.001 mm.
    if (!sameSurface(point, hitAt(projected))) return null;
    return [(projected.x + 1) * canvas.clientWidth / 2, (1 - projected.y) * canvas.clientHeight / 2];
  }
  let radius = 1;
  let { yaw = -Math.PI / 4, pitch = 0.65, zoom = 1 } = cameraState;
  let drag = null, disposed = false;
  const aim = () => {
    camera.position.set(Math.cos(yaw) * Math.cos(pitch), Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch)).multiplyScalar(radius * 3).add(center);
    camera.up.set(0, Math.abs(pitch) === Math.PI / 2 ? 1 : 0, Math.abs(pitch) === Math.PI / 2 ? 0 : 1);
    camera.lookAt(center); camera.updateMatrixWorld();
  };
  const draw = () => {
    if (disposed || !frame.clientWidth || !frame.clientHeight) return;
    const width = frame.clientWidth, height = frame.clientHeight, aspect = width / height;
    renderer.setSize(width, height, false);
    const span = radius * 1.15 * zoom / Math.min(aspect, 1);
    Object.assign(camera, { left: -span * aspect, right: span * aspect, top: span, bottom: -span, near: radius * 0.001, far: radius * 10 });
    aim(); camera.updateProjectionMatrix(); renderer.render(scene, camera);
    onDraw?.(projectVisible);
  };
  const update = () => {
    pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, pitch));
    zoom = Math.max(0.15, Math.min(6, zoom));
    Object.assign(cameraState, { yaw, pitch, zoom });
    draw();
  };
  const clearMeshes = () => {
    models.children.forEach(object => object.geometry.dispose());
    models.clear();
  };
  const setMeshes = next => {
    clearMeshes();
    for (const mesh of next) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(mesh.vertices), 3));
      geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(mesh.triangles), 1));
      if (mesh.scoop) markScoopWall(geometry, mesh.scoop);
      geometry.applyMatrix4(new THREE.Matrix4().fromArray(mesh.matrix));
      geometry.computeVertexNormals();
      const surface = mesh.context ? contextMaterial : mesh.scoop ? [material, scoopMaterial] : material;
      models.add(new THREE.Mesh(geometry, surface), new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 25), edgeMaterial));
    }
    const box = new THREE.Box3().setFromObject(models);
    box.getCenter(center);
    homeCenter.copy(center);
    radius = Math.max(box.getBoundingSphere(new THREE.Sphere()).radius, 1);
    const side = next.find(mesh => mesh.scoop)?.scoop.fingerScoop;
    canvas.setAttribute("aria-label", side ? `${controlsLabel} Highlighted finger scoop wall: ${side}.` : controlsLabel);
    draw();
  };
  const home = () => { center.copy(homeCenter); yaw = -Math.PI / 4; pitch = 0.65; zoom = 1; update(); };
  reset.onclick = home;
  top.onclick = () => { pitch = Math.PI / 2; update(); };
  closer.onclick = () => { zoom /= 1.25; update(); };
  further.onclick = () => { zoom *= 1.25; update(); };
  function pointerHit(event) {
    const bounds = canvas.getBoundingClientRect();
    const point = new THREE.Vector2((event.clientX - bounds.left) * 2 / bounds.width - 1, 1 - (event.clientY - bounds.top) * 2 / bounds.height);
    return hitAt(point);
  }
  const picked = hit => hit?.barycoord ? { faceIndex: hit.faceIndex, weights: hit.barycoord.toArray(),
    viewAngle: [Math.atan2(Math.sin(yaw), Math.cos(yaw)), pitch] } : null;
  function focusPoint(point, savedAngle) {
    const oldCenter = center.clone(), oldAngle = [yaw, pitch];
    center.set(...point);
    const angles = [oldAngle, ...(savedAngle ? [savedAngle] : []),
      ...[0, Math.PI / 4, -Math.PI / 4].flatMap(p => Array.from({ length: 8 }, (_, i) => [i * Math.PI / 4, p])),
      [0, Math.PI / 2], [0, -Math.PI / 2]];
    for (const angle of angles) {
      [yaw, pitch] = angle;
      aim();
      if (sameSurface(point, hitAt(new THREE.Vector2()))) {
        zoom = Math.min(zoom, 0.35); update(); return true;
      }
    }
    center.copy(oldCenter);
    [yaw, pitch] = oldAngle;
    aim();
    return false;
  }
  if (focusDetail) canvas.ondblclick = event => {
    if (canFocusDetail && !canFocusDetail()) return;
    const hit = pointerHit(event);
    if (!hit) return;
    center.copy(hit.point); zoom = Math.min(zoom, 0.35); update();
  };
  canvas.onpointerdown = event => {
    if (event.button !== 0) return;
    event.preventDefault(); canvas.focus(); canvas.setPointerCapture(event.pointerId);
    drag = { x: event.clientX, y: event.clientY, moved: false };
  };
  canvas.onpointermove = event => {
    if (!drag) return;
    if (onPick && !drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 4) return;
    yaw -= (event.clientX - drag.x) * 0.01; pitch += (event.clientY - drag.y) * 0.01;
    drag = { x: event.clientX, y: event.clientY, moved: true }; update();
  };
  canvas.onpointerup = event => {
    if (onPick && drag && !drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 4)
      onPick(() => picked(pointerHit(event)));
    drag = null;
  };
  canvas.onpointercancel = canvas.onlostpointercapture = () => { drag = null; };
  canvas.addEventListener("wheel", event => { event.preventDefault(); zoom *= Math.exp(Math.max(-100, Math.min(100, event.deltaY)) * 0.002); update(); }, { passive: false });
  canvas.onkeydown = event => {
    if (onPick && event.key === "Enter") {
      event.preventDefault(); event.stopPropagation();
      if (!event.repeat) onPick(() => picked(hitAt(new THREE.Vector2())));
      return;
    }
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "+", "=", "-", "0"].includes(event.key)) return;
    event.preventDefault(); event.stopPropagation();
    if (event.key === "0") return home();
    if (event.key === "ArrowLeft") yaw -= 0.15;
    if (event.key === "ArrowRight") yaw += 0.15;
    if (event.key === "ArrowUp") pitch += 0.15;
    if (event.key === "ArrowDown") pitch -= 0.15;
    if (["+", "="].includes(event.key)) zoom /= 1.15;
    if (event.key === "-") zoom *= 1.15;
    update();
  };
  const recolor = () => {
    const theme = getComputedStyle(document.documentElement);
    material.color.set(theme.getPropertyValue("--hole").trim());
    scoopMaterial.color.set(theme.getPropertyValue("--accent").trim());
    contextMaterial.color.set(theme.getPropertyValue("--ink-3").trim());
    edgeMaterial.color.set(theme.getPropertyValue("--ink-2").trim()); draw();
  };
  const resize = new ResizeObserver(draw), theme = new MutationObserver(recolor);
  resize.observe(frame); theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-ui"] });
  setMeshes(meshes); recolor();
  controlsHost?.append(controls);
  return { element, frame, setMeshes, projectVisible, focusPoint, dispose() {
    if (disposed) return;
    disposed = true; resize.disconnect(); theme.disconnect();
    clearMeshes(); material.dispose(); scoopMaterial.dispose(); contextMaterial.dispose(); edgeMaterial.dispose();
    renderer.dispose(); renderer.forceContextLoss(); controls.remove(); element.remove();
  } };
}
