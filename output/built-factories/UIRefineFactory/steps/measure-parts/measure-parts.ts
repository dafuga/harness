export async function executeMeasureParts(input: Record<string, unknown>, deps: { "unit-engine": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (reason = ""): never => { const e = new Error("MEASUREMENT_FAILED" + (reason && ": " + reason)) as Error & { code: string }; e.code = "MEASUREMENT_FAILED"; throw e; };
  if (!input || typeof input !== "object") fail();
  const vr = (input as Record<string, unknown>)["validated-request"] as Record<string, unknown> | undefined;
  if (!vr || typeof vr !== "object") fail();
  const candidateRaw = (input as Record<string, unknown>)["candidate"] as Record<string, unknown> | null | undefined;
  let commit: unknown;
  if (candidateRaw && typeof candidateRaw === "object" && candidateRaw["commit"] !== null && candidateRaw["commit"] !== undefined) {
    commit = candidateRaw["commit"];
  } else {
    const best = vr["best"] as Record<string, unknown> | null | undefined;
    if (best && typeof best === "object" && best["commit"] !== null && best["commit"] !== undefined) commit = best["commit"];
    else commit = vr["commit"];
  }
  const parts = vr["parts"];
  if (commit === null || commit === undefined) fail();
  if (!Array.isArray(parts)) fail();
  if (vr["worktree"] === null || vr["worktree"] === undefined) fail();
  if (vr["remainingMs"] === null || vr["remainingMs"] === undefined) fail();
  const engine = deps["unit-engine"];
  if (typeof engine !== "function") fail();
  let result: Record<string, unknown>;
  try {
    result = await engine("measure", { worktree: vr["worktree"], commit: commit, parts: parts, timeoutMs: vr["remainingMs"] });
  } catch (error) { fail(error instanceof Error ? error.message.slice(0, 600) : ""); }
  if (!result || typeof result !== "object") fail();
  if (result["commit"] !== commit) fail();
  const casesRaw = result["cases"];
  if (!Array.isArray(casesRaw) || casesRaw.length === 0) fail();
  const seenParts = new Set<unknown>();
  for (const c of casesRaw as Array<Record<string, unknown>>) { if (c && typeof c === "object") seenParts.add(c["part"]); }
  for (const p of parts as unknown[]) { if (!seenParts.has(p)) fail(); }
  const cases = (casesRaw as Array<Record<string, unknown>>).map((c) => {
    if (c && typeof c === "object" && typeof c["match"] !== "number") {
      const copy: Record<string, unknown> = { ...(c as Record<string, unknown>), passed: false };
      if (copy["error"] === null) copy["error"] = "No score";
      return copy;
    }
    return c;
  });
  return { measurements: { commit: result["commit"], elapsedMs: result["elapsedMs"], cases: cases } };
}
