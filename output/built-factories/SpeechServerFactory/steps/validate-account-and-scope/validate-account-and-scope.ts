export async function executeValidateAccountAndScope(input: Record<string, unknown>): Promise<Record<string, unknown>> {
const allowed: string[] = ['DAILY_LIMIT_REACHED', 'ACCOUNT_OR_SCOPE_CHECK_FAILED', 'MISSING_HOST_RECEIPT'];
function fail(code: string): never { const e = new Error(code) as Error & { code: string }; e.code = code; throw e; }
function asObj(v: unknown): Record<string, unknown> | null { if (v !== null && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>; return null; }
function asText(v: unknown): string | null { if (typeof v === 'string') { const t = v.trim(); return t.length > 0 ? t : null; } if (typeof v === 'number' && isFinite(v)) return String(v); return null; }
function pick(obj: Record<string, unknown> | null, keys: string[]): string | null { if (!obj) return null; for (const k of keys) { const t = asText(obj[k]); if (t) return t; } return null; }
function hasKey(obj: Record<string, unknown>, k: string): boolean { return Object.prototype.hasOwnProperty.call(obj, k); }
function splitTexts(v: unknown): string[] { const t = asText(v); if (!t) return []; const parts = t.split(/[ ,;]+/).map((x) => x.trim()).filter((x) => x.length > 0); return parts.length > 0 ? parts : [t]; }
function collectScopes(v: unknown, depth: number): string[] {
if (depth > 6) return [];
if (typeof v === 'string') return splitTexts(v);
if (typeof v === 'number') { const t = asText(v); return t ? [t] : []; }
if (Array.isArray(v)) { const out: string[] = []; for (const item of v) { for (const s of collectScopes(item, depth + 1)) { if (!out.includes(s)) out.push(s); } } return out; }
const o = asObj(v); if (!o) return [];
const keys = ['scopes', 'scope', 'allowedScopes', 'grantedScopes', 'authorizedScopes', 'permissions'];
for (const k of keys) { if (hasKey(o, k)) { const got = collectScopes(o[k], depth + 1); if (got.length > 0) return got; } }
const out: string[] = []; for (const k of Object.keys(o)) { if (o[k] === true) { const t = k.trim(); if (t.length > 0 && !out.includes(t)) out.push(t); } } return out;
}
function isEmptyValue(v: unknown): boolean { if (v === null || v === undefined || v === false || v === '') return true; const o = asObj(v); if (o) return Object.keys(o).length === 0; if (Array.isArray(v)) return v.length === 0; return false; }
function checkDaily(containers: (Record<string, unknown> | null)[]): void {
const boolKeys = ['dailyLimitReached', 'dailyLimitExceeded', 'dailyLimitHit', 'limitReached'];
for (const c of containers) { if (!c) continue; for (const k of boolKeys) { if (c[k] === true) fail('DAILY_LIMIT_REACHED'); } }
const usedKeys = ['dailyUsage', 'usageToday', 'usedToday', 'usage', 'used', 'callsToday', 'countToday'];
const limitKeys = ['dailyLimit', 'limit', 'maxDaily', 'dailyQuota', 'quota', 'maxCalls'];
for (const c of containers) { if (!c) continue; let used: number | null = null; let lim: number | null = null; for (const k of usedKeys) { if (typeof c[k] === 'number') { used = c[k] as number; break; } } for (const k of limitKeys) { if (typeof c[k] === 'number') { lim = c[k] as number; break; } } if (used !== null && lim !== null && lim > 0 && used >= lim) fail('DAILY_LIMIT_REACHED'); }
}
function checkReceipt(containers: (Record<string, unknown> | null)[]): void {
for (const c of containers) { if (!c) continue; const flagged = c['needsHostReceipt'] === true || c['hostReceiptNeeded'] === true || c['receiptNeeded'] === true; if (flagged && isEmptyValue(c['hostReceipt'])) fail('MISSING_HOST_RECEIPT'); if (!flagged && hasKey(c, 'hostReceipt') && isEmptyValue(c['hostReceipt'])) fail('MISSING_HOST_RECEIPT'); }
}
function segs(s: string): string[] { return s.toLowerCase().split(/[^a-z0-9*]+/).filter((x) => x.length > 0); }
function wildSegs(s: string): string[] { return s.toLowerCase().split(/[:./]+/).filter((x) => x.length > 0); }
function allowsNeeded(scope: string, needed: string): boolean {
const s = scope.trim().toLowerCase(); const n = needed.trim().toLowerCase(); if (!s || !n) return false; if (s === '*' || s === '*:*') return true; if (s === n) return true;
const a = wildSegs(s); const b = wildSegs(n); if (a.length === b.length) { let ok = true; for (let i = 0; i < a.length; i++) { if (a[i] !== '*' && a[i] !== b[i]) { ok = false; break; } } if (ok) return true; }
if (a.length === 1 && b.length > 0 && a[0] === b[b.length - 1]) return true; if (a.length === 1 && a[0] === '*') return true; return false;
}
function allowsCategory(scope: string, cat: string): boolean {
const s = scope.trim().toLowerCase(); if (!s) return false; if (s === '*' || s === '*:*') return true; const w = wildSegs(s); if (w.includes('*')) return true; const toks = segs(s); if (toks.includes(cat)) return true; if (s.includes(cat)) return true; return false;
}
function opCategory(op: string | null): string | null {
if (!op) return null; const low = op.toLowerCase(); const toks = segs(low);
const readWords = ['read', 'get', 'view', 'list', 'download', 'play', 'playback', 'retrieve', 'open'];
const writeWords = ['write', 'create', 'update', 'delete', 'upload', 'transcribe', 'modify', 'remove', 'save', 'generate', 'edit'];
for (const w of readWords) { if (toks.some((t) => t === w || t.startsWith(w))) return 'read'; }
for (const w of writeWords) { if (toks.some((t) => t === w || t.startsWith(w))) return 'write'; }
if (low.includes('read')) return 'read'; if (low.includes('write')) return 'write'; return null;
}
function checkActionEntry(entry: unknown): void {
const o = asObj(entry); if (!o) return; const bad = o['fatal'] === true || o['failed'] === true || o['ok'] === false || o['status'] === 'failed' || o['status'] === 'error' || Boolean(o['error']); if (!bad) return; const c = pick(o, ['code', 'errorCode']); if (c && allowed.includes(c)) fail(c); fail('ACCOUNT_OR_SCOPE_CHECK_FAILED');
}
if (!input || typeof input !== 'object' || Array.isArray(input)) fail('ACCOUNT_OR_SCOPE_CHECK_FAILED');
const root = input as Record<string, unknown>;
const actionsVal = root['$actions'];
if (Array.isArray(actionsVal)) { for (const e of actionsVal) checkActionEntry(e); } else if (actionsVal !== undefined) checkActionEntry(actionsVal);
const actorObj0 = asObj(root['actor']); const recObj0 = asObj(root['recording']); const scopeObj0 = asObj(root['authorizedScope']);
checkDaily([root, actorObj0, recObj0, scopeObj0]); checkReceipt([root, actorObj0, recObj0, scopeObj0]);
const recordingVal = root['recording']; const actorVal = root['actor']; const scopeVal = root['authorizedScope']; const corrVal = root['correlationId'];
if (recordingVal === undefined || recordingVal === null || actorVal === undefined || actorVal === null || scopeVal === undefined || scopeVal === null || corrVal === undefined || corrVal === null) fail('ACCOUNT_OR_SCOPE_CHECK_FAILED');
const actorObj = asObj(actorVal);
let actorId: string | null = null;
if (typeof actorVal === 'string' || typeof actorVal === 'number') actorId = asText(actorVal); else if (actorObj) { actorId = pick(actorObj, ['id', 'actorId', 'accountId', 'userId', 'subject', 'name']); if (!actorId) { const nested = asObj(actorObj['account']); actorId = nested ? pick(nested, ['id', 'accountId']) : asText(actorObj['account']); } }
if (!actorId) fail('ACCOUNT_OR_SCOPE_CHECK_FAILED');
let corrId: string | null = null; const corrObj = asObj(corrVal); if (typeof corrVal === 'string' || typeof corrVal === 'number') corrId = asText(corrVal); else if (corrObj) corrId = pick(corrObj, ['id', 'correlationId', 'value', 'key']);
if (!corrId) fail('ACCOUNT_OR_SCOPE_CHECK_FAILED');
const scopes = collectScopes(scopeVal, 0); if (scopes.length === 0) fail('ACCOUNT_OR_SCOPE_CHECK_FAILED');
if (scopeObj0 && (scopeObj0['granted'] === false || scopeObj0['allowed'] === false || scopeObj0['authorized'] === false || scopeObj0['enabled'] === false)) fail('ACCOUNT_OR_SCOPE_CHECK_FAILED');
if (actorObj) { const st = pick(actorObj, ['status', 'accountStatus', 'state', 'accountState']); if (st && ['suspended', 'disabled', 'blocked', 'inactive', 'revoked', 'deleted', 'closed', 'denied'].includes(st.toLowerCase())) fail('ACCOUNT_OR_SCOPE_CHECK_FAILED'); for (const k of ['enabled', 'active', 'authorized', 'verified', 'allowed']) { if (actorObj[k] === false) fail('ACCOUNT_OR_SCOPE_CHECK_FAILED'); } }
if (scopeObj0 && actorObj) { const sa = asText(scopeObj0['accountId']); const aa = asText(actorObj['accountId']); if (sa && aa && sa !== aa) fail('ACCOUNT_OR_SCOPE_CHECK_FAILED'); const sActor = asText(scopeObj0['actorId']); const aActor = asText(actorObj['actorId']) || asText(actorObj['id']); if (sActor && aActor && sActor !== aActor) fail('ACCOUNT_OR_SCOPE_CHECK_FAILED'); }
let recordingId: string | null = null; let opRaw: string | null = null; let needed: string[] = [];
const recObj = asObj(recordingVal);
if (typeof recordingVal === 'string' || typeof recordingVal === 'number') { recordingId = asText(recordingVal); if (!recordingId) fail('ACCOUNT_OR_SCOPE_CHECK_FAILED'); }
else if (recObj) {
if (Object.keys(recObj).length === 0) fail('ACCOUNT_OR_SCOPE_CHECK_FAILED');
recordingId = pick(recObj, ['id', 'recordingId', 'recording_id']);
opRaw = pick(recObj, ['operation', 'action', 'access', 'mode', 'kind', 'method', 'intent', 'verb']);
if (!opRaw) { const t = pick(recObj, ['type']); if (t && opCategory(t)) opRaw = t; }
for (const k of ['neededScope', 'neededScopes', 'targetScope']) { if (hasKey(recObj, k)) { const got = collectScopes(recObj[k], 0); if (got.length > 0) { needed = got; break; } } }
if (!recordingId && !pick(recObj, ['uri', 'url', 'path']) && !opRaw && needed.length === 0) fail('ACCOUNT_OR_SCOPE_CHECK_FAILED');
const ra = asText(recObj['accountId']); const aa2 = actorObj ? asText(actorObj['accountId']) : null; if (ra && aa2 && ra !== aa2) fail('ACCOUNT_OR_SCOPE_CHECK_FAILED');
} else { fail('ACCOUNT_OR_SCOPE_CHECK_FAILED'); }
if (needed.length === 0) { for (const k of ['neededScope', 'neededScopes', 'targetScope']) { if (hasKey(root, k)) { const got = collectScopes(root[k], 0); if (got.length > 0) { needed = got; break; } } } }
const cat = opCategory(opRaw);
let authorized = false;
if (needed.length > 0) { authorized = needed.every((n) => scopes.some((s) => allowsNeeded(s, n))); }
else if (cat) { authorized = scopes.some((s) => allowsCategory(s, cat)); }
else { authorized = scopes.length > 0; }
if (!authorized) fail('ACCOUNT_OR_SCOPE_CHECK_FAILED');
const validated: Record<string, unknown> = { correlationId: corrId, actorId: actorId, authorizedScope: scopes.slice(), recordingId: recordingId, operation: cat || (opRaw ? opRaw.toLowerCase() : null) };
if (actorObj) { const acct = asText(actorObj['accountId']); if (acct) validated['accountId'] = acct; }
return { validatedRequest: validated };
}