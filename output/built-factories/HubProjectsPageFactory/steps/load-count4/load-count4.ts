export async function executeLoadCount4(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  function fail(message: string): Error {
    const err = new Error(message) as Error & { code: string };
    err.code = "LOAD_ERROR";
    return err;
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw fail("input must be an object");
  }
  const projects = input.projects;
  if (!Array.isArray(projects)) {
    throw fail("projects must be an array");
  }
  let reply: Record<string, unknown>;
  try {
    reply = await deps.model({
      prompt: "Read the already-loaded local project collection for the active scope and return its length as the integer count4.",
      facts: { projects },
    });
  } catch (err) {
    const code = (err as { code?: unknown } | null)?.code;
    if (code === "LOAD_ERROR") {
      throw err;
    }
    throw fail(err instanceof Error ? err.message : "model failed");
  }
  if (!reply || typeof reply !== "object" || Array.isArray(reply)) {
    throw fail("model reply must be an object");
  }
  const nested =
    reply.output && typeof reply.output === "object" && !Array.isArray(reply.output)
      ? (reply.output as Record<string, unknown>)
      : reply.outputs && typeof reply.outputs === "object" && !Array.isArray(reply.outputs)
        ? (reply.outputs as Record<string, unknown>)
        : null;
  const source: Record<string, unknown> = nested && reply.count4 === undefined ? nested : reply;
  if (source.refused === true || source.refusal || source.error) {
    const detail =
      typeof source.error === "string"
        ? source.error
        : typeof source.message === "string"
          ? source.message
          : "model refused the action";
    throw fail(detail);
  }
  if (typeof source.code === "string" && source.code !== "LOAD_ERROR" && source.code !== "OK" && source.count4 === undefined) {
    throw fail(source.code);
  }
  if (typeof source.code === "string" && source.code === "LOAD_ERROR") {
    throw fail(typeof source.message === "string" ? source.message : "model refused the action");
  }
  const count4 = source.count4;
  if (typeof count4 !== "number" || !Number.isInteger(count4) || count4 < 0) {
    throw fail("model reply must contain integer count4");
  }
  return { count4 };
}
