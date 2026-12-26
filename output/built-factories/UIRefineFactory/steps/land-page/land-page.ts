type LandDeps = { "land-factory": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> };

const LAND_STATUSES = ["merged", "blocked", "retry", "refused"];

function refused(note: string): Record<string, unknown> {
  return { landing: { status: "refused", mergeCommit: null, note } };
}

function failureNote(err: unknown): string {
  return "LandFactory failed: " + (err instanceof Error ? err.message : String(err));
}

function readyToLand(validated: Record<string, any>, pull: Record<string, any>): boolean {
  const cases = Array.isArray(validated.best?.cases) ? validated.best.cases : [];
  const allPassed = cases.every((c: any) => c?.passed === true && c?.error == null && c?.dataDiffers === false);
  return validated.decision === "land" && allPassed && typeof pull.number === "number";
}

function landingFromReply(reply: Record<string, any>): Record<string, unknown> {
  const status = reply?.status;
  if (!LAND_STATUSES.includes(status)) return refused("LandFactory gave no clear answer");
  const commitIsHex = typeof reply.mergeCommit === "string" && /^[0-9a-f]{40}$/.test(reply.mergeCommit);
  if (status === "merged" && !commitIsHex) return refused("LandFactory gave no clear answer");
  return { landing: { status, mergeCommit: reply.mergeCommit ?? null, note: reply.note } };
}

async function runLand(deps: LandDeps, validated: Record<string, any>, pr: number): Promise<Record<string, unknown>> {
  try {
    const reply = (await deps["land-factory"]("run", { pr, targets: validated.parts, item: validated.item })) as Record<string, any>;
    return landingFromReply(reply);
  } catch (err) {
    return refused(failureNote(err));
  }
}

function skipNote(validated: Record<string, any>, pull: Record<string, any>): unknown {
  if (pull.number == null) return pull.error ?? null;
  return validated.decision === "land" ? "A case is below its target" : "Sent to review";
}

export async function executeLandPage(input: Record<string, unknown>, deps: LandDeps): Promise<Record<string, unknown>> {
  try {
    const validated = (input?.["validated-request"] ?? {}) as Record<string, any>;
    const pull = (input?.["published-pull"] ?? {}) as Record<string, any>;
    if (readyToLand(validated, pull)) return await runLand(deps, validated, pull.number);
    return { landing: { status: "skipped", mergeCommit: null, note: skipNote(validated, pull) } };
  } catch (err) {
    return refused(failureNote(err));
  }
}
