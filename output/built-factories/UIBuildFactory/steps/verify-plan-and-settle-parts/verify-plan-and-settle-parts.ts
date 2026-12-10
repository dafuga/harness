export async function executeVerifyPlanAndSettleParts(input: Record<string, unknown>, deps: { plan: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; registry: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
const allowed: string[] = ['INVALID_BUILD_REQUEST', 'PLAN_NOT_APPROVED', 'PLAN_STALE', 'ITEM_NOT_FOUND'];
function makeError(message: string, code: string): Error { const err = new Error(message) as Error & { code: string }; err.code = code; return err; }
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); }
function asString(value: unknown): string | undefined { return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined; }
function firstString(obj: Record<string, unknown>, keys: string[]): string | undefined { for (const key of keys) { const found = asString(obj[key]); if (found !== undefined) return found; } return undefined; }
function mappedError(err: unknown, fallback: string): Error { if (err instanceof Error) { const code = (err as Error & { code?: unknown }).code; if (typeof code === 'string' && allowed.indexOf(code) >= 0) return err; return makeError(err.message || fallback, fallback); } return makeError(fallback, fallback); }
function normalizeStatus(raw: string): string { return raw.toLowerCase().split(' ').join('').split('_').join('').split('-').join('').split('/').join(''); }
if (!isRecord(input)) throw makeError('Input object is missing', 'INVALID_BUILD_REQUEST');
const publishedPlanRaw: unknown = input['published-plan'] !== undefined ? input['published-plan'] : input['publishedPlan'];
const taskBuildRaw: unknown = input['task-build'] !== undefined ? input['task-build'] : input['taskBuild'];
const initialReceiptRaw: unknown = input['initial-receipt'] !== undefined ? input['initial-receipt'] : input['initialReceipt'];
if (!isRecord(publishedPlanRaw)) throw makeError('published-plan is missing', 'INVALID_BUILD_REQUEST');
if (!isRecord(taskBuildRaw)) throw makeError('task-build is missing', 'INVALID_BUILD_REQUEST');
const initialReceipt = asString(initialReceiptRaw);
if (initialReceipt === undefined) throw makeError('initial-receipt is missing', 'INVALID_BUILD_REQUEST');
const initialReceiptText: string = initialReceipt;
const publishedPlan: Record<string, unknown> = publishedPlanRaw;
const taskBuild: Record<string, unknown> = taskBuildRaw;
const buildName = firstString(taskBuild, ['name', 'buildName', 'planName']);
const tasksRaw: unknown[] = Array.isArray(taskBuild['tasks']) ? (taskBuild['tasks'] as unknown[]) : [];
const tasks: Record<string, unknown>[] = [];
for (const taskRaw of tasksRaw) { if (isRecord(taskRaw)) tasks.push(taskRaw); }
const tasksByPart = new Map<string, Record<string, unknown>>();
for (const task of tasks) { const p = firstString(task, ['part', 'item', 'id', 'name']); if (p !== undefined && !tasksByPart.has(p)) tasksByPart.set(p, task); }
const markedParts: string[] = [];
const partsRaw: unknown = taskBuild['parts'];
if (Array.isArray(partsRaw)) {
for (const entry of partsRaw) {
if (typeof entry === 'string') { const t = asString(entry); if (t !== undefined) markedParts.push(t); }
else if (isRecord(entry)) { const t2 = firstString(entry, ['part', 'name', 'item', 'id']); if (t2 !== undefined) markedParts.push(t2); }
else throw makeError('task-build parts must be strings', 'INVALID_BUILD_REQUEST');
}
}
if (markedParts.length === 0) { for (const task of tasks) { const d = firstString(task, ['part', 'item', 'id']); if (d !== undefined) markedParts.push(d); } }
if (markedParts.length === 0) { const s = firstString(taskBuild, ['item', 'part']); if (s !== undefined) markedParts.push(s); }
const uniqueParts: string[] = [];
for (const part of markedParts) { if (uniqueParts.indexOf(part) < 0) uniqueParts.push(part); }
if (uniqueParts.length === 0) throw makeError('task-build must mark at least one part', 'INVALID_BUILD_REQUEST');
let receiptPart: string | undefined = undefined;
for (const part of uniqueParts) {
if (initialReceiptText === part || initialReceiptText.indexOf('/' + part + '/') >= 0 || initialReceiptText.indexOf('/' + part + ':') >= 0 || initialReceiptText.indexOf('/' + part + '.') >= 0) { receiptPart = part; break; }
}
if (receiptPart === undefined) {
const buildIndex = initialReceiptText.indexOf('build/');
if (buildIndex >= 0) {
let candidate = initialReceiptText.slice(buildIndex + 6);
const slashIndex = candidate.indexOf('/');
if (slashIndex >= 0) candidate = candidate.slice(0, slashIndex);
const colonIndex = candidate.indexOf(':');
if (colonIndex >= 0) candidate = candidate.slice(0, colonIndex);
const dotIndex = candidate.indexOf('.');
if (dotIndex >= 0) candidate = candidate.slice(0, dotIndex);
if (candidate.length > 0 && uniqueParts.indexOf(candidate) < 0) throw makeError('initial-receipt item was not found in task-build parts: ' + candidate, 'ITEM_NOT_FOUND');
if (candidate.length > 0) receiptPart = candidate;
}
}
const planRequest: Record<string, unknown> = {};
const planId = firstString(publishedPlan, ['planId', 'id']) || firstString(taskBuild, ['planId']);
const planName = firstString(publishedPlan, ['name', 'planName']) || firstString(taskBuild, ['name', 'planName']);
if (planId !== undefined) planRequest['planId'] = planId;
if (planName !== undefined) planRequest['name'] = planName;
let planReply: Record<string, unknown> = {};
try { planReply = await deps.plan('verify', planRequest); } catch (err) { throw mappedError(err, 'PLAN_NOT_APPROVED'); }
if (!isRecord(planReply)) throw makeError('plan verify reply was invalid', 'PLAN_STALE');
if (planReply['ok'] !== true) throw makeError('Plan approval is no longer current', 'PLAN_STALE');
if (planReply['approved'] !== true) throw makeError('Plan is not approved', 'PLAN_NOT_APPROVED');
if ('approved' in publishedPlan && publishedPlan['approved'] !== true) throw makeError('Published plan is not approved', 'PLAN_NOT_APPROVED');
if ('ok' in publishedPlan && publishedPlan['ok'] !== true) throw makeError('Published plan is no longer current', 'PLAN_STALE');
const readRequest: Record<string, unknown> = {};
const readRef = firstString(taskBuild, ['from', 'ref', 'registryRef']);
if (readRef !== undefined) readRequest['ref'] = readRef;
readRequest['path'] = initialReceiptText;
let readReply: Record<string, unknown> = {};
try { readReply = await deps.registry('read', readRequest); } catch (err) { throw mappedError(err, 'ITEM_NOT_FOUND'); }
if (!isRecord(readReply)) throw makeError('registry read reply was invalid', 'ITEM_NOT_FOUND');
if (readReply['ok'] !== true) throw makeError('Registry entries could not be read', 'ITEM_NOT_FOUND');
const entriesByPart = new Map<string, Record<string, unknown>>();
function addEntry(partHint: string | undefined, rawEntry: unknown): void {
if (typeof rawEntry === 'string') {
const text = rawEntry.trim();
if (text.length === 0) return;
let partName = text;
let statusText = '';
const colonIndex = text.indexOf(':');
if (colonIndex > 0) { const after = text.slice(colonIndex + 1); if (after.indexOf('.') < 0 && after.indexOf('/') < 0) { partName = text.slice(0, colonIndex); statusText = after; } }
else { const slashIndex = text.indexOf('/'); if (slashIndex > 0) { const afterSlash = text.slice(slashIndex + 1); if (afterSlash.indexOf('.') < 0) { partName = text.slice(0, slashIndex); statusText = afterSlash; } } }
const cleanPart = partName.trim();
if (cleanPart.length > 0) entriesByPart.set(cleanPart, { part: cleanPart, status: normalizeStatus(statusText), page: undefined, receipt: undefined });
return;
}
if (isRecord(rawEntry)) {
let partName = firstString(rawEntry, ['part', 'component', 'componentName', 'item', 'id', 'key']) || firstString(rawEntry, ['name']) || partHint;
if (partName === undefined) return;
const statusRaw = firstString(rawEntry, ['status', 'state', 'phase', 'availability', 'claimStatus', 'condition']) || '';
const pageRaw = firstString(rawEntry, ['page', 'ownerPage', 'pageName', 'claimedBy', 'claimedByPage', 'owner', 'builder', 'buildPage', 'sourcePage']);
const receiptRaw = firstString(rawEntry, ['receipt', 'path', 'ref']);
entriesByPart.set(partName, { part: partName, status: normalizeStatus(statusRaw), page: pageRaw, receipt: receiptRaw });
}
}
const entriesRaw: unknown = readReply['entries'];
if (Array.isArray(entriesRaw)) { for (const entry of entriesRaw) addEntry(undefined, entry); }
else if (isRecord(entriesRaw)) { for (const key of Object.keys(entriesRaw)) addEntry(key, entriesRaw[key]); }
for (const task of tasks) { const explicitPart = firstString(task, ['part', 'item']); if (explicitPart !== undefined && uniqueParts.indexOf(explicitPart) < 0) throw makeError('Task part was not found in marked parts: ' + explicitPart, 'ITEM_NOT_FOUND'); }
const completeStatuses: string[] = ['complete', 'completed', 'ready', 'available', 'done', 'built', 'reuse', 'reusable', 'published', 'exists', 'present', 'finished', 'success', 'succeeded'];
const waitingStatuses: string[] = ['building', 'inprogress', 'inflight', 'pending', 'claimed', 'reserved', 'waiting', 'wait', 'running', 'buildingbyother', 'claimedbyother'];
const settledIntermediate: Record<string, unknown>[] = [];
const claimedParts: string[] = [];
for (const part of uniqueParts) {
const task = tasksByPart.get(part);
const entry = entriesByPart.get(part);
const reuseMarked = task !== undefined && (task['reuse'] === true || task['reused'] === true || (asString(task['status']) || '').toLowerCase() === 'reused');
if (reuseMarked && entry === undefined) throw makeError('Part marked for reuse was not found in the registry: ' + part, 'ITEM_NOT_FOUND');
let action = 'claim';
let status = 'claimed';
let reuse = false;
let reason = 'No registry entry was found; claiming this part to build here';
if (entry !== undefined) {
const entryStatus = asString(entry['status']) || '';
const entryPage = asString(entry['page']);
const samePage = entryPage !== undefined && buildName !== undefined && entryPage === buildName;
const otherPage = entryPage !== undefined && buildName !== undefined && entryPage !== buildName;
if (completeStatuses.indexOf(entryStatus) >= 0 || entryStatus === '' || entryStatus.indexOf('complete') >= 0 || entryStatus.indexOf('ready') >= 0) { action = 'reuse'; status = 'reused'; reuse = true; reason = 'A complete registry entry already exists for this part'; }
else if (waitingStatuses.indexOf(entryStatus) >= 0 || entryStatus.indexOf('build') >= 0 || entryStatus.indexOf('claim') >= 0 || entryStatus.indexOf('pending') >= 0 || entryStatus.indexOf('wait') >= 0) {
if (samePage) { action = 'claim'; status = 'claimed'; reuse = false; reason = 'This page already claimed this part in the registry'; }
else { action = 'wait'; status = 'waiting'; reuse = false; reason = otherPage ? 'Another page is building this part' : 'This part is already being built'; }
}
else { action = 'reuse'; status = 'reused'; reuse = true; reason = 'A registry entry already exists for this part'; }
}
if (action === 'claim') claimedParts.push(part);
const intermediate: Record<string, unknown> = {};
intermediate['part'] = part;
intermediate['action'] = action;
intermediate['status'] = status;
intermediate['reuse'] = reuse;
intermediate['reason'] = reason;
intermediate['entryPage'] = entry !== undefined ? entry['page'] : undefined;
intermediate['entryReceipt'] = entry !== undefined ? entry['receipt'] : undefined;
intermediate['task'] = task;
settledIntermediate.push(intermediate);
}
const refBase = buildName !== undefined ? buildName : receiptPart !== undefined ? receiptPart : 'build';
const claimRef = claimedParts.length > 0 ? refBase + ':' + claimedParts.join(',') : refBase + ':settled';
const pushRequest: Record<string, unknown> = {};
pushRequest['ref'] = claimRef;
let pushReply: Record<string, unknown> = {};
try { pushReply = await deps.registry('push', pushRequest); } catch (err) { throw mappedError(err, 'INVALID_BUILD_REQUEST'); }
if (!isRecord(pushReply)) throw makeError('registry push reply was invalid', 'INVALID_BUILD_REQUEST');
if (pushReply['ok'] !== true) throw makeError('Registry claims could not be pushed', 'INVALID_BUILD_REQUEST');
const pushedRef = asString(pushReply['ref']) || claimRef;
const settledParts: Record<string, unknown>[] = [];
for (const item of settledIntermediate) {
const part = item['part'] as string;
const taskRaw = item['task'];
const task = isRecord(taskRaw) ? taskRaw : undefined;
const out: Record<string, unknown> = {};
out['part'] = part;
out['item'] = part;
const title = task !== undefined ? asString(task['title']) : undefined;
if (title !== undefined) out['title'] = title;
out['action'] = item['action'];
out['status'] = item['status'];
out['reuse'] = item['reuse'];
out['reused'] = item['action'] === 'reuse';
const taskReceipt = task !== undefined ? firstString(task, ['receipt', 'path']) : undefined;
const entryReceipt = asString(item['entryReceipt']);
const receipt = entryReceipt !== undefined ? entryReceipt : taskReceipt !== undefined ? taskReceipt : part === receiptPart ? initialReceiptText : undefined;
if (receipt !== undefined) out['receipt'] = receipt;
const entryPage = asString(item['entryPage']);
if (entryPage !== undefined) out['page'] = entryPage;
else if (item['action'] === 'claim' && buildName !== undefined) out['page'] = buildName;
if (item['action'] === 'claim') out['claimRef'] = pushedRef;
out['reason'] = item['reason'];
settledParts.push(out);
}
const registryClaims: Record<string, unknown>[] = [];
for (const part of claimedParts) {
const task = tasksByPart.get(part);
const claimOut: Record<string, unknown> = {};
claimOut['part'] = part;
claimOut['item'] = part;
claimOut['ref'] = pushedRef;
claimOut['claimRef'] = pushedRef;
claimOut['action'] = 'claim';
claimOut['status'] = 'claimed';
if (buildName !== undefined) claimOut['page'] = buildName;
const claimReceipt = task !== undefined ? firstString(task, ['receipt', 'path']) : undefined;
if (claimReceipt !== undefined) claimOut['receipt'] = claimReceipt;
registryClaims.push(claimOut);
}
const result: Record<string, unknown> = {};
result['settled-parts'] = settledParts;
result['registry-claims'] = registryClaims;
return result;
}