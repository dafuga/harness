export async function executeFinishBuild(input: Record<string, unknown>, deps: { git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const declared: string[] = ['INVALID_BUILD_REQUEST', 'TRACKER_ITEM_NOT_FOUND', 'RECEIPT_NOT_FOUND', 'BUDGET_CAP_EXCEEDED', 'MODULE_UNIT_TESTS_FAILED', 'PART_REVIEW_FAILED', 'TEST_FACTORY_FAILED', 'BUILD_CANCELLED'];
  const fail = (code: string, message: string): never => { const e: any = new Error(message); e.code = code; throw e; };
  if (!input || typeof input !== 'object' || Array.isArray(input)) return fail('INVALID_BUILD_REQUEST', 'input must be an object');
  const rec = (v: unknown): any => (v && typeof v === 'object' && !Array.isArray(v) ? v : undefined);
  const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim().length > 0 ? v : undefined);
  const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
  const testRecord: any = rec(input['test-factory-result'] ?? input['testFactoryResult']);
  const landedRecord: any = rec(input['landed-parts'] ?? input['landedParts']);
  const receiptRecord: any = rec(input['initial-receipt'] ?? input['initialReceipt']);
  if (!receiptRecord) return fail('RECEIPT_NOT_FOUND', 'initial-receipt is missing');
  if (!testRecord) return fail('TEST_FACTORY_FAILED', 'test-factory-result is missing');
  if (!landedRecord) return fail('INVALID_BUILD_REQUEST', 'landed-parts is missing');
  const cancelledVals: unknown[] = [receiptRecord.status, receiptRecord.receiptStatus, testRecord.status, testRecord.state, landedRecord.status, receiptRecord.cancelled, testRecord.cancelled];
  for (const v of cancelledVals) {
    if (v === true) return fail('BUILD_CANCELLED', 'build was cancelled');
    if (typeof v === 'string' && (v.trim().toLowerCase() === 'cancelled' || v.trim().toLowerCase() === 'canceled')) return fail('BUILD_CANCELLED', 'build was cancelled');
  }
  const cap = num(receiptRecord.budgetCap ?? receiptRecord.budgetLimit ?? receiptRecord.cap ?? testRecord.budgetCap);
  const spent = num(receiptRecord.budgetSpent ?? receiptRecord.spent ?? receiptRecord.cost ?? receiptRecord.totalCost ?? testRecord.cost ?? testRecord.spent);
  if (cap !== undefined && spent !== undefined && spent > cap) return fail('BUDGET_CAP_EXCEEDED', 'budget cap exceeded');
  const item = str(receiptRecord.item ?? receiptRecord.trackerItemId ?? receiptRecord.id);
  const trackerItem = str(receiptRecord.trackerItem);
  if (!item && !trackerItem) return fail('TRACKER_ITEM_NOT_FOUND', 'tracker item not found');
  const resolvedItem = item ?? (trackerItem ? trackerItem.split(':')[0].trim() : '');
  if (testRecord.partReviewPassed === false || landedRecord.partReviewPassed === false || receiptRecord.partReviewPassed === false || landedRecord.reviewFailed === true || testRecord.reviewFailed === true) return fail('PART_REVIEW_FAILED', 'part review failed');
  if (testRecord.moduleUnitTestsPassed === false || testRecord.moduleTestsPassed === false || testRecord.unitTestsPassed === false || landedRecord.moduleUnitTestsPassed === false) return fail('MODULE_UNIT_TESTS_FAILED', 'module unit tests failed');
  const testStatus = (str(testRecord.status ?? testRecord.state) ?? '').trim().toLowerCase();
  if (testRecord.ok === false || testRecord.passed === false || testStatus === 'failed') {
    const upper = (str(testRecord.code ?? testRecord.errorCode ?? testRecord.error ?? testRecord.failureType ?? testRecord.reason) ?? '').toUpperCase();
    if (upper.indexOf('MODULE_UNIT_TESTS_FAILED') >= 0 || upper.indexOf('MODULE_TEST') >= 0) return fail('MODULE_UNIT_TESTS_FAILED', 'module unit tests failed');
    if (upper.indexOf('PART_REVIEW') >= 0) return fail('PART_REVIEW_FAILED', 'part review failed');
    if (upper.indexOf('BUDGET_CAP_EXCEEDED') >= 0) return fail('BUDGET_CAP_EXCEEDED', 'budget cap exceeded');
    if (upper.indexOf('CANCEL') >= 0) return fail('BUILD_CANCELLED', 'build was cancelled');
    return fail('TEST_FACTORY_FAILED', 'test factory failed');
  }
  const rawParts: unknown[] = Array.isArray(landedRecord.parts) ? landedRecord.parts : (Array.isArray(receiptRecord.parts) ? receiptRecord.parts : []);
  const parts: string[] = [];
  for (const p of rawParts) { if (typeof p === 'string' && p.trim().length > 0) parts.push(p); else if (p && typeof p === 'object') { const n = str((p as any).name ?? (p as any).id); if (n) parts.push(n); } }
  if (parts.length === 0) return fail('INVALID_BUILD_REQUEST', 'parts are missing');
  const target = str(landedRecord.target) ?? str(receiptRecord.target) ?? str(landedRecord.branch) ?? str(receiptRecord.branch);
  if (!target) return fail('INVALID_BUILD_REQUEST', 'target branch is missing');
  const pushBranch = str(landedRecord.branch) ?? str(landedRecord.target) ?? target;
  const pushRemote = str(landedRecord.remote) ?? str(receiptRecord.remote) ?? 'origin';
  const originalBranch = str(receiptRecord.branch) ?? pushBranch;
  const requestedBranch = str(receiptRecord.requestedBranch) ?? originalBranch;
  const name = str(receiptRecord.name) ?? 'ui-build-factory';
  const file = str(receiptRecord.file) ?? 'build.json';
  const fromBranch = str(receiptRecord.from) ?? 'main';
  const mode = str(receiptRecord.mode) ?? 'resume';
  const concurrency = num(receiptRecord.concurrency);
  const updated = num(landedRecord.updated) ?? parts.length;
  const resolvedTrackerItem = trackerItem ?? resolvedItem;
  let pushed = false;
  if (deps && typeof deps.git === 'function') {
    let pushResult: any = {};
    try { pushResult = await deps.git('push-branch', { branch: pushBranch, remote: pushRemote }); } catch (err) {
      const e: any = err;
      const codeText = e && typeof e.code === 'string' ? e.code : '';
      if (declared.indexOf(codeText) >= 0) throw err;
      return fail('INVALID_BUILD_REQUEST', e && e.message ? String(e.message) : 'git push-branch failed');
    }
    if (pushResult && pushResult.ok === false) return fail('INVALID_BUILD_REQUEST', 'git push-branch failed');
    pushed = true;
  } else { pushed = receiptRecord.pushed === true; }
  const receipt: Record<string, unknown> = { ...receiptRecord, item: resolvedItem, branch: originalBranch, requestedBranch: requestedBranch, pushedBranch: pushBranch, file: file, name: name, from: fromBranch, target: target, parts: [...parts], mode: mode, status: 'completed', receiptStatus: 'completed', state: 'completed', outcome: 'completed', resumable: false, trackerItem: resolvedTrackerItem, pushed: pushed, updated: updated, testFactoryPassed: true };
  if (concurrency !== undefined) receipt['concurrency'] = concurrency;
  const buildSheet: Record<string, unknown> = { item: resolvedItem, trackerItem: resolvedTrackerItem, name: name, file: file, from: fromBranch, target: target, branch: pushBranch, buildBranch: originalBranch, requestedBranch: requestedBranch, remote: pushRemote, pushedBranch: pushBranch, parts: [...parts], updated: updated, mode: mode, status: 'completed', state: 'completed', outcome: 'completed', passed: true, testFactoryPassed: true, pushed: pushed };
  if (concurrency !== undefined) buildSheet['concurrency'] = concurrency;
  return { receipt: receipt, 'build-sheet': buildSheet };
}