export async function executeResolveBuildItem(input: Record<string, unknown>, deps: { 'tracker-check-add': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const allowedErrors: readonly string[] = ['PLAN_NOT_APPROVED', 'RECEIPT_EXISTS', 'BUDGET_CAP_REACHED', 'REGISTRY_SETTLE_FAILED', 'HOST_UNAVAILABLE', 'PAGE_TEST_FAILED', 'PUSH_REJECTED'];
  const asRecord = (value: unknown): Record<string, unknown> | undefined => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
  const makeError = (code: string, message: string): Error & { code: string } => { const error = new Error(message) as Error & { code: string }; error.code = code; return error; };
  const isText = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
  const rawRequest = input !== null && typeof input === 'object' && 'validated-request' in input ? input['validated-request'] : input;
  const request = asRecord(rawRequest);
  if (!request) { throw makeError('PLAN_NOT_APPROVED', 'validated-request is required'); }
  const plan = asRecord(request.plan);
  const nestedRequest = asRecord(request.request) ?? asRecord(request.validatedRequest);
  const trackerBuildItem = asRecord(request.trackerBuildItem);
  const buildItem = asRecord(request.buildItem);
  const containers: Array<Record<string, unknown> | undefined> = [request, trackerBuildItem, buildItem, nestedRequest, plan];
  const hasReceipt = containers.some((container) => {
    if (!container) { return false; }
    if (container.receiptExists === true || container.hasReceipt === true || container.hasExistingReceipt === true) { return true; }
    if (isText(container.receiptId) || typeof container.receiptId === 'number') { return true; }
    if (isText(container.existingReceiptId) || typeof container.existingReceiptId === 'number') { return true; }
    const receipt = container.receipt ?? container.existingReceipt;
    if (receipt === true || isText(receipt)) { return true; }
    if (receipt !== null && typeof receipt === 'object' && !Array.isArray(receipt)) { return true; }
    if (Array.isArray(container.receipts) && container.receipts.length > 0) { return true; }
    const receiptStatus = String(container.receiptStatus ?? '').trim().toLowerCase();
    return receiptStatus === 'exists' || receiptStatus === 'present' || receiptStatus === 'found' || receiptStatus === 'receipt_exists';
  });
  if (hasReceipt) { throw makeError('RECEIPT_EXISTS', 'a receipt already exists for the tracker build item'); }
  const planNotApproved = containers.some((container) => container !== undefined && (container.planApproved === false || container.approved === false || container.isApproved === false));
  if (planNotApproved) { throw makeError('PLAN_NOT_APPROVED', 'the plan for the validated request is not approved'); }
  const budgetCapped = containers.some((container) => {
    if (!container) { return false; }
    if (container.budgetCapReached === true || container.budgetExceeded === true) { return true; }
    const budget = asRecord(container.budget);
    return budget !== undefined && (budget.capReached === true || budget.exceeded === true || budget.budgetCapReached === true);
  });
  if (budgetCapped) { throw makeError('BUDGET_CAP_REACHED', 'the budget cap has been reached for the validated request'); }
  const findText = (keys: string[]): string | undefined => { for (const container of containers) { if (!container) { continue; } for (const key of keys) { const value = container[key]; if (isText(value)) { return value; } } } return undefined; };
  let title = findText(['title', 'trackerTitle', 'buildItemTitle', 'itemTitle', 'name', 'summary', 'subject']);
  if (!title) { const fallbackId = findText(['requestId', 'id', 'buildItemId', 'trackerBuildItemId']); title = fallbackId ? 'Build item ' + fallbackId : undefined; }
  if (!title) { throw makeError('PLAN_NOT_APPROVED', 'validated-request title is required'); }
  const body = findText(['body', 'trackerBody', 'buildItemBody', 'description', 'details']);
  const trackerRequest: Record<string, unknown> = { title: title };
  if (body) { trackerRequest.body = body; }
  let reply: Record<string, unknown>;
  try {
    reply = await deps['tracker-check-add']('check-add', trackerRequest);
  } catch (cause) {
    const causeCode = cause !== null && typeof cause === 'object' && 'code' in cause ? String((cause as { code?: unknown }).code ?? '') : '';
    if (allowedErrors.includes(causeCode)) { if (cause instanceof Error) { throw cause; } throw makeError(causeCode, 'tracker-check-add failed'); }
    const message = cause instanceof Error && cause.message ? cause.message : 'tracker-check-add failed';
    throw makeError('HOST_UNAVAILABLE', message);
  }
  if (!reply || typeof reply !== 'object') { throw makeError('HOST_UNAVAILABLE', 'tracker-check-add returned an invalid reply'); }
  if (reply.ok === false) { throw makeError('RECEIPT_EXISTS', 'a receipt already exists for the tracker build item'); }
  const itemId = reply.id ?? reply.trackerBuildItemId;
  if (itemId === undefined || itemId === null || (typeof itemId === 'string' && itemId.trim().length === 0)) { throw makeError('HOST_UNAVAILABLE', 'tracker-check-add did not return a tracker build item id'); }
  return { 'tracker-build-item': { id: itemId, ok: true, title: title } };
}