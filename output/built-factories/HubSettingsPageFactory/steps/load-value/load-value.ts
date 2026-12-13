function makeError(code: string, message: string): Error & { code: string } {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  return error;
}

export async function executeLoadValue(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!deps || typeof deps.model !== "function") {
    throw makeError("STEP_FAILURE", "model dependency is missing");
  }
  const facts: Record<string, unknown> = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  let reply: Record<string, unknown>;
  try {
    reply = await deps.model({
      prompt: "LoadValue: load the value locally with no network I/O and return an object with exactly the key value containing the loaded value.",
      facts,
    });
  } catch (caught) {
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    if (code === "API_FAILURE" || code === "STEP_FAILURE") {
      throw caught;
    }
    const message = caught instanceof Error ? caught.message : "model call failed";
    throw makeError("API_FAILURE", message);
  }
  if (!reply || typeof reply !== "object" || Array.isArray(reply)) {
    throw makeError("STEP_FAILURE", "model reply is not an object");
  }
  if (reply.refused === true) {
    throw makeError("API_FAILURE", "model refused the action");
  }
  if (typeof reply.error === "string" && reply.error.length > 0) {
    throw makeError("API_FAILURE", reply.error);
  }
  if (!Object.prototype.hasOwnProperty.call(reply, "value") || reply.value === undefined) {
    throw makeError("STEP_FAILURE", "model reply is missing value");
  }
  return { value: reply.value };
}
