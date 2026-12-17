// The kernel skips a feature step in the middle of a body's timeline that it cannot build
// (src/kernel.js marks it with an "ℹskip:<featureId>" note) and keeps building the steps after it.
// In the editor that is a recoverable warning; for an MCP preview it means the plan did not
// produce what it asked for, so the preview must fail instead of looking valid.
const SKIP = "ℹskip:";

export function skippedStepError(notes) {
  if (!Array.isArray(notes)) return null;
  const ids = notes.filter((note) => typeof note === "string" && note.startsWith(SKIP)).map((note) => note.slice(SKIP.length) || "unknown");
  if (!ids.length) return null;
  const reasons = notes.filter((note) => typeof note === "string" && !note.startsWith(SKIP) && note.includes("skipped"));
  return `Feature step ${ids.join(", ")} could not be built and was skipped${reasons.length ? `: ${reasons.join(" ")}` : ""}`;
}
