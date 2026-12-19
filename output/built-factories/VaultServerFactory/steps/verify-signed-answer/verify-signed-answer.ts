type Rec = Record<string, unknown>;
function fail(code: string, message: string): never { const err = new Error(message) as Error & { code: string }; err.code = code; throw err; }
function isRec(v: unknown): v is Rec { return typeof v === 'object' && v !== null && !Array.isArray(v); }
function asStr(v: unknown): string { return typeof v === 'string' ? v.trim() : ''; }
function firstStr(obj: Rec, keys: string[]): string { for (const k of keys) { const s = asStr(obj[k]); if (s) return s; } return ''; }
function idOf(v: unknown): string { if (typeof v === 'string') return v.trim(); if (isRec(v)) return firstStr(v, ['id', 'actorId', 'accountId', 'account', 'name']); return ''; }
function strList(v: unknown): string[] { const out: string[] = []; const push = (s: string) => { const t = s.trim(); if (t && !out.includes(t)) out.push(t); }; if (Array.isArray(v)) { for (const item of v) { if (typeof item === 'string') push(item); else { const s = idOf(item); if (s) push(s); } } } else if (typeof v === 'string') push(v); else if (isRec(v)) { const s = idOf(v); if (s) push(s); } return out; }
function collectList(obj: Rec, keys: string[]): string[] { const out: string[] = []; for (const k of keys) { for (const s of strList(obj[k])) if (!out.includes(s)) out.push(s); } return out; }
function isSecretKey(k: string): boolean { const l = k.toLowerCase(); return l.includes('secret') || l.includes('token') || l.includes('signature') || l.includes('password') || l.includes('passwd') || l.includes('apikey') || l.includes('api_key') || l.includes('privatekey') || l.includes('private_key') || l.includes('credential') || l.includes('authorization') || l === 'sig' || l === 'otp' || l === 'pin'; }
function sanitize(v: unknown): unknown { if (Array.isArray(v)) return v.map((x) => sanitize(x)); if (isRec(v)) { const out: Rec = {}; for (const k of Object.keys(v)) { if (isSecretKey(k)) continue; out[k] = sanitize(v[k]); } return out; } return v; }
function corrOf(v: unknown): string { if (typeof v === 'string') return v.trim(); if (!isRec(v)) return ''; const direct = firstStr(v, ['correlationId', 'correlation_id', 'requestCorrelationId', 'corrId']); if (direct) return direct; for (const k of ['request', 'storedRequest', 'receipt', 'requestRecord', 'record', 'payload', 'answer']) { const nested = v[k]; if (isRec(nested)) { const c = corrOf(nested); if (c) return c; } } return ''; }
function phoneSignedEvidence(sa: Rec, depth: number): boolean { if (depth > 3) return false; if (sa.signed === false || sa.signedByPhone === false || sa.phoneSigned === false || sa.signedByPhoneDevice === false) return false; const signer = firstStr(sa, ['signedBy', 'signer', 'signerId', 'signedById', 'signerActor']).toLowerCase(); const sig = firstStr(sa, ['signature', 'phoneSignature', 'sig']).toLowerCase(); const hasSig = sig.length > 0 && sig !== 'unsigned' && sig !== 'none' && sig !== 'false' && sig !== 'null'; const signerIsPhone = signer.includes('phone'); const signerIsNonPhone = !signerIsPhone && (signer.includes('server') || signer.includes('host') || signer === 'backend' || signer === 'api'); if (signerIsNonPhone && sa.signedByPhone !== true && sa.phoneSigned !== true && !hasSig) return false; if (sa.signedByPhone === true || sa.phoneSigned === true || sa.signedByPhoneDevice === true) return true; if (signerIsPhone) return true; if (hasSig) return true; if (sa.signed === true) return true; for (const k of ['answer', 'payload', 'data', 'result']) { const nested = sa[k]; if (isRec(nested) && phoneSignedEvidence(nested, depth + 1)) return true; } return false; }
function hasReplay(v: unknown): boolean { if (!isRec(v)) return false; if (v.replayed === true || v.alreadyUsed === true || v.isReplay === true || v.replayDetected === true || v.replay === true) return true; const st = firstStr(v, ['status', 'state']).toLowerCase(); return st === 'replayed' || st === 'replay' || st === 'already_used' || st === 'already-used'; }
function hasExpiredStatus(v: unknown): boolean { if (!isRec(v)) return false; return firstStr(v, ['status', 'state']).toLowerCase().includes('expired'); }
function expiryRaw(obj: Rec): unknown { if (obj.expiresAt !== undefined) return obj.expiresAt; if (obj.expires_at !== undefined) return obj.expires_at; if (obj.expiry !== undefined) return obj.expiry; if (obj.validUntil !== undefined) return obj.validUntil; if (obj.expiration !== undefined) return obj.expiration; return undefined; }
function expiryMs(raw: unknown): number { if (typeof raw === 'number' && raw > 0) return raw > 100000000000 ? raw : raw * 1000; if (typeof raw === 'string') return Date.parse(raw.trim()); return NaN; }
export async function executeVerifySignedAnswer(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRec(input)) fail('HOST_RECEIPT_MISMATCH', 'missing input');
  const signedAnswerRaw: unknown = input.signedAnswer;
  if (!isRec(signedAnswerRaw)) fail('UNSIGNED_ANSWER', 'signed answer missing');
  if (!phoneSignedEvidence(signedAnswerRaw, 0)) fail('UNSIGNED_ANSWER', 'answer not signed by the phone');
  const storedRaw: unknown = input.storedRequest;
  if (!isRec(storedRaw)) fail('HOST_RECEIPT_MISMATCH', 'stored request missing');
  const stored: Rec = storedRaw;
  const receiptRaw: unknown = input.verificationReceipt;
  if (hasReplay(stored) || hasReplay(signedAnswerRaw) || hasReplay(receiptRaw)) fail('REQUEST_EXPIRED', 'request replayed');
  if (hasExpiredStatus(stored) || hasExpiredStatus(signedAnswerRaw)) fail('REQUEST_EXPIRED', 'request expired');
  const expRaw = expiryRaw(stored);
  if (expRaw !== undefined) { const ms = expiryMs(expRaw); if (!isFinite(ms) || ms <= Date.now()) fail('REQUEST_EXPIRED', 'request expired'); }
  const signedExpRaw = expiryRaw(signedAnswerRaw);
  if (signedExpRaw !== undefined) { const ms2 = expiryMs(signedExpRaw); if (!isFinite(ms2) || ms2 <= Date.now()) fail('REQUEST_EXPIRED', 'signed answer expired'); }
  const accountId = idOf(input.account) || idOf(stored.account) || idOf(signedAnswerRaw.account);
  const actorRaw: unknown = input.actor !== undefined ? input.actor : (stored.actor !== undefined ? stored.actor : signedAnswerRaw.actor);
  const actorId = idOf(actorRaw);
  const authRaw: unknown = input.authorizedScope !== undefined ? input.authorizedScope : (stored.authorizedScope !== undefined ? stored.authorizedScope : signedAnswerRaw.authorizedScope);
  let scopes: string[] = [];
  let collections: string[] = [];
  let actions: string[] = [];
  let authAccount = '';
  let allowedActors: string[] = [];
  if (Array.isArray(authRaw) || typeof authRaw === 'string') { scopes = strList(authRaw); } else if (isRec(authRaw)) { scopes = collectList(authRaw, ['scopes', 'scope', 'allowedScopes', 'allowedScope', 'permissions', 'allowed', 'grants']); collections = collectList(authRaw, ['collections', 'collection', 'tables', 'table', 'allowedCollections', 'collectionAllowlist']); actions = collectList(authRaw, ['actions', 'action', 'allowedActions', 'allowedAction']); authAccount = idOf(authRaw.account); allowedActors = collectList(authRaw, ['actorIds', 'allowedActorIds', 'actors', 'actor', 'allowedActors']); }
  if (!accountId || !actorId) fail('SCOPE_CHECK_FAILED', 'actor or account missing');
  if (!scopes.length && !collections.length && !actions.length && !authAccount && !allowedActors.length) fail('SCOPE_CHECK_FAILED', 'authorized scope missing');
  const storedAccount = idOf(stored.account);
  if (storedAccount && storedAccount !== accountId) fail('SCOPE_CHECK_FAILED', 'account outside authorized scope');
  if (authAccount && authAccount !== accountId) fail('SCOPE_CHECK_FAILED', 'account outside authorized scope');
  const storedActorId = idOf(stored.actor);
  if (storedActorId && storedActorId !== actorId) fail('SCOPE_CHECK_FAILED', 'actor outside authorized scope');
  if (allowedActors.length && !allowedActors.includes(actorId)) fail('SCOPE_CHECK_FAILED', 'actor outside authorized scope');
  const storedScope = firstStr(stored, ['scope']);
  const signedScope = firstStr(signedAnswerRaw, ['scope']);
  if (scopes.length && storedScope && !scopes.includes(storedScope)) fail('SCOPE_CHECK_FAILED', 'scope outside authorized scope');
  if (scopes.length && signedScope && !scopes.includes(signedScope)) fail('SCOPE_CHECK_FAILED', 'scope outside authorized scope');
  const collectionVal = firstStr(stored, ['collection', 'table']) || firstStr(signedAnswerRaw, ['collection', 'table']);
  if (collections.length && collectionVal && !collections.includes(collectionVal)) fail('SCOPE_CHECK_FAILED', 'collection outside authorized scope');
  const actionVal = firstStr(stored, ['action']) || firstStr(signedAnswerRaw, ['action']);
  if (actions.length && actionVal && !actions.includes(actionVal)) fail('SCOPE_CHECK_FAILED', 'action outside authorized scope');
  const correlationTop = asStr(input.correlationId) || corrOf(stored) || corrOf(signedAnswerRaw) || corrOf(receiptRaw);
  if (!correlationTop) fail('HOST_RECEIPT_MISMATCH', 'correlation id missing');
  const storedCorr = corrOf(stored);
  if (storedCorr && storedCorr !== correlationTop) fail('HOST_RECEIPT_MISMATCH', 'stored request correlation mismatch');
  const signedCorr = corrOf(signedAnswerRaw);
  if (signedCorr && signedCorr !== correlationTop) fail('HOST_RECEIPT_MISMATCH', 'signed answer correlation mismatch');
  if (!isRec(receiptRaw)) fail('HOST_RECEIPT_MISMATCH', 'verification receipt missing');
  const receipt: Rec = receiptRaw;
  const receiptCorr = corrOf(receipt);
  if (receiptCorr && receiptCorr !== correlationTop) fail('HOST_RECEIPT_MISMATCH', 'verification receipt correlation mismatch');
  if (receipt.verified === false || receipt.signed === false || receipt.signedByPhone === false || receipt.phoneSigned === false) fail('HOST_RECEIPT_MISMATCH', 'host receipt not verified');
  const receiptStatus = firstStr(receipt, ['status', 'result', 'outcome']).toLowerCase();
  if (receiptStatus.includes('mismatch') || receiptStatus.includes('invalid') || receiptStatus.includes('unverified') || receiptStatus.includes('fail') || receiptStatus.includes('rejected') || receiptStatus.includes('denied') || receiptStatus.includes('not_verified') || receiptStatus.includes('not-verified')) fail('HOST_RECEIPT_MISMATCH', 'host receipt rejected');
  const receiptAccount = idOf(receipt.account);
  if (receiptAccount && receiptAccount !== accountId) fail('HOST_RECEIPT_MISMATCH', 'receipt account mismatch');
  const receiptActorId = idOf(receipt.actor) || firstStr(receipt, ['actorId']);
  if (receiptActorId && receiptActorId !== actorId) fail('HOST_RECEIPT_MISMATCH', 'receipt actor mismatch');
  const receiptCollection = firstStr(receipt, ['collection', 'table']);
  if (receiptCollection && collectionVal && receiptCollection !== collectionVal) fail('HOST_RECEIPT_MISMATCH', 'receipt collection mismatch');
  const receiptAction = firstStr(receipt, ['action']);
  if (receiptAction && actionVal && receiptAction !== actionVal) fail('HOST_RECEIPT_MISMATCH', 'receipt action mismatch');
  const receiptScope = firstStr(receipt, ['scope']);
  if (receiptScope && storedScope && receiptScope !== storedScope) fail('HOST_RECEIPT_MISMATCH', 'receipt scope mismatch');
  const corroborated = receiptCorr === correlationTop || receipt.verified === true || receipt.signed === true || receipt.signedByPhone === true || receipt.phoneSigned === true || receiptStatus === 'verified' || receiptStatus === 'ok' || receiptStatus === 'success' || receiptStatus === 'valid' || receiptStatus === 'matched' || receiptStatus === 'consumed';
  if (!corroborated) fail('HOST_RECEIPT_MISMATCH', 'host receipt does not corroborate signed answer');
  const collectionOut = collectionVal;
  const actionOut = actionVal;
  const scopeOut = storedScope || signedScope || (scopes.length ? scopes[0] : '');
  const scopesOut = scopes.length ? scopes : (scopeOut ? [scopeOut] : []);
  const collectionsOut = collections.length ? collections : (collectionOut ? [collectionOut] : []);
  const actionsOut = actions.length ? actions : (actionOut ? [actionOut] : []);
  const answerRaw: unknown = signedAnswerRaw.answer !== undefined ? signedAnswerRaw.answer : (signedAnswerRaw.payload !== undefined ? signedAnswerRaw.payload : (signedAnswerRaw.result !== undefined ? signedAnswerRaw.result : (signedAnswerRaw.data !== undefined ? signedAnswerRaw.data : null)));
  const sanitizedAnswer: unknown = answerRaw === null || answerRaw === undefined ? null : sanitize(answerRaw);
  const actorOut: unknown = isRec(actorRaw) ? sanitize(actorRaw) : { id: actorId };
  const expiresAtStr = firstStr(stored, ['expiresAt', 'expires_at', 'expiry', 'validUntil']);
  const requestSummary: Rec = { collection: collectionOut, table: collectionOut, action: actionOut, method: firstStr(stored, ['method']) || 'POST', path: firstStr(stored, ['path']), account: accountId, actorId: actorId, scope: scopeOut, correlationId: correlationTop, signed: true };
  if (expiresAtStr) requestSummary.expiresAt = expiresAtStr;
  const verifiedAnswer: Rec = { status: 'verified', verified: true, signed: true, signedByPhone: true, account: accountId, actor: actorOut, actorId: actorId, correlationId: correlationTop, collection: collectionOut, table: collectionOut, action: actionOut, scope: scopeOut, scopes: scopesOut, collections: collectionsOut, actions: actionsOut, request: requestSummary, answer: sanitizedAnswer };
  const fallbackPayload: Rec = { status: 'verified', correlationId: correlationTop, account: accountId, actorId: actorId, collection: collectionOut, action: actionOut, scope: scopeOut };
  const payloadOut: unknown = sanitizedAnswer === null || sanitizedAnswer === undefined ? fallbackPayload : sanitizedAnswer;
  const writeIntent: Rec = { type: 'verified_signed_answer', kind: 'typed_write', intentType: 'typed_write', operation: 'write', action: actionOut, collection: collectionOut, table: collectionOut, account: accountId, actor: actorOut, actorId: actorId, scope: scopeOut, scopes: scopesOut, collections: collectionsOut, actions: actionsOut, correlationId: correlationTop, verified: true, signedByPhone: true, payload: payloadOut, record: payloadOut, request: requestSummary, authorizedScope: { account: accountId, scopes: scopesOut, collections: collectionsOut, actions: actionsOut } };
  return { verifiedAnswer, writeIntent };
}
