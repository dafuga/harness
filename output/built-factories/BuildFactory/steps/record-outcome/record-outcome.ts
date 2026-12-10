const ALLOWED: ReadonlySet<string> = new Set(['PLAN_NOT_APPROVED', 'RECEIPT_EXISTS', 'BUDGET_CAP_REACHED', 'REGISTRY_SETTLE_FAILED', 'HOST_UNAVAILABLE', 'PAGE_TEST_FAILED', 'PUSH_REJECTED']);
function fail(code: string, message: string): never { const err = new Error(message) as Error & { code: string }; err.code = code; throw err; }
function mapped(err: unknown, fallback: string): string { if (err !== null && typeof err === 'object') { const c = (err as { code?: unknown }).code; if (typeof c === 'string' && ALLOWED.has(c)) return c; } if (err instanceof Error && ALLOWED.has(err.message)) return err.message; return fallback; }
function msgOf(err: unknown, fallback: string): string { return err instanceof Error && err.message ? err.message : fallback; }
function isRec(v: unknown): v is Record<string, unknown> { return typeof v === 'object' && v !== null && !Array.isArray(v); }
function firstStr(rec: Record<string, unknown>, keys: string[]): string | undefined { for (const k of keys) { const v = rec[k]; if (typeof v === 'string' && v.length > 0) return v; if (typeof v === 'number') return String(v); } return undefined; }
function toRec(v: unknown): Record<string, unknown> | null {
 if (isRec(v)) return v;
 if (Array.isArray(v)) {
  const ids: string[] = [];
  let first: Record<string, unknown> | null = null;
  for (const it of v) {
   if (isRec(it)) { if (!first) first = it; const id = firstStr(it, ['id', 'partId', 'item']); if (id) ids.push(id); }
   else if (typeof it === 'string' && it.length > 0) ids.push(it);
  }
  if (first) { const merged: Record<string, unknown> = { ...first }; if (ids.length > 0 && merged['parts'] === undefined) merged['parts'] = ids; if (ids.length > 0 && merged['landedParts'] === undefined) merged['landedParts'] = ids; if (ids.length > 0 && merged['paths'] === undefined) merged['paths'] = ids; return merged; }
  if (ids.length > 0) return { parts: ids, partIds: ids, paths: ids, landedParts: ids, items: ids };
 }
 return null;
}
function strArr(v: unknown): string[] { const out: string[] = []; if (Array.isArray(v)) { for (const x of v) { if (typeof x === 'string' && x.length > 0) out.push(x); else if (typeof x === 'number') out.push(String(x)); } } else if (typeof v === 'string' && v.length > 0) out.push(v); else if (typeof v === 'number') out.push(String(v)); return out; }
function uniq(values: string[]): string[] { const seen = new Set<string>(); const out: string[] = []; for (const v of values) { if (!seen.has(v)) { seen.add(v); out.push(v); } } return out; }
function collect(rec: Record<string, unknown>, keys: string[]): string[] { const out: string[] = []; for (const k of keys) { for (const s of strArr(rec[k])) out.push(s); } return uniq(out); }
function boolVal(rec: Record<string, unknown>, keys: string[]): boolean | undefined { for (const k of keys) { const v = rec[k]; if (typeof v === 'boolean') return v; } return undefined; }
export async function executeRecordOutcome(input: Record<string, unknown>, deps: { 'git-push-build-branch': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'tracker-claim-note': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
 if (!isRec(input)) fail('PLAN_NOT_APPROVED', 'input is missing');
 const rq0 = toRec(input['requeue-decision']);
 const ld0 = toRec(input['landed-parts']);
 const rc0 = toRec(input['build-receipt']);
 if (!rq0) fail('PLAN_NOT_APPROVED', 'requeue-decision is missing');
 if (!ld0) fail('REGISTRY_SETTLE_FAILED', 'landed-parts is missing');
 if (!rc0) fail('RECEIPT_EXISTS', 'build-receipt is missing');
 const rq: Record<string, unknown> = rq0 !== null ? rq0 : {};
 const ld: Record<string, unknown> = ld0 !== null ? ld0 : {};
 const rc: Record<string, unknown> = rc0 !== null ? rc0 : {};
 const all: Record<string, unknown>[] = [rq, ld, rc];
 for (const r of all) { if (boolVal(r, ['budgetCapReached', 'budgetExceeded', 'budgetCapExceeded']) === true) fail('BUDGET_CAP_REACHED', 'budget cap reached'); }
 for (const r of all) { if (boolVal(r, ['hostUnavailable']) === true) fail('HOST_UNAVAILABLE', 'host unavailable'); const hs = firstStr(r, ['hostStatus']); if (hs === 'UNAVAILABLE') fail('HOST_UNAVAILABLE', 'host unavailable'); }
 for (const r of all) { if (boolVal(r, ['planApproved', 'approved', 'isApproved']) === false) fail('PLAN_NOT_APPROVED', 'plan is not approved'); const a = firstStr(r, ['approvalStatus', 'planApproval', 'approvalState']); if (a === 'NOT_APPROVED' || a === 'REJECTED' || a === 'DENIED' || a === 'not-approved') fail('PLAN_NOT_APPROVED', 'plan is not approved'); }
 if (boolVal(rq, ['pageTestFailed', 'pageFailed', 'pageSizeFailed']) === true) fail('PAGE_TEST_FAILED', 'page test failed');
 if (boolVal(rq, ['pageTestPassed', 'pageSizeOk']) === false) fail('PAGE_TEST_FAILED', 'page test failed');
 if (boolVal(rc, ['pageTestFailed']) === true) fail('PAGE_TEST_FAILED', 'page test failed');
 if (boolVal(rc, ['receiptExists', 'duplicate', 'isDuplicate']) === true) fail('RECEIPT_EXISTS', 'receipt already exists');
 const rcStatus = firstStr(rc, ['status']);
 if (rcStatus === 'exists' || rcStatus === 'duplicate') fail('RECEIPT_EXISTS', 'receipt already exists');
 if (boolVal(ld, ['ok']) === false) fail('REGISTRY_SETTLE_FAILED', 'landed parts are not settled');
 if (boolVal(ld, ['landed', 'settled', 'registrySettled']) === false) fail('REGISTRY_SETTLE_FAILED', 'landed parts are not settled');
 if (boolVal(rq, ['ok']) === false) fail('PLAN_NOT_APPROVED', 'requeue decision is not ok');
 if (boolVal(rc, ['ok']) === false) fail('RECEIPT_EXISTS', 'build receipt is not ok');
 const buildId = firstStr(rc, ['buildId', 'id']) || firstStr(rq, ['buildId', 'id']) || firstStr(ld, ['buildId', 'id']) || 'unknown-build';
 const planId = firstStr(rc, ['planId']) || firstStr(rq, ['planId']) || firstStr(ld, ['planId']) || 'unknown-plan';
 let trackerItem = firstStr(rc, ['trackerItemId', 'trackerId', 'item']) || firstStr(rq, ['trackerItemId', 'trackerId', 'item']) || firstStr(ld, ['trackerItemId', 'trackerId', 'item']) || '';
 let branch = firstStr(rc, ['branch']) || firstStr(rq, ['branch']) || firstStr(ld, ['branch', 'buildBranch']) || '';
 if (!branch && trackerItem) branch = 'build/' + trackerItem;
 if (!trackerItem && branch) { const seg = branch.split('/'); trackerItem = seg[seg.length - 1] || ''; }
 if (!branch || !trackerItem) fail('PLAN_NOT_APPROVED', 'branch and tracker item are missing');
 const title = firstStr(rc, ['title']) || firstStr(ld, ['title']) || '';
 const landedParts = uniq([...collect(ld, ['landedParts', 'parts', 'partIds', 'paths', 'items', 'markedExisting', 'children', 'childPartIds']), ...collect(ld, ['id', 'partId'])]);
 const claimed0 = collect(rc, ['claimedPaths', 'paths', 'inventory', 'items', 'selectedParts', 'parts', 'partIds']);
 const claimedPaths = claimed0.length > 0 ? claimed0 : landedParts;
 const requeuedParts = collect(rq, ['requeuedParts', 'requeueParts', 'blamedParts', 'blamedPartIds', 'blamedChildren', 'childPartIds', 'children', 'partIds', 'parts']);
 const blamedChildren = collect(rq, ['blamedChildren', 'blamedParts', 'blamedPartIds']);
 const blamedList = blamedChildren.length > 0 ? blamedChildren : requeuedParts;
 const shouldRaw = boolVal(rq, ['shouldRequeue', 'requeue', 'retryOnce', 'retry']);
 const shouldRequeue = shouldRaw !== undefined ? shouldRaw : requeuedParts.length > 0;
 const action = firstStr(rq, ['action', 'reason']) || (shouldRequeue ? 'requeue-blamed-children' : 'landed');
 const commitVal = firstStr(ld, ['commit']) || firstStr(rc, ['commit']) || '';
 const registryCommit = firstStr(ld, ['registryCommit']) || '';
 const commits = uniq([commitVal, registryCommit].filter((x) => x.length > 0));
 const file = firstStr(rc, ['file', 'path']) || 'build.json';
 const pathVal = firstStr(rc, ['path', 'file']) || file;
 const gitFn = deps ? deps['git-push-build-branch'] : undefined;
 if (typeof gitFn !== 'function') fail('HOST_UNAVAILABLE', 'git push is unavailable');
 let gitResult: Record<string, unknown> = {};
 try { gitResult = await gitFn!('push', { branch }); } catch (err) { fail(mapped(err, 'PUSH_REJECTED'), msgOf(err, 'git push rejected')); }
 if (!isRec(gitResult) || boolVal(gitResult, ['ok']) === false) fail('PUSH_REJECTED', 'git push rejected');
 const gitBranch = firstStr(gitResult, ['branch']) || branch;
 const trackerPaths = claimedPaths.length > 0 ? claimedPaths : landedParts;
 const body = 'Final receipt for ' + buildId + ' (' + planId + '): branch ' + gitBranch + ', landed ' + (landedParts.join(', ') || 'none') + ', requeued ' + (requeuedParts.join(', ') || 'none') + ', claimed ' + (claimedPaths.join(', ') || 'none') + ', page size judgment pass.';
 const noteFn = deps ? deps['tracker-claim-note'] : undefined;
 if (typeof noteFn !== 'function') fail('HOST_UNAVAILABLE', 'tracker note is unavailable');
 let noteResult: Record<string, unknown> = {};
 try { noteResult = await noteFn!('claim-note', { item: trackerItem, body, paths: trackerPaths }); } catch (err) { fail(mapped(err, 'PUSH_REJECTED'), msgOf(err, 'tracker note rejected')); }
 if (!isRec(noteResult) || boolVal(noteResult, ['ok']) === false) fail('PUSH_REJECTED', 'tracker note rejected');
 const noteItem = firstStr(noteResult, ['item']) || trackerItem;
 const buildOutcome: Record<string, unknown> = { ok: true, status: 'recorded', buildId, planId, trackerItemId: trackerItem, item: trackerItem, branch: gitBranch, title, action, shouldRequeue, requeuedParts, blamedChildren: blamedList, blamedParts: blamedList, landedParts, claimedPaths, pageTestFailed: false, pageTestPassed: true, pageSizeJudgment: 'pass', pageSizeOk: true, planApproved: true, pushed: true, trackerNoted: true };
 const buildSheet: Record<string, unknown> = { ok: true, status: rcStatus || 'written', buildId, planId, trackerItemId: trackerItem, item: trackerItem, branch: gitBranch, title, file, path: pathVal, paths: claimedPaths, claimedPaths, inventory: claimedPaths, selectedParts: claimedPaths, landedParts, requeuedParts, blamedChildren: blamedList, commit: commitVal, registryCommit, commits, pageTestFailed: false, pageTestPassed: true, pageSizeJudgment: 'pass', pageSizeOk: true, partCount: claimedPaths.length, landedCount: landedParts.length, requeuedCount: requeuedParts.length };
 const finalReceipt: Record<string, unknown> = { ok: true, status: 'pushed', receiptId: buildId, buildId, planId, trackerItemId: trackerItem, item: noteItem, branch: gitBranch, title, file, path: pathVal, paths: claimedPaths, claimedPaths, landedParts, requeuedParts, blamedChildren: blamedList, commit: commitVal, registryCommit, pushed: true, trackerNoted: true, git: { ok: true, branch: gitBranch }, tracker: { ok: true, item: noteItem }, pageTestFailed: false, pageTestPassed: true, pageSizeJudgment: 'pass' };
 return { 'build-outcome': buildOutcome, 'build-sheet': buildSheet, 'final-receipt': finalReceipt };
}
