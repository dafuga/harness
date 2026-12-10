const ALLOWED_CODES: ReadonlySet<string> = new Set([
  'PLAN_NOT_APPROVED',
  'RECEIPT_EXISTS',
  'BUDGET_CAP_REACHED',
  'REGISTRY_SETTLE_FAILED',
  'HOST_UNAVAILABLE',
  'PAGE_TEST_FAILED',
  'PUSH_REJECTED',
]);

function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function textValue(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function statusApproval(value: unknown): boolean | undefined {
  const status = textValue(value);
  if (!status) return undefined;
  const normalized = status.toLowerCase();
  if (normalized === 'approved' || normalized === 'accepted' || normalized === 'passed') return true;
  if (normalized === 'pending' || normalized === 'denied' || normalized === 'rejected' || normalized === 'draft' || normalized === 'unapproved' || normalized === 'not approved' || normalized === 'not_approved' || normalized === 'not-approved' || normalized === 'awaiting approval') return false;
  return undefined;
}

function approvalFromRecord(record: Record<string, unknown>): boolean | undefined {
  if (typeof record['approved'] === 'boolean') return record['approved'] as boolean;
  const byStatus = statusApproval(record['status']);
  if (byStatus !== undefined) return byStatus;
  const byState = statusApproval(record['state']);
  if (byState !== undefined) return byState;
  return undefined;
}

function explicitApproval(br: Record<string, unknown>): boolean | undefined {
  if (typeof br['planApproved'] === 'boolean') return br['planApproved'] as boolean;
  if (typeof br['approved'] === 'boolean') return br['approved'] as boolean;
  if (typeof br['approvalApproved'] === 'boolean') return br['approvalApproved'] as boolean;
  const planStatusValue = statusApproval(br['planStatus']);
  if (planStatusValue !== undefined) return planStatusValue;
  const approvalStatusValue = statusApproval(br['approvalStatus']);
  if (approvalStatusValue !== undefined) return approvalStatusValue;
  if (typeof br['approval'] === 'boolean') return br['approval'] as boolean;
  if (isRecord(br['approval'])) {
    const approvalRecord = br['approval'] as Record<string, unknown>;
    const approvalValue = approvalFromRecord(approvalRecord);
    if (approvalValue !== undefined) return approvalValue;
  }
  if (isRecord(br['plan'])) {
    const planRecord = br['plan'] as Record<string, unknown>;
    const planValue = approvalFromRecord(planRecord);
    if (planValue !== undefined) return planValue;
    const nestedPlanStatus = statusApproval(planRecord['planStatus']);
    if (nestedPlanStatus !== undefined) return nestedPlanStatus;
  }
  if (typeof br['plan'] === 'string') {
    const planTextApproval = statusApproval(br['plan']);
    if (planTextApproval !== undefined) return planTextApproval;
  }
  return approvalFromRecord(br);
}

function hasPlanField(br: Record<string, unknown>): boolean {
  if (br['plan'] === undefined || br['plan'] === null) return false;
  if (typeof br['plan'] === 'string') return textValue(br['plan']) !== undefined;
  return true;
}

function fromCandidate(value: unknown): string | boolean | undefined {
  if (value === true) return true;
  const text = textValue(value);
  if (!text) return undefined;
  const lower = text.toLowerCase();
  if (lower === 'null' || lower === 'none') return undefined;
  return text;
}

function detectFrom(br: Record<string, unknown>, input: Record<string, unknown>): { hasFrom: boolean; value: string | boolean | null } {
  const keys = ['from', '--from', 'fromStage', 'resumeFrom', 'startFrom', 'fromStep', 'startStage'];
  for (const key of keys) {
    const found = fromCandidate(br[key]);
    if (found !== undefined) return { hasFrom: true, value: found };
  }
  for (const key of keys) {
    const found = fromCandidate(input[key]);
    if (found !== undefined) return { hasFrom: true, value: found };
  }
  if (isRecord(br['flags'])) {
    const flagsRecord = br['flags'] as Record<string, unknown>;
    for (const key of keys) {
      const found = fromCandidate(flagsRecord[key]);
      if (found !== undefined) return { hasFrom: true, value: found };
    }
  }
  const argSources: unknown[] = [br['args'], br['argv'], br['arguments'], input['args'], input['argv']];
  for (const source of argSources) {
    if (!Array.isArray(source)) continue;
    for (let i = 0; i < source.length; i++) {
      const entry = textValue(source[i]);
      if (!entry) continue;
      if (entry === '--from') {
        const next = textValue(source[i + 1]);
        return { hasFrom: true, value: next ?? true };
      }
      if (entry.startsWith('--from=')) {
        const inline = textValue(entry.slice('--from='.length));
        return { hasFrom: true, value: inline ?? true };
      }
    }
  }
  const cliSources: unknown[] = [br['cli'], br['command'], input['cli'], input['command']];
  for (const source of cliSources) {
    const text = textValue(source);
    if (text && text.includes('--from')) return { hasFrom: true, value: true };
  }
  return { hasFrom: false, value: null };
}

function pickItem(br: Record<string, unknown>): string {
  const keys = ['item', 'trackerItem', 'trackerId', 'inventoryItem', 'id', 'requestId', 'buildId'];
  for (const key of keys) {
    const found = textValue(br[key]);
    if (found) return found;
  }
  const inventoryValue = br['inventory'];
  if (Array.isArray(inventoryValue) && inventoryValue.length > 0) {
    const first = inventoryValue[0];
    if (typeof first === 'string') {
      const found = textValue(first);
      if (found) return found;
    }
    if (isRecord(first)) {
      const firstRecord = first as Record<string, unknown>;
      const found = textValue(firstRecord['item']) ?? textValue(firstRecord['id']) ?? textValue(firstRecord['path']);
      if (found) return found;
    }
  }
  if (typeof br['plan'] === 'string') {
    const found = textValue(br['plan']);
    if (found) return found;
  }
  if (isRecord(br['plan'])) {
    const planRecord = br['plan'] as Record<string, unknown>;
    const found = textValue(planRecord['item']) ?? textValue(planRecord['id']);
    if (found) return found;
  }
  return 'build-request';
}

function normalizeInventory(br: Record<string, unknown>): unknown[] {
  const inventoryValue = br['inventory'];
  if (Array.isArray(inventoryValue)) return inventoryValue;
  if (typeof inventoryValue === 'string') {
    const found = textValue(inventoryValue);
    return found ? [found] : [];
  }
  if (isRecord(inventoryValue)) return [inventoryValue];
  return [];
}

export async function executeValidateRequest(input: Record<string, unknown>, deps: { 'tracker-read': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  let br: Record<string, unknown> | undefined;
  const wrappedKeys = ['build-request', 'buildRequest', 'build_request', 'request'];
  for (const key of wrappedKeys) {
    if (isRecord(input[key])) {
      br = input[key] as Record<string, unknown>;
      break;
    }
  }
  if (!br) {
    if (isRecord(input['plan']) || typeof input['plan'] === 'string' || typeof input['item'] === 'string' || typeof input['title'] === 'string' || typeof input['planApproved'] === 'boolean' || Array.isArray(input['inventory'])) {
      br = input;
    }
  }
  if (!br) fail('PLAN_NOT_APPROVED', 'build-request is missing');
  const request = br as Record<string, unknown>;
  if (request['receiptExists'] === true || request['hasReceipt'] === true || request['receipt'] === true) fail('RECEIPT_EXISTS', 'receipt already exists for this build-request');
  if (request['budgetExceeded'] === true || request['budgetCapReached'] === true) fail('BUDGET_CAP_REACHED', 'budget cap reached for this build-request');
  const capValue = typeof request['budgetCap'] === 'number' ? (request['budgetCap'] as number) : (typeof request['budgetLimit'] === 'number' ? (request['budgetLimit'] as number) : undefined);
  const costValue = typeof request['estimatedCost'] === 'number' ? (request['estimatedCost'] as number) : (typeof request['cost'] === 'number' ? (request['cost'] as number) : (typeof request['estimatedBudget'] === 'number' ? (request['estimatedBudget'] as number) : undefined));
  if (capValue !== undefined && costValue !== undefined && costValue > capValue) fail('BUDGET_CAP_REACHED', 'budget cap reached for this build-request');
  const fromInfo = detectFrom(request, input);
  const hasFrom = fromInfo.hasFrom;
  const approval = explicitApproval(request);
  if (!hasFrom && approval === false) fail('PLAN_NOT_APPROVED', 'plan is not approved');
  if (!hasFrom && approval === undefined && !hasPlanField(request)) fail('PLAN_NOT_APPROVED', 'plan is not approved');
  const trackerRead = deps['tracker-read'];
  if (typeof trackerRead !== 'function') fail('HOST_UNAVAILABLE', 'tracker-read is unavailable');
  const item = pickItem(request);
  const trackerRequest: Record<string, unknown> = { item };
  let result: Record<string, unknown> = {};
  try {
    result = await trackerRead('read', trackerRequest);
  } catch (caught) {
    let mappedCode = 'HOST_UNAVAILABLE';
    if (caught && typeof caught === 'object' && 'code' in caught) {
      const caughtCode = (caught as { code?: unknown }).code;
      if (typeof caughtCode === 'string' && ALLOWED_CODES.has(caughtCode)) mappedCode = caughtCode;
    }
    fail(mappedCode, 'tracker-read failed while validating inventory');
  }
  if (!isRecord(result)) fail('HOST_UNAVAILABLE', 'tracker-read returned no inventory content');
  const content = typeof result['content'] === 'string' ? (result['content'] as string) : '';
  if (content.trim().length === 0) fail('HOST_UNAVAILABLE', 'tracker-read returned empty inventory content');
  if (!hasFrom) {
    const lowerContent = content.toLowerCase();
    const deniedPhrases = ['not approved', 'unapproved', 'pending approval', 'awaiting approval', 'approval denied', 'plan denied'];
    for (const phrase of deniedPhrases) {
      if (lowerContent.includes(phrase)) fail('PLAN_NOT_APPROVED', 'plan is not approved');
    }
  }
  const inventory = normalizeInventory(request);
  const validatedRequest: Record<string, unknown> = {
    id: textValue(request['id']) ?? item,
    item,
    title: typeof request['title'] === 'string' ? request['title'] : null,
    plan: request['plan'] ?? null,
    planApproved: true,
    approved: true,
    planStatus: hasFrom && approval === false ? 'waived' : 'approved',
    from: fromInfo.value,
    inventory,
    inventoryValidated: true,
    status: 'validated',
    valid: true,
  };
  if (Array.isArray(request['args'])) validatedRequest['args'] = request['args'];
  return { 'validated-request': validatedRequest };
}
