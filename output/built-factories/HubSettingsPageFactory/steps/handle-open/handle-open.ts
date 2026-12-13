export async function executeHandleOpen(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const makeError = (code: string, message: string, reply?: unknown, hasReply?: boolean): Error => {
    const err = new Error(message) as Error & { code: string; $model?: unknown };
    err.code = code;
    if (hasReply) err.$model = { reply };
    return err;
  };
  if (!deps || typeof deps.model !== "function") {
    throw makeError("STEP_FAILURE", "Model dependency is unavailable.");
  }
  const facts: Record<string, unknown> = {};
  if (input && typeof input === "object" && !Array.isArray(input)) {
    for (const key of Object.keys(input)) {
      if (key !== "$model") facts[key] = input[key];
    }
  }
  const reply: Record<string, unknown> = await deps.model({
    prompt: "Handle open port locally with no network I/O. Return only the output field \"open\".",
    facts,
  });
  if (!reply || typeof reply !== "object" || Array.isArray(reply)) {
    throw makeError("STEP_FAILURE", "Model reply is not an object.", reply, true);
  }
  const deniedValues = ["refused", "refuse", "rejected", "failed", "failure", "error", "denied"];
  const statusValues = [reply.status, reply.action, reply.decision, reply.outcome]
    .filter((v): v is string => typeof v === "string")
    .map((v) => v.toLowerCase());
  const nested = reply.result && typeof reply.result === "object" && !Array.isArray(reply.result)
    ? (reply.result as Record<string, unknown>)
    : null;
  const refused =
    reply.refused === true ||
    reply.refusal === true ||
    Boolean(reply.refusal_reason) ||
    Boolean(reply.reason && reply.refused) ||
    reply.ok === false ||
    (nested !== null && (nested.refused === true || nested.ok === false)) ||
    statusValues.some((v) => deniedValues.includes(v)) ||
    (typeof reply.error === "string" && reply.error.length > 0) ||
    (reply.error !== null && typeof reply.error === "object");
  if (refused) {
    throw makeError("STEP_FAILURE", "Action was refused.", reply, true);
  }
  if (!("open" in reply) || reply.open === undefined || reply.open === null) {
    throw makeError("STEP_FAILURE", "Model reply is missing the required \"open\" output.", reply, true);
  }
  return { open: reply.open };
}
