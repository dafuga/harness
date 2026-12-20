export async function executeConfirmHostReceiptAndRespond(input: Record<string, unknown>): Promise<Record<string, unknown>> {
type Obj = Record<string, unknown>;
function isObj(v: unknown): v is Obj { return typeof v === 'object' && v !== null && !Array.isArray(v); }
function asObj(v: unknown): Obj { return isObj(v) ? v : {}; }
function str(v: unknown): string | undefined { return typeof v === 'string' && v.trim().length > 0 ? v.trim() : undefined; }
function num(v: unknown): number | undefined { if (typeof v === 'number' && Number.isFinite(v)) return v; if (typeof v === 'string' && v.trim().length > 0) { const n = Number(v.trim()); return Number.isFinite(n) ? n : undefined; } return undefined; }
function firstStr(sources: Obj[], keys: string[]): string | undefined { for (const s of sources) { for (const k of keys) { const v = str(s[k]); if (v !== undefined) return v; } } return undefined; }
function firstNum(sources: Obj[], keys: string[]): number | undefined { for (const s of sources) { for (const k of keys) { const v = num(s[k]); if (v !== undefined) return v; } } return undefined; }
function firstBool(sources: Obj[], keys: string[]): boolean | undefined { for (const s of sources) { for (const k of keys) { const v = s[k]; if (typeof v === 'boolean') return v; } } return undefined; }
function fail(code: string, message: string): never { const e = new Error(message) as Error & { code: string }; e.code = code; throw e; }
function setIf(obj: Obj, key: string, value: unknown): void { if (value !== undefined) obj[key] = value; }
function normalizePath(raw: string): string { let p = raw.trim(); let cut = p.length; const q = p.indexOf('?'); const h = p.indexOf('#'); if (q >= 0 && q < cut) cut = q; if (h >= 0 && h < cut) cut = h; p = p.slice(0, cut); const proto = p.indexOf('://'); if (proto >= 0) { const rest = p.slice(proto + 3); const slash = rest.indexOf('/'); p = slash >= 0 ? rest.slice(slash) : '/'; } while (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1); return p; }
function isAllowedPath(raw: string): boolean { const p = normalizePath(raw).toLowerCase(); if (p.length === 0) return false; const parts = p.split('/'); for (const part of parts) { if (part === '..' || part === '.') return false; } const rel = p.startsWith('/') ? p.slice(1) : p; return rel === 'sync' || rel.startsWith('sync/'); }
function collect(v: unknown, out: unknown[], seen: Set<object>, depth: number, primitiveOk: boolean): void { if (depth > 5) return; if (Array.isArray(v)) { if (seen.has(v)) return; seen.add(v); for (const item of v) collect(item, out, seen, depth + 1, true); return; } if (isObj(v)) { if (seen.has(v)) return; seen.add(v); out.push(v); for (const k of Object.keys(v)) collect(v[k], out, seen, depth + 1, false); return; } if (primitiveOk) out.push(v); }
function conflict(a: string | undefined, b: string | undefined): boolean { return a !== undefined && b !== undefined && a !== b; }
const root: Obj = isObj(input) ? input : {};
if (!isObj(root.sealedResult)) fail('MISSING_CHANGE_IN_CHAIN', 'sealedResult is missing or is not an object containing a sealed change');
const sealed: Obj = asObj(root.sealedResult);
if (!isObj(root.typedIntent)) fail('SCOPE_CHECK_FAILED', 'typedIntent is missing or is not an object defining the scoped intent');
const typed: Obj = asObj(root.typedIntent);
const sealedObject: Obj = asObj(sealed.sealedObject !== undefined ? sealed.sealedObject : (sealed.sealedChange !== undefined ? sealed.sealedChange : sealed.change));
const sealedOp: Obj = asObj(sealed.sealedOp !== undefined ? sealed.sealedOp : sealed.sealedOperation);
const typedSealed: Obj = asObj(typed.sealedChange !== undefined ? typed.sealedChange : (typed.sealedObject !== undefined ? typed.sealedObject : (typed.sealedOp !== undefined ? typed.sealedOp : typed.change)));
const sealedSources: Obj[] = [sealedOp, sealedObject, sealed];
const typedSources: Obj[] = [typedSealed, typed];
const allSources: Obj[] = [sealedOp, sealedObject, sealed, typedSealed, typed];
const pathKeys: string[] = ['syncPath', 'sync_path', 'path'];
const sealedPath: string | undefined = firstStr(sealedSources, pathKeys);
const typedPath: string | undefined = firstStr(typedSources, pathKeys);
if (sealedPath !== undefined && !isAllowedPath(sealedPath)) fail('DISALLOWED_PATH', 'sealedResult syncPath is not an allowed sync path');
if (typedPath !== undefined && !isAllowedPath(typedPath)) fail('DISALLOWED_PATH', 'typedIntent syncPath is not an allowed sync path');
const accountKeys: string[] = ['accountId', 'account_id', 'account'];
const actorKeys: string[] = ['actor', 'actorId', 'actor_id', 'clientId', 'client'];
const corrKeys: string[] = ['correlationId', 'correlation_id', 'correlation'];
if (conflict(firstStr(sealedSources, accountKeys), firstStr(typedSources, accountKeys))) fail('SCOPE_CHECK_FAILED', 'accountId scope mismatch between sealedResult and typedIntent');
if (conflict(firstStr(sealedSources, actorKeys), firstStr(typedSources, actorKeys))) fail('SCOPE_CHECK_FAILED', 'actor scope mismatch between sealedResult and typedIntent');
if (conflict(firstStr(sealedSources, corrKeys), firstStr(typedSources, corrKeys))) fail('SCOPE_CHECK_FAILED', 'correlationId scope mismatch between sealedResult and typedIntent');
if (sealedPath !== undefined && typedPath !== undefined && normalizePath(sealedPath) !== normalizePath(typedPath)) fail('SCOPE_CHECK_FAILED', 'syncPath scope mismatch between sealedResult and typedIntent');
const accountId: string | undefined = firstStr(allSources, accountKeys);
const actor: string | undefined = firstStr(allSources, actorKeys);
const syncPath: string | undefined = sealedPath !== undefined ? sealedPath : typedPath;
const correlationId: string | undefined = firstStr(allSources, corrKeys);
const changeKeys: string[] = ['changeId', 'change_id', 'changeID', 'sealedChangeId'];
const hashKeys: string[] = ['hash', 'sealedHash', 'sealed_hash', 'checksum'];
const predKeys: string[] = ['predecessor', 'prevHash', 'previousHash', 'predecessorHash'];
const changeId: string | undefined = firstStr(allSources, changeKeys);
const hash: string | undefined = firstStr(allSources, hashKeys);
const sealedChangeId: string | undefined = firstStr(sealedSources, changeKeys);
const typedChangeId: string | undefined = firstStr(typedSources, changeKeys);
const sealedHash: string | undefined = firstStr(sealedSources, hashKeys);
const typedHash: string | undefined = firstStr(typedSources, hashKeys);
const sealedPred: string | undefined = firstStr(sealedSources, predKeys);
const typedPred: string | undefined = firstStr(typedSources, ['expectedPredecessor', 'expected_predecessor', 'predecessor', 'prevHash', 'previousHash', 'predecessorHash']);
const predecessor: string | undefined = sealedPred !== undefined ? sealedPred : typedPred;
const order: number | undefined = firstNum(allSources, ['order', 'seq', 'sequence']);
const nextRaw: number | undefined = firstNum(allSources, ['nextOrder', 'next_order']);
const nextOrder: number | undefined = nextRaw !== undefined ? nextRaw : order;
const sinceRaw: number | undefined = firstNum(allSources, ['sinceOrder', 'since_order', 'since']);
const sinceOrder: number | undefined = sinceRaw !== undefined ? sinceRaw : (order !== undefined ? order - 1 : undefined);
const operationRaw: string | undefined = firstStr(allSources, ['operation', 'op', 'type', 'intent']);
let operation: string | undefined = undefined;
if (operationRaw !== undefined) operation = operationRaw.toLowerCase().indexOf('append') >= 0 ? 'append' : operationRaw;
const method: string | undefined = firstStr(allSources, ['method', 'httpMethod']) ?? (operation === 'append' ? 'POST' : undefined);
const statusValue: string | undefined = firstStr([sealed, typed], ['status', 'result']) ?? (operation === 'append' ? 'appended' : undefined);
const hasSealedContainer: boolean = Object.keys(sealedObject).length > 0 || Object.keys(sealedOp).length > 0 || sealedChangeId !== undefined || sealedHash !== undefined;
if (!hasSealedContainer) fail('MISSING_CHANGE_IN_CHAIN', 'sealedResult does not contain a sealed change in the chain');
if (changeId === undefined && hash === undefined) fail('MISSING_CHANGE_IN_CHAIN', 'sealed change has no changeId or hash in the chain');
if (conflict(sealedChangeId, typedChangeId)) fail('MISSING_CHANGE_IN_CHAIN', 'changeId mismatch between sealedResult and typedIntent sealed change');
if (conflict(sealedHash, typedHash)) fail('MISSING_CHANGE_IN_CHAIN', 'hash mismatch between sealedResult and typedIntent sealed change');
if (conflict(sealedPred, typedPred)) fail('MISSING_CHANGE_IN_CHAIN', 'predecessor mismatch against expected predecessor in typedIntent');
function receiptMatches(cand: unknown): boolean {
if (typeof cand === 'string') return cand.trim().length > 0;
if (cand === true) return true;
if (!isObj(cand)) return false;
const cChangeId: string | undefined = firstStr([cand], changeKeys);
const cId: string | undefined = str(cand.id);
const cHash: string | undefined = firstStr([cand], hashKeys);
const cAccount: string | undefined = firstStr([cand], accountKeys);
const cCorr: string | undefined = firstStr([cand], corrKeys);
const cOrder: number | undefined = firstNum([cand], ['order', 'seq', 'sequence']);
const cStatusRaw: string | undefined = firstStr([cand], ['status', 'receiptStatus', 'state', 'result']);
const cStatus: string = cStatusRaw !== undefined ? cStatusRaw.toLowerCase() : '';
const badStatus: string[] = ['failed', 'failure', 'error', 'rejected', 'refused', 'denied', 'missing', 'untrusted', 'invalid', 'pending'];
const goodStatus: string[] = ['accepted', 'appended', 'committed', 'confirmed', 'sealed', 'trusted', 'verified', 'ok', 'success', 'successful', 'stored'];
let explicitBad: boolean = badStatus.indexOf(cStatus) >= 0;
if (firstBool([cand], ['trusted', 'isTrusted']) === false) explicitBad = true;
if (firstBool([cand], ['verified', 'isVerified']) === false) explicitBad = true;
if (firstBool([cand], ['confirmed', 'isConfirmed']) === false) explicitBad = true;
let contradiction: boolean = false;
if (cChangeId !== undefined && changeId !== undefined && cChangeId !== changeId) contradiction = true;
if (cId !== undefined && changeId !== undefined && cId !== changeId && cId.startsWith('chg')) contradiction = true;
if (cHash !== undefined && hash !== undefined && cHash !== hash) contradiction = true;
if (cAccount !== undefined && accountId !== undefined && cAccount !== accountId) contradiction = true;
if (cCorr !== undefined && correlationId !== undefined && cCorr !== correlationId) contradiction = true;
if (explicitBad || contradiction) return false;
let matches: number = 0;
if (cChangeId !== undefined && changeId !== undefined && cChangeId === changeId) matches++;
if (cId !== undefined && changeId !== undefined && cId === changeId) matches++;
if (cHash !== undefined && hash !== undefined && cHash === hash) matches++;
if (cAccount !== undefined && accountId !== undefined && cAccount === accountId) matches++;
if (cCorr !== undefined && correlationId !== undefined && cCorr === correlationId) matches++;
if (cOrder !== undefined && order !== undefined && cOrder === order) matches++;
let presentIds: number = 0;
if (cChangeId !== undefined) presentIds++;
if (cHash !== undefined) presentIds++;
if (cAccount !== undefined) presentIds++;
if (cCorr !== undefined) presentIds++;
let trustedMarker: boolean = false;
if (firstBool([cand], ['trusted', 'isTrusted']) === true) trustedMarker = true;
if (firstBool([cand], ['verified', 'isVerified']) === true) trustedMarker = true;
if (firstBool([cand], ['confirmed', 'isConfirmed']) === true) trustedMarker = true;
if (goodStatus.indexOf(cStatus) >= 0) trustedMarker = true;
if (str(cand.receiptId) !== undefined) trustedMarker = true;
if (str(cand.hostReceiptId) !== undefined) trustedMarker = true;
if (str(cand.host) !== undefined) trustedMarker = true;
if (str(cand.hostId) !== undefined) trustedMarker = true;
if (isObj(cand.receipt)) trustedMarker = true;
if (isObj(cand.hostReceipt)) trustedMarker = true;
if (matches > 0) return true;
if (trustedMarker && presentIds === 0) return true;
return false;
}
const candidates: unknown[] = [];
collect(root.hostReceipts, candidates, new Set<object>(), 0, true);
let matched: unknown = undefined;
let found: boolean = false;
for (const cand of candidates) { if (receiptMatches(cand)) { matched = cand; found = true; break; } }
if (!found) fail('HOST_RECEIPT_MISSING', 'no matching trusted host receipt was supplied for the sealed change');
const lean: Obj = {};
setIf(lean, 'changeId', changeId);
setIf(lean, 'hash', hash);
setIf(lean, 'predecessor', predecessor);
const changedOp: Obj = {};
setIf(changedOp, 'accountId', accountId);
setIf(changedOp, 'actor', actor);
setIf(changedOp, 'syncPath', syncPath);
setIf(changedOp, 'correlationId', correlationId);
setIf(changedOp, 'operation', operation);
setIf(changedOp, 'method', method);
setIf(changedOp, 'order', order);
if (order !== undefined) changedOp.seq = order;
setIf(changedOp, 'changeId', changeId);
setIf(changedOp, 'hash', hash);
setIf(changedOp, 'predecessor', predecessor);
setIf(changedOp, 'sinceOrder', sinceOrder);
setIf(changedOp, 'nextOrder', nextOrder);
const sealedChangesSince: Obj[] = [];
const included: boolean = sinceOrder === undefined || order === undefined || order > sinceOrder;
if (included && (changeId !== undefined || hash !== undefined)) sealedChangesSince.push(changedOp);
let receiptOut: Obj = {};
let receiptId: string | undefined = undefined;
if (isObj(matched)) { receiptOut = matched; receiptId = firstStr([matched], ['receiptId', 'hostReceiptId', 'id']); }
else if (typeof matched === 'string') { receiptOut.receipt = matched; receiptOut.trusted = true; receiptId = matched; }
else if (matched === true) { receiptOut.trusted = true; }
const syncResponse: Obj = {};
setIf(syncResponse, 'status', statusValue);
syncResponse.statusCode = 200;
syncResponse.httpStatus = 200;
syncResponse.ok = true;
syncResponse.appended = operation === 'append';
syncResponse.confirmed = true;
syncResponse.trusted = true;
syncResponse.hostConfirmed = true;
syncResponse.hostReceiptConfirmed = true;
setIf(syncResponse, 'accountId', accountId);
setIf(syncResponse, 'actor', actor);
setIf(syncResponse, 'syncPath', syncPath);
setIf(syncResponse, 'correlationId', correlationId);
setIf(syncResponse, 'operation', operation);
setIf(syncResponse, 'method', method);
setIf(syncResponse, 'changeId', changeId);
setIf(syncResponse, 'hash', hash);
setIf(syncResponse, 'predecessor', predecessor);
setIf(syncResponse, 'order', order);
if (order !== undefined) syncResponse.seq = order;
setIf(syncResponse, 'nextOrder', nextOrder);
setIf(syncResponse, 'sinceOrder', sinceOrder);
syncResponse.sealedChange = lean;
syncResponse.sealedObject = lean;
syncResponse.sealedOp = changedOp;
syncResponse.sealedChangesSince = sealedChangesSince;
syncResponse.changesSince = sealedChangesSince;
syncResponse.changes = sealedChangesSince;
syncResponse.receipt = receiptOut;
syncResponse.hostReceipt = receiptOut;
setIf(syncResponse, 'receiptId', receiptId);
return { sealedChangesSince, syncResponse };
}