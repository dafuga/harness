export async function executeEmitReadIntents(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    throw error;
  };
  const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
  const text = (value: unknown): string | undefined => typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
  const root: Record<string, unknown> = isRecord(input) ? input : {};
  let rawUnknown: unknown;
  if ('authorized-request' in root) { rawUnknown = root['authorized-request']; }
  else if ('authorizedRequest' in root) { rawUnknown = root['authorizedRequest']; }
  else if ('actor' in root || 'authorizedScope' in root || 'correlationId' in root || 'request' in root || 'authorized' in root) { rawUnknown = root; }
  if (!isRecord(rawUnknown)) { fail('MISSING_RECEIPT', 'authorized-request is missing'); }
  const raw: Record<string, unknown> = rawUnknown;
  const receiptUnknown = raw.receipt ?? raw.authorizationReceipt ?? raw.authorisationReceipt;
  const receipt: Record<string, unknown> | undefined = isRecord(receiptUnknown) ? receiptUnknown : undefined;
  const topCorrelation = text(raw.correlationId) ?? text(raw.correlation_id);
  const receiptCorrelation = receipt ? (text(receipt.correlationId) ?? text(receipt.correlation_id)) : undefined;
  const receiptId = text(raw.receiptId) ?? (receipt ? (text(receipt.receiptId) ?? text(receipt.id)) : undefined) ?? text(receiptUnknown);
  if (!topCorrelation && !receiptCorrelation && !receiptId) { fail('MISSING_RECEIPT', 'authorization receipt is missing'); }
  const correlationId: string = (topCorrelation ?? receiptCorrelation ?? receiptId) as string;
  const requestUnknown = raw.request;
  const request: Record<string, unknown> | undefined = isRecord(requestUnknown) ? requestUnknown : undefined;
  const requestCorrelation = request ? text(request.correlationId) : undefined;
  const correlationValues = [topCorrelation, receiptCorrelation, requestCorrelation].filter((v): v is string => typeof v === 'string');
  if (new Set(correlationValues).size > 1) { fail('RECEIPT_MISMATCH', 'correlation receipt does not match request'); }
  const actorUnknown = raw.actor;
  const actor: Record<string, unknown> | undefined = isRecord(actorUnknown) ? actorUnknown : undefined;
  if (!actor) { fail('NOT_MEMBER', 'actor is missing'); }
  const account = text(actor.account) ?? text(actor.id) ?? text(actor.name);
  if (!account) { fail('NOT_MEMBER', 'actor account is missing'); }
  const receiptAccount = receipt ? text(receipt.account) : undefined;
  if (receiptAccount && receiptAccount !== account) { fail('RECEIPT_MISMATCH', 'receipt account does not match actor account'); }
  const requestAccount = request ? text(request.account) : undefined;
  if (requestAccount && requestAccount !== account) { fail('RECEIPT_MISMATCH', 'request account does not match actor account'); }
  const projectFromRequest = request ? (text(request.project) ?? text(request.projectId)) : undefined;
  const receiptProject = receipt ? text(receipt.project) : undefined;
  if (receiptProject && projectFromRequest && receiptProject !== projectFromRequest) { fail('RECEIPT_MISMATCH', 'receipt project does not match request project'); }
  const memberValue = actor.member;
  const memberTrue = memberValue === true || (typeof memberValue === 'string' && memberValue.toLowerCase() === 'true');
  const memberFalse = memberValue === false || (typeof memberValue === 'string' && memberValue.toLowerCase() === 'false');
  const memberOfUnknown = actor.memberOf ?? actor.member_of ?? actor.groups ?? actor.memberships;
  const memberOf: string[] = Array.isArray(memberOfUnknown) ? memberOfUnknown.map((v) => text(v)).filter((v): v is string => typeof v === 'string') : (text(memberOfUnknown) ? [text(memberOfUnknown) as string] : []);
  if (memberFalse) { fail('NOT_MEMBER', 'actor is not a member'); }
  const inMemberOf = projectFromRequest ? (memberOf.includes(projectFromRequest) || memberOf.includes('*')) : false;
  if (projectFromRequest && memberOf.length > 0 && !inMemberOf) { fail('NOT_MEMBER', 'actor is not a member of the project'); }
  if (!memberTrue && !inMemberOf) { fail('NOT_MEMBER', 'actor membership is not established'); }
  if (!request) { fail('RECEIPT_MISMATCH', 'request is missing from authorized-request'); }
  const project = projectFromRequest;
  if (!project) { fail('RECEIPT_MISMATCH', 'request project is missing'); }
  const scopeTexts = (value: unknown): string[] => {
    if (Array.isArray(value)) { return value.map((v) => text(v)).filter((v): v is string => typeof v === 'string'); }
    const single = text(value);
    return single ? [single] : [];
  };
  const scopes: string[] = [...scopeTexts(raw.authorizedScope), ...scopeTexts(raw.authorizedScopes), ...scopeTexts(raw.scopes), ...scopeTexts(raw.scope)];
  const hasReadScope = scopes.some((s) => s === 'projects:read' || s === 'projects:*' || s === '*');
  if (!hasReadScope) { fail('FORBIDDEN_SCOPE', 'projects:read scope is missing'); }
  const authorizedValue = raw.authorized;
  const authorizedFalse = authorizedValue === false || (typeof authorizedValue === 'string' && authorizedValue.toLowerCase() === 'false');
  if (authorizedFalse) { fail('FORBIDDEN_SCOPE', 'request is not authorized'); }
  const action = text(request.action) ?? text(request.operation) ?? text(request.type);
  if (!action) { fail('RECEIPT_MISMATCH', 'request action is missing'); }
  const normalizedAction = action.toLowerCase().replace(/[^a-z0-9]/g, '');
  const harmfulActions = ['write', 'delete', 'create', 'update', 'remove', 'modify', 'admin'];
  if (harmfulActions.some((part) => normalizedAction.includes(part))) { fail('FORBIDDEN_SCOPE', 'request action is outside read scope'); }
  if (!normalizedAction.includes('read') && !normalizedAction.includes('list') && !normalizedAction.includes('get')) { fail('FORBIDDEN_SCOPE', 'request action is not a read action'); }
  const hasHostFailure = (obj: Record<string, unknown> | undefined): boolean => {
    if (!obj) { return false; }
    const flags = [obj.hostReadFailed, obj.host_read_failed, obj['host-read-failed'], obj.readFailed, obj.hostFailed];
    if (flags.some((v) => v === true || (typeof v === 'string' && v.toLowerCase() === 'true'))) { return true; }
    if (text(obj.hostError) || text(obj.host_error) || text(obj['host-error'])) { return true; }
    if (text(obj.failureCode) === 'HOST_READ_FAILED' || text(obj.errorCode) === 'HOST_READ_FAILED' || text(obj.code) === 'HOST_READ_FAILED') { return true; }
    const errObj = isRecord(obj.error) ? obj.error : undefined;
    if (errObj && text(errObj.code) === 'HOST_READ_FAILED') { return true; }
    if (typeof obj.error === 'string' && obj.error.includes('HOST_READ_FAILED')) { return true; }
    const failObj = isRecord(obj.failure) ? obj.failure : undefined;
    if (failObj && text(failObj.code) === 'HOST_READ_FAILED') { return true; }
    const hostObj = isRecord(obj.hostRead) ? obj.hostRead : undefined;
    if (hostObj && hostObj.failed === true) { return true; }
    return false;
  };
  if (hasHostFailure(root) || hasHostFailure(raw) || hasHostFailure(request) || hasHostFailure(receipt)) { fail('HOST_READ_FAILED', 'host read failed'); }
  const sources = [
    { name: 'listProjects', type: 'projects.read', path: '/api/projects' },
    { name: 'listGithubRepositories', type: 'github.repositories.read', path: '/api/github/repositories' },
    { name: 'getGithubStatus', type: 'github.status.read', path: '/api/github/status' },
  ];
  const intents = sources.map((source) => ({
    kind: 'read',
    type: source.type,
    name: source.name,
    method: 'GET',
    path: source.path,
    endpoint: source.path,
    scope: 'projects:read',
    actor: account,
    account: account,
    project: project,
    correlationId: correlationId,
  }));
  return { 'read-intents': intents };
}
