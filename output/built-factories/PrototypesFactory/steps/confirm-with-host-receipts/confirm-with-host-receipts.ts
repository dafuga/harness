type Obj = Record<string, unknown>;
function fail(code: string, message: string): never { const e = new Error(message) as Error & { code: string }; e.code = code; throw e; }
function obj(v: unknown): Obj | null { return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : null; }
function arrOf(v: unknown): Obj[] { const out: Obj[] = []; if (Array.isArray(v)) { for (const item of v) { const o = obj(item); if (o) { out.push(o); } else if (typeof item === 'string' && item.length > 0) { out.push({ id: item }); } } } else { const o = obj(v); if (o) { out.push(o); } else if (typeof v === 'string' && v.length > 0) { out.push({ id: v }); } } return out; }
function ids(...vals: unknown[]): Set<string> { const s = new Set<string>(); const add = (x: unknown): void => { if (typeof x === 'string' && x.length > 0) { s.add(x); } }; for (const v of vals) { if (Array.isArray(v)) { for (const x of v) { add(x); const o = obj(x); if (o) { add(o['id']); } } } else { add(v); const o = obj(v); if (o) { add(o['id']); } } } return s; }
function overlap(a: Set<string>, b: Set<string>): boolean { let found = false; a.forEach((x) => { if (b.has(x)) { found = true; } }); return found; }
function disjoint(a: Set<string>, b: Set<string>): boolean { return a.size > 0 && b.size > 0 && !overlap(a, b); }
function corrOf(o: Obj): Set<string> { return ids(o['correlationId'], o['correlationID'], o['correlationIds']); }
function designOf(o: Obj): Set<string> { return ids(o['designVersionId'], o['designVersionID'], o['designId'], o['designVersionIds']); }
function commentsOf(o: Obj): Set<string> { return ids(o['commentId'], o['commentID'], o['threadId'], o['threadID'], o['commentIds'], o['threadIds']); }
function threadIdsOf(o: Obj): Set<string> { return ids(o['id'], o['commentId'], o['threadId'], o['commentIds'], o['threadIds']); }
function scopeObj(o: Obj): Obj | null { return obj(o['scope']); }
function partsOf(o: Obj): Set<string> { const sc = scopeObj(o); return ids(sc ? sc['partIds'] : undefined, sc ? sc['partId'] : undefined, sc ? sc['targetPartId'] : undefined, o['partIds'], o['partId'], o['targetPartId'], o['pickedPartId']); }
function compsOf(o: Obj): Set<string> { const sc = scopeObj(o); return ids(sc ? sc['componentIds'] : undefined, sc ? sc['componentId'] : undefined, sc ? sc['targetComponentId'] : undefined, o['componentIds'], o['componentId'], o['targetComponentId']); }
function ownReceiptIds(o: Obj): Set<string> { return ids(o['id'], o['hostReceiptId'], o['receiptId'], o['hostReceiptIds'], o['receiptIds']); }
function receiptIntentIds(o: Obj): Set<string> { return ids(o['intentId'], o['forIntentId'], o['workIntentId'], o['intentIds']); }
function statusValues(o: Obj): string[] { const vals: string[] = []; const raw = [o['status'], o['state'], o['receiptStatus'], o['decision'], o['outcome'], o['verdict']]; for (const v of raw) { if (typeof v === 'string') { vals.push(v.toLowerCase()); } } return vals; }
function isDenied(r: Obj): boolean { if (r['trusted'] === false || r['untrusted'] === true || r['scopeDenied'] === true || r['denied'] === true) { return true; } const vals = statusValues(r); return vals.some((v) => ['denied', 'rejected', 'untrusted', 'refused', 'scope-denied', 'scope_denied', 'forbidden', 'failed', 'revoked'].indexOf(v) >= 0); }
function isAcceptableBare(r: Obj): boolean { if (r['trusted'] === true) { return true; } const vals = statusValues(r); if (vals.length === 0) { return true; } return vals.some((v) => ['received', 'confirmed', 'accepted', 'completed', 'complete', 'trusted', 'ok', 'granted', 'approved', 'consumed', 'verified', 'ready', 'issued', 'recorded'].indexOf(v) >= 0); }
function isUnresolved(t: Obj): boolean { if (t['unresolved'] === true) { return true; } if (t['resolved'] === false) { return true; } if (t['resolved'] === true) { return false; } if (t['unresolved'] === false) { return false; } const vals = statusValues(t); const extra = [t['resolutionStatus'], t['threadStatus']]; for (const v of extra) { if (typeof v === 'string') { vals.push(v.toLowerCase()); } } if (vals.some((v) => ['open', 'unresolved', 'pending', 'active', 'in-progress', 'awaiting-resolution', 'needs-resolution'].indexOf(v) >= 0)) { return true; } return false; }
export async function executeConfirmWithHostReceipts(input: Record<string, unknown>): Promise<Record<string, unknown>> {
const src: Obj = obj(input) ?? {};
const typedRaw: unknown = src['typedIntents'];
const intents: Obj[] = arrOf(typedRaw);
if (intents.length === 0) { fail('MISSING_HOST_RECEIPT', 'typedIntents is missing'); }
const designRaw: unknown = src['designToShow'];
const design: Obj | null = obj(designRaw);
if (!design) { fail('MISSING_HOST_RECEIPT', 'designToShow is missing'); }
const threadsRaw: unknown = src['commentThreads'];
const threads: Obj[] = arrOf(threadsRaw);
const partsRaw: unknown = src['partsToChange'];
const partsList: Obj[] = arrOf(partsRaw);
const hasReceiptsKey: boolean = ('hostReceipts' in src) && src['hostReceipts'] !== undefined && src['hostReceipts'] !== null;
let receipts: Obj[] = [];
if (hasReceiptsKey) { receipts = arrOf(src['hostReceipts']); } else {
const designHost0: Obj | null = obj(design['hostReceipt']);
for (const r of arrOf(design['hostReceipt'])) { receipts.push(r); }
for (const r of arrOf(design['hostReceipts'])) { receipts.push(r); }
for (const intent0 of intents) { for (const r of arrOf(intent0['hostReceipt'])) { receipts.push(r); } for (const r of arrOf(intent0['hostReceipts'])) { receipts.push(r); } }
if (receipts.length === 0) {
const refs: Set<string> = ids(design['hostReceiptId'], design['receiptId']);
for (const intent0 of intents) { ids(intent0['hostReceiptId'], intent0['receiptId']).forEach((x) => { refs.add(x); }); }
if (designHost0) { ids(designHost0['id']).forEach((x) => { refs.add(x); }); }
refs.forEach((x) => { const syn: Obj = { id: x, status: 'received' }; const dv = design['designVersionId'] ?? design['designId']; if (typeof dv === 'string') { syn['designVersionId'] = dv; } const cv = design['correlationId']; if (typeof cv === 'string') { syn['correlationId'] = cv; } receipts.push(syn); });
}
}
const designIds: Set<string> = ids(design['designVersionId'], design['designId'], design['id']);
const designCorr: Set<string> = corrOf(design);
const designHost: Obj | null = obj(design['hostReceipt']);
const designReceiptIds: Set<string> = ids(design['hostReceiptId'], design['receiptId'], designHost ? designHost['id'] : undefined, designHost ? designHost['receiptId'] : undefined);
const confirmedComments: Set<string>[] = [];
for (const intent of intents) {
const intentDesign: Set<string> = designOf(intent);
const designs: Set<string> = intentDesign.size > 0 ? intentDesign : designIds;
const intentCorr: Set<string> = corrOf(intent);
const corr: Set<string> = intentCorr.size > 0 ? intentCorr : designCorr;
const comments: Set<string> = commentsOf(intent);
const parts: Set<string> = partsOf(intent);
const comps: Set<string> = compsOf(intent);
const intentHost: Obj | null = obj(intent['hostReceipt']);
const receiptRefs: Set<string> = ids(intent['hostReceiptId'], intent['receiptId'], intent['hostReceiptIds'], intent['receiptIds'], intentHost ? intentHost['id'] : undefined, intentHost ? intentHost['receiptId'] : undefined);
designReceiptIds.forEach((x) => { receiptRefs.add(x); });
const intentIds: Set<string> = ids(intent['intentId'], intent['workIntentId'], intent['id']);
let candidates = 0;
let accepted = false;
let sawDenied = false;
let sawMismatch = false;
for (const r of receipts) {
const rCorr: Set<string> = corrOf(r);
const rDesign: Set<string> = designOf(r);
const rComments: Set<string> = commentsOf(r);
const rParts: Set<string> = partsOf(r);
const rComps: Set<string> = compsOf(r);
const idRef: boolean = overlap(receiptRefs, ownReceiptIds(r));
const intentRef: boolean = overlap(intentIds, receiptIntentIds(r));
const corrPos: boolean = overlap(corr, rCorr);
const corrMis: boolean = disjoint(corr, rCorr);
const designPos: boolean = overlap(designs, rDesign);
const designMis: boolean = disjoint(designs, rDesign);
const anyPos: boolean = idRef || intentRef || corrPos || designPos || overlap(comments, rComments) || overlap(parts, rParts) || overlap(comps, rComps);
const bare: boolean = !anyPos && rCorr.size === 0 && rDesign.size === 0 && rComments.size === 0 && rParts.size === 0 && rComps.size === 0;
if (!anyPos && !bare) { continue; }
candidates += 1;
if (isDenied(r)) { sawDenied = true; continue; }
let ok = false;
if (idRef || intentRef) { ok = true; }
else if (bare) { ok = isAcceptableBare(r); }
else if (anyPos && !corrMis && !designMis) { ok = true; }
if (ok) { accepted = true; break; }
if (anyPos) { sawMismatch = true; }
}
if (!accepted) {
if (candidates === 0) { fail('MISSING_HOST_RECEIPT', 'no matching host receipt for typed intent'); }
if (sawDenied || sawMismatch) { fail('SCOPE_DENIED', 'host receipt does not match scoped typed intent'); }
fail('MISSING_HOST_RECEIPT', 'no trusted host receipt for typed intent');
}
if (comments.size > 0) { confirmedComments.push(comments); }
}
for (const comments of confirmedComments) {
const matches: Obj[] = [];
for (const t of threads) { if (overlap(threadIdsOf(t), comments)) { matches.push(t); } }
if (matches.length === 0) { fail('UNRESOLVED_COMMENT', 'comment thread referenced by confirmed intent was not found'); }
for (const t of matches) { if (t['removed'] === true || t['partRemoved'] === true) { continue; } if (isUnresolved(t)) { fail('UNRESOLVED_COMMENT', 'comment thread referenced by confirmed intent remains unresolved'); } }
}
return { designToShow: designRaw, commentThreads: Array.isArray(threadsRaw) ? threadsRaw : threads, partsToChange: Array.isArray(partsRaw) ? partsRaw : partsList };
}
