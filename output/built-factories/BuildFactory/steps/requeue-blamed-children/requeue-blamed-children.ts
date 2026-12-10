function isRecord(v: unknown): v is Record<string, unknown> { return typeof v === 'object' && v !== null && !Array.isArray(v); }
function fail(code: string, message: string): never { const e = new Error(message) as Error & { code: string }; e.code = code; throw e; }
function asArray(v: unknown): unknown[] { return Array.isArray(v) ? v : []; }
function asString(v: unknown): string | undefined { return typeof v === 'string' && v.trim().length > 0 ? v.trim() : undefined; }
function idFromItem(item: unknown): string | undefined { if (typeof item === 'string') return asString(item); if (isRecord(item)) return asString(item.partId) ?? asString(item.id) ?? asString(item.childId) ?? asString(item.childPartId) ?? asString(item.part_id); return undefined; }
function idsFromValue(v: unknown): string[] { const out: string[] = []; if (typeof v === 'string') { const s = asString(v); if (s) out.push(s); return out; } if (Array.isArray(v)) { for (const item of v) { const id = idFromItem(item); if (id) out.push(id); } return out; } const single = idFromItem(v); if (single) out.push(single); return out; }
function uniqueIds(list: string[]): string[] { const seen: Record<string, boolean> = {}; const out: string[] = []; for (const id of list) { if (!seen[id]) { seen[id] = true; out.push(id); } } return out; }
function firstString(...vals: unknown[]): string | undefined { for (const v of vals) { const s = asString(v); if (s) return s; } return undefined; }
export async function executeRequeueBlamedChildren(input: Record<string, unknown>, deps: { 'ssh-dcnuc3': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'tracker-check-add': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
 void deps;
 if (!isRecord(input)) fail('PLAN_NOT_APPROVED', 'input is required');
 const landedRaw: unknown = input['landed-parts'];
 const wavePlanRaw: unknown = input['wave-plan'];
 const receiptRaw: unknown = input['build-receipt'];
 if (!isRecord(wavePlanRaw)) fail('PLAN_NOT_APPROVED', 'wave-plan is required');
 if (!isRecord(receiptRaw)) fail('RECEIPT_EXISTS', 'build-receipt is required');
 if (!isRecord(landedRaw)) fail('PAGE_TEST_FAILED', 'landed-parts is required');
 const landed: Record<string, unknown> = landedRaw as Record<string, unknown>;
 const wavePlan: Record<string, unknown> = wavePlanRaw as Record<string, unknown>;
 const receipt: Record<string, unknown> = receiptRaw as Record<string, unknown>;
 if (wavePlan.approved === false || wavePlan.planApproved === false || wavePlan.isApproved === false) fail('PLAN_NOT_APPROVED', 'wave plan is not approved');
 const planStatus = asString(wavePlan.status);
 const planStatusLower = planStatus ? planStatus.toLowerCase() : '';
 if (planStatusLower === 'not-approved' || planStatusLower === 'not_approved' || planStatusLower === 'unapproved' || planStatusLower === 'rejected') fail('PLAN_NOT_APPROVED', 'wave plan is not approved');
 const roots: Record<string, unknown>[] = [landed, receipt, wavePlan];
 for (const root of roots) { if (root.retryExhausted === true || root.budgetExhausted === true || root.alreadyRetried === true) fail('BUDGET_CAP_REACHED', 'retry budget already used'); const rc = root.retryCount; if (typeof rc === 'number' && rc >= 2) fail('BUDGET_CAP_REACHED', 'retry budget already used'); const qc = root.requeueCount; if (typeof qc === 'number' && qc >= 2) fail('BUDGET_CAP_REACHED', 'retry budget already used'); }
 const planOrder: string[] = [];
 const planInfo: Record<string, { dependsOn: string[]; children: string[]; waveId: string | undefined }> = {};
 const addPart = (pid: string | undefined, dependsOnVal: unknown, childrenVal: unknown, waveIdVal: unknown): void => { if (!pid) return; if (!planInfo[pid]) { planInfo[pid] = { dependsOn: [], children: [], waveId: undefined }; planOrder.push(pid); } for (const d of idsFromValue(dependsOnVal)) if (!planInfo[pid].dependsOn.includes(d)) planInfo[pid].dependsOn.push(d); for (const c of idsFromValue(childrenVal)) if (!planInfo[pid].children.includes(c)) planInfo[pid].children.push(c); const wid = asString(waveIdVal); if (wid && !planInfo[pid].waveId) planInfo[pid].waveId = wid; };
 const waves = asArray(wavePlan.waves);
 for (const waveItem of waves) { if (!isRecord(waveItem)) continue; const waveId = asString(waveItem.id) ?? asString(waveItem.waveId); for (const key of ['parts', 'partIds', 'items']) { for (const pid of idsFromValue(waveItem[key])) addPart(pid, [], [], waveId); } for (const key of ['partDetails', 'details']) { for (const detail of asArray(waveItem[key])) { if (isRecord(detail)) addPart(idFromItem(detail), detail.dependsOn ?? detail.dependencies, detail.children ?? detail.childIds ?? detail.childPartIds, asString(detail.waveId) ?? waveId); else addPart(idFromItem(detail), [], [], waveId); } } }
 for (const pid of idsFromValue(wavePlan.parts)) addPart(pid, [], [], undefined);
 for (const pid of idsFromValue(wavePlan.partIds)) addPart(pid, [], [], undefined);
 for (const detail of asArray(wavePlan.partDetails)) { if (isRecord(detail)) addPart(idFromItem(detail), detail.dependsOn ?? detail.dependencies, detail.children ?? detail.childIds ?? detail.childPartIds, asString(detail.waveId)); else addPart(idFromItem(detail), [], [], undefined); }
 const childrenOf = (pid: string): string[] => { const out: string[] = []; const info = planInfo[pid]; if (info) out.push(...info.children); for (const cid of planOrder) { const ci = planInfo[cid]; if (ci && ci.dependsOn.includes(pid)) out.push(cid); } return uniqueIds(out).filter((x) => x !== pid); };
 const collectIds = (root: Record<string, unknown>, keys: string[]): string[] => { const out: string[] = []; for (const key of keys) out.push(...idsFromValue(root[key])); return uniqueIds(out); };
 let landedIds = collectIds(landed, ['landedParts', 'partIds', 'parts', 'items', 'paths', 'markedExisting', 'existingParts', 'landedPartIds']);
 if (landedIds.length === 0) { const single = idFromItem(landed); if (single) landedIds = [single]; }
 const receiptParts = collectIds(receipt, ['selectedParts', 'partIds', 'parts', 'items', 'paths', 'claimedPaths', 'inventory', 'claimedPartIds']);
 const knownParts = uniqueIds([...planOrder, ...landedIds, ...receiptParts]);
 const blameSpec: Array<[string, boolean]> = [['blamedChildren', true], ['blamedChildIds', true], ['blamedChildrenIds', true], ['childrenToRequeue', true], ['failedChildren', true], ['failingChildren', true], ['requeueChildren', true], ['requeueParts', true], ['requeuePartIds', true], ['partsToRequeue', true], ['blamedParts', false], ['blamedPartIds', false], ['blamedItems', false], ['blamedIds', false], ['blamed', false], ['blamePartIds', false], ['culpritParts', false], ['culprits', false], ['culpritPartIds', false], ['failedParts', false], ['failedPartIds', false], ['failingParts', false], ['failingPartIds', false], ['failedItems', false], ['failingItems', false]];
 const findBySpec = (rec: Record<string, unknown>): { ids: string[]; isChildren: boolean } => { for (const pair of blameSpec) { const ids = idsFromValue(rec[pair[0]]); if (ids.length > 0) return { ids: uniqueIds(ids), isChildren: pair[1] }; } return { ids: [], isChildren: false }; };
 const scanMessage = (text: string): string[] => { const out: string[] = []; for (const pid of knownParts) { if (pid && text.includes(pid)) out.push(pid); } return out; };
 const extractFromArrayVal = (val: unknown): string[] => { const out: string[] = []; const items: unknown[] = Array.isArray(val) ? val : [val]; for (const item of items) { if (typeof item === 'string') { if (item.includes(' ')) out.push(...scanMessage(item)); else { const s = asString(item); if (s) out.push(s); } } else if (isRecord(item)) { const id = idFromItem(item); const isKnown = id ? knownParts.includes(id) : false; if (id && (isKnown || item.partId || item.childId)) out.push(id); else { for (const mk of ['message', 'reason', 'summary', 'error', 'detail', 'text']) { const msg = asString(item[mk]); if (msg) out.push(...scanMessage(msg)); } if (id) { const st = asString(item.status); if (st) out.push(id); } } } } return uniqueIds(out); };
 let explicitIds: string[] = [];
 let explicitIsChildren = false;
 let explicitFound = false;
 const consider = (ids: string[], isChildren: boolean): void => { if (!explicitFound && ids.length > 0) { explicitIds = uniqueIds(ids); explicitIsChildren = isChildren; explicitFound = true; } };
 for (const root of roots) { const found = findBySpec(root); consider(found.ids, found.isChildren); }
 const nestedKeys = ['pageTest', 'pageTester', 'pageTestResult', 'pageTesterResult', 'testResult', 'testerResult', 'pageTestFailure', 'failureResult'];
 for (const root of roots) { for (const nk of nestedKeys) { const val = root[nk]; if (isRecord(val)) { const found = findBySpec(val); consider(found.ids, found.isChildren); const nid = idFromItem(val); const nstatus = asString(val.status); const nlow = nstatus ? nstatus.toLowerCase() : ''; if (nid && knownParts.includes(nid) && (val.ok === false || nlow === 'failed' || nlow === 'failing' || nlow === 'error')) consider([nid], true); if (val.ok === false || nlow === 'failed' || nlow === 'failing' || nlow === 'error') consider(collectIds(val, ['parts', 'partIds', 'items', 'children', 'childIds', 'childPartIds']), true); for (const mk of ['message', 'reason', 'summary', 'failureMessage', 'errorMessage']) { const msg = asString(val[mk]); if (msg) consider(scanMessage(msg), false); } } else if (Array.isArray(val)) { consider(extractFromArrayVal(val), false); } } }
 for (const root of roots) { for (const fk of ['failures', 'failureParts', 'failedChecks', 'errors', 'testFailures', 'pageTestFailures']) { const val = root[fk]; if (val !== undefined) consider(extractFromArrayVal(val), false); } }
 for (const root of roots) { for (const mk of ['message', 'reason', 'summary', 'failureMessage', 'blameMessage', 'pageTestMessage', 'errorMessage']) { const msg = asString(root[mk]); if (msg) consider(scanMessage(msg), false); } }
 let pageTestFailedDetected = explicitFound;
 let pageTestPassedDetected = false;
 for (const root of roots) { for (const nk of nestedKeys) { const val = root[nk]; if (isRecord(val)) { const st = asString(val.status); const low = st ? st.toLowerCase() : ''; if (val.ok === false || low === 'failed' || low === 'failing' || low === 'error') pageTestFailedDetected = true; if (val.ok === true || low === 'passed' || low === 'succeeded' || low === 'pass' || low === 'ok') pageTestPassedDetected = true; } } }
 let blamedChildren: string[] = [];
 let sourceIds: string[] = [];
 if (explicitFound) { sourceIds = explicitIds; if (explicitIsChildren) { blamedChildren = explicitIds; } else { const expanded: string[] = []; for (const pid of explicitIds) expanded.push(...childrenOf(pid)); const expUnique = uniqueIds(expanded); blamedChildren = expUnique.length > 0 ? expUnique : explicitIds; } } else if (pageTestPassedDetected && !pageTestFailedDetected) { blamedChildren = []; sourceIds = []; } else { sourceIds = landedIds.length > 0 ? landedIds : receiptParts.length > 0 ? receiptParts : planOrder; const expanded: string[] = []; for (const pid of sourceIds) expanded.push(...childrenOf(pid)); const expUnique = uniqueIds(expanded); blamedChildren = expUnique.length > 0 ? expUnique : sourceIds; }
 if (!(pageTestPassedDetected && !pageTestFailedDetected && !explicitFound) && blamedChildren.length === 0) fail('PAGE_TEST_FAILED', 'no blamed children could be identified for requeue');
 const buildId = firstString(receipt.buildId, receipt.id, landed.buildId, wavePlan.buildId);
 const planId = firstString(receipt.planId, landed.planId, wavePlan.planId);
 const branch = firstString(receipt.branch, landed.branch, landed.buildBranch);
 const trackerItemId = firstString(receipt.trackerItemId, receipt.trackerId, receipt.item, landed.trackerItemId);
 const waveIdList: string[] = [];
 for (const pid of blamedChildren) { const info = planInfo[pid]; const wid = info ? info.waveId : undefined; if (wid) waveIdList.push(wid); }
 const uniqueWaves = uniqueIds(waveIdList);
 const shouldRequeue = blamedChildren.length > 0;
 const decision: Record<string, unknown> = { ok: true, action: 'requeue-blamed-children', shouldRequeue: shouldRequeue, requeue: shouldRequeue, retryOnce: shouldRequeue, retry: shouldRequeue, reason: pageTestFailedDetected ? 'page-test-failed' : 'requeue-blamed-children', pageTestFailed: pageTestFailedDetected, blamedChildren: blamedChildren, blamedParts: sourceIds.length > 0 ? sourceIds : blamedChildren, blamedPartIds: sourceIds.length > 0 ? sourceIds : blamedChildren, requeuedParts: blamedChildren, requeueParts: blamedChildren, childPartIds: blamedChildren, children: blamedChildren, partIds: blamedChildren, parts: blamedChildren, buildId: buildId ?? null, planId: planId ?? null, branch: branch ?? null, trackerItemId: trackerItemId ?? null, waveIds: uniqueWaves, waveId: uniqueWaves.length > 0 ? uniqueWaves[0] : (asString(landed.waveId) ?? null), maxRetries: 1, retryLimit: 1, retryNumber: shouldRequeue ? 1 : 0, retriesRemaining: shouldRequeue ? 0 : 1, attempt: shouldRequeue ? 1 : 0 };
 return { 'requeue-decision': decision };
}
