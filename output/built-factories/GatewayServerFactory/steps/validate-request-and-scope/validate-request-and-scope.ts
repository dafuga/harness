export async function executeValidateRequestAndScope(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  function fail(code: string, message: string): never {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    throw error;
  }
  function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
  function nonEmptyString(value: unknown): string | undefined {
    return typeof value === 'string' && value.trim().length > 0 ? value : undefined;
  }
  function collectStrings(value: unknown): string[] {
    if (typeof value === 'string') {
      const text = nonEmptyString(value);
      return text ? [text] : [];
    }
    if (Array.isArray(value)) {
      const out: string[] = [];
      for (const item of value) {
        const text = nonEmptyString(item);
        if (text) out.push(text);
      }
      return out;
    }
    return [];
  }
  function fieldStrings(record: Record<string, unknown>, keys: string[]): string[] {
    const out: string[] = [];
    for (const key of keys) {
      if (key in record) out.push(...collectStrings(record[key]));
    }
    return out;
  }
  function firstString(record: Record<string, unknown>, keys: string[]): string | undefined {
    for (const key of keys) {
      const text = nonEmptyString(record[key]);
      if (text) return text;
    }
    return undefined;
  }
  function collectScopeStrings(value: unknown): string[] {
    const scopeKeys = ['scopes', 'scope', 'allowedScopes', 'authorizedScopes', 'permissions', 'permission', 'roles', 'role', 'groups', 'authorities', 'access', 'allowed', 'entitlements', 'capabilities', 'claims'];
    if (typeof value === 'string' || Array.isArray(value)) return collectStrings(value);
    if (!isRecord(value)) return [];
    const known = fieldStrings(value, scopeKeys);
    const nested = fieldStrings(value, ['authorizedScope']);
    if (known.length > 0 || nested.length > 0) return [...known, ...nested];
    const excluded = new Set(['tenantId', 'tenant_id', 'orgId', 'organizationId', 'workspaceId', 'resourceId', 'resource_id', 'resource', 'id', 'actorId', 'principalId', 'actorIds', 'allowedActorIds', 'allowedActors', 'principalIds', 'principals', 'allowedPrincipals']);
    const out: string[] = [];
    for (const [key, entry] of Object.entries(value)) {
      if (!excluded.has(key)) out.push(...collectStrings(entry));
    }
    return out;
  }
  function hasIntersection(left: string[], right: string[]): boolean {
    return left.some((item) => right.includes(item));
  }
  if (!isRecord(input)) fail('UNAUTHORIZED', 'Input must be an object');
  const correlationId = nonEmptyString(input.correlationId);
  if (!correlationId) fail('UNAUTHORIZED', 'correlationId is missing');
  const requestRaw = input.request;
  if (!isRecord(requestRaw) || Object.keys(requestRaw).length === 0) fail('UNAUTHORIZED', 'request must be a non-empty record');
  const operationKeys = ['operation', 'action', 'method', 'type', 'name', 'resourceId', 'resource_id'];
  for (const key of operationKeys) {
    if (key in requestRaw && requestRaw[key] !== undefined && !nonEmptyString(requestRaw[key])) fail('UNAUTHORIZED', 'request contains a malformed field');
  }
  const tenantKeys = ['tenantId', 'tenant_id', 'orgId', 'organizationId', 'workspaceId'];
  const actorRaw = input.actor;
  let actorId: string | undefined;
  let actorRecord: Record<string, unknown> | undefined;
  let actorScopes: string[] = [];
  if (typeof actorRaw === 'string') {
    actorId = nonEmptyString(actorRaw);
    if (!actorId) fail('UNAUTHORIZED', 'actor is missing');
  } else if (isRecord(actorRaw)) {
    if (Object.keys(actorRaw).length === 0) fail('UNAUTHORIZED', 'actor is missing');
    actorRecord = actorRaw;
    actorId = firstString(actorRaw, ['id', 'actorId', 'actor_id', 'subject', 'sub', 'userId', 'user_id', 'principalId', 'principal_id', 'email', 'name']);
    actorScopes = collectScopeStrings(actorRaw);
    if (!actorId && actorScopes.length === 0) fail('UNAUTHORIZED', 'actor identifier is missing');
    if (actorRaw.authorized === false || actorRaw.allowed === false || actorRaw.active === false) fail('UNAUTHORIZED', 'actor is not authorized');
    const statusText = nonEmptyString(actorRaw.status);
    if (statusText && ['revoked', 'disabled', 'inactive', 'suspended'].includes(statusText.toLowerCase())) fail('UNAUTHORIZED', 'actor is not authorized');
  } else {
    fail('UNAUTHORIZED', 'actor is missing');
  }
  const scopeRaw = input.authorizedScope;
  if (scopeRaw === undefined || scopeRaw === null) fail('UNAUTHORIZED', 'authorizedScope is missing');
  let authorizedScopes: string[] = [];
  let authorizedActorIds: string[] = [];
  let authorizedRecord: Record<string, unknown> | undefined;
  if (typeof scopeRaw === 'string' || Array.isArray(scopeRaw)) {
    authorizedScopes = collectStrings(scopeRaw);
    if (authorizedScopes.length === 0) fail('UNAUTHORIZED', 'authorizedScope is missing');
  } else if (isRecord(scopeRaw)) {
    if (Object.keys(scopeRaw).length === 0) fail('UNAUTHORIZED', 'authorizedScope is missing');
    authorizedRecord = scopeRaw;
    authorizedScopes = collectScopeStrings(scopeRaw);
    authorizedActorIds = fieldStrings(scopeRaw, ['actorIds', 'allowedActorIds', 'allowedActors', 'actorId', 'principalIds', 'principals', 'allowedPrincipals', 'principalId', 'subjects', 'subject']);
    if (authorizedScopes.length === 0 && authorizedActorIds.length === 0) {
      const constraint = firstString(scopeRaw, [...tenantKeys, 'resourceId', 'resource_id', 'resource']);
      if (!constraint) fail('UNAUTHORIZED', 'authorizedScope has no scope constraint');
    }
  } else {
    fail('UNAUTHORIZED', 'authorizedScope is missing');
  }
  if (authorizedActorIds.length > 0 && actorId && !authorizedActorIds.includes(actorId)) fail('UNAUTHORIZED', 'actor is outside authorizedScope');
  if (actorRecord && authorizedRecord) {
    const actorTenant = firstString(actorRecord, tenantKeys);
    const authorizedTenant = firstString(authorizedRecord, tenantKeys);
    if (actorTenant && authorizedTenant && actorTenant !== authorizedTenant) fail('UNAUTHORIZED', 'actor is outside authorizedScope');
  }
  if (authorizedRecord) {
    const requestTenant = firstString(requestRaw, tenantKeys);
    const authorizedTenant = firstString(authorizedRecord, tenantKeys);
    if (requestTenant && authorizedTenant && requestTenant !== authorizedTenant) fail('UNAUTHORIZED', 'request is outside authorizedScope');
  }
  if (actorScopes.length > 0 && authorizedScopes.length > 0 && !actorScopes.includes('*') && !authorizedScopes.includes('*') && !hasIntersection(actorScopes, authorizedScopes)) fail('UNAUTHORIZED', 'actor is outside authorizedScope');
  const requestScopes: string[] = [];
  for (const [key, entry] of Object.entries(requestRaw)) {
    const lowerKey = key.toLowerCase();
    if (lowerKey.endsWith('scope') || lowerKey.endsWith('scopes') || lowerKey.endsWith('permission') || lowerKey.endsWith('permissions')) {
      const values = collectScopeStrings(entry);
      if (values.length === 0) fail('UNAUTHORIZED', 'request contains a malformed scope field');
      requestScopes.push(...values);
    }
  }
  for (const neededScope of requestScopes) {
    if (actorScopes.length > 0 && !actorScopes.includes(neededScope) && !actorScopes.includes('*')) fail('UNAUTHORIZED', 'actor lacks the needed scope');
    if (authorizedScopes.length > 0 && !authorizedScopes.includes(neededScope) && !authorizedScopes.includes('*')) fail('UNAUTHORIZED', 'requested scope is outside authorizedScope');
  }
  const validatedRequest: Record<string, unknown> = { ...requestRaw };
  validatedRequest.correlationId = correlationId;
  if (actorId && validatedRequest.actorId === undefined) validatedRequest.actorId = actorId;
  return { validatedRequest };
}