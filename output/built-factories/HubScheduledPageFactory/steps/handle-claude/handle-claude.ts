export async function executeHandleClaude(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const declared: string[] = ["CHAT_REQUEST_FAILED", "SNAPSHOT_UNAVAILABLE", "MISSING_FIELD", "INVALID_INPUT"];
  function fail(code: string, message: string): Error {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    return err;
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw fail("INVALID_INPUT", "Input must be an object.");
  }
  if (!("claude" in input) || input.claude === undefined) {
    throw fail("MISSING_FIELD", "Missing required field: claude");
  }
  if (input.claude === null) {
    throw fail("SNAPSHOT_UNAVAILABLE", "Snapshot for claude is unavailable.");
  }
  if (typeof input.claude === "string" && input.claude.trim() === "") {
    throw fail("INVALID_INPUT", "Field claude must not be empty.");
  }
  if (typeof input.claude === "object" && !Array.isArray(input.claude) && Object.keys(input.claude as Record<string, unknown>).length === 0) {
    throw fail("INVALID_INPUT", "Field claude must not be empty.");
  }
  if (!deps || typeof deps.model !== "function") {
    throw fail("CHAT_REQUEST_FAILED", "Model dependency is unavailable.");
  }
  let reply: Record<string, unknown>;
  try {
    reply = await deps.model({
      prompt: "HandleClaude: transform the caller-supplied snapshot/input for the claude port. Return an object with exactly the claude field.",
      facts: { claude: input.claude },
    });
  } catch (e) {
    if (e instanceof Error) {
      const code = (e as Error & { code?: unknown }).code;
      if (typeof code === "string" && declared.includes(code)) {
        throw e;
      }
      throw fail("CHAT_REQUEST_FAILED", e.message || "Chat request failed.");
    }
    throw fail("CHAT_REQUEST_FAILED", "Chat request failed.");
  }
  if (!reply || typeof reply !== "object" || Array.isArray(reply)) {
    throw fail("CHAT_REQUEST_FAILED", "Model reply must be an object.");
  }
  if (!("claude" in reply) || reply.claude === undefined) {
    throw fail("CHAT_REQUEST_FAILED", "Model reply is missing required field: claude");
  }
  if (reply.claude === null) {
    throw fail("CHAT_REQUEST_FAILED", "Model reply field claude must not be null.");
  }
  return { claude: reply.claude };
}
