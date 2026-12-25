export async function executeSelectUnits(input: Record<string, unknown>, deps: { "dependency-graph": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (): never => { const e = new Error("UNITS_NOT_SELECTED") as Error & { code: string }; e.code = "UNITS_NOT_SELECTED"; throw e; };
  const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
  const vrRaw = input["validated-request"] ?? input["validatedRequest"];
  const changeRaw = input["change"];
  if (!isObj(vrRaw) || !isObj(changeRaw)) fail();
  const vr = vrRaw as Record<string, unknown>;
  const change = changeRaw as Record<string, unknown>;
  const pick = (...vals: unknown[]) => { for (const v of vals) { if (v !== undefined && v !== null) return v; } return undefined; };
  const mode = pick(vr.mode, change.mode, input.mode);
  const full = pick(vr.full, vr.fullTests, change.full, input.full) === true;
  const scope = mode === "direct" ? "direct" : full ? "full" : "affected";
  const skipTests = pick(vr.skipTests, vr.skip_tests, change.skipTests, input.skipTests) === true;
  const byVal = pick(vr.by, vr.requestedBy, vr.user, vr.actor, change.by, input.by);
  const by = typeof byVal === "string" ? byVal : byVal == null ? "" : String(byVal);
  if (skipTests) {
    return { "selected-units": { scope, units: [], directParts: [], skipped: true, reason: "Tests skipped by " + by } };
  }
  const targetsRaw = pick(vr.targets, change.targets, input.targets);
  const targets: string[] = Array.isArray(targetsRaw) ? targetsRaw.filter((x): x is string => typeof x === "string") : typeof targetsRaw === "string" ? [targetsRaw] : [];
  const filesRaw = pick(change.files, vr.files, input.files);
  const files = Array.isArray(filesRaw) ? filesRaw : [];
  const worktree = pick(change.worktree, vr.worktree, input.worktree);
  const baseCommit = pick(change.baseCommit, vr.baseCommit, input.baseCommit);
  const headCommit = pick(change.headCommit, vr.headCommit, change.sourceCommit, input.headCommit);
  let result: Record<string, unknown>;
  try {
    result = await deps["dependency-graph"]("read", { query: "select", scope, worktree, baseCommit, headCommit, files, targets });
  } catch { fail(); }
  if (!isObj(result)) fail();
  const unitsRaw = result.units;
  if (!Array.isArray(unitsRaw) || !unitsRaw.every((u) => typeof u === "string")) fail();
  const dedupe = (arr: string[]) => [...new Set(arr)];
  const units = dedupe(unitsRaw as string[]);
  const partsRaw = result.parts;
  const parts: string[] = Array.isArray(partsRaw) ? partsRaw.filter((p): p is string => typeof p === "string") : [];
  const directParts = dedupe([...parts, ...targets]);
  return { "selected-units": { scope, units, directParts, skipped: false, reason: null } };
}
