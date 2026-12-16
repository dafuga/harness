const DECLARED: readonly string[] = ["CHAT_REQUEST_FAILED", "SNAPSHOT_UNAVAILABLE", "MISSING_FIELD", "INVALID_INPUT"];
function codedError(code: string, message: string): Error {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}
export async function executeLoadCount4(input: Record<string, unknown>, deps: { api: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; local: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  void deps.api;
  void deps.local;
  void deps.tools;
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw codedError("INVALID_INPUT", "Input must be an object containing count4.");
  }
  if (!("count4" in input) || input.count4 === undefined) {
    throw codedError("MISSING_FIELD", "Missing required field: count4.");
  }
  const count4 = input.count4;
  if (count4 === null || (typeof count4 === "string" && count4.trim() === "")) {
    throw codedError("INVALID_INPUT", "Field count4 must not be null or empty.");
  }
  let reply: unknown;
  try {
    reply = await deps.model({
      prompt: "Transform the caller-supplied count4 snapshot locally with no network call and no invented data. Return only count4.",
      facts: { count4 },
    });
  } catch (err) {
    const code = (err as { code?: unknown } | null)?.code;
    if (typeof code === "string" && DECLARED.includes(code)) {
      throw err;
    }
    const message = err instanceof Error ? err.message : "Model call failed.";
    throw codedError("CHAT_REQUEST_FAILED", message);
  }
  if (!reply || typeof reply !== "object" || Array.isArray(reply)) {
    throw codedError("INVALID_INPUT", "Model reply must be an object containing count4.");
  }
  const r = reply as Record<string, unknown>;
  if (typeof r.error === "string" && r.error !== "") {
    if (DECLARED.includes(r.error)) {
      throw codedError(r.error, "Model refused the request.");
    }
    throw codedError("CHAT_REQUEST_FAILED", r.error);
  }
  if (r.refused === true) {
    throw codedError("CHAT_REQUEST_FAILED", "Model refused the request.");
  }
  if (!("count4" in r) || r.count4 === undefined) {
    throw codedError("MISSING_FIELD", "Model reply missing required field: count4.");
  }
  if (r.count4 === null || (typeof r.count4 === "string" && r.count4.trim() === "")) {
    throw codedError("INVALID_INPUT", "Model reply field count4 must not be null or empty.");
  }
  return { count4: r.count4 };
}
