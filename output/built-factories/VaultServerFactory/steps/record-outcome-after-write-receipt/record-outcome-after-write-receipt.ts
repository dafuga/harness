type Rec = Record<string, unknown>;
function isRec(v: unknown): v is Rec { return typeof v === 'object' && v !== null && !Array.isArray(v); }
function mismatch(detail: string): Error { const e = new Error('HOST_RECEIPT_MISMATCH: ' + detail) as Error & { code: string }; e.code = 'HOST_RECEIPT_MISMATCH'; return e; }
function strField(o: Rec, keys: string[]): string | undefined { for (let i = 0; i < keys.length; i++) { const v = o[keys[i]]; if (typeof v === 'string' && v.trim() !== '') return v.trim(); } return undefined; }
function actorIdOf(o: Rec): string | undefined { const d = strField(o, ['actorId', 'actor_id']); if (d) return d; const a = o['actor']; if (isRec(a)) return strField(a, ['id', 'actorId']); return undefined; }
function collectCorrelations(v: unknown, out: string[], depth: number): void { if (!isRec(v) || depth > 4) return; const aliases = ['correlationId', 'correlation_id', 'intentCorrelationId', 'requestCorrelationId', 'receiptCorrelationId', 'writeCorrelationId']; for (let i = 0; i < aliases.length; i++) { const s = strField(v, [aliases[i]]); if (s) out.push(s); } const keys = Object.keys(v); for (let i = 0; i < keys.length; i++) { const child = v[keys[i]]; if (isRec(child)) collectCorrelations(child, out, depth + 1); else if (Array.isArray(child)) { for (let j = 0; j < child.length; j++) { if (isRec(child[j])) collectCorrelations(child[j], out, depth + 1); } } } }
function identityOf(o: Rec, field: string): string | undefined { if (field === 'actorId') return actorIdOf(o); return strField(o, [field]); }
function assertIdentity(a: Rec, b: Rec, label: string): void { const fields = ['account', 'actorId', 'collection', 'table', 'scope']; for (let i = 0; i < fields.length; i++) { const av = identityOf(a, fields[i]); const bv = identityOf(b, fields[i]); if (av !== undefined && bv !== undefined && av !== bv) throw mismatch(label + ' mismatch: ' + fields[i]); } }
function strArray(o: Rec, key: string): string[] | undefined { const v = o[key]; if (!Array.isArray(v)) return undefined; const out: string[] = []; for (let i = 0; i < v.length; i++) { if (typeof v[i] === 'string') out.push(v[i] as string); } return out.length > 0 ? out : undefined; }
function assertSameSet(a: string[] | undefined, b: string[] | undefined, label: string): void { if (!a || !b) return; const bs = new Set<string>(b); if (a.length !== bs.size) throw mismatch(label + ' mismatch'); for (let i = 0; i < a.length; i++) { if (!bs.has(a[i])) throw mismatch(label + ' mismatch'); } }
function norm(v: unknown): string { return typeof v === 'string' ? v.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_') : ''; }
function signalStrings(o: Rec): string[] { const keys = ['decision', 'outcome', 'verdict', 'disposition', 'answerDecision', 'result', 'status', 'state', 'answer', 'response', 'resolution']; const out: string[] = []; for (let i = 0; i < keys.length; i++) { const v = o[keys[i]]; if (typeof v === 'string') out.push(norm(v)); else if (isRec(v)) { for (let j = 0; j < keys.length; j++) { const vv = v[keys[j]]; if (typeof vv === 'string') out.push(norm(vv)); } const dv = strField(v, ['value', 'text']); if (dv) out.push(norm(dv)); } } return out; }
function hasSignal(o: Rec, boolKeys: string[], vals: string[], needles: string[]): boolean { for (let i = 0; i < boolKeys.length; i++) { if (o[boolKeys[i]] === true) return true; } const ss = signalStrings(o); for (let i = 0; i < ss.length; i++) { if (vals.indexOf(ss[i]) >= 0) return true; for (let j = 0; j < needles.length; j++) { if (ss[i].indexOf(needles[j]) >= 0) return true; } } return false; }
function hasExpired(o: Rec): boolean { return hasSignal(o, ['expired', 'timedOut', 'timed_out', 'timeoutExceeded', 'noAnswer', 'noResponse', 'unanswered', 'answerExpired'], ['expired', 'timeout', 'timed_out', 'timedout', 'no_answer', 'no_response', 'unanswered', 'deadline_exceeded'], ['expired', 'timed_out', 'timeout', 'no_answer', 'unanswered']); }
function hasDenied(o: Rec): boolean { if (o['approved'] === false && o['expired'] !== true && o['timedOut'] !== true) return true; if (o['approved'] === false) return true; return hasSignal(o, ['denied', 'refused', 'rejected', 'declined', 'deny', 'refusal'], ['denied', 'deny', 'refused', 'rejected', 'declined', 'refusal', 'rejection', 'not_approved', 'disapproved'], ['denied', 'refused', 'rejected', 'declined']); }
function assertTrusted(receipt: Rec): void { const falseKeys = ['trusted', 'isTrusted', 'trustedHost', 'hostTrusted', 'trustVerified']; for (let i = 0; i < falseKeys.length; i++) { if (receipt[falseKeys[i]] === false) throw mismatch('host receipt is not trusted'); } const ts = norm(strField(receipt, ['trust', 'trustStatus']) || ''); if (ts === 'untrusted' || ts === 'not_trusted') throw mismatch('host receipt is not trusted'); const trueKeys = ['trusted', 'isTrusted', 'trustedHost', 'hostTrusted', 'trustVerified', 'verified', 'verifiedByHost', 'signed', 'signedByHost', 'hostSigned', 'hostRecorded', 'recordedByHost', 'fromHost', 'isHostReceipt', 'hostReceipt']; for (let i = 0; i < trueKeys.length; i++) { if (receipt[trueKeys[i]] === true) return; } const src = strField(receipt, ['source', 'origin', 'issuer', 'host', 'recordedBy', 'signedBy', 'type', 'kind']) || ''; if (src.toLowerCase().indexOf('host') >= 0) return; const aid = actorIdOf(receipt); if (aid && aid.toLowerCase().indexOf('host-') === 0) return; throw mismatch('host receipt lacks trusted host affirmation'); }
export async function executeRecordOutcomeAfterWriteReceipt(input: Record<string, unknown>): Promise<Record<string, unknown>> {
if (!isRec(input)) throw mismatch('input is missing');
const rawCorr = input['correlationId'];
if (typeof rawCorr !== 'string' || rawCorr.trim() === '') throw mismatch('correlationId is missing');
const corr = rawCorr.trim();
const verifiedRaw = input['verifiedAnswer'];
const intentRaw = input['writeIntent'];
const receiptRaw = input['writeReceipt'];
if (!isRec(verifiedRaw)) throw mismatch('verifiedAnswer is missing');
if (!isRec(intentRaw)) throw mismatch('writeIntent is missing');
if (!isRec(receiptRaw)) throw mismatch('writeReceipt is missing');
const verifiedAnswer: Rec = verifiedRaw;
const writeIntent: Rec = intentRaw;
const writeReceipt: Rec = receiptRaw;
const vCorrs: string[] = []; collectCorrelations(verifiedAnswer, vCorrs, 0); for (let i = 0; i < vCorrs.length; i++) { if (vCorrs[i] !== corr) throw mismatch('verifiedAnswer correlationId mismatch'); }
const iCorrs: string[] = []; collectCorrelations(writeIntent, iCorrs, 0); for (let i = 0; i < iCorrs.length; i++) { if (iCorrs[i] !== corr) throw mismatch('writeIntent correlationId mismatch'); }
const rCorrs: string[] = []; collectCorrelations(writeReceipt, rCorrs, 0); if (rCorrs.length === 0) throw mismatch('writeReceipt correlationId is missing'); for (let i = 0; i < rCorrs.length; i++) { if (rCorrs[i] !== corr) throw mismatch('writeReceipt correlationId mismatch'); }
assertIdentity(verifiedAnswer, writeIntent, 'verifiedAnswer/writeIntent');
assertIdentity(writeReceipt, writeIntent, 'writeReceipt/writeIntent');
const nestedIntent = writeReceipt['intent']; if (isRec(nestedIntent)) assertIdentity(nestedIntent, writeIntent, 'writeReceipt.intent/writeIntent');
const nestedReq = writeReceipt['request']; if (isRec(nestedReq)) assertIdentity(nestedReq, writeIntent, 'writeReceipt.request/writeIntent');
const intentId = strField(writeIntent, ['intentId', 'intent_id', 'writeIntentId']);
const receiptIntentId = strField(writeReceipt, ['intentId', 'intent_id', 'writeIntentId', 'intentRef']);
if (intentId && receiptIntentId && intentId !== receiptIntentId) throw mismatch('writeReceipt intent mismatch');
assertSameSet(strArray(writeReceipt, 'collections'), strArray(writeIntent, 'collections'), 'collections mismatch');
assertSameSet(strArray(writeReceipt, 'scopes'), strArray(writeIntent, 'scopes'), 'scopes mismatch');
assertSameSet(strArray(verifiedAnswer, 'collections'), strArray(writeIntent, 'collections'), 'collections mismatch');
assertSameSet(strArray(verifiedAnswer, 'scopes'), strArray(writeIntent, 'scopes'), 'scopes mismatch');
assertTrusted(writeReceipt);
if (hasExpired(verifiedAnswer) || hasExpired(writeReceipt)) return { approved: false, denied: false, expired: true };
if (hasDenied(verifiedAnswer) || hasDenied(writeReceipt)) return { approved: false, denied: true, expired: false };
if (verifiedAnswer['verified'] === false) return { approved: false, denied: true, expired: false };
return { approved: true, denied: false, expired: false };
}