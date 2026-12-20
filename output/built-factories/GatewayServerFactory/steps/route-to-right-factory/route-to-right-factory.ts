type DeclaredErrorCode = 'RATE_LIMITED' | 'LIMIT_STORE_DOWN' | 'UNAUTHORIZED' | 'HOST_RECEIPT_MISSING';
const DECLARED_CODES: DeclaredErrorCode[] = ['RATE_LIMITED', 'LIMIT_STORE_DOWN', 'UNAUTHORIZED', 'HOST_RECEIPT_MISSING'];
function makeError(code: DeclaredErrorCode, message: string): Error & { code: DeclaredErrorCode } {
  const err = new Error(message) as Error & { code: DeclaredErrorCode };
  err.code = code;
  return err;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function asId(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}
function extractActorId(value: unknown): string | null {
  const direct = asId(value);
  if (direct !== null) return direct;
  if (isRecord(value)) {
    return asId(value.id) ?? asId(value.actorId) ?? asId(value.userId) ?? asId(value.principalId) ?? asId(value.sub) ?? asId(value.subjectId) ?? asId(value.name);
  }
  return null;
}
function normalizeScopes(value: unknown): string[] {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) return [];
    return trimmed.split(/[\s,;]+/).map((part) => part.trim()).filter((part) => part.length > 0);
  }
  if (typeof value === 'number') {
    const id = asId(value);
    return id !== null ? [id] : [];
  }
  if (Array.isArray(value)) {
    const out: string[] = [];
    for (const item of value) {
      for (const scope of normalizeScopes(item)) out.push(scope);
    }
    return out;
  }
  if (isRecord(value)) {
    const fields = ['scope', 'scopes', 'permission', 'permissions', 'allowedScopes', 'authorizedScopes', 'actions', 'access'];
    for (const field of fields) {
      if (field in value) {
        const scopes = normalizeScopes(value[field]);
        if (scopes.length > 0) return scopes;
      }
    }
    if (value.authorized === true || value.allowed === true || value.granted === true) return ['*'];
    const roles = normalizeScopes(value.roles);
    if (roles.some((role) => role.toLowerCase() === 'admin' || role.toLowerCase() === 'superuser' || role === '*')) return ['*'];
    return roles;
  }
  if (value === true) return ['*'];
  return [];
}
function scopeMatches(granted: string, needed: string): boolean {
  const g = granted.trim().toLowerCase();
  const n = needed.trim().toLowerCase();
  if (g.length === 0 || n.length === 0) return false;
  if (g === '*' || g === n) return true;
  if (g.endsWith('*')) {
    const prefix = g.slice(0, -1);
    if (prefix.length > 0 && n.startsWith(prefix)) return true;
  }
  return false;
}
function containsCode(value: unknown, code: string, depth: number): boolean {
  if (depth > 6) return false;
  if (typeof value === 'string') return value.includes(code);
  if (Array.isArray(value)) {
    for (const item of value) {
      if (containsCode(item, code, depth + 1)) return true;
    }
    return false;
  }
  if (isRecord(value)) {
    for (const entry of Object.entries(value)) {
      if (entry[0].includes(code)) return true;
      if (containsCode(entry[1], code, depth + 1)) return true;
    }
    return false;
  }
  return false;
}
function findAnyDeclaredCode(value: unknown, depth: number): DeclaredErrorCode | null {
  if (depth > 6) return null;
  if (typeof value === 'string') {
    for (const code of DECLARED_CODES) {
      if (value.includes(code)) return code;
    }
    return null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findAnyDeclaredCode(item, depth + 1);
      if (found !== null) return found;
    }
    return null;
  }
  if (isRecord(value)) {
    for (const entry of Object.entries(value)) {
      for (const code of DECLARED_CODES) {
        if (entry[0].includes(code)) return code;
      }
      const found = findAnyDeclaredCode(entry[1], depth + 1);
      if (found !== null) return found;
    }
  }
  return null;
}
function hasLimitStoreDown(value: unknown, depth: number): boolean {
  if (depth > 6) return false;
  if (typeof value === 'string') return value.includes('LIMIT_STORE_DOWN');
  if (Array.isArray(value)) {
    for (const item of value) {
      if (hasLimitStoreDown(item, depth + 1)) return true;
    }
    return false;
  }
  if (isRecord(value)) {
    for (const entry of Object.entries(value)) {
      const key = entry[0];
      const lowerKey = key.toLowerCase();
      const item = entry[1];
      if (key.includes('LIMIT_STORE_DOWN')) return true;
      if ((lowerKey === 'limitstoredown' || lowerKey === 'ratelimitstoredown' || lowerKey === 'limit_store_down' || lowerKey === 'storedown') && (item === true || item === 'down' || item === 'unavailable' || item === 'error')) return true;
      if (lowerKey.includes('limitstore') && typeof item === 'string') {
        const status = item.trim().toLowerCase();
        if (status === 'down' || status === 'unavailable' || status === 'error' || status === 'failed' || status === 'offline') return true;
      }
      if (hasLimitStoreDown(item, depth + 1)) return true;
    }
  }
  return false;
}
function codeFromActionValue(value: unknown): DeclaredErrorCode | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = codeFromActionValue(item);
      if (found !== null) return found;
    }
    return null;
  }
  if (typeof value === 'string') {
    return findAnyDeclaredCode(value, 0);
  }
  if (!isRecord(value)) return null;
  const direct = findAnyDeclaredCode(value, 0);
  if (direct !== null) return direct;
  let text = '';
  try {
    text = JSON.stringify(value).toLowerCase();
  } catch {
    return null;
  }
  if (text.includes('limit') && (text.includes('down') || text.includes('unavailable') || text.includes('store'))) return 'LIMIT_STORE_DOWN';
  const fatal = value.fatal === true || value.failed === true || value.isError === true || value.error === true;
  if (!fatal) return null;
  if (text.includes('rate')) return 'RATE_LIMITED';
  if (text.includes('unauthorized') || text.includes('authorization') || text.includes('forbidden')) return 'UNAUTHORIZED';
  if (text.includes('receipt') || text.includes('host')) return 'HOST_RECEIPT_MISSING';
  if (text.includes('limit')) return 'LIMIT_STORE_DOWN';
  return null;
}
function isConfirmed(value: unknown): boolean {
  if (value === true || value === 1 || value === 'true' || value === 'confirmed' || value === 'ok') return true;
  if (isRecord(value)) {
    return value.confirmed === true || value.ok === true || value.granted === true || value.status === 'confirmed' || value.status === 'ok';
  }
  return false;
}
function deriveResourceSegment(operation: string, explicit: string | null): string {
  if (explicit !== null) return explicit;
  let rest = operation.trim().replace(/^(read|list|get|retrieve|view|search|create|update|delete|remove|edit|write|patch|put|post)/i, '');
  rest = rest.replace(/(Request|Input|Params)$/i, '');
  if (rest.length === 0) {
    rest = operation.toLowerCase().includes('resource') ? 'resource' : 'default';
  }
  let segment = rest.charAt(0).toLowerCase() + rest.slice(1);
  const lower = segment.toLowerCase();
  if (lower === 'resources') {
    segment = 'resource';
  } else if (segment.length > 4 && lower.endsWith('s') && !lower.endsWith('ss') && !lower.endsWith('us') && !lower.endsWith('is')) {
    segment = segment.slice(0, -1);
  }
  return segment.length > 0 ? segment : 'resource';
}
function toFactoryName(segment: string, explicit: string | null): string {
  if (explicit !== null) return explicit;
  const parts = segment.split(/[^A-Za-z0-9]+/).filter((part) => part.length > 0);
  const pascal = parts.map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join('');
  return (pascal.length > 0 ? pascal : 'Default') + 'Factory';
}
function deriveScope(operation: string, segment: string): string | null {
  const op = operation.toLowerCase();
  const seg = segment.toLowerCase();
  if (/(read|list|get|retrieve|view|search)/.test(op)) return seg + ':read';
  if (/(delete|remove)/.test(op)) return seg + ':delete';
  if (/(create|update|edit|write|patch|put|post)/.test(op)) return seg + ':write';
  return null;
}
function deriveMethod(operation: string, explicit: string | null): string | null {
  if (explicit !== null) return explicit.toUpperCase();
  const op = operation.toLowerCase();
  if (/(delete|remove)/.test(op)) return 'DELETE';
  if (/(create|post)/.test(op)) return 'POST';
  if (/patch/.test(op)) return 'PATCH';
  if (/(put|replace)/.test(op)) return 'PUT';
  if (/(update|edit|write)/.test(op)) return 'PATCH';
  if (/(read|list|get|retrieve|view|search)/.test(op)) return 'GET';
  return null;
}
export async function executeRouteToRightFactory(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    throw makeError('HOST_RECEIPT_MISSING', 'host receipt missing');
  }
  if (hasLimitStoreDown(input, 0)) {
    throw makeError('LIMIT_STORE_DOWN', 'limit store down');
  }
  const actionCode = codeFromActionValue(input.$actions) ?? codeFromActionValue(input.actions);
  if (actionCode !== null) {
    throw makeError(actionCode, 'injected failure ' + actionCode);
  }
  const injectedFields = ['injectedError', 'simulatedError', 'failureError', 'errorCode', 'forcedError'];
  for (const field of injectedFields) {
    if (field in input) {
      const found = findAnyDeclaredCode(input[field], 0);
      if (found !== null) throw makeError(found, 'injected failure ' + found);
    }
  }
  const missingReceiptFields = ['hostReceiptMissing', 'receiptMissing', 'validationReceiptMissing'];
  for (const field of missingReceiptFields) {
    if (input[field] === true) {
      throw makeError('HOST_RECEIPT_MISSING', 'host receipt missing');
    }
  }
  const actorRaw = input.actor;
  const actorId = extractActorId(actorRaw);
  if (actorId === null) {
    throw makeError('UNAUTHORIZED', 'actor missing or invalid');
  }
  if (isRecord(actorRaw) && (actorRaw.authorized === false || actorRaw.allowed === false || actorRaw.active === false || actorRaw.enabled === false || actorRaw.status === 'suspended' || actorRaw.status === 'disabled' || actorRaw.status === 'revoked')) {
    throw makeError('UNAUTHORIZED', 'actor not authorized');
  }
  const authorizedScopeRaw = input.authorizedScope;
  if (isRecord(authorizedScopeRaw) && (authorizedScopeRaw.authorized === false || authorizedScopeRaw.allowed === false || authorizedScopeRaw.granted === false)) {
    throw makeError('UNAUTHORIZED', 'scope not authorized');
  }
  const authorizedScopes = normalizeScopes(authorizedScopeRaw);
  if (authorizedScopes.length === 0) {
    throw makeError('UNAUTHORIZED', 'authorized scope missing or invalid');
  }
  if (!isRecord(input.validatedRequest)) {
    throw makeError('HOST_RECEIPT_MISSING', 'host receipt missing');
  }
  const validated = input.validatedRequest;
  const correlationId = asId(input.correlationId) ?? asId(input.correlation);
  if (correlationId === null) {
    throw makeError('HOST_RECEIPT_MISSING', 'correlation receipt missing');
  }
  const receiptFields = ['hostReceipt', 'receipt', 'validationReceipt', 'hostValidationReceipt', 'validatedReceipt'];
  for (const field of receiptFields) {
    if (field in input) {
      const receipt = input[field];
      if (receipt === false || receipt === null || receipt === '' || (isRecord(receipt) && Object.keys(receipt).length === 0)) {
        throw makeError('HOST_RECEIPT_MISSING', 'host receipt missing');
      }
    }
  }
  if (validated.hostReceiptMissing === true || validated.receiptMissing === true) {
    throw makeError('HOST_RECEIPT_MISSING', 'host receipt missing');
  }
  const operation = asId(validated.operation) ?? asId(validated.action) ?? asId(validated.type) ?? asId(validated.name);
  if (operation === null) {
    throw makeError('HOST_RECEIPT_MISSING', 'validated request incomplete');
  }
  const rateFlags = ['rateLimited', 'isRateLimited', 'rateLimitExceeded', 'limitExceeded'];
  for (const field of rateFlags) {
    if (input[field] === true) {
      throw makeError('RATE_LIMITED', 'rate limited');
    }
  }
  const rateRaw = input.rateLimitConfirmed ?? input.rate_limit_confirmed ?? input.rateLimitOk ?? input.limitConfirmed;
  if (!isConfirmed(rateRaw)) {
    throw makeError('RATE_LIMITED', 'rate limit not confirmed');
  }
  const validatedActorId = extractActorId(validated.actorId ?? validated.actor) ?? extractActorId(validated.principalId) ?? extractActorId(validated.userId);
  if (validatedActorId !== null && validatedActorId !== actorId) {
    throw makeError('UNAUTHORIZED', 'actor mismatch');
  }
  const validatedCorrelationId = asId(validated.correlationId) ?? asId(validated.correlation);
  if (validatedCorrelationId !== null && validatedCorrelationId !== correlationId) {
    throw makeError('HOST_RECEIPT_MISSING', 'correlation receipt mismatch');
  }
  const validatedScopeRaw = validated.scope ?? validated.neededScope ?? validated.permission ?? validated.scopes;
  const validatedScopes = normalizeScopes(validatedScopeRaw);
  const resourceRecord = isRecord(validated.resource) ? validated.resource : null;
  const explicitResourceType = asId(validated.resourceType) ?? asId(validated.resourceKind) ?? asId(validated.resource) ?? (resourceRecord !== null ? (asId(resourceRecord.type) ?? asId(resourceRecord.kind) ?? asId(resourceRecord.name)) : null);
  const resourceSegment = deriveResourceSegment(operation, explicitResourceType);
  const derivedScope = deriveScope(operation, resourceSegment);
  if (validatedScopes.length > 0) {
    const matched = validatedScopes.some((needed) => authorizedScopes.some((granted) => scopeMatches(granted, needed)));
    const operationMatched = authorizedScopes.some((granted) => granted.toLowerCase() === operation.toLowerCase());
    if (!matched && !operationMatched) {
      throw makeError('UNAUTHORIZED', 'scope not authorized for validated request');
    }
  }
  let resourceId = asId(validated.resourceId) ?? asId(validated.resourceIdentifier);
  if (resourceId === null && resourceRecord !== null) {
    resourceId = asId(resourceRecord.id) ?? asId(resourceRecord.resourceId);
  }
  const explicitFactory = asId(validated.factory) ?? asId(validated.targetFactory) ?? asId(validated.factoryName) ?? asId(validated.handlerFactory) ?? asId(validated.routeFactory);
  const factoryName = toFactoryName(resourceSegment, explicitFactory);
  const explicitPath = asId(validated.path) ?? asId(validated.route) ?? asId(validated.endpoint);
  const concretePath = explicitPath ?? (resourceId !== null ? '/api/' + resourceSegment.toLowerCase() + '/' + resourceId : '/api/' + resourceSegment.toLowerCase());
  const explicitMethod = asId(validated.method) ?? asId(validated.httpMethod) ?? asId(validated.httpVerb);
  const intentScope = validatedScopes.length > 0 ? validatedScopes[0] : (derivedScope ?? (authorizedScopes[0] !== '*' ? authorizedScopes[0] : null));
  const routedRequestIntent: Record<string, unknown> = {
    type: 'routedRequestIntent',
    intentType: 'routedRequestIntent',
    kind: 'RouteToRightFactory',
    operation: operation,
    resourceId: resourceId,
    resourceType: resourceSegment,
    scope: intentScope,
    authorizedScope: authorizedScopeRaw,
    authorizedScopes: authorizedScopes,
    actorId: actorId,
    correlationId: correlationId,
    factory: factoryName,
    targetFactory: factoryName,
    factoryRoute: factoryName,
    route: concretePath,
    path: concretePath,
    pathPattern: '/api/[...path]',
    catchAllPath: '/api/[...path]',
    method: deriveMethod(operation, explicitMethod),
    params: {
      resourceId: resourceId,
      path: resourceId !== null ? [resourceSegment, resourceId] : [resourceSegment]
    },
    validatedRequest: {
      operation: operation,
      resourceId: resourceId,
      scope: validatedScopes.length > 0 ? validatedScopes[0] : intentScope,
      correlationId: validatedCorrelationId ?? correlationId,
      actorId: validatedActorId ?? actorId
    }
  };
  return { routedRequestIntent: routedRequestIntent };
}