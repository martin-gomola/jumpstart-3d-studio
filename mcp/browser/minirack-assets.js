import { toB64 } from "../../src/meshimport.js";

export const PARTS_URL = "microlab/";
const assets = new Map();

export async function minirackDigest(bytes) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(hash, value => value.toString(16).padStart(2, "0")).join("");
}

// Bundled parts never change within a build, so each is fetched and hashed once.
export function partAsset(file) {
  if (!assets.has(file)) assets.set(file, (async () => {
    const response = await fetch(PARTS_URL + file);
    if (!response.ok) throw new Error(`${file} is missing from this build. Run npm run build.`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    return { assetId: await minirackDigest(bytes), name: file, format: file.endsWith(".stl") ? "stl" : "step", sizeBytes: bytes.byteLength, base64: toB64(bytes) };
  })().catch(error => { assets.delete(file); throw error; }));
  return assets.get(file);
}
