export async function executeHandleAll(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const makeError = (code: string, message: string): Error => {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    return error;
  };
  const declared = ["CHAT_REQUEST_FAILED", "SNAPSHOT_UNAVAILABLE", "MISSING_FIELD", "INVALID_INPUT"];
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw makeError("INVALID_INPUT", "Input must be an object");
  }
  if (!("all" in input) || input.all === undefined) {
    throw makeError("MISSING_FIELD", "Missing required field: all");
  }
  if (input.all === null) {
    throw makeError("SNAPSHOT_UNAVAILABLE", "Snapshot is unavailable");
  }
  if (!deps || typeof deps.model !== "function") {
    throw makeError("INVALID_INPUT", "A model dependency is required");
  }
  let reply: Record<string, unknown>;
  try {
    reply = await deps.model({
      prompt: "HandleAll: transform the caller-supplied snapshot for the all port and return the all output field.",
      facts: { ...input },
    });
  } catch (caught) {
    if (caught instanceof Error) {
      const code = (caught as Error & { code?: unknown }).code;
      if (typeof code === "string" && declared.includes(code)) {
        throw caught;
      }
      throw makeError("CHAT_REQUEST_FAILED", caught.message || "Model request failed");
    }
    throw makeError("CHAT_REQUEST_FAILED", "Model request failed");
  }
  if (!reply || typeof reply !== "object" || Array.isArray(reply)) {
    throw makeError("CHAT_REQUEST_FAILED", "Model reply must be an object");
  }
  if (reply.refused === true || reply.refusal === true || reply.refusedAction === true) {
    throw makeError("INVALID_INPUT", "Action refused");
  }
  if (!("all" in reply) || reply.all === undefined) {
    throw makeError("CHAT_REQUEST_FAILED", "Model reply is missing required output field: all");
  }
  return { all: reply.all };
}
