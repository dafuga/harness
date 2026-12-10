type AnyRecord = Record<string, unknown>;
const ALLOWED_CODES = new Set<string>(['PLAN_NOT_APPROVED', 'RECEIPT_EXISTS', 'BUDGET_CAP_REACHED', 'REGISTRY_SETTLE_FAILED', 'HOST_UNAVAILABLE', 'PAGE_TEST_FAILED', 'PUSH_REJECTED']);
function makeError(code: string, message: string): Error & { code: string } {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}
function fail(code: string, message: string): never {
  throw makeError(code, message);
}
function isRecord(value: unknown): value is AnyRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function extractId(item: unknown): string | null {
  if (typeof item === 'string') {
    const t = item.trim();
    return t.length > 0 ? t : null;
  }
  if (isRecord(item)) {
    const keys = ['id', 'childId', 'child-id', 'partId', 'part-id', 'name'];
    for (const key of keys) {
      const v = item[key];
      if (typeof v === 'string' && v.trim().length > 0) return v.trim();
    }
  }
  return null;
}
function collectIds(value: unknown): string[] {
  const out: string[] = [];
  const add = (item: unknown): void => {
    const id = extractId(item);
    if (id !== null && !out.includes(id)) out.push(id);
  };
  if (Array.isArray(value)) {
    for (const item of value) add(item);
  } else if (value !== undefined && value !== null) {
    add(value);
  }
  return out;
}
function firstNumber(values: unknown[]): number | null {
  for (const v of values) {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return null;
}
function errorCodeOf(e: unknown): string | null {
  if (typeof e === 'object' && e !== null && 'code' in e) {
    const c = (e as { code: unknown }).code;
    return typeof c === 'string' ? c : null;
  }
  return null;
}
export async function executeRequeueBlamedChildren(input: Record<string, unknown>, deps: { 'ssh-dcnuc3': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'tracker-check-add': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!isRecord(input)) fail('REGISTRY_SETTLE_FAILED', 'input is required');
  const landedParts = input['landed-parts'];
  const wavePlanRaw = input['wave-plan'];
  const buildReceiptRaw = input['build-receipt'];
  if (landedParts === undefined || landedParts === null) fail('REGISTRY_SETTLE_FAILED', 'landed-parts is required');
  if (wavePlanRaw === undefined || wavePlanRaw === null) fail('PLAN_NOT_APPROVED', 'wave-plan is required');
  if (buildReceiptRaw === undefined || buildReceiptRaw === null) fail('PAGE_TEST_FAILED', 'build-receipt is required');
  if (!Array.isArray(landedParts) || landedParts.length === 0) fail('REGISTRY_SETTLE_FAILED', 'landed-parts must be a non-empty array');
  const landedIds = collectIds(landedParts);
  if (landedIds.length === 0) fail('REGISTRY_SETTLE_FAILED', 'landed-parts must contain identifiable children');
  if (!isRecord(wavePlanRaw)) fail('PLAN_NOT_APPROVED', 'wave-plan must be an object');
  const wavePlan: AnyRecord = wavePlanRaw;
  const approval = isRecord(wavePlan.approval) ? wavePlan.approval : null;
  if (wavePlan.approved === false || wavePlan.isApproved === false || wavePlan.planApproved === false || (approval !== null && approval.approved === false)) fail('PLAN_NOT_APPROVED', 'wave-plan is not approved');
  const waveStatus = wavePlan.status;
  if (typeof waveStatus === 'string') {
    const st = waveStatus.trim().toLowerCase();
    const negative = ['pending', 'draft', 'not-approved', 'not_approved', 'unapproved', 'rejected'];
    if (negative.includes(st)) fail('PLAN_NOT_APPROVED', 'wave-plan is not approved');
  }
  const budget = isRecord(wavePlan.budget) ? wavePlan.budget : null;
  if (wavePlan.budgetCapReached === true || wavePlan['budget-cap-reached'] === true || (budget !== null && budget.capReached === true)) fail('BUDGET_CAP_REACHED', 'budget cap has been reached');
  const budgetRemaining = firstNumber([wavePlan.budgetRemaining, wavePlan['budget-remaining'], budget !== null ? budget.remaining : undefined, budget !== null ? budget.budgetRemaining : undefined]);
  if (budgetRemaining !== null && budgetRemaining <= 0) fail('BUDGET_CAP_REACHED', 'budget cap has been reached');
  const budgetCap = firstNumber([wavePlan.budgetCap, wavePlan['budget-cap'], budget !== null ? budget.cap : undefined, budget !== null ? budget.budgetCap : undefined]);
  const budgetUsed = firstNumber([wavePlan.budgetUsed, wavePlan['budget-used'], budget !== null ? budget.used : undefined, budget !== null ? budget.budgetUsed : undefined]);
  if (budgetCap !== null && budgetUsed !== null && budgetCap > 0 && budgetUsed >= budgetCap) fail('BUDGET_CAP_REACHED', 'budget cap has been reached');
  if (!isRecord(buildReceiptRaw)) fail('PAGE_TEST_FAILED', 'build-receipt must be an object');
  const buildReceipt: AnyRecord = buildReceiptRaw;
  const existingRequeueReceipt = buildReceipt.requeueReceiptId;
  if (buildReceipt.receiptExists === true || buildReceipt.alreadyRequeued === true || (typeof existingRequeueReceipt === 'string' && existingRequeueReceipt.trim().length > 0)) fail('RECEIPT_EXISTS', 'a requeue receipt already exists for this build');
  const pageTestRaw = buildReceipt.pageTest ?? buildReceipt['page-test'] ?? buildReceipt.pageTester ?? buildReceipt['page-tester'];
  const pageTest: AnyRecord | null = isRecord(pageTestRaw) ? pageTestRaw : null;
  let pageTestFailed = false;
  if (buildReceipt.pageTestFailed === true || buildReceipt['page-test-failed'] === true) pageTestFailed = true;
  if (pageTest !== null && (pageTest.failed === true || pageTest.passed === false || pageTest.ok === false)) pageTestFailed = true;
  const pageTestStatus = pageTest !== null ? pageTest.status : undefined;
  const pageTestResult = pageTest !== null ? pageTest.result : undefined;
  const receiptStatus = buildReceipt.status;
  const receiptResult = buildReceipt.result;
  if (typeof pageTestStatus === 'string' && pageTestStatus.trim().toLowerCase() === 'failed') pageTestFailed = true;
  if (typeof pageTestResult === 'string' && pageTestResult.trim().toLowerCase() === 'failed') pageTestFailed = true;
  if (typeof receiptStatus === 'string' && receiptStatus.trim().toLowerCase() === 'failed') pageTestFailed = true;
  if (typeof receiptResult === 'string' && receiptResult.trim().toLowerCase() === 'failed') pageTestFailed = true;
  const blamedSources: unknown[] = [buildReceipt.blamedChildren, buildReceipt['blamed-children'], buildReceipt.blamed, pageTest !== null ? pageTest.blamedChildren : undefined, pageTest !== null ? pageTest['blamed-children'] : undefined, pageTest !== null ? pageTest.blamed : undefined, buildReceipt.blamedChildIds, buildReceipt.failures, pageTest !== null ? pageTest.failures : undefined];
  let blamedChildren: string[] = [];
  for (const source of blamedSources) {
    const ids = collectIds(source);
    if (ids.length > 0) { blamedChildren = ids; break; }
  }
  if (!pageTestFailed) {
    return { 'requeue-decision': { action: 'none', requeued: false, retried: false, retryAttempt: 0, pageTestFailed: false, blamedChildren: blamedChildren, requeuedChildren: [], trackerCheckId: null, sshStdout: '' } };
  }
  if (blamedChildren.length === 0) fail('PAGE_TEST_FAILED', 'page test failed but no blamed children were reported');
  let plannedIds = collectIds(wavePlan.children ?? wavePlan.childIds ?? wavePlan['child-ids'] ?? wavePlan.parts);
  if (plannedIds.length === 0 && Array.isArray(wavePlan.waves)) {
    for (const wave of wavePlan.waves) {
      if (isRecord(wave)) {
        for (const id of collectIds(wave.children ?? wave.childIds ?? wave.parts)) {
          if (!plannedIds.includes(id)) plannedIds.push(id);
        }
      }
    }
  }
  const requeuedChildren = blamedChildren.filter((id) => landedIds.includes(id) && (plannedIds.length === 0 || plannedIds.includes(id)));
  if (requeuedChildren.length === 0) fail('PAGE_TEST_FAILED', 'blamed children are not among the landed parts in the wave plan');
  const retryCount = firstNumber([buildReceipt.retryCount, buildReceipt.retryAttempts, pageTest !== null ? pageTest.retryCount : undefined, wavePlan.retryCount, wavePlan.retryAttempts]) ?? 0;
  if (retryCount >= 1) fail('PAGE_TEST_FAILED', 'page test has already been retried once for this build receipt');
  const sshFn = deps ? deps['ssh-dcnuc3'] : undefined;
  if (typeof sshFn !== 'function') fail('HOST_UNAVAILABLE', 'ssh-dcnuc3 is unavailable');
  const planIdRaw = wavePlan.planId ?? wavePlan.waveId ?? wavePlan.id;
  const planId = typeof planIdRaw === 'string' && planIdRaw.trim().length > 0 ? planIdRaw.trim() : 'wave-plan';
  const command = `buildfactory requeue --children ${requeuedChildren.join(',')} --retry-once --plan ${planId}`;
  let sshResult: AnyRecord = {};
  try {
    sshResult = await deps['ssh-dcnuc3']('exec', { command: command });
  } catch (e) {
    const code = errorCodeOf(e);
    if (code !== null && ALLOWED_CODES.has(code)) throw e;
    const msg = e instanceof Error ? e.message : 'ssh-dcnuc3 exec failed';
    fail('HOST_UNAVAILABLE', `ssh-dcnuc3 exec failed: ${msg}`);
  }
  if (sshResult.ok === false) fail('HOST_UNAVAILABLE', 'ssh-dcnuc3 exec reported failure');
  const stdoutRaw = sshResult.stdout;
  const stdout = typeof stdoutRaw === 'string' ? stdoutRaw : '';
  const trackerFn = deps ? deps['tracker-check-add'] : undefined;
  if (typeof trackerFn !== 'function') fail('REGISTRY_SETTLE_FAILED', 'tracker-check-add is unavailable');
  const title = `Requeue blamed children after page test failure: ${requeuedChildren.join(', ')}`;
  const body = `Plan ${planId} page test failed. Requeued blamed children ${requeuedChildren.join(', ')} and retried once. ssh stdout: ${stdout}`;
  let trackerResult: AnyRecord = {};
  try {
    trackerResult = await deps['tracker-check-add']('add', { title: title, body: body });
  } catch (e) {
    const code = errorCodeOf(e);
    if (code !== null && ALLOWED_CODES.has(code)) throw e;
    const msg = e instanceof Error ? e.message : 'tracker-check-add failed';
    fail('REGISTRY_SETTLE_FAILED', `tracker-check-add failed: ${msg}`);
  }
  if (trackerResult.ok === false) fail('REGISTRY_SETTLE_FAILED', 'tracker-check-add reported failure');
  const trackerIdRaw = trackerResult.id;
  const trackerId = typeof trackerIdRaw === 'string' && trackerIdRaw.trim().length > 0 ? trackerIdRaw : null;
  return { 'requeue-decision': { action: 'requeue-and-retry-once', requeued: true, retried: true, retryAttempt: 1, pageTestFailed: true, planId: planId, blamedChildren: blamedChildren, requeuedChildren: requeuedChildren, trackerCheckId: trackerId, sshStdout: stdout } };
}