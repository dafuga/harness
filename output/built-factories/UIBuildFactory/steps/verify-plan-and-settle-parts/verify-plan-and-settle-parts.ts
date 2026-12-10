type R = Record<string, unknown>;
interface PartInfo { id?: string; name?: string; ref?: string; path?: string; status?: string; ownerPageId?: string; available?: boolean; keys: string[]; }
function makeError(code: string, message: string): Error & { code: string } { const e = new Error(message) as Error & { code: string }; e.code = code; return e; }
function isRecord(v: unknown): v is R { return typeof v === 'object' && v !== null && !Array.isArray(v); }
function strVal(v: unknown): string | undefined { if (typeof v === 'string' && v.trim().length > 0) return v; if (typeof v === 'number' && isFinite(v)) return String(v); return undefined; }
function pick(obj: R | undefined, keys: string[]): string | undefined { if (!obj) return undefined; for (const k of keys) { const s = strVal(obj[k]); if (s !== undefined) return s; } return undefined; }
function findByGroups(sources: R[], groups: string[][]): string | undefined { for (const keys of groups) { for (const src of sources) { const v = pick(src, keys); if (v !== undefined) return v; const nested = src['registry']; if (isRecord(nested)) { const nv = pick(nested, keys); if (nv !== undefined) return nv; } } } return undefined; }
function listFrom(v: unknown, keys: string[]): unknown[] | undefined { if (Array.isArray(v)) return v; if (isRecord(v)) { for (const k of keys) { const a = v[k]; if (Array.isArray(a)) return a; } } return undefined; }
function addKeys(list: string[], value: string | undefined): void { if (!value) return; const parts = [value, value.split('/').pop() || '']; for (const p of parts) { if (!p) continue; const n = p.trim().toLowerCase(); if (n && list.indexOf(n) < 0) list.push(n); } }
function infoFrom(v: unknown): PartInfo { const info: PartInfo = { keys: [] }; if (typeof v === 'string') { info.id = v; addKeys(info.keys, v); return info; } if (!isRecord(v)) return info; info.id = pick(v, ['id', 'partId', 'componentId', 'slug', 'key']); info.name = pick(v, ['name', 'componentName', 'title']); info.ref = pick(v, ['ref', 'reference']); info.path = pick(v, ['path', 'filePath', 'filepath', 'file', 'location']); info.status = pick(v, ['status', 'state', 'disposition', 'availability']); info.ownerPageId = pick(v, ['ownerPageId', 'owner', 'claimedByPageId', 'claimedBy', 'builderPageId', 'ownerPage', 'pageId', 'page']); if (!info.id && info.ref) info.id = info.ref.split('/').pop(); if (!info.id && info.name) info.id = info.name; if (v['available'] === true || v['exists'] === true || v['ready'] === true) info.available = true; const cand = ['id', 'partId', 'componentId', 'slug', 'key', 'name', 'componentName', 'title', 'ref', 'reference', 'path', 'filePath', 'filepath', 'file', 'location']; for (const k of cand) addKeys(info.keys, strVal(v[k])); return info; }
function buildMap(list: unknown[]): Map<string, PartInfo> { const m = new Map<string, PartInfo>(); for (const el of list) { const info = infoFrom(el); for (const k of info.keys) m.set(k, info); } return m; }
function lookupInfo(m: Map<string, PartInfo>, info: PartInfo): PartInfo | undefined { for (const k of info.keys) { const hit = m.get(k); if (hit) return hit; } return undefined; }
export async function executeVerifyPlanAndSettleParts(input: Record<string, unknown>, deps: { plan: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; registry: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
if (!isRecord(input)) throw makeError('INVALID_BUILD_REQUEST', 'input must be an object');
const publishedRaw = input['published-plan'];
const taskRaw = input['task-build'];
const receiptRaw = input['initial-receipt'];
if (publishedRaw === undefined || publishedRaw === null || taskRaw === undefined || taskRaw === null || receiptRaw === undefined || receiptRaw === null) throw makeError('INVALID_BUILD_REQUEST', 'missing required input');
if (!isRecord(publishedRaw) && !Array.isArray(publishedRaw)) throw makeError('INVALID_BUILD_REQUEST', 'published-plan must be an object');
if (!isRecord(taskRaw) && !Array.isArray(taskRaw)) throw makeError('INVALID_BUILD_REQUEST', 'task-build must be an object');
if (!isRecord(receiptRaw)) throw makeError('INVALID_BUILD_REQUEST', 'initial-receipt must be an object');
const publishedPlan: R = isRecord(publishedRaw) ? publishedRaw : {};
const taskBuild: R = isRecord(taskRaw) ? taskRaw : {};
const initialReceipt: R = receiptRaw;
const markedList = listFrom(taskRaw, ['markedParts', 'marked', 'partsToBuild', 'buildParts', 'selectedParts', 'toBuild', 'marks', 'parts', 'items', 'components', 'tasks', 'build']);
if (!markedList || markedList.length === 0) throw makeError('INVALID_BUILD_REQUEST', 'task-build must mark at least one part');
const planList = listFrom(publishedRaw, ['parts', 'items', 'components', 'entries', 'planParts', 'partList']) || [];
const publishedPlanIdExplicit = pick(publishedPlan, ['planId', 'plan_id', 'publishedPlanId']);
const planId = publishedPlanIdExplicit || pick(publishedPlan, ['id']) || pick(taskBuild, ['planId', 'plan_id']) || pick(initialReceipt, ['planId', 'plan_id']);
const planName = pick(publishedPlan, ['name', 'planName', 'title']) || pick(taskBuild, ['planName']) || pick(initialReceipt, ['planName']);
const currentPageId = pick(taskBuild, ['pageId', 'currentPageId', 'page', 'pageName']) || pick(initialReceipt, ['pageId', 'currentPageId', 'page', 'pageName']) || pick(publishedPlan, ['pageId', 'currentPageId', 'page', 'pageName']);
let registryRef = findByGroups([taskBuild, initialReceipt, publishedPlan], [['registryRef'], ['registryReference'], ['ref']]);
if (!registryRef) registryRef = planId ? 'registry/' + planId : 'registry/main';
let registryPath = findByGroups([taskBuild, initialReceipt, publishedPlan], [['registryPath'], ['registryDirectory'], ['path']]);
if (!registryPath) registryPath = 'components';
const remote = findByGroups([taskBuild, initialReceipt, publishedPlan], [['remote'], ['gitRemote']]);
const verifyRequest: R = {};
if (planId) verifyRequest['planId'] = planId;
if (planName) verifyRequest['name'] = planName;
const verifyReply = await deps.plan('verify', verifyRequest);
if (!isRecord(verifyReply)) throw makeError('INVALID_BUILD_REQUEST', 'plan verify reply must be an object');
if (verifyReply['ok'] === false) throw makeError('PLAN_STALE', 'published plan is no longer current');
if (verifyReply['approved'] === false) throw makeError('PLAN_NOT_APPROVED', 'published plan is not approved');
if (publishedPlan['approved'] === false) throw makeError('PLAN_NOT_APPROVED', 'published plan is not approved');
const publishedStatus = (pick(publishedPlan, ['status', 'state']) || '').toLowerCase();
if (['stale', 'superseded', 'expired', 'outdated'].indexOf(publishedStatus) >= 0) throw makeError('PLAN_STALE', 'published plan is stale');
if (['draft', 'rejected', 'unapproved', 'not-approved'].indexOf(publishedStatus) >= 0) throw makeError('PLAN_NOT_APPROVED', 'published plan is not approved');
const pubVersion = pick(publishedPlan, ['version', 'planVersion', 'revision', 'approvedVersion']);
const receiptVersion = pick(initialReceipt, ['planVersion', 'version', 'revision', 'expectedPlanVersion', 'publishedVersion', 'approvedVersion']);
if (pubVersion && receiptVersion && pubVersion !== receiptVersion) throw makeError('PLAN_STALE', 'published plan version is stale');
const receiptPlanId = pick(initialReceipt, ['planId', 'plan_id', 'publishedPlanId']);
if (publishedPlanIdExplicit && receiptPlanId && publishedPlanIdExplicit !== receiptPlanId) throw makeError('PLAN_STALE', 'initial receipt refers to a different plan');
const taskPlanId = pick(taskBuild, ['planId', 'plan_id', 'publishedPlanId']);
if (publishedPlanIdExplicit && taskPlanId && publishedPlanIdExplicit !== taskPlanId) throw makeError('PLAN_STALE', 'task-build refers to a different plan');
const readRequest: R = { ref: registryRef, path: registryPath };
const readReply = await deps.registry('read', readRequest);
if (!isRecord(readReply)) throw makeError('INVALID_BUILD_REQUEST', 'registry read reply must be an object');
if (readReply['ok'] === false) throw makeError('INVALID_BUILD_REQUEST', 'registry read failed');
const entriesRaw: unknown[] = Array.isArray(readReply['entries']) ? readReply['entries'] : [];
const planMap = buildMap(planList);
const registryMap = buildMap(entriesRaw);
const settledParts: R[] = [];
const claimBase: PartInfo[] = [];
for (const markedRaw of markedList) {
const markedInfo = infoFrom(markedRaw);
if (!markedInfo.id && !markedInfo.ref && !markedInfo.name && !markedInfo.path) throw makeError('INVALID_BUILD_REQUEST', 'marked part is missing an identifier');
const planInfo = lookupInfo(planMap, markedInfo);
if (!planInfo) throw makeError('ITEM_NOT_FOUND', 'marked part not found in published plan');
const enriched: PartInfo = { id: markedInfo.id || planInfo.id, name: markedInfo.name || planInfo.name, ref: markedInfo.ref || planInfo.ref, path: markedInfo.path || planInfo.path, keys: [] };
for (const k of markedInfo.keys) if (enriched.keys.indexOf(k) < 0) enriched.keys.push(k);
for (const k of planInfo.keys) if (enriched.keys.indexOf(k) < 0) enriched.keys.push(k);
const entryInfo = lookupInfo(registryMap, enriched);
let disposition = 'claim';
let status = 'claimed';
let owner = currentPageId;
let waitFor: string | undefined = undefined;
if (entryInfo) {
const s = (entryInfo.status || '').toLowerCase();
const entryOwner = entryInfo.ownerPageId;
const isOther = !!(entryOwner && currentPageId && entryOwner.trim().toLowerCase() !== currentPageId.trim().toLowerCase());
const isCurrent = !!(entryOwner && currentPageId && entryOwner.trim().toLowerCase() === currentPageId.trim().toLowerCase());
const avail = entryInfo.available === true || s === 'available' || s === 'ready' || s === 'existing' || s === 'complete' || s === 'completed' || s === 'done' || s === 'built' || s.indexOf('available') >= 0 || s.indexOf('complete') >= 0;
if (avail && s.indexOf('unavailable') < 0) { disposition = 'reuse'; status = entryInfo.status || 'available'; owner = entryOwner || currentPageId; }
else if (isOther) { disposition = 'wait'; status = entryInfo.status || 'building'; owner = entryOwner; waitFor = entryOwner; }
else if (s.indexOf('building') >= 0 || s.indexOf('in-progress') >= 0 || s.indexOf('in progress') >= 0 || s.indexOf('pending') >= 0 || s.indexOf('waiting') >= 0 || s.indexOf('reserved') >= 0) { if (isCurrent) { disposition = 'claim'; status = entryInfo.status || 'claimed'; owner = currentPageId; } else { disposition = 'wait'; status = entryInfo.status || 'building'; owner = entryOwner; waitFor = entryOwner; } }
else if (s.indexOf('claim') >= 0 || s.indexOf('build-here') >= 0 || s === 'new' || s.indexOf('to-build') >= 0) { disposition = 'claim'; status = entryInfo.status || 'claimed'; owner = currentPageId; }
else { disposition = 'reuse'; status = entryInfo.status || 'available'; owner = entryOwner || currentPageId; }
if (!enriched.ref && entryInfo.ref) enriched.ref = entryInfo.ref;
if (!enriched.path && entryInfo.path) enriched.path = entryInfo.path;
}
const settled: R = {};
if (enriched.id) settled['id'] = enriched.id;
if (enriched.name) settled['name'] = enriched.name;
if (enriched.ref) settled['ref'] = enriched.ref;
if (enriched.path) settled['path'] = enriched.path;
settled['disposition'] = disposition;
settled['action'] = disposition === 'reuse' ? 'reuse-existing' : disposition === 'wait' ? 'wait-for-other-page' : 'claim-to-build-here';
settled['status'] = status;
if (owner) settled['ownerPageId'] = owner;
if (waitFor) settled['waitForPageId'] = waitFor;
settledParts.push(settled);
if (disposition === 'claim') claimBase.push(enriched);
}
let registryClaims: R[] = [];
if (claimBase.length > 0) {
const pushRequest: R = { ref: registryRef };
if (remote) pushRequest['remote'] = remote;
const pushReply = await deps.registry('push', pushRequest);
if (!isRecord(pushReply)) throw makeError('INVALID_BUILD_REQUEST', 'registry push reply must be an object');
if (pushReply['ok'] === false) throw makeError('INVALID_BUILD_REQUEST', 'registry push failed');
const pushedRef = strVal(pushReply['ref']) || registryRef;
registryClaims = claimBase.map((c) => { const o: R = {}; if (c.id) o['id'] = c.id; if (c.ref) o['ref'] = c.ref; if (c.path) o['path'] = c.path; o['registryRef'] = pushedRef; o['status'] = 'claimed'; if (currentPageId) o['ownerPageId'] = currentPageId; return o; });
}
return { 'settled-parts': settledParts, 'registry-claims': registryClaims };
}
