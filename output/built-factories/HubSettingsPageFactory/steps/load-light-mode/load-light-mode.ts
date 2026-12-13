export async function executeLoadLightMode(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const declared: string[] = ["API_FAILURE", "STEP_FAILURE"];
  const makeError = (code: string, message: string): Error & { code: string } => {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    return error;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw makeError("STEP_FAILURE", "Invalid input");
  }
  const facts: Record<string, unknown> = {};
  for (const key of Object.keys(input)) {
    if (key !== "$model") {
      facts[key] = input[key];
    }
  }
  let reply: Record<string, unknown>;
  try {
    reply = await deps.model({ prompt: "Load lightMode locally with no network I/O. Return lightMode.", facts });
  } catch (err) {
    const code = (err as { code?: unknown } | null | undefined)?.code;
    if (typeof code === "string" && declared.includes(code)) {
      throw err;
    }
    const message = err instanceof Error ? err.message : "Model failure";
    throw makeError("API_FAILURE", message);
  }
  if (!reply || typeof reply !== "object" || Array.isArray(reply)) {
    throw makeError("STEP_FAILURE", "Bad model reply");
  }
  const errorCode: unknown = reply.error ?? reply.code;
  const status: string = typeof reply.status === "string" ? reply.status.toLowerCase() : "";
  if (reply.refused === true || reply.refusal === true || status === "refused" || status === "error" || status === "failure" || (typeof errorCode === "string" && errorCode.length > 0)) {
    const code: string = typeof errorCode === "string" && declared.includes(errorCode) ? errorCode : "STEP_FAILURE";
    const message: string = typeof reply.message === "string" ? reply.message : "Refused";
    throw makeError(code, message);
  }
  if (!("lightMode" in reply) || reply.lightMode === undefined || reply.lightMode === null || reply.lightMode === "") {
    throw makeError("STEP_FAILURE", "Missing lightMode in model reply");
  }
  return { lightMode: reply.lightMode };
}
