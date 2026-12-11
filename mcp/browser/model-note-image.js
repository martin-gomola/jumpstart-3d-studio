import * as THREE from "three";
import { sectionAxes, sectionBoard } from "../shared/section-notes.js";

let renderer;

export function modelNoteImage(mesh, view) {
  const { viewBox: [minX, minY, width, height] } = sectionBoard(view);
  const [u, v, depth] = sectionAxes(view.axis);
  const center = [0, 0, 0];
  center[u] = minX + width / 2;
  center[v] = -minY - height / 2;
  center[depth] = view.offset;
  const distance = Math.max(width, height, mesh.bounds.max[depth] - mesh.bounds.min[depth], 1) * 2;
  const from = center.slice();
  from[depth] += (view.axis === "Z" ? 1 : -1) * distance;
  const camera = new THREE.OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, .001, distance * 3);
  camera.up.setComponent(0, v === 0 ? 1 : 0).setComponent(1, v === 1 ? 1 : 0).setComponent(2, v === 2 ? 1 : 0);
  camera.position.fromArray(from); camera.lookAt(...center);

  renderer ||= new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  const px = 1024 / Math.max(width, height);
  renderer.setSize(Math.max(1, Math.round(width * px)), Math.max(1, Math.round(height * px)), false);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(mesh.vertices), 3));
  geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(mesh.triangles), 1));
  geometry.computeVertexNormals();
  const scene = new THREE.Scene();
  const material = new THREE.MeshStandardMaterial({ color: "#7fa7cf", roughness: .8, side: THREE.DoubleSide });
  scene.add(new THREE.Mesh(geometry, material), new THREE.HemisphereLight(0xffffff, 0x9caec0, 2));
  const light = new THREE.DirectionalLight(0xffffff, 1.65);
  light.position.fromArray(from.map((value, i) => value + (i === depth ? 0 : distance * .3)));
  light.target.position.fromArray(center); scene.add(light, light.target);
  const edges = mesh.triangles.length < 120_000 ? new THREE.EdgesGeometry(geometry, 28) : null;
  const ink = edges && new THREE.LineBasicMaterial({ color: "#325475", transparent: true, opacity: .7 });
  if (edges) scene.add(new THREE.LineSegments(edges, ink));
  try {
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL("image/png");
  } finally {
    geometry.dispose(); material.dispose(); edges?.dispose(); ink?.dispose();
  }
}
