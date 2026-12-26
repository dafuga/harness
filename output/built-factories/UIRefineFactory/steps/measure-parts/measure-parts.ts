type Rec = Record<string, unknown>;
type Engine = (action: string, request: Rec) => Promise<Rec>;

function fail(): never {
  const e = new Error("MEASUREMENT_FAILED") as Error & { code: string };
  e.code = "MEASUREMENT_FAILED";
  throw e;
}

function isRecord(value: unknown): value is Rec {
  return Boolean(value) && typeof value === "object";
}

function present(value: unknown): boolean {
  return value !== null && value !== undefined;
}

function pickCommit(candidate: unknown, vr: Rec): unknown {
  if (isRecord(candidate) && present(candidate["commit"])) return candidate["commit"];
  const best = vr["best"];
  if (isRecord(best) && present(best["commit"])) return best["commit"];
  return vr["commit"];
}

function readRequest(input: unknown): { vr: Rec; commit: unknown; parts: unknown[] } {
  if (!isRecord(input)) fail();
  const vr = input["validated-request"];
  if (!isRecord(vr)) fail();
  const commit = pickCommit(input["candidate"], vr);
  const parts = vr["parts"];
  if (!present(commit) || !Array.isArray(parts)) fail();
  if (!present(vr["worktree"]) || !present(vr["remainingMs"])) fail();
  return { vr, commit, parts };
}

async function measure(engine: Engine, vr: Rec, commit: unknown, parts: unknown[]): Promise<Rec> {
  try {
    return await engine("measure", { worktree: vr["worktree"], commit: commit, parts: parts, timeoutMs: vr["remainingMs"] });
  } catch {
    return fail();
  }
}

function checkedCases(result: unknown, commit: unknown, parts: unknown[]): unknown[] {
  if (!isRecord(result) || result["commit"] !== commit) fail();
  const cases = result["cases"];
  if (!Array.isArray(cases) || cases.length === 0) fail();
  const seenParts = new Set<unknown>(cases.filter(isRecord).map((c) => c["part"]));
  if (parts.some((p) => !seenParts.has(p))) fail();
  return cases;
}

function scoredCase(c: unknown): unknown {
  if (!isRecord(c) || typeof c["match"] === "number") return c;
  const copy: Rec = { ...c, passed: false };
  if (copy["error"] === null) copy["error"] = "No score";
  return copy;
}

export async function executeMeasureParts(input: Record<string, unknown>, deps: { "unit-engine": Engine }): Promise<Record<string, unknown>> {
  const { vr, commit, parts } = readRequest(input);
  const engine = deps["unit-engine"];
  if (typeof engine !== "function") fail();
  const result = await measure(engine, vr, commit, parts);
  const cases = checkedCases(result, commit, parts);
  return { measurements: { commit: result["commit"], elapsedMs: result["elapsedMs"], cases: cases.map(scoredCase) } };
}
