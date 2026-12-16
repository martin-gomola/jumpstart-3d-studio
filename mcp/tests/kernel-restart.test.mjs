import test from "node:test";
import assert from "node:assert/strict";
import { KernelClient } from "../../src/kernelClient.js";

// A fake engine: after a fatal error it stays poisoned, like an exhausted WebAssembly heap.
const workers = [];
class FakeWorker {
  constructor() { this.poisoned = false; this.dead = false; workers.push(this); }
  postMessage(msg) {
    const reply = (data) => queueMicrotask(() => !this.dead && this.onmessage({ data }));
    if (msg.type === "init") reply({ type: "ready" });
    else if (msg.type === "build") {
      const huge = msg.bodies.some((b) => b.node.huge);
      if (huge || this.poisoned) { this.poisoned = true; reply({ type: "error", req: msg.req, error: "memory access out of bounds" }); }
      else reply({ type: "built", req: msg.req, results: msg.bodies.map((b) => ({ id: b.id, rev: b.rev, ok: true, mesh: {} })) });
    } else if (msg.type === "step") reply({ type: "step", req: msg.req, data: new ArrayBuffer(1) });
  }
  terminate() { this.dead = true; }
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test("a fatal engine error restarts the engine so later builds and exports still work", async () => {
  globalThis.Worker = FakeWorker;
  workers.length = 0;
  const k = new KernelClient({ parts: [], workerUrl: "w", workerType: "module" });
  k.disk = false;
  k.start();
  await tick();
  k.request([{ id: "fox", key: "fox", node: { t: "mesh", huge: true } }]);
  await tick(); await tick();
  assert.equal(k.get("fox").ok, false);
  assert.match(k.get("fox").error, /ran out of memory/);
  assert.equal(workers.length, 2, "the poisoned engine was replaced");
  assert.equal(workers[0].dead, true);
  k.request([{ id: "small", key: "small", node: { t: "box" } }]);
  await tick(); await tick();
  assert.equal(k.get("small").ok, true);
  assert.equal(k.inflight, null);
  delete globalThis.Worker;
});

test("a worker crash after startup restarts the engine and releases waiting exports", async () => {
  globalThis.Worker = FakeWorker;
  workers.length = 0;
  const k = new KernelClient({ parts: [], workerUrl: "w", workerType: "module" });
  k.disk = false;
  k.start();
  await tick();
  workers[0].postMessage = () => {}; // the export never answers
  const pending = k.step([]);
  workers[0].onerror({ message: "" });
  await assert.rejects(pending, /ran out of memory/);
  await tick();
  assert.equal(workers.length, 2);
  assert.equal(k.ready, true);
  delete globalThis.Worker;
});
