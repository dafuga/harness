export async function executeRequeueBlamedChildren(input: Record<string, unknown>, deps: { queue: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
const declared: string[] = ['INVALID_REQUEST', 'ITEM_NOT_FOUND', 'CAP_EXCEEDED', 'MODULE_UNIT_TESTS_FAILED', 'TEST_FACTORY_FAILED'];
const fail = (code: string, message: string): never => { const err = new Error(message) as Error & { code: string }; err.code = code; throw err; };
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): string | undefined => { if (typeof value !== 'string') return undefined; const trimmed = value.trim(); return trimmed.length > 0 ? trimmed : undefined; };
const idFrom = (value: unknown): string | undefined => { const direct = text(value); if (direct) return direct; if (!isRecord(value)) return undefined; const keys = ['child', 'part', 'contractId', 'childId', 'partId', 'id', 'name', 'path', 'contract']; for (const key of keys) { const found = text(value[key]); if (found) return found; } return undefined; };
if (!isRecord(input)) fail('INVALID_REQUEST', 'Input must be an object with noted-wave, build-receipt, and part-review.');
const notedWave = input['noted-wave'];
const buildReceipt = input['build-receipt'];
const partReview = input['part-review'];
if (!isRecord(notedWave) || !isRecord(buildReceipt) || !isRecord(partReview)) fail('INVALID_REQUEST', 'Missing noted-wave, build-receipt, or part-review input.');
if (!deps || typeof deps.queue !== 'function') fail('INVALID_REQUEST', 'Missing queue dependency.');
const notedId = idFrom(notedWave) || text(notedWave['waveId']);
const reviewId = idFrom(partReview);
if (!notedId && !Array.isArray(notedWave['paths'])) fail('INVALID_REQUEST', 'noted-wave has no wave or part identity.');
if (!reviewId && !text(partReview['path'])) fail('INVALID_REQUEST', 'part-review has no part identity.');
if (Object.keys(buildReceipt).length === 0) fail('INVALID_REQUEST', 'build-receipt is empty.');
const children: string[] = [];
const seen = new Set<string>();
const failures: unknown[] = [];
const addChild = (value: unknown, fallback?: string): void => { const id = idFrom(value) || fallback; if (!id) return; if (!seen.has(id)) { seen.add(id); children.push(id); } };
const addList = (list: unknown, fallback?: string, asFailure?: boolean): void => { if (!Array.isArray(list)) return; for (const item of list) { if (asFailure) failures.push(item); addChild(item, fallback); } };
const roots: Record<string, unknown>[] = [partReview, buildReceipt, notedWave];
const explicitKeys = ['blamedChildren', 'blamed-children', 'childrenToRequeue', 'requeueChildren', 'failedChildren', 'blamed', 'requeue'];
for (const root of roots) { const fallback = idFrom(root); for (const key of explicitKeys) addList(root[key], fallback, false); }
addList(partReview['findings'], reviewId, true);
addList(partReview['issues'], reviewId, true);
addList(partReview['failures'], reviewId, true);
addList(buildReceipt['failures'], idFrom(buildReceipt), true);
addList(buildReceipt['errors'], idFrom(buildReceipt), true);
addList(buildReceipt['findings'], idFrom(buildReceipt), true);
addList(notedWave['failures'], notedId, true);
const childLists: unknown[] = [buildReceipt['children'], buildReceipt['results'], buildReceipt['parts'], notedWave['children'], notedWave['parts'], partReview['children']];
for (const list of childLists) { if (!Array.isArray(list)) continue; for (const item of list) { if (!isRecord(item)) continue; const status = text(item['status']); const blamedFlag = item['blamed'] === true; const failedFlag = item['passed'] === false || status === 'failed' || status === 'failure' || status === 'blamed' || status === 'changes_requested' || status === 'rejected' || status === 'error'; if (blamedFlag || failedFlag) { addChild(item); failures.push(item); } } }
if (children.length === 0) { const reviewStatus = text(partReview['status']) || text(partReview['verdict']); const reviewFailed = partReview['passed'] === false || (reviewStatus !== undefined && reviewStatus !== 'approved' && reviewStatus !== 'passed' && reviewStatus !== 'ok' && reviewStatus !== 'noted' && reviewStatus !== 'built'); if (reviewFailed) addChild(partReview); const receiptStatus = text(buildReceipt['status']); const receiptFailed = buildReceipt['passed'] === false || receiptStatus === 'failed' || receiptStatus === 'failure' || receiptStatus === 'error'; if (receiptFailed) addChild(buildReceipt); }
if (children.length > 100) fail('CAP_EXCEEDED', 'Too many blamed children to requeue.');
let result: Record<string, unknown>;
try { result = await deps.queue('requeue-blamed-children', { children, failures }); } catch (caught) { const maybeCode = caught !== null && typeof caught === 'object' ? (caught as { code?: unknown }).code : undefined; if (typeof maybeCode === 'string' && declared.includes(maybeCode)) throw caught; fail('TEST_FACTORY_FAILED', caught instanceof Error ? caught.message : 'queue requeue-blamed-children failed.'); }
if (!isRecord(result)) fail('TEST_FACTORY_FAILED', 'queue requeue-blamed-children returned an invalid result.');
if (result['ok'] === false) fail('TEST_FACTORY_FAILED', 'queue requeue-blamed-children reported failure.');
const requeued = result['requeued'];
return { 'requeued-children': requeued === undefined ? children : requeued };
}