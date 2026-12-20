export async function executeAuthorizeScope(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  function deny(message: string): never {
    const err = new Error('SCOPE_DENIED: ' + message) as Error & { code: string };
    err.code = 'SCOPE_DENIED';
    throw err;
  }
  function isMissing(v: unknown): boolean {
    if (v === undefined || v === null) return true;
    if (typeof v === 'string' && v.trim() === '') return true;
    if (Array.isArray(v) && v.length === 0) return true;
    if (typeof v === 'object' && Object.keys(v as Record<string, unknown>).length === 0) return true;
    return false;
  }
  function asText(v: unknown): string | null {
    if (typeof v === 'string') { const t = v.trim(); return t === '' ? null : t; }
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    return null;
  }
  function pickText(v: unknown, keys: string[]): string | null {
    const direct = asText(v);
    if (direct) return direct;
    if (Array.isArray(v)) { for (const item of v) { const t = pickText(item, keys); if (t) return t; } return null; }
    if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>;
      for (const k of keys) { const t = asText(o[k]); if (t) return t; }
      for (const k of keys) { const nested = o[k]; if (nested && typeof nested === 'object' && !Array.isArray(nested)) { const t = pickText(nested, keys); if (t) return t; } }
    }
    return null;
  }
  function listTexts(v: unknown, keys: string[]): string[] {
    if (v === undefined || v === null) return [];
    const out: string[] = [];
    const pushOne = (x: unknown) => { const t = pickText(x, keys) ?? asText(x); if (t) out.push(t); };
    if (Array.isArray(v)) { for (const item of v) pushOne(item); } else { pushOne(v); }
    return out;
  }
  function includesToken(list: string[], token: string | null): boolean {
    if (!token) return false;
    const t = token.toLowerCase();
    for (const x of list) { if (x === '*' || x.toLowerCase() === t) return true; const parts = x.split(/[\s:,;/|]+/).filter(Boolean); for (const p of parts) { if (p === '*' || p.toLowerCase() === t) return true; } }
    return false;
  }
  function collectAllText(v: unknown, out: string[]): void {
    const t = asText(v);
    if (t) { out.push(t); return; }
    if (Array.isArray(v)) { for (const x of v) collectAllText(x, out); return; }
    if (v && typeof v === 'object') { const vals = Object.values(v as Record<string, unknown>); for (const x of vals) collectAllText(x, out); }
  }
  function textsFromFields(scope: Record<string, unknown>, fields: string[], keys: string[]): string[] {
    const out: string[] = [];
    for (const k of fields) { if (Object.prototype.hasOwnProperty.call(scope, k)) { const vals = listTexts(scope[k], keys); for (const x of vals) out.push(x); } }
    return out;
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) deny('input is required');
  const actor = input.actor;
  const authorizedScope = input.authorizedScope;
  const correlationId = input.correlationId;
  const plan = input.plan;
  const operation = input.operation;
  if (isMissing(actor)) deny('actor is required');
  if (isMissing(authorizedScope)) deny('authorizedScope is required');
  if (isMissing(correlationId)) deny('correlationId is required');
  if (isMissing(plan)) deny('plan is required');
  if (isMissing(operation)) deny('operation is required');
  const actorId = pickText(actor, ['account', 'accountName', 'actor', 'actorId', 'id', 'userId', 'username', 'name', 'email']);
  if (!actorId) deny('actor account is required');
  const planId = pickText(plan, ['id', 'planId', 'name', 'title']);
  if (!planId) deny('plan is required');
  const operationName = pickText(operation, ['type', 'operation', 'name', 'action', 'kind', 'method', 'id']);
  if (!operationName) deny('operation is required');
  const correlationText = asText(correlationId) ?? pickText(correlationId, ['id', 'correlationId']);
  if (!correlationText) deny('correlationId is required');
  const reasons: string[] = [];
  let recognized = false;
  if (typeof authorizedScope === 'string' || Array.isArray(authorizedScope)) {
    recognized = true;
    const values: string[] = [];
    collectAllText(authorizedScope, values);
    if (values.length === 0) deny('authorizedScope is required');
    if (!(includesToken(values, actorId) || includesToken(values, planId) || includesToken(values, operationName))) reasons.push('actor is outside authorizedScope');
  } else if (authorizedScope && typeof authorizedScope === 'object') {
    const scope = authorizedScope as Record<string, unknown>;
    const accountFields = ['accounts', 'account', 'accountNames', 'actors', 'actor', 'actorId', 'allowedAccounts', 'allowedActors', 'allowedActor', 'authorizedActors', 'authorizedActor', 'users', 'userIds'];
    const planFields = ['planIds', 'plans', 'plan', 'planId', 'allowedPlans', 'allowedPlanIds', 'authorizedPlans'];
    const operationFields = ['operations', 'operation', 'allowedOperations', 'allowedOperation', 'actions', 'action', 'allowedActions', 'methods', 'operationTypes'];
    const genericFields = ['scopes', 'scope', 'allowedScopes', 'permissions', 'permittedScopes', 'authorizedScopes'];
    const hasAny = (fields: string[]) => { for (const k of fields) { if (Object.prototype.hasOwnProperty.call(scope, k) && !isMissing(scope[k])) return true; } return false; };
    if (hasAny(accountFields)) { recognized = true; const vals = textsFromFields(scope, accountFields, ['account', 'accountName', 'actor', 'actorId', 'id', 'userId', 'username', 'name']); if (!includesToken(vals, actorId)) reasons.push('actor is outside authorizedScope'); }
    if (hasAny(planFields)) { recognized = true; const vals = textsFromFields(scope, planFields, ['id', 'planId', 'name', 'title']); if (!includesToken(vals, planId)) reasons.push('plan is outside authorizedScope'); }
    if (hasAny(operationFields)) { recognized = true; const vals = textsFromFields(scope, operationFields, ['type', 'operation', 'name', 'action', 'kind', 'method', 'id']); if (!includesToken(vals, operationName)) reasons.push('operation is outside authorizedScope'); }
    if (hasAny(genericFields)) { recognized = true; const vals: string[] = []; for (const k of genericFields) { if (Object.prototype.hasOwnProperty.call(scope, k)) collectAllText(scope[k], vals); } if (!(includesToken(vals, actorId) || includesToken(vals, planId) || includesToken(vals, operationName))) reasons.push('actor is outside authorizedScope'); }
    if (!recognized) { const all: string[] = []; collectAllText(scope, all); if (all.length === 0) deny('authorizedScope is required'); if (!(includesToken(all, actorId) || includesToken(all, planId) || includesToken(all, operationName))) reasons.push('actor is outside authorizedScope'); recognized = true; }
  } else {
    deny('authorizedScope is required');
  }
  if (reasons.length > 0) deny(reasons.join('; '));
  const authorizedRequest = { actor: actor, actorAccount: actorId, authorizedScope: authorizedScope, correlationId: correlationText, plan: plan, planId: planId, operation: operation, operationType: operationName, authorized: true, scopeCheck: 'passed' };
  return { authorizedRequest: authorizedRequest };
}