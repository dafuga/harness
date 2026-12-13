function codedError(code: string, message: string): Error {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

const DECLARED = ["CHAT_REQUEST_FAILED", "SNAPSHOT_UNAVAILABLE", "MISSING_FIELD", "INVALID_INPUT"];

function declaredCode(candidate: unknown, fallback: string): string {
  return typeof candidate === "string" && DECLARED.includes(candidate) ? candidate : fallback;
}

export async function executeLoadReviewWork(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw codedError("INVALID_INPUT", "Input must be an object containing OwnerHomeSnapshot.");
  }
  if (!Object.prototype.hasOwnProperty.call(input, "OwnerHomeSnapshot") || input.OwnerHomeSnapshot === undefined || input.OwnerHomeSnapshot === null) {
    throw codedError("MISSING_FIELD", "OwnerHomeSnapshot is required.");
  }
  const snapshot = input.OwnerHomeSnapshot;
  if (typeof snapshot !== "object" || Array.isArray(snapshot)) {
    throw codedError("SNAPSHOT_UNAVAILABLE", "OwnerHomeSnapshot must be an object from GET /api/hub-home.");
  }
  const snap = snapshot as Record<string, unknown>;
  if (!Object.prototype.hasOwnProperty.call(snap, "reviewWork") || snap.reviewWork === undefined || snap.reviewWork === null) {
    throw codedError("MISSING_FIELD", "OwnerHomeSnapshot.reviewWork is required.");
  }
  const prompt = [
    "Load review work for the hub home page.",
    "Use only the facts provided. The fact OwnerHomeSnapshot is the real snapshot returned by GET /api/hub-home.",
    "Select the reviewWork scheduled field from that snapshot exactly as it appears there. Do not invent, add, drop, rename, or embellish any rows.",
    "Return only an object with the single field reviewWork, whose value is the selected reviewWork scheduled data from the snapshot.",
    "If the snapshot or its reviewWork scheduled field is unavailable, refuse instead of inventing rows.",
  ].join("\n");
  let reply: unknown;
  try {
    reply = await deps.model({ prompt, facts: { OwnerHomeSnapshot: snapshot } });
  } catch (e) {
    const code = declaredCode((e as { code?: unknown } | null)?.code, "CHAT_REQUEST_FAILED");
    if (code !== "CHAT_REQUEST_FAILED" || (e as { code?: unknown } | null)?.code === "CHAT_REQUEST_FAILED") {
      throw e;
    }
    const message = e instanceof Error && e.message ? e.message : "Model call failed.";
    throw codedError("CHAT_REQUEST_FAILED", message);
  }
  if (reply === null || typeof reply !== "object" || Array.isArray(reply)) {
    throw codedError("CHAT_REQUEST_FAILED", "Model reply must be an object.");
  }
  const r = reply as Record<string, unknown>;
  const refusalCode = declaredCode(typeof r.code === "string" ? r.code : undefined, "CHAT_REQUEST_FAILED");
  if (r.refused === true || r.refusal === true || (typeof r.refusal === "string" && r.refusal.length > 0) || r.status === "refused" || r.status === "error" || r.ok === false) {
    throw codedError(refusalCode, typeof r.reason === "string" ? r.reason : typeof r.refusal === "string" ? r.refusal : "Model refused the request.");
  }
  if (typeof r.error === "string" && r.error.length > 0) {
    throw codedError(declaredCode(r.error, "CHAT_REQUEST_FAILED"), r.error);
  }
  if (r.error !== null && typeof r.error === "object") {
    const nested = r.error as Record<string, unknown>;
    throw codedError(declaredCode(nested.code, "CHAT_REQUEST_FAILED"), typeof nested.message === "string" ? nested.message : "Model refused the request.");
  }
  if (r.error !== undefined && r.error !== null) {
    throw codedError("CHAT_REQUEST_FAILED", "Model refused the request.");
  }
  if (!Object.prototype.hasOwnProperty.call(r, "reviewWork") || r.reviewWork === undefined) {
    throw codedError("MISSING_FIELD", "Model reply is missing reviewWork.");
  }
  return { reviewWork: r.reviewWork };
}
