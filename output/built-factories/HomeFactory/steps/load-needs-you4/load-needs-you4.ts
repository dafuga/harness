export async function executeLoadNeedsYou4(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (message: string): never => {
    const error = new Error(message) as Error & { code: string };
    error.code = "LOAD_FAILED";
    throw error;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("LOAD_FAILED");
  }
  const facts: Record<string, unknown> = {};
  for (const key of Object.keys(input)) {
    if (key !== "$model") {
      facts[key] = input[key];
    }
  }
  let reply: Record<string, unknown>;
  try {
    reply = await deps.model({
      prompt: "Port needsYou4 for NeedsYouTilesGrid from GET /api/tracker-overview: return the first ny-grid tile count as the numeric field needsYou4 and no other output fields. If the load cannot be completed, return an error reply without needsYou4.",
      facts,
    });
  } catch (error) {
    throw error;
  }
  if (!reply || typeof reply !== "object" || Array.isArray(reply)) {
    fail("LOAD_FAILED");
  }
  if ("error" in reply || "refused" in reply) {
    fail("LOAD_FAILED");
  }
  const needsYou4 = reply.needsYou4;
  if (typeof needsYou4 !== "number" || !Number.isFinite(needsYou4) || !Number.isInteger(needsYou4) || needsYou4 < 0) {
    fail("LOAD_FAILED");
  }
  return { needsYou4 };
}
