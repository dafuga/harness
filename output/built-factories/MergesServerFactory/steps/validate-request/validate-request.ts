function fail(code: string): never {
  throw Object.assign(new Error(code), { code });
}

function filledText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function claimedPath(item: unknown): unknown {
  if (typeof item === "string") return item;
  if (item && typeof item === "object" && "path" in item) return (item as { path: unknown }).path;
  return undefined;
}

function overlaps(path: string, other: unknown): boolean {
  return typeof other === "string" && (path === other || path.startsWith(other + "/") || other.startsWith(path + "/"));
}

function checkClaims(request: Record<string, unknown>, path: string): void {
  const kind = request.type ?? request.operation;
  const claims = request.existingClaims;
  if (kind !== "claim" || !Array.isArray(claims)) return;
  if (claims.some((item) => overlaps(path, claimedPath(item)))) fail("OVERLAPPING_CLAIM");
}

export async function executeValidateRequest(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { peer, path, body } = input;
  if (peer === undefined || path === undefined || body === undefined) fail("INVALID_REQUEST");
  if (!filledText(peer) || !filledText(path) || body === null || typeof body !== "object" || Array.isArray(body)) fail("INVALID_REQUEST");

  const request = body as Record<string, unknown>;
  const authenticatedPeer = request.peer ?? request.authenticatedPeer;
  if (authenticatedPeer !== undefined && authenticatedPeer !== peer) fail("WRONG_PEER");
  if (request.generation !== undefined && request.currentGeneration !== undefined && request.generation !== request.currentGeneration) fail("STALE_GENERATION");
  if (request.path !== undefined && request.path !== path) fail("INVALID_REQUEST");
  checkClaims(request, path);
  return { "validated-request": { peer, path, body } };
}
