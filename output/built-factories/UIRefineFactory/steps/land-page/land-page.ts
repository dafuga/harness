export async function executeLandPage(input: Record<string, unknown>, deps: { "land-factory": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  try {
    const validated = (input?.["validated-request"] ?? {}) as Record<string, any>;
    const pull = (input?.["published-pull"] ?? {}) as Record<string, any>;
    const decision = validated.decision;
    const cases = Array.isArray(validated.best?.cases) ? validated.best.cases : [];
    const allPassed = cases.every((c: any) => c?.passed === true && c?.error == null && c?.dataDiffers === false);
    const prNumber = pull.number;
    const hasNumber = typeof prNumber === "number";
    if (decision === "land" && allPassed && hasNumber) {
      try {
        const reply = (await deps["land-factory"]("run", { pr: prNumber, targets: validated.parts, item: validated.item })) as Record<string, any>;
        const status = reply?.status;
        const validStatuses = ["merged", "blocked", "retry", "refused"];
        if (!validStatuses.includes(status)) {
          return { landing: { status: "refused", mergeCommit: null, note: "LandFactory gave no clear answer" } };
        }
        if (status === "merged" && !(typeof reply.mergeCommit === "string" && /^[0-9a-f]{40}$/.test(reply.mergeCommit))) {
          return { landing: { status: "refused", mergeCommit: null, note: "LandFactory gave no clear answer" } };
        }
        return { landing: { status, mergeCommit: reply.mergeCommit ?? null, note: reply.note } };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return { landing: { status: "refused", mergeCommit: null, note: "LandFactory failed: " + message } };
      }
    }
    let note: unknown;
    if (prNumber == null) {
      note = pull.error ?? null;
    } else if (decision === "land") {
      note = "A case is below its target";
    } else {
      note = "Sent to review";
    }
    return { landing: { status: "skipped", mergeCommit: null, note } };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { landing: { status: "refused", mergeCommit: null, note: "LandFactory failed: " + message } };
  }
}
