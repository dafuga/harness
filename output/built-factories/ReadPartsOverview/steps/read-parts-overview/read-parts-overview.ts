function fail(code: string, message: string): never { const error = new Error(message) as Error & { code: string }; error.code = code; throw error; }
const ALLOWED = new Set<string>(['MALFORMED_REQUEST', 'UNAUTHENTICATED', 'UNAUTHORIZED', 'NOT_FOUND', 'RATE_LIMITED', 'UNAVAILABLE']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COMMIT_RE = /^[0-9a-f]{40}$/i;
export async function executeReadPartsOverview(input: Record<string, unknown>, deps: { projects: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('MALFORMED_REQUEST', 'input must be an object');
  const projectId: unknown = input.projectId;
  if (typeof projectId !== 'string' || !UUID_RE.test(projectId)) fail('MALFORMED_REQUEST', 'projectId must be a UUID');
  let commit: string | undefined;
  if (input.commit !== undefined) {
    if (typeof input.commit !== 'string' || !COMMIT_RE.test(input.commit)) fail('MALFORMED_REQUEST', 'commit must be 40 hex characters');
    commit = input.commit;
  }
  const request: Record<string, unknown> = { operation: 'readPartsOverview', projectId };
  if (commit !== undefined) request.commit = commit;
  let reply: Record<string, unknown>;
  try {
    reply = await deps.projects('read', request);
  } catch (err) {
    const code: unknown = err && typeof err === 'object' && 'code' in err ? (err as { code: unknown }).code : undefined;
    const message: string = err instanceof Error ? err.message : 'projects read failed';
    if (typeof code === 'string' && ALLOWED.has(code)) fail(code, message);
    fail('UNAVAILABLE', message);
  }
  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) fail('UNAVAILABLE', 'projects read reply must be an object');
  const replyCommit: unknown = reply.commit;
  const resolvedCommit: string | undefined = typeof replyCommit === 'string' && replyCommit.length > 0 ? replyCommit : commit;
  if (typeof resolvedCommit !== 'string' || resolvedCommit.length === 0) fail('UNAVAILABLE', 'projects read reply missing commit');
  if (!('overview' in reply) || reply.overview === undefined) fail('UNAVAILABLE', 'projects read reply missing overview');
  const overview: unknown = reply.overview;
  return { commit: resolvedCommit, overview };
}
