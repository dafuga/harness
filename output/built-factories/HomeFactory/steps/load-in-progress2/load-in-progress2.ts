export async function executeLoadInProgress2(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (): never => {
    const error = new Error("LOAD_FAILED") as Error & { code: string };
    error.code = "LOAD_FAILED";
    throw error;
  };
  let reply: Record<string, unknown>;
  try {
    reply = await deps.model({
      prompt: "From the GET /api/tracker-overview facts, extract inProgress2, the third NeedsYouTilesGrid tile count. Return an object with only inProgress2 as a number. If unavailable or refused, return refused true with a reason.",
      facts: input,
    });
  } catch (error) {
    throw error;
  }
  if (!reply || typeof reply !== "object" || Array.isArray(reply)) {
    fail();
  }
  if (reply.refused === true) {
    fail();
  }
  if (!Object.prototype.hasOwnProperty.call(reply, "inProgress2")) {
    fail();
  }
  const value = reply.inProgress2;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    fail();
  }
  return { inProgress2: value };
}
