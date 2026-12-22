export async function executeNameWorseParts(input: Record<string, unknown>, deps: { "dependency-graph": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const comparison = ((input && typeof input === "object" ? input.comparison : undefined) ?? {}) as Record<string, unknown>;
  const change = ((input && typeof input === "object" ? input.change : undefined) ?? {}) as Record<string, unknown>;
  const blockingRaw: unknown[] = Array.isArray(comparison.blocking) ? (comparison.blocking as unknown[]) : [];
  const entries = blockingRaw.map((entry: unknown) => {
    if (typeof entry === "string") return { id: entry, reason: "" };
    const e = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
    const idValue = e.id ?? e.unit ?? e.unitId ?? e.name;
    const id = typeof idValue === "string" ? idValue : idValue == null ? "" : String(idValue);
    const reasonValue = e.reason ?? e.message ?? e.description;
    const reason = typeof reasonValue === "string" ? reasonValue : reasonValue == null ? "" : String(reasonValue);
    return { id, reason };
  });
  if (entries.length === 0) {
    return { "blocking-parts": [] };
  }
  const units = entries.map((e) => e.id);
  const pulls: unknown = Array.isArray(change.pulls) ? change.pulls : [];
  let reach: Record<string, unknown> = {};
  try {
    const result = await deps["dependency-graph"]("read", {
      query: "reach",
      worktree: change.worktree,
      baseCommit: change.baseCommit,
      headCommit: change.headCommit,
      units,
      pulls,
    });
    if (result && typeof result === "object") {
      const r = (result as Record<string, unknown>).reach;
      if (r && typeof r === "object" && !Array.isArray(r)) {
        reach = r as Record<string, unknown>;
      }
    }
  } catch {
    return {
      "blocking-parts": entries.map((e) => ({
        id: e.id,
        parts: [] as string[],
        pulls: [] as number[],
        reason: e.reason + " (could not identify the part)",
      })),
    };
  }
  return {
    "blocking-parts": entries.map((e) => {
      const raw = reach[e.id];
      const rec = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
      const parts = Array.isArray(rec.parts) ? (rec.parts as string[]) : [];
      const reachPulls = Array.isArray(rec.pulls) ? (rec.pulls as number[]) : [];
      return { id: e.id, parts, pulls: reachPulls, reason: e.reason };
    }),
  };
}
