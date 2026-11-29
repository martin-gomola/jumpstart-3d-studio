#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { request } from "./agent-runner.mjs";

export function measureSideGaps(rim, lip) {
  const valid = sample => !sample?.ambiguous && sample?.intervals?.length === 2 &&
    sample.intervals.every(interval => interval.length === 2 && interval.every(Number.isFinite) && interval[0] < interval[1]) &&
    sample.intervals[0][1] < sample.intervals[1][0];
  if (!valid(rim) || !valid(lip)) return null;
  return [lip.intervals[0][0] - rim.intervals[0][1], rim.intervals[1][0] - lip.intervals[1][1]];
}

export async function measureLidFit(call, document, caseId, lidId, spec) {
  const { center = [0, 0], levelsZ, seatZ, minimumSideClearanceMm } = spec;
  assert(Array.isArray(center) && center.length === 2 && center.every(Number.isFinite), "center must contain world X and Y");
  assert(Array.isArray(levelsZ) && levelsZ.length > 0 && levelsZ.length <= 8 && levelsZ.every(Number.isFinite), "Supply 1 to 8 section heights in levelsZ");
  assert(Number.isFinite(seatZ) && levelsZ.every(z => z < seatZ), "Sections must be below the seating plane");
  assert(Number.isFinite(minimumSideClearanceMm) && minimumSideClearanceMm >= 0, "Supply minimumSideClearanceMm");
  assert(caseId !== lidId && [caseId, lidId].every(id => document.bodies.some(body => body.id === id)), "Choose two bodies in the current document");
  const samples = levelsZ.flatMap(z => ["X", "Y"].map(axis => ({ axis, point: [...center, z] })));
  const options = { expectedRevision: document.revision, samples };
  const rim = await call("jumpstart_inspect_geometry", { ...options, bodyId: caseId,
    againstBodyId: lidId, pairChecks: { maximumOverlapVolume: 0 } });
  const lid = await call("jumpstart_inspect_geometry", { ...options, bodyId: lidId });
  const current = [rim, lid].every(result => result.revision === document.revision);
  const sections = levelsZ.map((z, index) => {
    const x = measureSideGaps(rim.samples?.[2 * index], lid.samples?.[2 * index]);
    const y = measureSideGaps(rim.samples?.[2 * index + 1], lid.samples?.[2 * index + 1]);
    return { z, xMm: x, yMm: y, pass: !!x && !!y && [...x, ...y].every(gap => gap >= minimumSideClearanceMm - 0.001) };
  });
  const { pair } = rim;
  const witnesses = [pair?.witnessPoints?.a, pair?.witnessPoints?.b];
  const seated = pair?.status === "measured" && Number.isFinite(pair.distanceMm) && pair.distanceMm <= 0.001 &&
    witnesses.every(point => Number.isFinite(point?.[2]) && Math.abs(point[2] - seatZ) <= 0.05);
  const singleSolids = [rim, lid].every(result => result.meshValidation?.valid === true);
  return { pass: current && singleSolids && seated && pair?.acceptance?.passed === true && sections.every(section => section.pass),
    revision: document.revision, current, singleSolids, seated, seatZ, minimumSideClearanceMm, pair, sections };
}

async function main() {
  const [editorId, caseId, lidId, specPath] = process.argv.slice(2);
  assert(editorId && caseId && lidId && specPath, "Usage: npm run benchmark:lid-fit -- EDITOR_ID CASE_BODY_ID LID_BODY_ID SPEC.json");
  const endpoint = new URL(process.env.JUMPSTART_MCP_HTTP_URL || "http://127.0.0.1:3210/__mcp/rpc");
  assert(endpoint.protocol === "http:" && ["localhost", "127.0.0.1"].includes(endpoint.hostname), "Use the local MCP broker");
  const call = async (name, args) => (await request(endpoint, name, { ...args, editorId })).value;
  const document = await call("jumpstart_get_document", { includeGeometry: false });
  const spec = JSON.parse(await readFile(specPath, "utf8"));
  const report = await measureLidFit(call, document, caseId, lidId, spec);
  console.log(JSON.stringify(report, null, 2));
  if (!report.pass) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
