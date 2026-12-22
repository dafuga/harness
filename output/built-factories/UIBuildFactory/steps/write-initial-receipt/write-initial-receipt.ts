export async function executeWriteInitialReceipt(input: Record<string, unknown>, deps: { git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): Error => {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    return error;
  };
  if (!input || typeof input !== 'object') {
    throw fail('INVALID_BUILD_REQUEST', 'validated-request is required');
  }
  const validatedRaw = input['validated-request'];
  const trackerRaw = input['tracker-item'];
  if (!validatedRaw || typeof validatedRaw !== 'object' || Array.isArray(validatedRaw)) {
    throw fail('INVALID_BUILD_REQUEST', 'validated-request must be an object');
  }
  const validated = validatedRaw as Record<string, unknown>;
  const receiptStatus = typeof validated['receiptStatus'] === 'string' ? String(validated['receiptStatus']).toLowerCase() : '';
  const receiptAction = typeof validated['receiptAction'] === 'string' ? String(validated['receiptAction']).toLowerCase() : '';
  const statusValue = typeof validated['status'] === 'string' ? String(validated['status']).toLowerCase() : '';
  if (validated['cancelled'] === true || receiptStatus === 'cancelled' || receiptStatus === 'canceled' || receiptAction === 'cancel' || receiptAction === 'cancelled' || receiptAction === 'canceled' || statusValue === 'cancelled') {
    throw fail('BUILD_CANCELLED', 'build request is cancelled');
  }
  if (validated['budgetExceeded'] === true) {
    throw fail('BUDGET_CAP_EXCEEDED', 'budget cap exceeded');
  }
  const budgetCap = validated['budgetCap'];
  const estimatedCost = validated['estimatedCost'] !== undefined ? validated['estimatedCost'] : validated['costEstimate'];
  if (typeof budgetCap === 'number' && typeof estimatedCost === 'number' && estimatedCost > budgetCap) {
    throw fail('BUDGET_CAP_EXCEEDED', 'budget cap exceeded');
  }
  const itemRaw = validated['item'];
  if (typeof itemRaw !== 'string' || String(itemRaw).trim() === '') {
    throw fail('INVALID_BUILD_REQUEST', 'validated-request item is required');
  }
  const item = itemRaw.trim();
  const partsRaw = validated['parts'];
  if (!Array.isArray(partsRaw) || partsRaw.length === 0 || partsRaw.some((part) => typeof part !== 'string' || String(part).trim() === '')) {
    throw fail('INVALID_BUILD_REQUEST', 'validated-request parts must be a non-empty array of strings');
  }
  const parts = partsRaw.map((part) => String(part).trim());
  const stringFields = ['name', 'from', 'target', 'mode'];
  for (const field of stringFields) {
    const value = validated[field];
    if (value !== undefined && (typeof value !== 'string' || String(value).trim() === '')) {
      throw fail('INVALID_BUILD_REQUEST', 'validated-request ' + field + ' must be a non-empty string');
    }
  }
  const concurrencyRaw = validated['concurrency'];
  if (concurrencyRaw !== undefined && (typeof concurrencyRaw !== 'number' || !Number.isInteger(concurrencyRaw) || concurrencyRaw < 1)) {
    throw fail('INVALID_BUILD_REQUEST', 'validated-request concurrency must be a positive integer');
  }
  if (typeof trackerRaw !== 'string' || String(trackerRaw).trim() === '') {
    throw fail('TRACKER_ITEM_NOT_FOUND', 'tracker-item is required');
  }
  const trackerItem = trackerRaw.trim();
  if (!trackerItem.includes(item)) {
    throw fail('TRACKER_ITEM_NOT_FOUND', 'tracker-item does not match validated-request item');
  }
  const branch = 'build/' + item;
  if (!/^build\/[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(branch) || branch.includes('..')) {
    throw fail('INVALID_BUILD_REQUEST', 'only a build/ branch may be pushed');
  }
  if (!deps || typeof deps.git !== 'function') {
    throw fail('INVALID_BUILD_REQUEST', 'git adapter is required');
  }
  let pushResult: Record<string, unknown>;
  try {
    pushResult = await deps.git('push-branch', { branch });
  } catch (caught) {
    const caughtObj = caught as { code?: unknown; message?: unknown };
    const message = caughtObj && typeof caughtObj.message === 'string' && caughtObj.message ? caughtObj.message : 'git push-branch failed';
    const caughtCode = caughtObj && typeof caughtObj.code === 'string' && caughtObj.code ? caughtObj.code : '';
    if (caughtCode) {
      const error = new Error(message) as Error & { code: string };
      error.code = caughtCode;
      throw error;
    }
    throw fail('BUILD_CANCELLED', message);
  }
  if (!pushResult || typeof pushResult !== 'object') {
    throw fail('BUILD_CANCELLED', 'git push-branch returned no result');
  }
  if (pushResult['ok'] !== true || (pushResult.branch !== undefined && pushResult.branch !== branch)) {
    throw fail('BUILD_CANCELLED', 'git push-branch failed');
  }
  const initialReceipt = {
    item,
    mock: validated.mock === true,
    branch,
    requestedBranch: branch,
    file: 'build.json',
    name: typeof validated['name'] === 'string' ? validated['name'] : 'ui-build-factory',
    from: typeof validated['from'] === 'string' ? validated['from'] : 'main',
    target: typeof validated['target'] === 'string' ? validated['target'] : null,
    parts,
    mode: typeof validated['mode'] === 'string' ? validated['mode'] : 'resume',
    concurrency: typeof concurrencyRaw === 'number' ? concurrencyRaw : 1,
    status: 'initial',
    receiptStatus: receiptStatus || 'continue',
    resumable: typeof validated['resumable'] === 'boolean' ? validated['resumable'] : true,
    trackerItem,
    pushed: pushResult.pushed !== false,
  };
  return { 'initial-receipt': initialReceipt };
}
