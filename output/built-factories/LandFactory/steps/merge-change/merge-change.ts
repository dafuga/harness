export async function executeMergeChange(input: Record<string, unknown>, deps: { git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; github: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; "pull-request": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const src = (input ?? {}) as Record<string, unknown>;
  const comparison = (src["comparison"] ?? {}) as Record<string, unknown>;
  const change = (src["change"] ?? {}) as Record<string, unknown>;
  const validated = (src["validated-request"] ?? {}) as Record<string, unknown>;
  const selected = (src["selected-units"] ?? {}) as Record<string, unknown>;
  const asString = (v: unknown): string | null => typeof v === "string" && v.length > 0 ? v : null;
  const mode = asString(change["mode"]) ?? asString(validated["mode"]) ?? "";
  const pr = change["pr"] ?? validated["pr"];
  const originalBase = asString(change["baseCommit"]);
  const sourceCommit = asString(change["sourceCommit"]);
  // The tested commit. It differs from sourceCommit when the change was rebased for the check.
  const checkedCommit = asString(change["headCommit"]);
  const make = (status: string, reason: string, mergeCommit: string | null, baseCommit: string | null, headCommit: string | null): Record<string, unknown> => ({ "merge-result": { status, reason, mergeCommit, baseCommit, headCommit } });
  try {
    const blockingPartsRaw = src["blocking-parts"];
    const blockingPartsCount = Array.isArray(blockingPartsRaw) ? blockingPartsRaw.length : blockingPartsRaw == null ? 0 : 1;
    const comparisonBlocking = Array.isArray(comparison["blocking"]) ? (comparison["blocking"] as unknown[]).length : 0;
    if (asString(comparison["status"]) !== "clear" || blockingPartsCount > 0) {
      let count = Math.max(blockingPartsCount, comparisonBlocking);
      if (count === 0) count = 1;
      return make("blocked", count + " unit(s) block merging", null, originalBase, sourceCommit);
    }
    let headCommit: string | null = sourceCommit;
    let state: string | null = null;
    try {
      const gh = await deps.github("read", { query: "head", mode, pr, batchBranch: asString(validated["batchBranch"]) ?? asString(change["batchBranch"]) ?? asString(change["headBranch"]) ?? "" });
      headCommit = asString(gh["headCommit"]);
      state = asString(gh["state"]);
    } catch {
      return make("blocked", "Could not re-read the head before merging", null, originalBase, sourceCommit);
    }
    let gitResult: Record<string, unknown>;
    try {
      gitResult = await deps.git("read", { query: "moved", baseBranch: change["baseBranch"], baseCommit: originalBase, worktree: change["worktree"] });
    } catch {
      return make("blocked", "Could not re-read the base before merging", null, originalBase, headCommit);
    }
    const reReadBase = asString(gitResult["baseCommit"]);
    if (headCommit !== sourceCommit) {
      return make("retry", "Head moved after checking; retry", null, reReadBase, headCommit);
    }
    if ((mode === "land" || mode === "direct") && state !== "OPEN") {
      return make("retry", "Pull request is not open; retry", null, reReadBase, headCommit);
    }
    if (reReadBase !== originalBase) {
      if (mode === "direct") {
        const movedFiles = gitResult["files"];
        const movedParts = gitResult["parts"];
        if (!Array.isArray(movedFiles) || !Array.isArray(movedParts)) {
          return make("retry", "Base moved and moved files could not be checked; retry", null, reReadBase, headCommit);
        }
        const changeFiles = Array.isArray(change["files"]) ? (change["files"] as unknown[]) : [];
        const directParts = Array.isArray(selected["directParts"]) ? (selected["directParts"] as unknown[]) : [];
        const fileOverlap = movedFiles.some((f) => changeFiles.includes(f));
        const partOverlap = movedParts.some((p) => directParts.includes(p));
        if (fileOverlap || partOverlap) {
          return make("retry", "Base moved over changed files or directly checked parts; retry", null, reReadBase, headCommit);
        }
      } else {
        return make("retry", "Base moved after checking; retry", null, reReadBase, headCommit);
      }
    }
    if (sourceCommit === null || checkedCommit === null || reReadBase === null) {
      return make("blocked", "The checked commits are unknown", null, reReadBase, checkedCommit);
    }
    const method = mode === "sweep" ? "merge" : "squash";
    let mergeResult: Record<string, unknown>;
    try {
      mergeResult = await deps["pull-request"]("merge", { mode, pr, method, sourceCommit, headCommit: checkedCommit, baseCommit: reReadBase, baseBranch: change["baseBranch"], headBranch: change["headBranch"], worktree: change["worktree"] });
    } catch {
      return make("blocked", "Merge call failed", null, reReadBase, headCommit);
    }
    const mergeStatus = asString(mergeResult["status"]);
    if (mergeStatus === "moved") {
      return make("retry", "Base moved during merge; retry", null, reReadBase, headCommit);
    }
    if (mergeStatus !== "merged") {
      return make("blocked", "Merge did not complete", null, reReadBase, headCommit);
    }
    const mergeCommit = asString(mergeResult["mergeCommit"]);
    if (mergeCommit === null || !/^[0-9a-f]{40}$/.test(mergeCommit)) {
      return make("blocked", "Merge returned an invalid merge commit", null, reReadBase, headCommit);
    }
    return make("merged", "Merged", mergeCommit, reReadBase, checkedCommit);
  } catch {
    return make("blocked", "Merge could not be completed", null, originalBase, sourceCommit);
  }
}
