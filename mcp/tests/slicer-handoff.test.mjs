import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { buildSlicerHandoffLinks, createSlicerHandoff, slicerHandoffPath } from "../server/slicer-handoff.mjs";

test("slicer handoff accepts editor uploads and returns an opaque 3MF download", async () => {
  const handoff = createSlicerHandoff();
  let origin;
  const server = createServer((req, res) => {
    void handoff(req, res, req.url, req.headers.origin === origin);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  origin = `http://127.0.0.1:${server.address().port}`;
  const uploadUrl = origin + "/slicer-handoff";
  const bytes = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from("3D/3dmodel.model")]);
  const upload = (body, headers) => fetch(uploadUrl, { method: "POST", body, headers });
  const allowed = { Origin: origin, "Content-Type": "model/3mf" };
  try {
    assert.equal((await upload(bytes, { "Content-Type": "model/3mf" })).status, 403);
    assert.equal((await upload(bytes, { ...allowed, "Content-Type": "text/html" })).status, 415);
    assert.equal((await upload("not a model", allowed)).status, 400);
    const uploaded = await upload(bytes, allowed);
    assert.equal(uploaded.status, 201);
    const { id } = await uploaded.json();
    assert.match(id, /^[a-f0-9]{48}$/);
    const url = `${uploadUrl}/${id}/model.3mf`;
    assert.equal((await fetch(url, { method: "HEAD" })).headers.get("Content-Length"), String(bytes.length));
    const downloaded = await fetch(url);
    assert.equal(downloaded.headers.get("Content-Type"), "model/3mf");
    assert.equal(downloaded.headers.get("Cache-Control"), "no-store");
    assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), bytes);
    assert.equal((await fetch(`${uploadUrl}/${"0".repeat(48)}/model.3mf`)).status, 404);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test("slicer handoff register validates 3MF payloads, enforces active limit, and builds Bambu Studio links", async () => {
  const handoff = createSlicerHandoff();
  const server = createServer((req, res) => {
    void handoff(req, res, req.url, false);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = `http://localhost:${server.address().port}`;
  const bytes = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from("3D/3dmodel.model")]);
  try {
    assert.throws(() => handoff.register(Buffer.from("not a 3mf")), /valid 3MF/);
    const first = handoff.register(bytes);
    assert.match(first.id, /^[a-f0-9]{48}$/);
    assert.equal(first.ttlSeconds, 300);
    const links = buildSlicerHandoffLinks(origin, first.id);
    assert.equal(links.modelUrl, `${origin}/slicer-handoff/${first.id}/model_${first.id.slice(0, 6)}.3mf`);
    assert.equal(slicerHandoffPath(first.id, "Truhlica v2.3mf"), `/slicer-handoff/${first.id}/truhlica_v2_${first.id.slice(0, 6)}.3mf`);
    assert.equal(links.macosUrl, `bambustudioopen://${encodeURIComponent(links.modelUrl)}`);
    assert.equal(links.desktopUrl, `bambustudio://open?file=${encodeURIComponent(links.modelUrl)}`);
    const downloaded = await fetch(`http://127.0.0.1:${server.address().port}/slicer-handoff/${first.id}/model.3mf`);
    assert.equal(downloaded.status, 200);
    assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), bytes);
    // A full table drops the oldest link instead of refusing the newest export.
    const later = [1, 2, 3, 4].map(() => handoff.register(bytes));
    assert.equal((await fetch(`http://127.0.0.1:${server.address().port}/slicer-handoff/${first.id}/model.3mf`)).status, 404);
    assert.equal((await fetch(`http://127.0.0.1:${server.address().port}${slicerHandoffPath(later[3].id)}`)).status, 200);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test("consecutive slicer handoffs of the same document each serve the complete 3MF under its own name", async () => {
  const handoff = createSlicerHandoff();
  let origin;
  const server = createServer((req, res) => {
    void handoff(req, res, new URL(req.url, origin).pathname, req.headers.origin === origin);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  origin = `http://127.0.0.1:${server.address().port}`;
  const bytes = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from("3D/3dmodel.model"), Buffer.alloc(200000, 7)]);
  try {
    const names = new Set();
    // More handoffs than the active limit: the editor uploads once per "Open in Bambu Studio".
    for (let i = 0; i < 6; i++) {
      const uploaded = await fetch(origin + "/slicer-handoff", { method: "POST", body: bytes, headers: { Origin: origin, "Content-Type": "model/3mf" } });
      assert.equal(uploaded.status, 201, `handoff ${i + 1} upload`);
      const { id } = await uploaded.json();
      const { modelUrl } = buildSlicerHandoffLinks(origin, id, "truhlica");
      const name = modelUrl.split("/").pop();
      assert.ok(!names.has(name), "each handoff gets its own file name");
      names.add(name);
      for (const attempt of [1, 2]) {
        const downloaded = await fetch(modelUrl);
        assert.equal(downloaded.status, 200, `handoff ${i + 1} download ${attempt}`);
        assert.equal(downloaded.headers.get("Content-Length"), String(bytes.length));
        assert.equal(downloaded.headers.get("Content-Disposition"), `attachment; filename="${name}"`);
        assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), bytes);
      }
    }
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
