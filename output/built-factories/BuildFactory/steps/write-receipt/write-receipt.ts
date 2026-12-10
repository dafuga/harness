function rec(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}
function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}
function firstStr(...vals: unknown[]): string {
  for (const v of vals) {
    const s = str(v);
    if (s) return s;
  }
  return '';
}
function firstDefined(...vals: unknown[]): unknown {
  for (const v of vals) {
    if (v !== undefined && v !== null) return v;
  }
  return undefined;
}
function idList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const item of v) {
    if (typeof item === 'string') {
      const s = item.trim();
      if (s) out.push(s);
    } else {
      const r = rec(item);
      if (r) {
        const s = firstStr(r.id, r.itemId, r.item, r.key);
        if (s) out.push(s);
      }
    }
  }
  return out;
}
function makeError(code: string, message: string): Error & { code: string } {
  const e = new Error(message) as Error & { code: string };
  e.code = code;
  return e;
}
const ALLOWED: string[] = ['PLAN_NOT_APPROVED', 'RECEIPT_EXISTS', 'BUDGET_CAP_REACHED', 'REGISTRY_SETTLE_FAILED', 'HOST_UNAVAILABLE', 'PAGE_TEST_FAILED', 'PUSH_REJECTED'];
function normalizeError(err: unknown, fallback: string): unknown {
  if (err !== null && typeof err === 'object') {
    const code = (err as { code?: unknown }).code;
    if (typeof code === 'string' && ALLOWED.indexOf(code) >= 0) return err;
    const msg = err instanceof Error ? err.message : '';
    const upper = msg.trim().toUpperCase();
    if (ALLOWED.indexOf(upper) >= 0) return makeError(upper, msg);
    if (typeof code === 'string' && code) return makeError(fallback, msg || fallback);
  }
  return makeError(fallback, err instanceof Error ? err.message : fallback);
}
export async function executeWriteReceipt(input: Record<string, unknown>, deps: { 'git-push-build-branch': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'tracker-claim-note': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const task = rec(firstDefined(input['task-build'], input.taskBuild, input.task_build));
  const tracker = rec(firstDefined(input['tracker-build-item'], input.trackerBuildItem, input.tracker_build_item));
  if (!task) throw makeError('PLAN_NOT_APPROVED', 'task-build is missing');
  if (!tracker) throw makeError('HOST_UNAVAILABLE', 'tracker-build-item is missing');
  const planId = firstStr(task.planId, tracker.planId);
  if (!planId) throw makeError('PLAN_NOT_APPROVED', 'planId is missing');
  const approvedRaw = firstDefined(task.planApproved, task.approved, tracker.planApproved, tracker.approved);
  if (approvedRaw === false || (typeof approvedRaw === 'string' && ['false', 'no', 'not_approved', 'not-approved'].indexOf(approvedRaw.trim().toLowerCase()) >= 0)) {
    throw makeError('PLAN_NOT_APPROVED', 'plan is not approved');
  }
  const status = firstStr(task.status, tracker.status).toLowerCase();
  const planStatus = firstStr(task.planStatus, tracker.planStatus).toLowerCase();
  const refusedStatuses = ['draft', 'unapproved', 'not-approved', 'not_approved', 'pending', 'pending-approval', 'pending_approval', 'awaiting-approval', 'awaiting_approval', 'rejected', 'denied', 'cancelled', 'canceled', 'blocked'];
  if (refusedStatuses.indexOf(status) >= 0 || refusedStatuses.indexOf(planStatus) >= 0) {
    throw makeError('PLAN_NOT_APPROVED', 'plan is not approved');
  }
  const receiptExistsRaw = firstDefined(task.receiptExists, tracker.receiptExists, task.buildReceiptExists, task.receiptAlreadyWritten, task.alreadyWritten);
  if (receiptExistsRaw === true || (typeof receiptExistsRaw === 'string' && receiptExistsRaw.trim().toLowerCase() === 'true')) {
    throw makeError('RECEIPT_EXISTS', 'build receipt already exists');
  }
  if (['receipt-written', 'receipt_written', 'already-written', 'already_written'].indexOf(status) >= 0) {
    throw makeError('RECEIPT_EXISTS', 'build receipt already exists');
  }
  const budgetRaw = firstDefined(task.budgetCapReached, task.budgetExceeded, tracker.budgetCapReached);
  if (budgetRaw === true) throw makeError('BUDGET_CAP_REACHED', 'budget cap reached');
  const trackerItemId = firstStr(task.trackerItemId, task.trackerId, tracker.id, tracker.trackerItemId, tracker.trackerId, tracker.itemId, tracker.item);
  if (!trackerItemId) throw makeError('HOST_UNAVAILABLE', 'tracker item id is missing');
  const buildId = firstStr(task.buildId, task.id, tracker.buildId, trackerItemId);
  const title = firstStr(task.title, tracker.title);
  let inventory: string[] = [];
  const candidates: unknown[] = [task.inventory, task.items, task.selectedParts, task.partsSelection, tracker.inventory, tracker.items, task.parts, tracker.parts];
  for (const c of candidates) {
    const list = idList(c);
    if (list.length > 0) { inventory = list; break; }
  }
  const paths = inventory.length > 0 ? [...inventory] : ['build.json'];
  const branch = 'build/' + trackerItemId;
  const gitFn = deps ? deps['git-push-build-branch'] : undefined;
  if (typeof gitFn !== 'function') throw makeError('HOST_UNAVAILABLE', 'git-push-build-branch is unavailable');
  let gitResult: Record<string, unknown>;
  try {
    gitResult = await gitFn('push-build-branch', { branch });
  } catch (err) {
    throw normalizeError(err, 'PUSH_REJECTED');
  }
  if (gitResult && gitResult.ok === false) throw makeError('PUSH_REJECTED', 'push to ' + branch + ' was rejected');
  const pushedBranch = gitResult ? firstStr(gitResult.branch) || branch : branch;
  const trackerFn = deps ? deps['tracker-claim-note'] : undefined;
  if (typeof trackerFn !== 'function') throw makeError('HOST_UNAVAILABLE', 'tracker-claim-note is unavailable');
  const body = 'Build receipt build.json written for ' + planId + ' (' + buildId + ') on branch ' + pushedBranch + '. Inventory: ' + (inventory.join(', ') || 'build.json') + '. Claimed paths: ' + paths.join(', ') + '.';
  let trackerResult: Record<string, unknown>;
  try {
    trackerResult = await trackerFn('claim-note', { item: trackerItemId, body, paths: [...paths] });
  } catch (err) {
    throw normalizeError(err, 'HOST_UNAVAILABLE');
  }
  if (trackerResult && trackerResult.ok === false) throw makeError('HOST_UNAVAILABLE', 'tracker claim note failed');
  const notedItem = trackerResult ? firstStr(trackerResult.item) || trackerItemId : trackerItemId;
  return {
    'build-receipt': {
      id: buildId,
      buildId,
      planId,
      trackerItemId,
      trackerId: trackerItemId,
      title,
      branch: pushedBranch,
      item: notedItem,
      file: 'build.json',
      path: 'build.json',
      paths: [...paths],
      claimedPaths: [...paths],
      inventory: [...inventory],
      items: [...inventory],
      selectedParts: [...inventory],
      status: 'written',
      ok: true,
      pushed: true,
      trackerNoted: true
    }
  };
}
