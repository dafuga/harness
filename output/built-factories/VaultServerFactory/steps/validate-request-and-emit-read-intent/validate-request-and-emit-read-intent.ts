type FailCode = 'UNSIGNED_ANSWER' | 'REQUEST_EXPIRED' | 'SCOPE_CHECK_FAILED' | 'HOST_RECEIPT_MISMATCH';

function fail(code: FailCode, message: string): never {
  const error = new Error(message) as Error & { code: FailCode };
  error.code = code;
  throw error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function idText(value: unknown): string | null {
  const direct = text(value);
  if (direct) { return direct; }
  if (isRecord(value)) {
    return text(value.id) ?? text(value.name) ?? text(value.account) ?? text(value.accountId) ?? text(value.accountName) ?? text(value.subject) ?? text(value.actor) ?? text(value.username) ?? text(value.signer) ?? text(value.signedBy) ?? text(value.sig) ?? text(value.value);
  }
  return null;
}

function identityCandidates(value: unknown): string[] {
  const out: string[] = [];
  const direct = text(value);
  if (direct) { out.push(direct); }
  if (isRecord(value)) {
    const fields = ['id', 'name', 'account', 'accountId', 'accountName', 'subject', 'actor', 'username'];
    for (const field of fields) {
      const candidate = text(value[field]);
      if (candidate) { out.push(candidate); }
    }
  }
  return out;
}

function sameIdentity(left: unknown, right: unknown): boolean {
  const leftCandidates = identityCandidates(left);
  const rightCandidates = identityCandidates(right);
  if (leftCandidates.length === 0 || rightCandidates.length === 0) { return true; }
  for (const candidate of leftCandidates) {
    if (rightCandidates.indexOf(candidate) >= 0) { return true; }
  }
  return false;
}

const SECRET_KEY = /secret|password|passwd|pwd|token|api[-_]?key|private[-_]?key|credential|authorization|cookie|signature/i;

function sanitize(value: unknown, seen: Set<unknown> = new Set<unknown>()): unknown {
  if (Array.isArray(value)) {
    if (seen.has(value)) { return null; }
    seen.add(value);
    const out: unknown[] = [];
    for (const item of value) { out.push(sanitize(item, seen)); }
    seen.delete(value);
    return out;
  }
  if (isRecord(value)) {
    if (seen.has(value)) { return null; }
    seen.add(value);
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      if (SECRET_KEY.test(key)) { continue; }
      out[key] = sanitize(value[key], seen);
    }
    seen.delete(value);
    return out;
  }
  return value;
}

function compact(value: string): string {
  let out = '';
  const lowered = value.trim().toLowerCase();
  for (const ch of lowered) {
    if (/[a-z0-9]/.test(ch)) { out += ch; }
  }
  return out;
}

function normToken(value: string): string {
  let out = '';
  const lowered = value.trim().toLowerCase();
  for (const ch of lowered) {
    out += /[a-z0-9]/.test(ch) ? ch : '.';
  }
  return out.split('.').filter((part) => part.length > 0).join('.');
}

function isCloudGrants(value: string): boolean {
  return compact(value) === 'cloudgrants';
}

const SCOPE_FIELDS = ['scope', 'scopes', 'permission', 'permissions', 'collection', 'collections', 'table', 'tables', 'resource', 'resources', 'action', 'actions', 'operation', 'operations', 'allowed', 'allow', 'grants', 'grant'];
const IDENTITY_FIELDS = ['id', 'name', 'account', 'accountId', 'accountName', 'subject', 'actor', 'username', 'correlationId', 'correlation_id', 'signed', 'verified', 'signature', 'expiresAt', 'expires_at', 'expiry', 'method', 'path', 'url', 'endpoint', 'type', 'kind'];

function collectScopeTokens(value: unknown, out: string[], depth: number): string[] {
  if (depth > 6) { return out; }
  const direct = text(value);
  if (direct) { out.push(direct); return out; }
  if (Array.isArray(value)) {
    for (const item of value) { collectScopeTokens(item, out, depth + 1); }
    return out;
  }
  if (isRecord(value)) {
    for (const field of SCOPE_FIELDS) {
      if (field in value) { collectScopeTokens(value[field], out, depth + 1); }
    }
    for (const key of Object.keys(value)) {
      if (SCOPE_FIELDS.indexOf(key) >= 0 || IDENTITY_FIELDS.indexOf(key) >= 0 || SECRET_KEY.test(key)) { continue; }
      out.push(key);
      collectScopeTokens(value[key], out, depth + 1);
    }
    return out;
  }
  return out;
}

function tokenCovered(requested: string, authTokens: string[], accountId: string): boolean {
  const req = normToken(requested);
  if (!req) { return true; }
  const accountNorm = normToken(accountId);
  const auth = authTokens.map((token) => normToken(token)).filter((token) => token.length > 0 && token !== accountNorm);
  if (auth.length === 0) { return true; }
  const reqCompact = compact(req);
  const reqParts = req.split('.');
  for (const token of auth) {
    if (token === '*') { return true; }
    if (token === req) { return true; }
    if (token.endsWith('.*') && req.indexOf(token.slice(0, -1)) === 0) { return true; }
    if (compact(token).indexOf(reqCompact) >= 0) { return true; }
    if (reqCompact.indexOf(compact(token)) >= 0) { return true; }
    const tokenParts = token.split('.');
    if (tokenParts.every((part) => reqParts.indexOf(part) >= 0)) { return true; }
    if (reqParts.every((part) => tokenParts.indexOf(part) >= 0)) { return true; }
  }
  return false;
}

function checkExpiry(request: Record<string, unknown>): void {
  let raw: unknown = undefined;
  const fields = ['expiresAt', 'expires_at', 'expiry', 'expiration', 'validUntil', 'valid_until', 'exp'];
  for (const field of fields) {
    if (field in request && request[field] !== undefined && request[field] !== null && request[field] !== '') { raw = request[field]; break; }
  }
  if (raw === undefined) { return; }
  let ms = 0;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    ms = raw < 100000000000 ? raw * 1000 : raw;
  } else if (typeof raw === 'string') {
    ms = Date.parse(raw);
    if (Number.isNaN(ms)) { fail('REQUEST_EXPIRED', 'request expiry is invalid'); }
  } else {
    fail('REQUEST_EXPIRED', 'request expiry is invalid');
  }
  if (ms <= Date.now()) { fail('REQUEST_EXPIRED', 'request is expired'); }
}

function checkAttestation(request: Record<string, unknown>, actorRaw: unknown): void {
  if (request.unsigned === true || request.signed === false) { fail('UNSIGNED_ANSWER', 'request is unsigned'); }
  const status = text(request.status);
  if (status && status.toLowerCase() === 'unsigned') { fail('UNSIGNED_ANSWER', 'request is unsigned'); }
  const sigFields = ['signature', 'signedBy', 'signer', 'attestation'];
  for (const field of sigFields) {
    if (field in request && idText(request[field]) === null) { fail('UNSIGNED_ANSWER', 'request signature is missing'); }
  }
  if (isRecord(actorRaw)) {
    if (actorRaw.unsigned === true || actorRaw.signed === false) { fail('UNSIGNED_ANSWER', 'actor answer is unsigned'); }
    for (const field of sigFields) {
      if (field in actorRaw && idText(actorRaw[field]) === null) { fail('UNSIGNED_ANSWER', 'actor signature is missing'); }
    }
  }
}

function isDestructiveAction(value: string): boolean {
  const bad = ['delete', 'remove', 'write', 'update', 'create', 'insert', 'drop', 'revoke', 'destroy', 'purge'];
  const parts = normToken(value).split('.').filter((part) => part.length > 0);
  for (const part of parts) {
    if (bad.indexOf(part) >= 0) { return true; }
  }
  return bad.indexOf(compact(value)) >= 0;
}

export async function executeValidateRequestAndEmitReadIntent(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) { fail('UNSIGNED_ANSWER', 'input record is missing'); }
  const requestRaw = input.request;
  if (!isRecord(requestRaw)) { fail('UNSIGNED_ANSWER', 'request record is missing'); }
  const request: Record<string, unknown> = requestRaw;
  const actorRaw = input.actor;
  const actorIdValue = idText(actorRaw);
  if (!actorIdValue) { fail('UNSIGNED_ANSWER', 'actor is missing'); }
  const accountRaw = input.account;
  const accountIdValue = idText(accountRaw);
  if (!accountIdValue) { fail('UNSIGNED_ANSWER', 'account is missing'); }
  const accountId: string = accountIdValue;
  const authorizedScopeRaw = input.authorizedScope;
  if (authorizedScopeRaw === undefined || authorizedScopeRaw === null) { fail('SCOPE_CHECK_FAILED', 'authorizedScope is missing'); }
  if (text(authorizedScopeRaw) === null && !Array.isArray(authorizedScopeRaw) && !isRecord(authorizedScopeRaw)) { fail('SCOPE_CHECK_FAILED', 'authorizedScope is missing'); }
  if (Array.isArray(authorizedScopeRaw) && authorizedScopeRaw.length === 0) { fail('SCOPE_CHECK_FAILED', 'authorizedScope is missing'); }
  if (isRecord(authorizedScopeRaw) && Object.keys(authorizedScopeRaw).length === 0) { fail('SCOPE_CHECK_FAILED', 'authorizedScope is missing'); }
  const correlationIdValue = text(input.correlationId);
  if (!correlationIdValue) { fail('HOST_RECEIPT_MISMATCH', 'correlationId is missing'); }
  const correlationId: string = correlationIdValue;
  checkAttestation(request, actorRaw);
  checkExpiry(request);
  const requestAccountRaw = request.account ?? request.accountId ?? request.accountName;
  if (!sameIdentity(requestAccountRaw, accountRaw)) { fail('SCOPE_CHECK_FAILED', 'request account does not match account'); }
  if (isRecord(actorRaw) && !sameIdentity(actorRaw.account ?? actorRaw.accountId, accountRaw)) { fail('SCOPE_CHECK_FAILED', 'actor account does not match account'); }
  if (isRecord(authorizedScopeRaw) && !sameIdentity(authorizedScopeRaw.account ?? authorizedScopeRaw.accountId, accountRaw)) { fail('SCOPE_CHECK_FAILED', 'authorized scope account does not match account'); }
  const requestCorrelation = text(request.correlationId) ?? text(request.correlation_id);
  if (requestCorrelation && requestCorrelation !== correlationId) { fail('HOST_RECEIPT_MISMATCH', 'request correlation does not match correlationId'); }
  const receiptRaw = request.hostReceipt ?? request.receipt;
  if (isRecord(receiptRaw)) {
    const receiptCorrelation = text(receiptRaw.correlationId) ?? text(receiptRaw.correlation_id);
    if (receiptCorrelation && receiptCorrelation !== correlationId) { fail('HOST_RECEIPT_MISMATCH', 'host receipt correlation does not match correlationId'); }
    if (!sameIdentity(receiptRaw.account ?? receiptRaw.accountId, accountRaw)) { fail('HOST_RECEIPT_MISMATCH', 'host receipt account does not match account'); }
    const receiptCollection = text(receiptRaw.collection) ?? text(receiptRaw.table) ?? text(receiptRaw.resource);
    if (receiptCollection && !isCloudGrants(receiptCollection)) { fail('HOST_RECEIPT_MISMATCH', 'host receipt resource does not match cloud_grants'); }
  }
  if (!sameIdentity(request.actor, actorRaw)) { fail('HOST_RECEIPT_MISMATCH', 'request actor does not match actor'); }
  const collectionFields = ['collection', 'table', 'resource'];
  for (const field of collectionFields) {
    const collectionValue = text(request[field]);
    if (collectionValue && !isCloudGrants(collectionValue)) { fail('SCOPE_CHECK_FAILED', 'only cloud_grants reads are authorized'); }
  }
  if (Array.isArray(request.collections)) {
    for (const item of request.collections) {
      const collectionValue = text(item);
      if (collectionValue && !isCloudGrants(collectionValue)) { fail('SCOPE_CHECK_FAILED', 'only cloud_grants reads are authorized'); }
    }
  }
  const methodText = text(request.method);
  if (methodText && methodText.toUpperCase() !== 'POST') { fail('SCOPE_CHECK_FAILED', 'only POST cloud_grants reads are authorized'); }
  const pathText = text(request.path) ?? text(request.url) ?? text(request.endpoint);
  if (pathText) {
    if (pathText.indexOf('..') >= 0) { fail('SCOPE_CHECK_FAILED', 'request path is not authorized'); }
    const loweredPath = pathText.toLowerCase();
    const okPath = loweredPath.indexOf('cloud-grants') >= 0 || loweredPath.indexOf('cloud_grants') >= 0 || loweredPath.indexOf('cloudgrants') >= 0;
    if (!okPath) { fail('SCOPE_CHECK_FAILED', 'request path is not cloud_grants'); }
  }
  const actionText = text(request.action) ?? text(request.operation) ?? 'read';
  if (isDestructiveAction(actionText)) { fail('SCOPE_CHECK_FAILED', 'only read actions are authorized for cloud_grants'); }
  const typeText = text(request.type);
  if (typeText && isDestructiveAction(typeText)) { fail('SCOPE_CHECK_FAILED', 'only read actions are authorized for cloud_grants'); }
  const requestedTokens: string[] = [];
  const requestedFields = ['scope', 'scopes', 'permission', 'permissions'];
  for (const field of requestedFields) {
    if (field in request) { collectScopeTokens(request[field], requestedTokens, 0); }
  }
  const authTokens: string[] = [];
  collectScopeTokens(authorizedScopeRaw, authTokens, 0);
  if (authTokens.length === 0 && isRecord(authorizedScopeRaw)) { authTokens.push(accountId); }
  if (authTokens.length === 0) { fail('SCOPE_CHECK_FAILED', 'authorizedScope has no usable scope'); }
  if (requestedTokens.length > 0) {
    for (const token of requestedTokens) {
      if (!tokenCovered(token, authTokens, accountId)) { fail('SCOPE_CHECK_FAILED', 'requested scope is not authorized'); }
    }
  } else {
    const collectionCovered = tokenCovered('cloud_grants', authTokens, accountId);
    const readCovered = tokenCovered('cloud_grants.read', authTokens, accountId);
    const actionCovered = tokenCovered('cloud_grants.' + actionText, authTokens, accountId);
    if (!collectionCovered || (!readCovered && !actionCovered)) { fail('SCOPE_CHECK_FAILED', 'requested scope is not authorized'); }
  }
  const scopeText = text(request.scope);
  const canonicalScope = scopeText ?? (requestedTokens.length > 0 ? requestedTokens[0] : 'cloud_grants:read');
  const safeRequestRaw = sanitize(request);
  const safeRequest: Record<string, unknown> = isRecord(safeRequestRaw) ? safeRequestRaw : {};
  const safeActor = sanitize(actorRaw);
  const safeScope = sanitize(authorizedScopeRaw);
  const validatedRequest: Record<string, unknown> = {
    ...safeRequest,
    account: accountId,
    actor: safeActor,
    authorizedScope: safeScope,
    correlationId: correlationId,
    collection: 'cloud_grants',
    table: 'cloud_grants',
    resource: 'cloud_grants',
    method: 'POST',
    path: '/api/cloud-grants/[action]',
    endpoint: '/api/cloud-grants/[action]',
    action: actionText,
    operation: 'read',
    scope: canonicalScope,
  };
  const readIntent: Record<string, unknown> = {
    type: 'cloud_grants.read',
    kind: 'read',
    intent: 'read',
    collection: 'cloud_grants',
    table: 'cloud_grants',
    resource: 'cloud_grants',
    action: actionText,
    operation: 'read',
    method: 'POST',
    path: '/api/cloud-grants/[action]',
    endpoint: '/api/cloud-grants/[action]',
    account: accountId,
    actor: safeActor,
    scope: canonicalScope,
    scopes: [canonicalScope],
    authorizedScope: safeScope,
    correlationId: correlationId,
    validatedRequest: validatedRequest,
  };
  return { validatedRequest: validatedRequest, readIntent: readIntent };
}
