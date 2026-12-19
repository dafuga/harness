type Rec = Record<string, unknown>;
const SCOPE_KEYS = new Set(['scope', 'scopes', 'authorizedscope', 'authorizedscopes', 'allowedscope', 'allowedscopes', 'permission', 'permissions', 'role', 'roles', 'entitlement', 'entitlements', 'capability', 'capabilities', 'authscope', 'authscopes', 'grant', 'grants', 'accessscope', 'accessscopes']);
const TENANT_KEYS = new Set(['tenant', 'tenantid', 'organization', 'organizationid', 'organisation', 'org', 'orgid', 'project', 'projectid', 'workspace', 'workspaceid', 'account', 'accountid', 'group', 'groups', 'team', 'teams', 'department', 'dept', 'division', 'company', 'companyid']);
const SCOPEISH_KEYS = new Set([...SCOPE_KEYS, ...TENANT_KEYS]);
const ACTOR_ID_KEYS = new Set(['id', 'actorid', 'userid', 'user', 'actor', 'subject', 'sub', 'principal', 'requesterid', 'ownerid', 'email', 'mail', 'username', 'login', 'accountid', 'memberid', 'employeeid']);
const NAME_KEYS = new Set(['name', 'displayname', 'fullname']);
const REQUEST_ACTOR_KEYS = new Set(['actor', 'actorid', 'actorids', 'actors', 'allowedactors', 'authorizedactors', 'allowedactorids', 'authorizedactorids', 'owner', 'ownerid', 'owners', 'requester', 'requesterid', 'requestedby', 'createdby', 'userid', 'userids', 'user', 'principal', 'subject', 'assignedto', 'assignee', 'memberid', 'email']);
const ACTOR_ALL_EXCLUDE = new Set(['status', 'expiry', 'expiresat', 'expiration', 'label', 'redactedlabel', 'correlationid', 'createdat', 'updatedat', 'type', 'kind']);
const SECRET_KEY_PARTS = ['secret', 'password', 'passwd', 'passcode', 'passphrase', 'privatekey', 'apikey', 'clientsecret', 'apisecret', 'accesstoken', 'authtoken', 'refreshtoken', 'idtoken', 'sessiontoken', 'bearertoken', 'bearer', 'credential', 'credentials', 'signingkey', 'encryptionkey', 'decryptionkey', 'masterkey', 'sessionkey', 'cookie', 'seedphrase', 'mnemonic'];
const SECRET_KEY_EXACT = new Set(['token', 'key', 'pin', 'pincode', 'cvv', 'ssn', 'data', 'payload', 'content', 'blob', 'binary', 'buffer', 'ciphertext', 'encrypteddata', 'rawdata', 'socialsecuritynumber']);
const REQUEST_ID_SCALAR_KEYS = new Set(['requestids', 'requestid', 'allowedrequestids', 'authorizedrequestids', 'visiblerequestids', 'showrequestids', 'requestidentifier', 'requestidentifiers']);
const REQUEST_ID_OBJECT_KEYS = new Set(['requests', 'request', 'visiblerequests', 'allowedrequests', 'authorizedrequests']);
function fail(code: string, message: string): never { const err = new Error(message) as Error & { code: string }; err.code = code; throw err; }
function isRec(v: unknown): v is Rec { return typeof v === 'object' && v !== null && !Array.isArray(v); }
function normKey(k: string): string { const low = k.toLowerCase(); let out = ''; for (let i = 0; i < low.length; i++) { const ch = low[i]; if ((ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9')) out += ch; } return out; }
function scalarString(v: unknown): string | null { if (typeof v === 'string') { const t = v.trim(); return t.length > 0 ? t : null; } if (typeof v === 'number' && Number.isFinite(v)) return String(v); return null; }
function asOutputScalar(v: unknown): string | number | null { if (typeof v === 'string') { const t = v.trim(); return t.length > 0 ? t : null; } if (typeof v === 'number' && Number.isFinite(v)) return v; return null; }
function collectScalars(v: unknown, out: Set<string>, depth = 0): void { if (depth > 8 || v === null || v === undefined) return; const s = scalarString(v); if (s !== null) { out.add(s); return; } if (Array.isArray(v)) { for (const e of v) collectScalars(e, out, depth + 1); return; } if (isRec(v)) { for (const val of Object.values(v)) collectScalars(val, out, depth + 1); } }
function collectActorAll(v: unknown, out: Set<string>, depth = 0): void { if (depth > 8 || v === null || v === undefined) return; const s = scalarString(v); if (s !== null) { out.add(s); return; } if (Array.isArray(v)) { for (const e of v) collectActorAll(e, out, depth + 1); return; } if (isRec(v)) { for (const [k, val] of Object.entries(v)) { if (!ACTOR_ALL_EXCLUDE.has(normKey(k))) collectActorAll(val, out, depth + 1); } } }
function collectByKeys(v: unknown, keys: Set<string>, out: Set<string>, depth = 0): void { if (depth > 8 || v === null || v === undefined) return; const s = scalarString(v); if (s !== null) { out.add(s); return; } if (Array.isArray(v)) { for (const e of v) collectByKeys(e, keys, out, depth + 1); return; } if (isRec(v)) { for (const [k, val] of Object.entries(v)) { if (keys.has(normKey(k))) collectScalars(val, out, depth + 1); else if (Array.isArray(val) || isRec(val)) collectByKeys(val, keys, out, depth + 1); } } }
function collectGeneric(v: unknown, out: Set<string>, depth = 0): void { if (depth > 8 || v === null || v === undefined) return; const s = scalarString(v); if (s !== null) { out.add(s); return; } if (Array.isArray(v)) { for (const e of v) collectGeneric(e, out, depth + 1); return; } if (isRec(v)) { for (const val of Object.values(v)) collectGeneric(val, out, depth + 1); } }
function intersects(a: Set<string>, b: Set<string>): boolean { for (const x of a) if (b.has(x)) return true; return false; }
function addAll(target: Set<string>, src: Set<string>): void { for (const x of src) target.add(x); }
function pickExact(rec: Rec, names: string[]): unknown { for (const n of names) { const v = rec[n]; if (v !== undefined && v !== null) return v; } return undefined; }
function pickByNorm(rec: Rec, normNames: string[]): unknown { const wanted = new Set(normNames); for (const [k, val] of Object.entries(rec)) { if (wanted.has(normKey(k)) && val !== undefined && val !== null) return val; } return undefined; }
function pickFirst(rec: Rec, groups: string[][]): unknown { for (const g of groups) { const v = pickByNorm(rec, g); if (v !== undefined) return v; } return undefined; }
function collectRequestIdsFromValue(v: unknown, out: Set<string>, depth = 0): void { if (depth > 8 || v === null || v === undefined) return; const s = scalarString(v); if (s !== null) { out.add(s); return; } if (Array.isArray(v)) { for (const e of v) collectRequestIdsFromValue(e, out, depth + 1); return; } if (isRec(v)) { const direct = scalarString(pickByNorm(v, ['requestid', 'id', 'uid', 'guid', 'requestidentifier'])); if (direct !== null) out.add(direct); for (const [k, val] of Object.entries(v)) { const nk = normKey(k); if (REQUEST_ID_SCALAR_KEYS.has(nk)) collectScalars(val, out, depth + 1); else if (Array.isArray(val) || isRec(val)) collectRequestIdsFromValue(val, out, depth + 1); } } }
function collectExplicitRequestIds(v: unknown, out: Set<string>, depth = 0): void { if (depth > 8 || !isRec(v)) return; for (const [k, val] of Object.entries(v)) { const nk = normKey(k); if (REQUEST_ID_SCALAR_KEYS.has(nk)) collectScalars(val, out, depth + 1); else if (REQUEST_ID_OBJECT_KEYS.has(nk)) collectRequestIdsFromValue(val, out, depth + 1); else if (Array.isArray(val) || isRec(val)) collectExplicitRequestIds(val, out, depth + 1); } }
function isSecretKey(key: string): boolean { const n = normKey(key); if (n === 'publickey' || n === 'publickeyid' || n === 'keyid') return false; if (SECRET_KEY_EXACT.has(n)) return true; for (const part of SECRET_KEY_PARTS) if (n.includes(part)) return true; if (n.endsWith('token')) return true; if (n.endsWith('bytes')) return true; if (n.endsWith('key') && n.length > 3) return true; return false; }
function isDigitChar(ch: string): boolean { return ch >= '0' && ch <= '9'; }
function hasSsnPattern(s: string): boolean { for (let i = 0; i + 11 <= s.length; i++) { if (isDigitChar(s[i]) && isDigitChar(s[i + 1]) && isDigitChar(s[i + 2]) && s[i + 3] === '-' && isDigitChar(s[i + 4]) && isDigitChar(s[i + 5]) && s[i + 6] === '-' && isDigitChar(s[i + 7]) && isDigitChar(s[i + 8]) && isDigitChar(s[i + 9]) && isDigitChar(s[i + 10])) { const beforeOk = i === 0 || !isDigitChar(s[i - 1]); const afterOk = i + 11 >= s.length || !isDigitChar(s[i + 11]); if (beforeOk && afterOk) return true; } } return false; }
function hasCardPattern(s: string): boolean { for (let i = 0; i + 19 <= s.length; i++) { let ok = true; for (let j = 0; j < 19; j++) { const ch = s[i + j]; if (j === 4 || j === 9 || j === 14) { if (ch !== '-' && ch !== ' ') ok = false; } else if (!isDigitChar(ch)) ok = false; } if (ok) { const beforeOk = i === 0 || !isDigitChar(s[i - 1]); const afterOk = i + 19 >= s.length || !isDigitChar(s[i + 19]); if (beforeOk && afterOk) return true; } } return false; }
function isMaskedToken(t: string): boolean { if (t.length === 0) return true; for (let i = 0; i < t.length; i++) { if (!'*xX._•-'.includes(t[i])) return false; } return true; }
function hasSecretValue(s: string): boolean { const upper = s.toUpperCase(); if (upper.includes('BEGIN') && upper.includes('PRIVATE KEY')) return true; const lower = s.toLowerCase(); let bIdx = lower.indexOf('bearer '); while (bIdx >= 0) { let j = bIdx + 7; let count = 0; while (j < s.length && s[j] > ' ') { count++; j++; } if (count >= 8) return true; bIdx = lower.indexOf('bearer ', bIdx + 7); } const keywords = ['password', 'passwd', 'secret', 'token', 'apikey', 'api-key', 'api_key', 'credential', 'privatekey', 'private-key', 'private_key']; for (const kw of keywords) { let idx = lower.indexOf(kw); while (idx >= 0) { let j = idx + kw.length; while (j < s.length && s[j] <= ' ') j++; if (j < s.length && (s[j] === ':' || s[j] === '=')) { j++; while (j < s.length && s[j] <= ' ') j++; const start = j; while (j < s.length && s[j] > ' ' && s[j] !== ',' && s[j] !== ';') j++; const tok = s.slice(start, j); if (tok.length >= 4 && !isMaskedToken(tok)) return true; } idx = lower.indexOf(kw, idx + kw.length); } } if (hasSsnPattern(s)) return true; if (hasCardPattern(s)) return true; return false; }
function scanForSecrets(v: unknown, depth = 0): void { if (depth > 12 || v === null || v === undefined) return; if (typeof v === 'string') { if (hasSecretValue(v)) fail('SECRET_IN_REQUEST', 'request contains secret material'); return; } if (Array.isArray(v)) { for (const e of v) scanForSecrets(e, depth + 1); return; } if (isRec(v)) { for (const [k, val] of Object.entries(v)) { if (isSecretKey(k)) fail('SECRET_IN_REQUEST', 'request contains secret material'); scanForSecrets(val, depth + 1); } } }
export async function executeValidateScopeAndProjectRequests(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRec(input)) fail('MISSING_CORRELATION_ID', 'correlationId is missing');
  const correlationRaw = pickExact(input, ['correlationId']);
  const correlationValue = correlationRaw !== undefined ? correlationRaw : pickByNorm(input, ['correlationid']);
  if (scalarString(correlationValue) === null) fail('MISSING_CORRELATION_ID', 'correlationId is missing');
  const actorExact = pickExact(input, ['actor']);
  const actorRaw = actorExact !== undefined ? actorExact : pickByNorm(input, ['actor', 'principal', 'requester', 'subject']);
  const scopeExact = pickExact(input, ['authorizedScope']);
  const scopeRaw = scopeExact !== undefined ? scopeExact : pickByNorm(input, ['authorizedscope', 'scope']);
  if (actorRaw === undefined || actorRaw === null || scopeRaw === undefined || scopeRaw === null) fail('UNAUTHORIZED_SCOPE', 'actor is outside authorizedScope');
  const actorIdTokens = new Set<string>();
  collectByKeys(actorRaw, ACTOR_ID_KEYS, actorIdTokens);
  if (actorIdTokens.size === 0) collectByKeys(actorRaw, NAME_KEYS, actorIdTokens);
  const actorScopeTokens = new Set<string>();
  collectByKeys(actorRaw, SCOPEISH_KEYS, actorScopeTokens);
  const actorAllTokens = new Set<string>();
  collectActorAll(actorRaw, actorAllTokens);
  const scopeAllTokens = new Set<string>();
  collectScalars(scopeRaw, scopeAllTokens);
  let actorAuthorized = false;
  if (scopeRaw === true) actorAuthorized = true;
  else if (isRec(scopeRaw) && (scopeRaw['authorized'] === true || scopeRaw['allowed'] === true)) actorAuthorized = true;
  else if (intersects(actorIdTokens, scopeAllTokens)) actorAuthorized = true;
  else if (intersects(actorScopeTokens, scopeAllTokens)) actorAuthorized = true;
  else if (intersects(actorAllTokens, scopeAllTokens)) actorAuthorized = true;
  if (!actorAuthorized) fail('UNAUTHORIZED_SCOPE', 'actor is outside authorizedScope');
  const requestsExact = pickExact(input, ['requestsWithoutSecrets']);
  const requestsRaw = requestsExact !== undefined ? requestsExact : pickByNorm(input, ['requestswithoutsecrets', 'requests', 'requestswithoutsecret']);
  if (requestsRaw === undefined || requestsRaw === null) fail('UNAUTHORIZED_SCOPE', 'requestsWithoutSecrets is missing');
  const requestsList: unknown[] = [];
  if (Array.isArray(requestsRaw)) { for (const e of requestsRaw) requestsList.push(e); }
  else if (isRec(requestsRaw) || typeof requestsRaw === 'string' || typeof requestsRaw === 'number') requestsList.push(requestsRaw);
  else fail('UNAUTHORIZED_SCOPE', 'requestsWithoutSecrets is missing');
  scanForSecrets(requestsList);
  const allowedScopeTokens = new Set<string>();
  collectByKeys(scopeRaw, SCOPE_KEYS, allowedScopeTokens);
  const allowedTenantTokens = new Set<string>();
  collectByKeys(scopeRaw, TENANT_KEYS, allowedTenantTokens);
  const genericScopeTokens = new Set<string>();
  if (!isRec(scopeRaw)) collectGeneric(scopeRaw, genericScopeTokens);
  const scopeCompareTokens = new Set<string>();
  addAll(scopeCompareTokens, allowedScopeTokens);
  addAll(scopeCompareTokens, allowedTenantTokens);
  addAll(scopeCompareTokens, genericScopeTokens);
  addAll(scopeCompareTokens, actorScopeTokens);
  const explicitRequestIds = new Set<string>();
  collectExplicitRequestIds(scopeRaw, explicitRequestIds);
  const summaries: Array<Record<string, unknown>> = [];
  for (const item of requestsList) {
    let rec: Rec | null = null;
    let scalarId: string | number | null = null;
    if (typeof item === 'string' || typeof item === 'number') scalarId = asOutputScalar(item);
    else if (isRec(item)) rec = item;
    else continue;
    let keep = true;
    if (rec !== null) {
      const rScopeTokens = new Set<string>();
      collectByKeys(rec, SCOPEISH_KEYS, rScopeTokens);
      if (rScopeTokens.size > 0 && scopeCompareTokens.size > 0 && !intersects(rScopeTokens, scopeCompareTokens)) keep = false;
      const rActorTokens = new Set<string>();
      collectByKeys(rec, REQUEST_ACTOR_KEYS, rActorTokens);
      if (keep && rActorTokens.size > 0 && actorIdTokens.size > 0 && !intersects(rActorTokens, actorIdTokens)) keep = false;
    }
    const rawId = rec !== null ? pickFirst(rec, [['requestid'], ['id'], ['uid', 'guid', 'requestidentifier', 'identifier']]) : scalarId;
    const idValue = asOutputScalar(rawId);
    if (keep && explicitRequestIds.size > 0 && idValue !== null && !explicitRequestIds.has(String(idValue))) keep = false;
    if (!keep) continue;
    const expiryValue = rec !== null ? asOutputScalar(pickFirst(rec, [['expiry'], ['expiresat'], ['expiration'], ['expires'], ['validuntil']])) : null;
    const statusValue = rec !== null ? asOutputScalar(pickFirst(rec, [['status'], ['state'], ['requeststatus']])) : null;
    const labelRaw = rec !== null ? pickFirst(rec, [['redactedlabel', 'maskedlabel', 'redactedname', 'displaylabel'], ['label', 'name', 'title', 'displayname']]) : null;
    const labelScalar = asOutputScalar(labelRaw);
    const redactedLabel = labelScalar === null ? null : String(labelScalar);
    summaries.push({ id: idValue, requestId: idValue, expiry: expiryValue, expiresAt: expiryValue, redactedLabel: redactedLabel, status: statusValue });
  }
  return { scopedRequestSummaries: summaries, requestsToShow: summaries.map((s) => ({ id: s['id'], requestId: s['requestId'], expiry: s['expiry'], expiresAt: s['expiresAt'], redactedLabel: s['redactedLabel'], status: s['status'] })) };
}