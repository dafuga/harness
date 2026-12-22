export async function executeRunUnits(input: Record<string, unknown>, deps: { "unit-engine": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const change = input["change"] as Record<string, unknown> | undefined;
  const selected = input["selected-units"] as Record<string, unknown> | undefined;
  if (!change || typeof change !== "object" || Array.isArray(change) || !selected || typeof selected !== "object" || Array.isArray(selected)) {
    const err = new Error("Missing required input: change and selected-units are required") as Error & { code?: string };
    err.code = "MISSING_INPUT";
    throw err;
  }
  const headCommit = typeof change["headCommit"] === "string" ? (change["headCommit"] as string) : "";
  const baseCommit = typeof change["baseCommit"] === "string" ? (change["baseCommit"] as string) : "";
  if (selected["skipped"] === true) {
    return { "unit-receipt": { status: "skipped", headCommit, baseCommit, rows: [], baseline: [], missing: [], cached: 0, elapsedMs: 0, reason: typeof selected["reason"] === "string" ? (selected["reason"] as string) : null } };
  }
  const rawUnits = Array.isArray(selected["units"]) ? (selected["units"] as unknown[]) : [];
  const units = rawUnits.filter((u): u is string => typeof u === "string");
  if (units.length === 0) {
    return { "unit-receipt": { status: "completed", headCommit, baseCommit, rows: [], baseline: [], missing: [], cached: 0, elapsedMs: 0, reason: null } };
  }
  const failed = (reason: string): Record<string, unknown> => ({ "unit-receipt": { status: "failed", headCommit, baseCommit, rows: [], baseline: [], missing: [], cached: 0, elapsedMs: 0, reason } });
  try {
    const reply = await deps["unit-engine"]("run", { worktree: change["worktree"], headCommit: change["headCommit"], baseCommit: change["baseCommit"], units: selected["units"], scope: selected["scope"] });
    if (!reply || typeof reply !== "object" || Array.isArray(reply)) return failed("Malformed unit-engine reply");
    if (typeof reply["headCommit"] !== "string" || reply["headCommit"] !== change["headCommit"]) return failed("Unit engine headCommit mismatch");
    if (!Array.isArray(reply["rows"]) || !Array.isArray(reply["baseline"]) || typeof reply["cached"] !== "number" || typeof reply["elapsedMs"] !== "number") return failed("Malformed unit-engine reply");
    const rows = reply["rows"] as Record<string, unknown>[];
    const ids = new Set<string>();
    for (const row of rows) { if (row && typeof row === "object" && typeof row["id"] === "string") ids.add(row["id"] as string); }
    const missing = units.filter((u) => !ids.has(u));
    return { "unit-receipt": { status: "completed", headCommit, baseCommit, rows: reply["rows"], baseline: reply["baseline"], missing, cached: reply["cached"], elapsedMs: reply["elapsedMs"], reason: null } };
  } catch (err) {
    const reason = err instanceof Error && err.message ? err.message : "Unit engine failed";
    return failed(reason);
  }
}
