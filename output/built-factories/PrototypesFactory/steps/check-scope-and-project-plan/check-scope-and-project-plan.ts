type CodedError = Error & { code: string };

function fail(code: string, message: string): never {
  const error = new Error(message) as CodedError;
  error.code = code;
  throw error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function textValue(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim() !== '') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
}

function idFrom(value: unknown): string | undefined {
  const direct = textValue(value);
  if (direct !== undefined) return direct;
  if (isRecord(value)) {
    const keys = ['id', 'tenantId', 'projectId', 'ownerId', 'resourceId', 'name', 'sub', 'subject'];
    for (const key of keys) {
      const picked = textValue(value[key]);
      if (picked !== undefined) return picked;
    }
  }
  return undefined;
}

function collectStrings(value: unknown): string[] {
  if (typeof value === 'string') return value.trim() === '' ? [] : [value];
  if (typeof value === 'number' && Number.isFinite(value)) return [String(value)];
  if (Array.isArray(value)) {
    const out: string[] = [];
    for (const item of value) out.push(...collectStrings(item));
    return out;
  }
  const single = idFrom(value);
  return single === undefined ? [] : [single];
}

function pushUnique(target: string[], values: string[]): void {
  for (const value of values) {
    if (!target.includes(value)) target.push(value);
  }
}

interface ScopeConstraints {
  tokens: string[];
  tenantIds: string[];
  projectIds: string[];
  ownerIds: string[];
  resourceIds: string[];
}

function emptyConstraints(): ScopeConstraints {
  return { tokens: [], tenantIds: [], projectIds: [], ownerIds: [], resourceIds: [] };
}

function absorbScope(value: unknown, out: ScopeConstraints): void {
  if (value === true) {
    pushUnique(out.tokens, ['*']);
    return;
  }
  if (typeof value === 'string' || typeof value === 'number') {
    pushUnique(out.tokens, collectStrings(value));
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) absorbScope(item, out);
    return;
  }
  if (!isRecord(value)) return;
  const tokenKeys = ['scope', 'scopes', 'allowedScopes', 'authorizedScopes', 'actions', 'allowedActions', 'permissions', 'capabilities', 'capability', 'grants', 'allowed', 'allow'];
  for (const key of tokenKeys) pushUnique(out.tokens, collectStrings(value[key]));
  pushUnique(out.tenantIds, collectStrings(value['tenantId']));
  pushUnique(out.tenantIds, collectStrings(value['tenantIds']));
  pushUnique(out.tenantIds, collectStrings(value['tenants']));
  pushUnique(out.tenantIds, collectStrings(value['tenant']));
  pushUnique(out.projectIds, collectStrings(value['projectId']));
  pushUnique(out.projectIds, collectStrings(value['projectIds']));
  pushUnique(out.projectIds, collectStrings(value['projects']));
  pushUnique(out.projectIds, collectStrings(value['project']));
  pushUnique(out.ownerIds, collectStrings(value['ownerId']));
  pushUnique(out.ownerIds, collectStrings(value['ownerIds']));
  pushUnique(out.ownerIds, collectStrings(value['owners']));
  pushUnique(out.ownerIds, collectStrings(value['owner']));
  pushUnique(out.resourceIds, collectStrings(value['resourceId']));
  pushUnique(out.resourceIds, collectStrings(value['resourceIds']));
  pushUnique(out.resourceIds, collectStrings(value['resources']));
  pushUnique(out.resourceIds, collectStrings(value['resource']));
  const nestedKeys = ['constraints', 'authorization', 'grant', 'limits', 'scope', 'scopes'];
  for (const key of nestedKeys) {
    const nested = value[key];
    if (isRecord(nested) || Array.isArray(nested)) absorbScope(nested, out);
  }
}

function fieldStrings(source: Record<string, unknown>, keys: string[]): string[] {
  const out: string[] = [];
  for (const key of keys) pushUnique(out, collectStrings(source[key]));
  return out;
}

function tokenMatches(grantedToken: string, neededToken: string): boolean {
  if (grantedToken === '*' || grantedToken === '*:*') return true;
  if (grantedToken === neededToken) return true;
  if (grantedToken.endsWith(':*') && neededToken.startsWith(grantedToken.slice(0, -1))) return true;
  if (grantedToken.endsWith('*') && neededToken.startsWith(grantedToken.slice(0, -1))) return true;
  if (neededToken.startsWith(grantedToken + ':')) return true;
  return false;
}

function checkOverlap(grantedValues: string[], neededValues: string[], label: string): void {
  if (grantedValues.length === 0 || neededValues.length === 0) return;
  if (!neededValues.some((value) => grantedValues.includes(value))) {
    fail('SCOPE_DENIED', 'plan ' + label + ' is outside authorizedScope');
  }
}

function hasUnresolvedComment(plan: Record<string, unknown>): boolean {
  const countKeys = ['unresolvedCommentCount', 'unresolvedCount', 'openBlockingComments'];
  for (const key of countKeys) {
    const count = plan[key];
    if (typeof count === 'number' && count > 0) return true;
  }
  const directKeys = ['unresolvedComments', 'unresolvedComment'];
  for (const key of directKeys) {
    const value = plan[key];
    if (Array.isArray(value) && value.length > 0) return true;
    if (value === true) return true;
    if (textValue(value) !== undefined) return true;
  }
  if (plan['hasUnresolvedComments'] === true || plan['hasUnresolvedComment'] === true) return true;
  const lists = [plan['comments'], plan['commentThreads']];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      if (!isRecord(entry)) continue;
      const statusText = textValue(entry['status']);
      const status = statusText === undefined ? '' : statusText.toLowerCase();
      if (status.includes('unresolved')) return true;
      if (entry['resolved'] === false) return true;
      if (entry['blocking'] === true && status !== 'resolved' && entry['resolved'] !== true) return true;
    }
  }
  return false;
}

const sensitiveKeys = new Set(['secret', 'password', 'passwd', 'token', 'accesstoken', 'apitoken', 'apikey', 'privatekey', 'credential', 'credentials', 'hostsecret', 'receiptsecret']);

function isSensitiveKey(key: string): boolean {
  const lower = key.toLowerCase();
  if (sensitiveKeys.has(lower)) return true;
  return lower.includes('secret') || lower.includes('password') || lower.includes('apikey') || lower.includes('privatekey') || lower.includes('credential');
}

export async function executeCheckScopeAndProjectPlan(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) fail('SCOPE_DENIED', 'input is missing');
  const actor = input['actor'];
  const actorId = idFrom(actor);
  if (actorId === undefined) fail('SCOPE_DENIED', 'actor is missing or unidentified');
  const authorizedScope = input['authorizedScope'];
  if (authorizedScope === undefined || authorizedScope === null || authorizedScope === false) fail('SCOPE_DENIED', 'authorizedScope is missing');
  if (typeof authorizedScope === 'string' && authorizedScope.trim() === '') fail('SCOPE_DENIED', 'authorizedScope is missing');
  if (Array.isArray(authorizedScope) && authorizedScope.length === 0) fail('SCOPE_DENIED', 'authorizedScope is missing');
  if (isRecord(authorizedScope) && Object.keys(authorizedScope).length === 0) fail('SCOPE_DENIED', 'authorizedScope is missing');
  if (isRecord(authorizedScope)) {
    const flags = ['allowed', 'allow', 'permitted', 'authorized'];
    for (const flag of flags) {
      if (authorizedScope[flag] === false) fail('SCOPE_DENIED', 'authorizedScope denies this actor');
    }
  }
  const correlationText = textValue(input['correlationId']);
  if (correlationText === undefined) fail('MISSING_HOST_RECEIPT', 'correlationId is missing so the host receipt trace cannot be verified');
  const planInput = input['plan'];
  if (planInput === undefined || planInput === null || planInput === '') fail('SCOPE_DENIED', 'plan is missing');
  let planRecord: Record<string, unknown>;
  if (typeof planInput === 'string') {
    if (planInput.trim() === '') fail('SCOPE_DENIED', 'plan is missing');
    planRecord = { id: planInput };
  } else if (isRecord(planInput)) {
    if (Object.keys(planInput).length === 0) fail('SCOPE_DENIED', 'plan is missing');
    planRecord = planInput;
  } else {
    return fail('SCOPE_DENIED', 'plan has an unsupported shape');
  }
  const granted = emptyConstraints();
  absorbScope(authorizedScope, granted);
  const neededTokens = fieldStrings(planRecord, ['scope', 'action', 'actions', 'permission', 'permissions', 'capability', 'capabilities']);
  if (granted.tokens.length > 0 && neededTokens.length > 0) {
    for (const neededToken of neededTokens) {
      if (!granted.tokens.some((grantedToken) => tokenMatches(grantedToken, neededToken))) {
        fail('SCOPE_DENIED', 'plan scope ' + neededToken + ' is outside authorizedScope');
      }
    }
  }
  let neededTenantIds = fieldStrings(planRecord, ['tenantId', 'tenant', 'tenant_id']);
  if (neededTenantIds.length === 0 && isRecord(actor)) {
    neededTenantIds = fieldStrings(actor, ['tenantId', 'tenant', 'tenant_id']);
  }
  const neededProjectIds = fieldStrings(planRecord, ['projectId', 'project', 'project_id']);
  const neededOwnerIds = fieldStrings(planRecord, ['ownerId', 'owner', 'createdBy', 'author', 'owner_id']);
  const neededResourceIds = fieldStrings(planRecord, ['resourceId', 'resource', 'resource_id']);
  const planIdText = textValue(planRecord['id']);
  if (planIdText !== undefined && !neededResourceIds.includes(planIdText)) neededResourceIds.push(planIdText);
  checkOverlap(granted.tenantIds, neededTenantIds, 'tenant is outside authorizedScope');
  checkOverlap(granted.projectIds, neededProjectIds, 'project is outside authorizedScope');
  checkOverlap(granted.ownerIds, neededOwnerIds, 'owner is outside authorizedScope');
  checkOverlap(granted.resourceIds, neededResourceIds, 'resource is outside authorizedScope');
  if (hasUnresolvedComment(planRecord)) fail('UNRESOLVED_COMMENT', 'plan has an unresolved comment');
  const scopedPlan: Record<string, unknown> = {};
  for (const entry of Object.entries(planRecord)) {
    if (!isSensitiveKey(entry[0])) scopedPlan[entry[0]] = entry[1];
  }
  scopedPlan['correlationId'] = correlationText;
  return { scopedPlan };
}
