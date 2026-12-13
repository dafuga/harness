function makeError(code: string, message: string): Error {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}
const DECLARED: ReadonlySet<string> = new Set(["CHAT_REQUEST_FAILED", "SNAPSHOT_UNAVAILABLE", "MISSING_FIELD", "INVALID_INPUT"]);
function declaredCode(value: unknown): string | undefined {
  return typeof value === "string" && DECLARED.has(value) ? value : undefined;
}
export async function executeHandleTracker(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw makeError("INVALID_INPUT", "input must be an object");
  }
  const tracker: unknown = input["tracker"];
  if (tracker === undefined || tracker === null || tracker === "") {
    throw makeError("MISSING_FIELD", "tracker is required");
  }
  if (!deps || typeof deps.model !== "function") {
    throw makeError("CHAT_REQUEST_FAILED", "model is unavailable");
  }
  let reply: Record<string, unknown>;
  try {
    reply = await deps.model({
      prompt: "Handle the supplied tracker snapshot. Return an object with exactly the tracker field containing the handled tracker.",
      facts: { tracker },
    });
  } catch (e) {
    const code = declaredCode((e as { code?: unknown } | null | undefined)?.code);
    if (code) {
      throw e;
    }
    const message = e instanceof Error ? e.message : "model call failed";
    throw makeError("CHAT_REQUEST_FAILED", message);
  }
  if (!reply || typeof reply !== "object" || Array.isArray(reply)) {
    throw makeError("CHAT_REQUEST_FAILED", "model reply must be an object");
  }
  const errorValue: unknown = reply["error"];
  if (typeof errorValue === "string" && errorValue !== "") {
    throw makeError(declaredCode(errorValue) ?? "CHAT_REQUEST_FAILED", errorValue);
  }
  if (errorValue && typeof errorValue === "object" && !Array.isArray(errorValue)) {
    const code = declaredCode((errorValue as Record<string, unknown>)["code"]);
    throw makeError(code ?? "CHAT_REQUEST_FAILED", code ?? "model refused the request");
  }
  if (reply["refused"] === true || reply["status"] === "refused" || reply["action"] === "refuse" || reply["action"] === "refused") {
    const code = declaredCode(reply["code"]);
    throw makeError(code ?? "INVALID_INPUT", "request was refused");
  }
  if (!("tracker" in reply) || reply["tracker"] === undefined || reply["tracker"] === null || reply["tracker"] === "") {
    throw makeError("MISSING_FIELD", "model reply is missing tracker");
  }
  return { tracker: reply["tracker"] };
}
