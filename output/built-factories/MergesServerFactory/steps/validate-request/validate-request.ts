export async function executeValidateRequest(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string): never => { throw Object.assign(new Error(code), { code }); };
  const peer = input.peer;
  const path = input.path;
  const body = input.body;
  if (peer === undefined || path === undefined || body === undefined) fail("INVALID_REQUEST");
  if (typeof peer !== "string" || !peer.trim() || typeof path !== "string" || !path.trim() || body === null || typeof body !== "object" || Array.isArray(body)) fail("INVALID_REQUEST");

  const request = body as Record<string, unknown>;
  const authenticatedPeer = request.peer ?? request.authenticatedPeer;
  if (authenticatedPeer !== undefined && authenticatedPeer !== peer) fail("WRONG_PEER");
  if (request.generation !== undefined && request.currentGeneration !== undefined && request.generation !== request.currentGeneration) fail("STALE_GENERATION");

  const claimPath = request.path;
  if (claimPath !== undefined && claimPath !== path) fail("INVALID_REQUEST");
  const kind = request.type ?? request.operation;
  const claims = request.existingClaims;
  if (kind === "claim" && Array.isArray(claims)) {
    for (const item of claims) {
      if (typeof item === "string" && (path === item || path.startsWith(item + "/") || item.startsWith(path + "/"))) fail("OVERLAPPING_CLAIM");
      if (item && typeof item === "object" && "path" in item) {
        const other = (item as { path: unknown }).path;
        if (typeof other === "string" && (path === other || path.startsWith(other + "/") || other.startsWith(path + "/"))) fail("OVERLAPPING_CLAIM");
      }
    }
  }
  return { "validated-request": { peer, path, body } };
}
