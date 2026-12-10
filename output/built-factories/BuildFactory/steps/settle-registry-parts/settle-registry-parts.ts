export async function executeSettleRegistryParts(input: Record<string, unknown>, deps: { 'registry-git-push': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'tracker-read': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const knownCodes = new Set<string>(['PLAN_NOT_APPROVED', 'RECEIPT_EXISTS', 'BUDGET_CAP_REACHED', 'REGISTRY_SETTLE_FAILED', 'HOST_UNAVAILABLE', 'PAGE_TEST_FAILED', 'PUSH_REJECTED']);
  const makeError = (code: string, message: string): Error => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    return err;
  };
  const wrapError = (cause: unknown, fallback: string, prefix: string): Error => {
    let code = fallback;
    if (typeof cause === 'object' && cause !== null && 'code' in cause) {
      const raw = (cause as { code?: unknown }).code;
      if (typeof raw === 'string' && knownCodes.has(raw)) code = raw;
    }
    const detail = cause instanceof Error && cause.message ? cause.message : '';
    return makeError(code, detail ? prefix + ': ' + detail : prefix);
  };
  const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
  const getRecord = (value: unknown): Record<string, unknown> | undefined => isRecord(value) ? value : undefined;
  const getString = (obj: Record<string, unknown> | undefined, keys: string[]): string | undefined => {
    if (!obj) return undefined;
    for (const key of keys) {
      const item = obj[key];
      if (typeof item === 'string' && item.trim()) return item.trim();
    }
    return undefined;
  };
  const idsFromValue = (value: unknown): string[] => {
    if (!Array.isArray(value)) return [];
    const out: string[] = [];
    for (const entry of value) {
      if (typeof entry === 'string' && entry.trim()) out.push(entry.trim());
      else if (isRecord(entry)) {
        const candidate = getString(entry, ['id', 'partId', 'componentId', 'itemId', 'key']);
        if (candidate) out.push(candidate);
      }
    }
    return out;
  };
  const firstIds = (obj: Record<string, unknown> | undefined, keys: string[]): string[] => {
    if (!obj) return [];
    for (const key of keys) {
      const ids = idsFromValue(obj[key]);
      if (ids.length) return ids;
    }
    return [];
  };
  const dedupe = (ids: string[]): string[] => Array.from(new Set(ids));
  const negativePhrases = ['not approved', 'not yet approved', 'no longer approved', 'no longer current', 'not current', 'no approval', 'approval revoked', 'approval denied', 'approval rejected', 'approval withdrawn', 'approval missing', 'unapproved', 'unpublished', 'revoked', 'rejected', 'pending', 'awaiting approval', 'denied', 'draft', 'expired', 'withdrawn'];
  const isNegativeApprovalText = (text: string): boolean => {
    const lower = text.toLowerCase();
    return negativePhrases.some((phrase) => lower.includes(phrase));
  };
  if (!isRecord(input)) throw makeError('REGISTRY_SETTLE_FAILED', 'input is missing');
  const taskBuild = getRecord(input['task-build']) ?? getRecord(input['taskBuild']);
  const buildReceipt = getRecord(input['build-receipt']) ?? getRecord(input['buildReceipt']);
  const componentRegistryRaw = input['component-registry'] ?? input['componentRegistry'];
  const componentRegistry = getRecord(componentRegistryRaw);
  const publishedPlan = getRecord(input['published-plan']) ?? getRecord(input['publishedPlan']);
  if (!taskBuild) throw makeError('REGISTRY_SETTLE_FAILED', 'task-build input is missing');
  if (!buildReceipt) throw makeError('REGISTRY_SETTLE_FAILED', 'build-receipt input is missing');
  if (componentRegistryRaw === undefined || componentRegistryRaw === null) throw makeError('REGISTRY_SETTLE_FAILED', 'component-registry input is missing');
  if (!publishedPlan) throw makeError('PLAN_NOT_APPROVED', 'published-plan input is missing');
  const partsIds = idsFromValue(taskBuild['parts']);
  const selectionKeys = ['selectedParts', 'partsSelection', 'selected', 'markedParts', 'selection'];
  let selectedIds = firstIds(taskBuild, selectionKeys);
  if (!selectedIds.length) selectedIds = partsIds;
  if (!selectedIds.length) selectedIds = firstIds(taskBuild, ['inventory', 'items', 'components']);
  if (!selectedIds.length) selectedIds = firstIds(buildReceipt, [...selectionKeys, 'inventory', 'items', 'claimedPaths', 'paths', 'components']);
  let settledParts: string[] = [];
  if (partsIds.length && selectedIds.length) {
    const selectedSet = new Set(selectedIds);
    settledParts = dedupe([...partsIds.filter((id) => selectedSet.has(id)), ...selectedIds]);
  } else {
    settledParts = dedupe(selectedIds.length ? selectedIds : partsIds);
  }
  const trackerItem = getString(taskBuild, ['trackerItemId', 'trackerItem', 'trackerId', 'item']) ?? getString(buildReceipt, ['trackerItemId', 'trackerItem', 'trackerId', 'item']) ?? getString(publishedPlan, ['trackerItemId', 'trackerItem', 'trackerId', 'item']) ?? getString(taskBuild, ['planId']) ?? getString(buildReceipt, ['planId']) ?? getString(publishedPlan, ['planId', 'id']);
  const planId = getString(publishedPlan, ['planId']) ?? getString(taskBuild, ['planId']) ?? getString(buildReceipt, ['planId']) ?? trackerItem;
  if (!trackerItem) throw makeError('PLAN_NOT_APPROVED', 'tracker item is missing');
  if (typeof deps?.['tracker-read'] !== 'function') throw makeError('HOST_UNAVAILABLE', 'tracker-read is unavailable');
  let trackerResult: Record<string, unknown>;
  try {
    trackerResult = await deps['tracker-read']('read', { item: trackerItem });
  } catch (cause) {
    throw wrapError(cause, 'HOST_UNAVAILABLE', 'tracker-read failed');
  }
  const contentValue = trackerResult['content'];
  const contentText = typeof contentValue === 'string' ? contentValue : contentValue === undefined || contentValue === null ? '' : JSON.stringify(contentValue);
  if (!contentText.trim()) throw makeError('PLAN_NOT_APPROVED', 'plan approval could not be verified from tracker');
  if (isNegativeApprovalText(contentText)) throw makeError('PLAN_NOT_APPROVED', 'plan approval is not current');
  const localApprovalText = getString(publishedPlan, ['approvalStatus', 'approvedStatus', 'status', 'state', 'approvalState']) ?? '';
  if (publishedPlan['approved'] === false || publishedPlan['approval'] === false || (localApprovalText && isNegativeApprovalText(localApprovalText))) throw makeError('PLAN_NOT_APPROVED', 'published plan is not approved');
  const publishedPlanId = getString(publishedPlan, ['planId']);
  const taskPlanId = getString(taskBuild, ['planId']);
  if (publishedPlanId && taskPlanId && publishedPlanId.toLowerCase() !== taskPlanId.toLowerCase()) throw makeError('PLAN_NOT_APPROVED', 'published plan does not match task build plan');
  if (buildReceipt['ok'] === false || taskBuild['ok'] === false) throw makeError('REGISTRY_SETTLE_FAILED', 'build receipt is not successful');
  const receiptStatus = (getString(buildReceipt, ['status']) ?? '').toLowerCase();
  if (receiptStatus === 'failed' || receiptStatus === 'failure' || receiptStatus === 'error' || receiptStatus === 'rejected') throw makeError('REGISTRY_SETTLE_FAILED', 'build receipt is not successful');
  if (!settledParts.length) throw makeError('REGISTRY_SETTLE_FAILED', 'no marked parts to settle');
  const budgetExceeded = [taskBuild, buildReceipt, componentRegistry, publishedPlan].some((obj) => obj !== undefined && obj['budgetCapReached'] === true);
  if (budgetExceeded) throw makeError('BUDGET_CAP_REACHED', 'budget cap reached');
  if (typeof deps?.['registry-git-push'] !== 'function') throw makeError('HOST_UNAVAILABLE', 'registry-git-push is unavailable');
  const message = 'Settle registry parts for ' + (planId ?? trackerItem) + ' (' + trackerItem + '): ' + settledParts.join(', ');
  let pushResult: Record<string, unknown>;
  try {
    pushResult = await deps['registry-git-push']('push', { paths: settledParts, message });
  } catch (cause) {
    throw wrapError(cause, 'REGISTRY_SETTLE_FAILED', 'registry-git-push failed');
  }
  if (pushResult['ok'] === false) throw makeError('PUSH_REJECTED', 'registry push was rejected');
  return { 'settled-parts': settledParts };
}
