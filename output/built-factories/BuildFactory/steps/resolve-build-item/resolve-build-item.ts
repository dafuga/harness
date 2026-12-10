export async function executeResolveBuildItem(input: Record<string, unknown>, deps: { 'tracker-check-add': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    throw error;
  };
  let raw: unknown = input;
  if (input && typeof input === 'object') {
    if ('validated-request' in input) {
      raw = input['validated-request'];
    } else if ('validatedRequest' in input) {
      raw = input['validatedRequest'];
    } else if ('validated_request' in input) {
      raw = input['validated_request'];
    }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    fail('PLAN_NOT_APPROVED', 'validated-request is missing');
  }
  const request = raw as Record<string, unknown>;
  if (request['planApproved'] === false || request['approved'] === false) {
    fail('PLAN_NOT_APPROVED', 'plan is not approved');
  }
  if (request['planApproved'] !== true && request['approved'] !== true) {
    fail('PLAN_NOT_APPROVED', 'plan is not approved');
  }
  const titleValue = request['title'];
  if (typeof titleValue !== 'string' || titleValue.trim().length === 0) {
    fail('PLAN_NOT_APPROVED', 'validated-request title is missing');
  }
  const title = (titleValue as string).trim();
  if (request['receiptExists'] === true || request['hasReceipt'] === true || request['status'] === 'receipt-exists') {
    fail('RECEIPT_EXISTS', 'receipt already exists for tracker build item');
  }
  if (typeof request['receiptId'] === 'string' && (request['receiptId'] as string).length > 0) {
    fail('RECEIPT_EXISTS', 'receipt already exists for tracker build item');
  }
  const items: string[] = [];
  const collect = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const entry of value) {
        if (typeof entry === 'string' && entry.trim().length > 0 && items.indexOf(entry.trim()) < 0) {
          items.push(entry.trim());
        }
      }
    }
  };
  collect(request['items']);
  collect(request['inventory']);
  const bodyParts: string[] = [];
  if (typeof request['planId'] === 'string' && (request['planId'] as string).trim().length > 0) {
    bodyParts.push('Plan ' + (request['planId'] as string).trim());
  }
  if (typeof request['id'] === 'string' && (request['id'] as string).trim().length > 0) {
    bodyParts.push('Build ' + (request['id'] as string).trim());
  }
  if (items.length > 0) {
    bodyParts.push('Items ' + items.join(', '));
  }
  const body = bodyParts.length > 0 ? bodyParts.join(': ') : 'Resolve tracker build item for ' + title;
  const tracker = deps ? deps['tracker-check-add'] : undefined;
  if (typeof tracker !== 'function') {
    fail('HOST_UNAVAILABLE', 'tracker-check-add unavailable');
  }
  const trackerFn = tracker as (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  let reply: Record<string, unknown> = {};
  try {
    reply = await trackerFn('add', { title: title, body: body });
  } catch (caught) {
    const allowed = ['PLAN_NOT_APPROVED', 'RECEIPT_EXISTS', 'BUDGET_CAP_REACHED', 'REGISTRY_SETTLE_FAILED', 'HOST_UNAVAILABLE', 'PAGE_TEST_FAILED', 'PUSH_REJECTED'];
    let code = '';
    if (caught && typeof caught === 'object' && 'code' in caught) {
      const value = (caught as Record<string, unknown>)['code'];
      if (typeof value === 'string') {
        code = value;
      }
    }
    if (code.length === 0 && caught instanceof Error && allowed.indexOf(caught.message) >= 0) {
      code = caught.message;
    }
    if (allowed.indexOf(code) >= 0) {
      fail(code, caught instanceof Error ? caught.message : code);
    }
    fail('HOST_UNAVAILABLE', caught instanceof Error ? caught.message : 'tracker-check-add unavailable');
  }
  if (!reply || typeof reply !== 'object') {
    fail('HOST_UNAVAILABLE', 'tracker-check-add unavailable');
  }
  if (reply['ok'] === false) {
    fail('RECEIPT_EXISTS', 'receipt already exists for tracker build item');
  }
  const idValue = reply['id'];
  let trackerId = '';
  if (typeof idValue === 'string' && idValue.trim().length > 0) {
    trackerId = idValue.trim();
  } else if (typeof idValue === 'number') {
    trackerId = String(idValue);
  }
  if (trackerId.length === 0) {
    fail('HOST_UNAVAILABLE', 'tracker-check-add unavailable');
  }
  const trackerBuildItem: Record<string, unknown> = { id: trackerId, title: title };
  if (typeof request['planId'] === 'string' && (request['planId'] as string).trim().length > 0) {
    trackerBuildItem['planId'] = (request['planId'] as string).trim();
  }
  if (typeof request['id'] === 'string' && (request['id'] as string).trim().length > 0) {
    trackerBuildItem['buildId'] = (request['id'] as string).trim();
  }
  return { 'tracker-build-item': trackerBuildItem };
}