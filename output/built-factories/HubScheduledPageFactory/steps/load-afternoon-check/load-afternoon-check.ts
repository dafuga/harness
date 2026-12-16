const DECLARED_ERRORS: readonly string[] = ["CHAT_REQUEST_FAILED", "SNAPSHOT_UNAVAILABLE", "MISSING_FIELD", "INVALID_INPUT"];
function makeError(code: string, message: string): Error {
  const err = new Error(message);
  (err as unknown as { code: string }).code = code;
  return err;
}
function isDeclared(code: unknown): code is string {
  return typeof code === "string" && DECLARED_ERRORS.includes(code);
}
export async function executeLoadAfternoonCheck(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw makeError("INVALID_INPUT", "Input must be an object containing afternoonCheck.");
  }
  if (!("afternoonCheck" in input) || input.afternoonCheck === undefined || input.afternoonCheck === null) {
    throw makeError("MISSING_FIELD", "Missing required field: afternoonCheck.");
  }
  const afternoonCheck: unknown = input.afternoonCheck;
  if (typeof afternoonCheck === "string" && afternoonCheck.trim() === "") {
    throw makeError("INVALID_INPUT", "afternoonCheck must not be empty.");
  }
  if (typeof afternoonCheck !== "string" && typeof afternoonCheck !== "object") {
    throw makeError("INVALID_INPUT", "afternoonCheck must be a snapshot string or object.");
  }
  if (!deps || typeof deps.model !== "function") {
    throw makeError("CHAT_REQUEST_FAILED", "Model dependency is unavailable.");
  }
  let reply: Record<string, unknown>;
  try {
    reply = await deps.model({
      prompt: "Load the afternoon check from the caller-supplied snapshot and return the afternoonCheck output.",
      facts: { afternoonCheck },
    });
  } catch (err) {
    const code = (err as unknown as { code?: unknown } | null)?.code;
    if (isDeclared(code)) {
      throw err;
    }
    const message = err instanceof Error ? err.message : "Model call failed.";
    throw makeError("CHAT_REQUEST_FAILED", message);
  }
  if (!reply || typeof reply !== "object" || Array.isArray(reply)) {
    throw makeError("INVALID_INPUT", "Model reply must be an object.");
  }
  if (reply.refused === true || (typeof reply.error === "string" && reply.error !== "")) {
    const code = isDeclared(reply.error) ? (reply.error as string) : "INVALID_INPUT";
    const message = typeof reply.message === "string" && reply.message !== "" ? reply.message : "Model refused the afternoonCheck request.";
    throw makeError(code, message);
  }
  if (!("afternoonCheck" in reply) || reply.afternoonCheck === undefined || reply.afternoonCheck === null) {
    throw makeError("MISSING_FIELD", "Model reply is missing required field: afternoonCheck.");
  }
  if (typeof reply.afternoonCheck === "string" && reply.afternoonCheck.trim() === "") {
    throw makeError("MISSING_FIELD", "Model reply afternoonCheck must not be empty.");
  }
  return { afternoonCheck: reply.afternoonCheck };
}
