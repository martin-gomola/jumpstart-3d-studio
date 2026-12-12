import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { MCP_TOOL_NAMES } from "../shared/tool-catalog.js";

const root = new URL("../../", import.meta.url);

test("AI connection catalog lists every registered MCP tool exactly once", async () => {
  const files = [
    ["mcp/server/server.mjs", /name:\s*"(jumpstart_[a-z_]+)"/g],
    ["mcp/server/tool-contracts.mjs", /(?:\["|name:\s*")(jumpstart_[a-z_]+)"/g],
    ["mcp/server/frame-contracts.mjs", /name:\s*'(jumpstart_[a-z_]+)'/g],
    ["mcp/server/drawing-contracts.mjs", /name:\s*"(jumpstart_[a-z_]+)"/g],
    ["mcp/server/tutorial-contracts.mjs", /\["(jumpstart_[a-z_]+)"/g],
  ];
  const registered = [];
  for (const [file, pattern] of files) {
    const source = await readFile(new URL(file, root), "utf8");
    registered.push(...Array.from(source.matchAll(pattern), match => match[1]));
  }
  assert.equal(new Set(MCP_TOOL_NAMES).size, MCP_TOOL_NAMES.length, "catalog contains duplicate names");
  assert.deepEqual([...MCP_TOOL_NAMES].sort(), [...registered].sort());
});
