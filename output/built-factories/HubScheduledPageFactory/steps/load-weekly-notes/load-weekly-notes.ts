export async function executeLoadWeeklyNotes(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("INVALID_INPUT", "Input must be an object containing weeklyNotes.");
  }
  if (!("weeklyNotes" in input) || input.weeklyNotes === undefined || input.weeklyNotes === null) {
    fail("MISSING_FIELD", "Input is missing required field: weeklyNotes.");
  }
  const reply = await deps.model({
    prompt: "LoadWeeklyNotes: local only, no network call and no fake data. Transform the caller-supplied weeklyNotes snapshot/input and return it as weeklyNotes. Do not invent notes that are not present in the facts. If the action is refused, indicate refusal in the reply.",
    facts: { weeklyNotes: input.weeklyNotes },
  });
  if (!reply || typeof reply !== "object" || Array.isArray(reply)) {
    fail("CHAT_REQUEST_FAILED", "Model reply must be an object containing weeklyNotes.");
  }
  const declared = ["CHAT_REQUEST_FAILED", "SNAPSHOT_UNAVAILABLE", "MISSING_FIELD", "INVALID_INPUT"];
  const refused =
    reply.refused === true ||
    reply.status === "refused" ||
    reply.status === "error" ||
    reply.action === "refused" ||
    reply.error !== undefined;
  if (refused) {
    const code = typeof reply.code === "string" && declared.includes(reply.code) ? reply.code : "CHAT_REQUEST_FAILED";
    fail(code, "Model refused the LoadWeeklyNotes action.");
  }
  if (!("weeklyNotes" in reply) || reply.weeklyNotes === undefined || reply.weeklyNotes === null) {
    fail("CHAT_REQUEST_FAILED", "Model reply is missing required field: weeklyNotes.");
  }
  return { weeklyNotes: reply.weeklyNotes };
}
