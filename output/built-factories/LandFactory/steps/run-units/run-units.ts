type Commits = { headCommit: string; baseCommit: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function receipt(commits: Commits, fields: Record<string, unknown>): Record<string, unknown> {
  return { "unit-receipt": { status: "completed", ...commits, rows: [], baseline: [], missing: [], cached: 0, elapsedMs: 0, reason: null, ...fields } };
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function replyProblem(reply: unknown, change: Record<string, unknown>): string | null {
  if (!isRecord(reply)) return "Malformed unit-engine reply";
  if (typeof reply["headCommit"] !== "string" || reply["headCommit"] !== change["headCommit"]) return "Unit engine headCommit mismatch";
  if (!Array.isArray(reply["rows"]) || !Array.isArray(reply["baseline"]) || typeof reply["cached"] !== "number" || typeof reply["elapsedMs"] !== "number") return "Malformed unit-engine reply";
  return null;
}

function rowIds(rows: unknown[]): Set<string> {
  const ids = new Set<string>();
  for (const row of rows as Record<string, unknown>[]) { if (row && typeof row === "object" && typeof row["id"] === "string") ids.add(row["id"] as string); }
  return ids;
}

export async function executeRunUnits(input: Record<string, unknown>, deps: { "unit-engine": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const change = input["change"];
  const selected = input["selected-units"];
  if (!isRecord(change) || !isRecord(selected)) {
    const err = new Error("Missing required input: change and selected-units are required") as Error & { code?: string };
    err.code = "MISSING_INPUT";
    throw err;
  }
  const commits = { headCommit: textOf(change["headCommit"]), baseCommit: textOf(change["baseCommit"]) };
  if (selected["skipped"] === true) {
    return receipt(commits, { status: "skipped", reason: typeof selected["reason"] === "string" ? selected["reason"] : null });
  }
  const units = (Array.isArray(selected["units"]) ? (selected["units"] as unknown[]) : []).filter((u): u is string => typeof u === "string");
  if (units.length === 0) return receipt(commits, {});
  const failed = (reason: string) => receipt(commits, { status: "failed", reason });
  try {
    const reply = await deps["unit-engine"]("run", { worktree: change["worktree"], headCommit: change["headCommit"], baseCommit: change["baseCommit"], units: selected["units"], scope: selected["scope"] });
    const problem = replyProblem(reply, change);
    if (problem !== null) return failed(problem);
    const ids = rowIds(reply["rows"] as unknown[]);
    const missing = units.filter((u) => !ids.has(u));
    return receipt(commits, { rows: reply["rows"], baseline: reply["baseline"], missing, cached: reply["cached"], elapsedMs: reply["elapsedMs"] });
  } catch (err) {
    return failed(err instanceof Error && err.message ? err.message : "Unit engine failed");
  }
}
