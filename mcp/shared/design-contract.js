// Document-level acceptance contract: settled bodyCount, body checks and pair
// checks persist on doc.designContract and merge into later same-document
// previews, so a retry cannot silently drop them. Pure module, no DOM.
import { validateToolInput } from "./schema.js";
import { requirementsSchema } from "./requirements.js";
import { validatePairThresholds } from "./pairs.js";

export const DESIGN_CONTRACT_VERSION = 1;
export const MAX_CONTRACT_BYTES = 32_768;
export const MAX_CONTRACT_CHECKS = 64;
export const MAX_CONTRACT_BODIES = 16;
export const MAX_CONTRACT_CHECKS_PER_BODY = 8;
export const MAX_CONTRACT_PAIRS = 8;

const PERSISTENT = ["bodyCount", "bodies", "pairs"];
const TRANSIENT = ["intent", "preserveRegions", "preserveBodyIds", "acceptSkippedSteps"];
const TOP_LEVEL = new Set(["version", "revision", ...PERSISTENT]);

const stable = value => Array.isArray(value) ? `[${value.map(stable).join(",")}]`
  : value && typeof value === "object" ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(",")}}`
  : JSON.stringify(value);
const same = (a, b) => stable(a) === stable(b);
const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
const pick = (source, keys) => Object.fromEntries(keys.filter(key => source?.[key] !== undefined).map(key => [key, source[key]]));
const pairCheckCount = pair => Number(pair.minimumClearance !== undefined) + Number(pair.maximumOverlapVolume !== undefined);
// Same visit count as validateRequirements: regions, change-region targets, pair thresholds and body checks.
const checkCount = fields => (fields.preserveRegions?.length || 0) + (fields.intent?.changeRegion ? fields.intent.targetBodyIds.length : 0) +
  (fields.pairs || []).reduce((sum, pair) => sum + pairCheckCount(pair), 0) + (fields.bodies || []).reduce((sum, body) => sum + body.checks.length, 0);

function persistentOf(fields) {
  const out = {};
  if (fields.bodyCount !== undefined) out.bodyCount = fields.bodyCount;
  const bodies = (fields.bodies || []).filter(body => body.checks.length);
  if (bodies.length) out.bodies = bodies;
  if (fields.pairs?.length) out.pairs = fields.pairs;
  return out;
}

// Entries keyed by exact identity, so ids containing ':' never collide; label is
// the reported form: bodyCount, body:<bodyId>:<checkId>, pair:<pairId>.
const checkKey = (target, id) => JSON.stringify(["body", target, id]);
const pairKey = id => JSON.stringify(["pair", id]);
function entryKeys(fields) {
  const keys = new Map();
  if (fields.bodyCount !== undefined) keys.set("bodyCount", { label: "bodyCount", value: fields.bodyCount });
  for (const body of fields.bodies || []) for (const check of body.checks) keys.set(checkKey(body.target, check.id), { label: `body:${body.target}:${check.id}`, value: check });
  for (const pair of fields.pairs || []) keys.set(pairKey(pair.id), { label: `pair:${pair.id}`, value: pair });
  return keys;
}

// One waive key resolved against stored fields, whole body first. Throws on
// unknown, malformed or ambiguous keys.
function waiverEntry(fields, key) {
  const unknown = () => new Error(`Waive key ${key} does not match the stored design contract`);
  if (key === "bodyCount") {
    if (fields.bodyCount === undefined) throw unknown();
    return { kind: "bodyCount" };
  }
  if (key.startsWith("pair:")) {
    const id = key.slice(5);
    if (!fields.pairs?.some(pair => pair.id === id)) throw unknown();
    return { kind: "pair", id };
  }
  if (!key.startsWith("body:")) throw new Error(`Waive key ${key} is malformed; use bodyCount, body:<id>, body:<id>:<checkId> or pair:<id>`);
  const whole = fields.bodies?.find(body => `body:${body.target}` === key);
  if (whole) return { kind: "body", target: whole.target };
  const matches = (fields.bodies || []).flatMap(body => body.checks.filter(check => `body:${body.target}:${check.id}` === key).map(check => ({ kind: "check", target: body.target, id: check.id })));
  if (!matches.length) throw unknown();
  if (matches.length > 1) throw new Error(`Waive key ${key} is ambiguous across ${matches.length} stored checks; waive the whole body or use contract.mode "replace"`);
  return matches[0];
}

function applyWaiver(fields, entry) {
  if (entry.kind === "bodyCount") delete fields.bodyCount;
  else if (entry.kind === "pair") fields.pairs = fields.pairs.filter(pair => pair.id !== entry.id);
  else if (entry.kind === "body") fields.bodies = fields.bodies.filter(body => body.target !== entry.target);
  else for (const body of fields.bodies) if (body.target === entry.target) body.checks = body.checks.filter(check => check.id !== entry.id);
}

const contractTargets = fields => [...new Set([...(fields.bodies || []).map(body => body.target), ...(fields.pairs || []).flatMap(pair => [pair.a, pair.b])])];

// Bodies a same-document preview inherits checks on, using the resolver's waiver
// rules. A malformed control or waive key fails closed to the whole contract.
export function inheritedContractScope(contract, control) {
  const fields = pick(contract || {}, PERSISTENT);
  const all = { includeAll: fields.bodyCount !== undefined, targets: contractTargets(fields) };
  try {
    if (control === undefined) return all;
    if (!control || typeof control !== "object" || Array.isArray(control)) return all;
    const mode = control.mode ?? "merge";
    const reason = typeof control.reason === "string" && control.reason.trim();
    const waive = control.waive ?? [];
    if (!Array.isArray(waive) || waive.some(key => typeof key !== "string") || new Set(waive).size !== waive.length) return all;
    if (mode === "clear" || mode === "replace") return reason && !waive.length ? { includeAll: false, targets: [] } : all;
    if (mode !== "merge" || (waive.length && !reason)) return all;
    const kept = clone(fields);
    for (const key of waive) applyWaiver(kept, waiverEntry(fields, key));
    const active = persistentOf(kept);
    return { includeAll: active.bodyCount !== undefined, targets: contractTargets(active) };
  } catch { return all; }
}

function assertBounds(fields, label) {
  if ((fields.bodies?.length || 0) > MAX_CONTRACT_BODIES) throw new Error(`${label} exceeds ${MAX_CONTRACT_BODIES} contracted bodies`);
  for (const body of fields.bodies || []) if (body.checks.length > MAX_CONTRACT_CHECKS_PER_BODY) throw new Error(`${label} exceeds ${MAX_CONTRACT_CHECKS_PER_BODY} checks on body ${body.target}`);
  if ((fields.pairs?.length || 0) > MAX_CONTRACT_PAIRS) throw new Error(`${label} exceeds ${MAX_CONTRACT_PAIRS} contracted pairs`);
  if (checkCount(fields) > MAX_CONTRACT_CHECKS) throw new Error(`${label} exceeds the ${MAX_CONTRACT_CHECKS}-check limit`);
}

function validatePersistent(fields, label) {
  assertBounds(fields, label);
  validateToolInput(fields, requirementsSchema, label);
  const unique = (values, what) => { if (new Set(values).size !== values.length) throw new Error(`${label}: ${what} must not contain duplicates`); };
  unique((fields.bodies || []).map(body => body.target), "body targets");
  for (const body of fields.bodies || []) unique(body.checks.map(check => check.id), `check ids for ${body.target}`);
  unique((fields.pairs || []).map(pair => pair.id), "pair ids");
  for (const pair of fields.pairs || []) {
    validatePairThresholds(pair);
    if (pair.a === pair.b) throw new Error(`${label}: pair ${pair.id} operands must be two different bodies`);
  }
}

export function validateDesignContract(contract) {
  if (!contract || typeof contract !== "object" || Array.isArray(contract)) throw new Error("designContract must be an object");
  const unknown = Object.keys(contract).find(key => !TOP_LEVEL.has(key));
  if (unknown) throw new Error(`designContract has unknown property ${unknown}`);
  if (contract.version !== DESIGN_CONTRACT_VERSION) throw new Error(`designContract version must be ${DESIGN_CONTRACT_VERSION}`);
  if (!Number.isInteger(contract.revision) || contract.revision < 1) throw new Error("designContract revision must be an integer of at least 1");
  const fields = pick(contract, PERSISTENT);
  if (!Object.keys(fields).length) throw new Error("designContract must contain bodyCount, bodies or pairs");
  validatePersistent(fields, "designContract");
  if (new TextEncoder().encode(JSON.stringify(contract)).byteLength > MAX_CONTRACT_BYTES) throw new Error(`designContract exceeds ${MAX_CONTRACT_BYTES} bytes`);
  return contract;
}

function buildNext(stored, persistent) {
  if (!Object.keys(persistent).length) return stored ? null : undefined;
  if (stored && same(persistent, pick(stored, PERSISTENT))) return undefined;
  return validateDesignContract({ version: DESIGN_CONTRACT_VERSION, revision: (stored?.revision ?? 0) + 1, ...persistent });
}

const nonEmpty = fields => Object.keys(fields).length ? fields : undefined;

export function resolveDesignContract({ stored, requirements, featureBodyIds = {} } = {}) {
  if (stored === null) stored = undefined;
  if (stored !== undefined) validateDesignContract(stored);
  const resolveRef = ref => { const id = featureBodyIds?.[ref]; return typeof id === "string" ? id : ref; };
  const control = requirements?.contract;
  const transient = pick(requirements, TRANSIENT);
  const incoming = {};
  if (requirements?.bodyCount !== undefined) incoming.bodyCount = requirements.bodyCount;
  if (requirements?.bodies) incoming.bodies = requirements.bodies.map(body => ({ target: resolveRef(body.target), checks: clone(body.checks) }));
  if (requirements?.pairs) incoming.pairs = requirements.pairs.map(pair => ({ ...clone(pair), a: resolveRef(pair.a), b: resolveRef(pair.b) }));
  const targets = (incoming.bodies || []).map(body => body.target);
  const duplicate = targets.find((target, index) => targets.indexOf(target) !== index);
  if (duplicate !== undefined) throw new Error(`Two requirement targets resolve to the same body ${duplicate}`);
  for (const pair of incoming.pairs || []) if (pair.a === pair.b) throw new Error(`Pair ${pair.id} operands resolve to the same body ${pair.a}`);
  const hasIncoming = Object.keys(incoming).length > 0;

  const mode = control?.mode ?? "merge";
  const reason = typeof control?.reason === "string" ? control.reason.trim() : "";
  if (control?.reason !== undefined && !reason) throw new Error("requirements.contract.reason must not be blank");
  const waive = control?.waive || [];
  if (new Set(waive).size !== waive.length) throw new Error("requirements.contract.waive must not contain duplicates");
  if (mode !== "merge" && !reason) throw new Error(`requirements.contract.mode ${mode} requires a reason`);
  if (mode !== "merge" && waive.length) throw new Error(`requirements.contract.waive cannot be combined with mode ${mode}`);
  const storedFields = stored ? pick(stored, PERSISTENT) : {};
  const storedKeys = entryKeys(storedFields);
  const base = { previousRevision: stored?.revision ?? null };

  if (mode === "clear") {
    if (hasIncoming) throw new Error("requirements.contract.mode clear cannot be combined with bodyCount, bodies or pairs");
    const dropped = [...storedKeys.values()].map(entry => entry.label);
    return { effectiveRequirements: nonEmpty(transient), nextContract: stored ? null : undefined,
      report: { mode, ...base, nextRevision: null, changed: Boolean(stored), inheritedCount: 0, added: [], updated: [], waived: [], ...(dropped.length ? { dropped } : {}), reason } };
  }

  if (mode === "replace") {
    const persistent = persistentOf(incoming);
    assertBounds({ ...persistent, ...transient }, "Preview requirements");
    const nextContract = buildNext(stored, persistent);
    const keys = entryKeys(persistent);
    const labels = (map, keep) => [...map].filter(([key]) => keep(key)).map(([, entry]) => entry.label);
    const added = labels(keys, key => !storedKeys.has(key));
    const updated = labels(keys, key => storedKeys.has(key) && !same(storedKeys.get(key).value, keys.get(key).value));
    const dropped = labels(storedKeys, key => !keys.has(key));
    return { effectiveRequirements: nonEmpty({ ...persistent, ...transient }), nextContract,
      report: { mode, ...base, nextRevision: nextContract === null ? null : nextContract?.revision ?? stored?.revision ?? null, changed: nextContract !== undefined,
        inheritedCount: 0, added, updated, waived: [], ...(dropped.length ? { dropped } : {}), reason } };
  }

  if (mode !== "merge") throw new Error(`Unknown requirements.contract.mode ${mode}`);
  if (waive.length && !reason) throw new Error("Waiving settled design contract entries requires requirements.contract.reason");
  const merged = clone(storedFields);
  for (const key of waive) {
    const entry = waiverEntry(storedFields, key);
    const conflicts = entry.kind === "bodyCount" ? incoming.bodyCount !== undefined
      : entry.kind === "pair" ? incoming.pairs?.some(pair => pair.id === entry.id)
      : entry.kind === "body" ? incoming.bodies?.some(body => body.target === entry.target)
      : incoming.bodies?.some(body => body.target === entry.target && body.checks.some(check => check.id === entry.id));
    if (conflicts) throw new Error(`Waive key ${key} conflicts with a requirement supplied in the same preview`);
    applyWaiver(merged, entry);
  }
  const afterWaive = entryKeys(merged);
  const added = [], updated = [], changedKeys = new Set();
  const settle = (key, label, previous, next, replace) => {
    if (previous === undefined) { added.push(label); replace(); }
    else if (!same(previous, next)) { changedKeys.add(key); updated.push(label); replace(); }
  };
  if (incoming.bodyCount !== undefined) settle("bodyCount", "bodyCount", merged.bodyCount, incoming.bodyCount, () => { merged.bodyCount = incoming.bodyCount; });
  for (const body of incoming.bodies || []) {
    merged.bodies ||= [];
    let target = merged.bodies.find(entry => entry.target === body.target);
    if (!target) merged.bodies.push(target = { target: body.target, checks: [] });
    for (const check of body.checks) {
      const index = target.checks.findIndex(entry => entry.id === check.id);
      settle(checkKey(body.target, check.id), `body:${body.target}:${check.id}`, target.checks[index], check, () => { if (index < 0) target.checks.push(check); else target.checks[index] = check; });
    }
  }
  for (const pair of incoming.pairs || []) {
    merged.pairs ||= [];
    const index = merged.pairs.findIndex(entry => entry.id === pair.id);
    settle(pairKey(pair.id), `pair:${pair.id}`, merged.pairs[index], pair, () => { if (index < 0) merged.pairs.push(pair); else merged.pairs[index] = pair; });
  }
  if (updated.length && !reason) throw new Error(`Changing settled design contract entries requires requirements.contract.reason: ${updated.join(", ")}`);
  const persistent = persistentOf(merged);
  assertBounds({ ...persistent, ...transient }, "Merged design contract requirements");
  const nextContract = buildNext(stored, persistent);
  const finalKeys = entryKeys(persistent);
  const inheritedCount = [...finalKeys.keys()].filter(key => afterWaive.has(key) && !changedKeys.has(key)).length;
  const report = stored || hasIncoming || control ? {
    mode, ...base, nextRevision: nextContract === null ? null : nextContract?.revision ?? stored?.revision ?? null, changed: nextContract !== undefined,
    inheritedCount, added, updated, waived: [...waive], ...(reason ? { reason } : {}),
  } : null;
  return { effectiveRequirements: nonEmpty({ ...persistent, ...transient }), nextContract, report };
}
