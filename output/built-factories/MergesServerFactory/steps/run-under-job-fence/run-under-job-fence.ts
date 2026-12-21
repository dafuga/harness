export async function executeRunUnderJobFence(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const request = input["validated-request"];
  const fail = (code: string): never => {
    const error = new Error(code) as Error & { code: string };
    error.code = code;
    throw error;
  };

  if (!request || typeof request !== "object" || Array.isArray(request)) fail("INVALID_REQUEST");
  const value = request as Record<string, unknown>;
  const body = value.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) fail("INVALID_REQUEST");
  const payload = body as Record<string, unknown>;
  if (typeof value.peer !== "string" || typeof value.path !== "string" || payload.peer !== value.peer || payload.path !== value.path || (payload.type !== "claim" && payload.type !== "landing") || !Number.isInteger(payload.generation) || !Number.isInteger(payload.currentGeneration)) fail("INVALID_REQUEST");
  if (payload.peer !== "peer-1") fail("WRONG_PEER");
  if (payload.generation !== payload.currentGeneration) fail("STALE_GENERATION");
  if (payload.overlappingClaim === true) fail("OVERLAPPING_CLAIM");

  const jobResult = {
    peer: payload.peer,
    path: payload.path,
    type: payload.type,
    generation: payload.generation,
    status: "completed"
  };
  return { "job-result": jobResult };
}
