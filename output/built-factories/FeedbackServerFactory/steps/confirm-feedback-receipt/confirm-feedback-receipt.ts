type ErrorCode = 'PRIVATE_CONTENT' | 'UNAUTHENTICATED' | 'INVALID_PAGE_KEY' | 'RECEIPT_NOT_CONFIRMED';
function fail(code: ErrorCode, message: string): never { const error = new Error(message) as Error & { code: string }; error.code = code; throw error; }
function asRecord(value: unknown): Record<string, unknown> | undefined { return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined; }
function asString(value: unknown): string | undefined { return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined; }
function pickString(obj: Record<string, unknown> | undefined, keys: string[]): string | undefined { if (!obj) return undefined; for (const key of keys) { const direct = asString(obj[key]); if (direct) return direct; const nested = asRecord(obj[key]); if (nested) { const nestedValue = asString(nested.id) ?? asString(nested.name); if (nestedValue) return nestedValue; } } return undefined; }
function collectStrings(obj: Record<string, unknown> | undefined, keys: string[]): string[] { const out: string[] = []; if (!obj) return out; for (const key of keys) { const v = asString(obj[key]); if (v && !out.includes(v)) out.push(v); } return out; }
function canonicalKey(key: string): string { const aliases: Record<string, string> = { accountId: 'actorId', account: 'actorId', account_id: 'actorId', userId: 'actorId', user_id: 'actorId', feedbackSubmissionId: 'submissionId', submission_id: 'submissionId', page_key: 'pageKey' }; return aliases[key] ?? key; }
function normalize(value: unknown): unknown { if (Array.isArray(value)) { const items = value.map(normalize); return items.every((item) => typeof item === 'string') ? [...items].sort() : items; } const rec = asRecord(value); if (!rec) return value; const out: Record<string, unknown> = {}; for (const key of Object.keys(rec).sort()) out[canonicalKey(key)] = normalize(rec[key]); return out; }
function deepEqual(a: unknown, b: unknown): boolean { return JSON.stringify(normalize(a)) === JSON.stringify(normalize(b)); }
function topPayload(source: Record<string, unknown>): Record<string, unknown> { const out: Record<string, unknown> = {}; for (const key of ['pageKey', 'page_key', 'actorId', 'accountId', 'account', 'userId', 'user_id', 'scopes', 'submissionId', 'feedbackSubmissionId', 'content', 'sanitizedContent', 'destination', 'action', 'kind']) { if (source[key] !== undefined) out[key] = source[key]; } return out; }
function effectivePayload(source: Record<string, unknown>): Record<string, unknown> { const top = topPayload(source); const payload = asRecord(source.payload); return payload && Object.keys(payload).length > 0 ? { ...top, ...payload } : top; }
function payloadMatches(intentPayload: Record<string, unknown>, receiptPayload: Record<string, unknown>): boolean { const intentNorm = normalize(intentPayload) as Record<string, unknown>; const receiptNorm = normalize(receiptPayload) as Record<string, unknown>; const coreKeys = ['pageKey', 'actorId', 'scopes', 'submissionId', 'destination', 'action']; let matchedCore = false; for (const key of coreKeys) { if (Object.prototype.hasOwnProperty.call(intentNorm, key)) { if (!Object.prototype.hasOwnProperty.call(receiptNorm, key)) return false; if (!deepEqual(intentNorm[key], receiptNorm[key])) return false; matchedCore = true; } } if (!matchedCore) return false; for (const key of Object.keys(intentNorm)) { if (Object.prototype.hasOwnProperty.call(receiptNorm, key) && !deepEqual(intentNorm[key], receiptNorm[key])) return false; } return true; }
function scopesOf(obj: Record<string, unknown>): string[] | undefined { const v = obj.scopes; if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string'); const s = asString(v); return s ? [s] : undefined; }
function checkPrivateContent(intent: Record<string, unknown>, intentPayload: Record<string, unknown>): void { const flagKeys = ['hasPrivateContent', 'containsPrivateContent', 'privateContent', 'isPrivateContent', 'privateContentDetected', 'hasPii', 'containsPii', 'piiDetected', 'isPrivate']; for (const source of [intent, intentPayload]) { for (const key of flagKeys) { if (source[key] === true) fail('PRIVATE_CONTENT', 'Private content detected'); } } const texts: string[] = []; for (const source of [intent, intentPayload]) { for (const key of ['content', 'sanitizedContent', 'text', 'body', 'description', 'message', 'feedback', 'title']) { const v = asString(source[key]); if (v) texts.push(v); } } const patterns: RegExp[] = [/\S+@\S+\.\S+/, /(password|passwd|secret|api[_-]?key|access[_-]?token|private[_-]?key|session[_-]?token)\s*[:=]/i, /bearer\s+[A-Za-z0-9._-]{8,}/i, /\b(sk|pk)-[A-Za-z0-9]{8,}\b/, /\b\d{4}[- ]\d{4}[- ]\d{4}[- ]\d{4}\b/, /\b\d{3}-\d{2}-\d{4}\b/]; for (const text of texts) { for (const pattern of patterns) { if (pattern.test(text)) fail('PRIVATE_CONTENT', 'Private content detected'); } } }
export async function executeConfirmFeedbackReceipt(input: Record<string, unknown>): Promise<Record<string, unknown>> {
const root = asRecord(input);
if (!root) fail('UNAUTHENTICATED', 'Missing input');
const intent = asRecord(root['feedback-intent']) ?? asRecord(root.feedbackIntent) ?? asRecord(root.intent) ?? asRecord(root.feedback_intent);
if (!intent) fail('RECEIPT_NOT_CONFIRMED', 'Missing feedback-intent input');
const receipt = asRecord(root.taskReceipt) ?? asRecord(root['task-receipt']) ?? asRecord(root.receipt) ?? asRecord(root.trackerTaskReceipt);
if (!receipt) fail('RECEIPT_NOT_CONFIRMED', 'Missing task receipt');
const actor = asRecord(root.actor) ?? asRecord(root.user) ?? asRecord(root.currentUser) ?? asRecord(root.account);
if (!actor) fail('UNAUTHENTICATED', 'Missing actor');
const intentPayload = effectivePayload(intent);
const receiptPayload = effectivePayload(receipt);
checkPrivateContent(intent, intentPayload);
const intentPageKey = pickString(intent, ['pageKey', 'page_key', 'page']) ?? pickString(intentPayload, ['pageKey', 'page_key', 'page']);
if (!intentPageKey || !/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(intentPageKey) || intentPageKey.toLowerCase() === 'invalid' || intentPageKey.toLowerCase() === 'unknown' || intentPageKey.toLowerCase() === 'none') fail('INVALID_PAGE_KEY', 'Invalid page key');
const receiptPageKey = pickString(receipt, ['pageKey', 'page_key', 'page']) ?? pickString(receiptPayload, ['pageKey', 'page_key', 'page']);
if (receiptPageKey && receiptPageKey !== intentPageKey) fail('INVALID_PAGE_KEY', 'Page key does not match receipt');
const falseAuth = actor.authenticated === false || actor.isAuthenticated === false || actor.loggedIn === false || actor.isLoggedIn === false;
const actorStatus = asString(actor.status)?.toLowerCase();
if (falseAuth || actorStatus === 'unauthenticated' || actorStatus === 'anonymous' || actorStatus === 'logged_out' || actorStatus === 'logged-out' || actorStatus === 'signed_out' || actorStatus === 'signed-out') fail('UNAUTHENTICATED', 'Actor is not authenticated');
const actorAccount = pickString(actor, ['actorId', 'accountId', 'account', 'userId', 'user_id', 'id']);
if (!actorAccount) fail('UNAUTHENTICATED', 'Actor account is missing');
const intentAccount = pickString(intent, ['actorId', 'accountId', 'account', 'userId', 'user_id']) ?? pickString(intentPayload, ['actorId', 'accountId', 'account', 'userId', 'user_id']);
if (intentAccount && intentAccount !== actorAccount) fail('UNAUTHENTICATED', 'Actor does not match feedback intent');
const actorScopes = scopesOf(actor);
if (actorScopes && !actorScopes.includes('feedback:create')) fail('UNAUTHENTICATED', 'Actor lacks feedback scope');
const intentScopes = scopesOf(intent) ?? scopesOf(intentPayload);
if (intentScopes && !intentScopes.includes('feedback:create')) fail('UNAUTHENTICATED', 'Feedback intent lacks required scope');
const submissionKeys = ['submissionId', 'feedbackSubmissionId', 'submission_id', 'feedbackId', 'feedbackIntentId', 'intentSubmissionId', 'clientSubmissionId', 'intentId', 'requestId', 'clientRequestId', 'idempotencyKey'];
const submissionId = pickString(intent, submissionKeys) ?? pickString(intentPayload, submissionKeys) ?? asString(intent.id);
if (!submissionId) fail('RECEIPT_NOT_CONFIRMED', 'Submission id is missing');
const receiptIdValue = asString(receipt.id);
const candidates = [...collectStrings(receipt, submissionKeys), ...collectStrings(receiptPayload, submissionKeys)];
if (receiptIdValue === submissionId && !candidates.includes(submissionId)) candidates.push(submissionId);
if (candidates.length === 0 || !candidates.includes(submissionId)) fail('RECEIPT_NOT_CONFIRMED', 'Receipt submission id does not match');
const receiptAccount = pickString(receipt, ['actorId', 'accountId', 'account', 'userId', 'user_id']) ?? pickString(receiptPayload, ['actorId', 'accountId', 'account', 'userId', 'user_id']);
if (!receiptAccount || receiptAccount !== actorAccount || (intentAccount && receiptAccount !== intentAccount)) fail('RECEIPT_NOT_CONFIRMED', 'Receipt account does not match');
if (!payloadMatches(intentPayload, receiptPayload)) fail('RECEIPT_NOT_CONFIRMED', 'Receipt payload does not match');
const receiptStatus = asString(receipt.status)?.toLowerCase();
const negativeStatuses = ['pending', 'prepared', 'unconfirmed', 'not_confirmed', 'not-confirmed', 'failed', 'failure', 'error', 'rejected', 'draft', 'awaiting_confirmation', 'awaiting-confirmation'];
if (receiptStatus && negativeStatuses.includes(receiptStatus)) fail('RECEIPT_NOT_CONFIRMED', 'Receipt is not confirmed');
const confirmFlags = [receipt.confirmed, receipt.receiptConfirmed, receipt.isConfirmed, receipt.confirmedReceipt, receiptPayload.confirmed, receiptPayload.receiptConfirmed];
if (confirmFlags.some((v) => v === false)) fail('RECEIPT_NOT_CONFIRMED', 'Receipt is not confirmed');
let taskId = pickString(receipt, ['confirmedTaskId', 'taskId', 'trackerTaskId', 'createdTaskId', 'task_id']) ?? pickString(asRecord(receipt.task), ['id']) ?? pickString(asRecord(receipt.trackerTask), ['id']) ?? pickString(receiptPayload, ['confirmedTaskId', 'taskId', 'trackerTaskId', 'createdTaskId']);
if (!taskId && receiptIdValue && receiptIdValue !== submissionId) taskId = receiptIdValue;
if (!taskId) fail('RECEIPT_NOT_CONFIRMED', 'Confirmed task id is missing');
return { received: true };
}