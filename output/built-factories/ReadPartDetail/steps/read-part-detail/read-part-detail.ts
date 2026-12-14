const ALLOWED_CODES: ReadonlySet<string> = new Set(['MALFORMED_REQUEST','UNAUTHENTICATED','UNAUTHORIZED','NOT_FOUND','RATE_LIMITED','UNAVAILABLE']);
function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}
function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function errorCode(v: unknown): string | undefined {
  if (v instanceof Error) {
    const c = (v as Error & { code?: unknown }).code;
    return typeof c === 'string' ? c : undefined;
  }
  if (isRecord(v)) {
    const c = v['code'];
    return typeof c === 'string' ? c : undefined;
  }
  return undefined;
}
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const COMMIT_RE = /^[0-9a-fA-F]{40}$/;
const KINDS: ReadonlySet<string> = new Set(['pages','components','factories']);
export async function executeReadPartDetail(input: Record<string, unknown>, deps: { projects: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!isRecord(input)) fail('MALFORMED_REQUEST', 'input must be an object');
  const projectIdRaw: unknown = input['projectId'];
  if (typeof projectIdRaw !== 'string' || !UUID_RE.test(projectIdRaw)) fail('MALFORMED_REQUEST', 'projectId must be a UUID string');
  const projectId: string = projectIdRaw;
  const kindRaw: unknown = input['kind'];
  if (typeof kindRaw !== 'string' || !KINDS.has(kindRaw)) fail('MALFORMED_REQUEST', 'kind must be pages, components, or factories');
  const kind: string = kindRaw;
  const partIdRaw: unknown = input['partId'];
  if (typeof partIdRaw !== 'string' || partIdRaw.trim().length === 0) fail('MALFORMED_REQUEST', 'partId must be a nonempty string');
  const partId: string = partIdRaw;
  let commit: string | undefined = undefined;
  const commitRaw: unknown = input['commit'];
  if (commitRaw !== undefined) {
    if (typeof commitRaw !== 'string' || !COMMIT_RE.test(commitRaw)) fail('MALFORMED_REQUEST', 'commit must be a 40-hex string when present');
    commit = commitRaw;
  }
  if (!isRecord(deps) || typeof deps.projects !== 'function') fail('UNAVAILABLE', 'projects dependency is unavailable');
  const request: Record<string, unknown> = { operation: 'readPartDetail', projectId, kind, partId };
  if (commit !== undefined) request['commit'] = commit;
  let reply: Record<string, unknown>;
  try {
    reply = await deps.projects('read', request);
  } catch (e: unknown) {
    const code: string | undefined = errorCode(e);
    if (code !== undefined && ALLOWED_CODES.has(code)) {
      const msg: string = e instanceof Error && e.message ? e.message : code;
      fail(code, msg);
    }
    fail('UNAVAILABLE', e instanceof Error ? e.message : 'projects read failed');
  }
  if (!isRecord(reply)) fail('UNAVAILABLE', 'projects read returned a malformed reply');
  const detailRaw: unknown = reply['detail'];
  if (detailRaw === undefined) fail('UNAVAILABLE', 'projects read reply is missing detail');
  const detail: unknown = detailRaw;
  const replyCommitRaw: unknown = reply['commit'];
  let outCommit: string = '';
  if (typeof replyCommitRaw === 'string' && COMMIT_RE.test(replyCommitRaw)) outCommit = replyCommitRaw;
  else if (typeof replyCommitRaw === 'string' && replyCommitRaw.length > 0 && commit === undefined) outCommit = replyCommitRaw;
  else if (commit !== undefined) outCommit = commit;
  else if (typeof replyCommitRaw === 'string') outCommit = replyCommitRaw;
  else outCommit = '';
  const replyKindRaw: unknown = reply['kind'];
  const outKind: string = typeof replyKindRaw === 'string' && KINDS.has(replyKindRaw) ? replyKindRaw : kind;
  const result: Record<string, unknown> = { commit: outCommit, kind: outKind, detail };
  return result;
}
