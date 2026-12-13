export async function executeLoadMacApp(input: Record<string, unknown>, deps: { api: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (message: string): Error => {
    const err = new Error(message) as Error & { code: string };
    err.code = "STEP_FAILURE";
    return err;
  };
  let reply: Record<string, unknown>;
  try {
    reply = await deps.model({
      prompt: "LoadMacApp: load the macApp port using GET /api/project-overview and return macApp.",
      facts: { ...input },
    });
  } catch (cause) {
    const code = (cause as { code?: unknown } | null)?.code;
    if (code === "API_FAILURE" || code === "STEP_FAILURE") {
      throw cause;
    }
    throw fail(cause instanceof Error ? cause.message : "STEP_FAILURE");
  }
  if (!reply || typeof reply !== "object" || Array.isArray(reply)) {
    throw fail("STEP_FAILURE");
  }
  if (!Object.prototype.hasOwnProperty.call(reply, "macApp") || reply.macApp === undefined || reply.macApp === null) {
    throw fail("STEP_FAILURE");
  }
  return { macApp: reply.macApp };
}
