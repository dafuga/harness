export async function executeValidateRequest(input: Record<string, unknown>, deps: { 'tracker-read': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  function fail(code: string, message: string): never {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    throw error;
  }
  function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
  function text(value: unknown): string {
    if (typeof value === 'string') return value.trim();
    if (typeof value === 'number') return String(value);
    return '';
  }
  function approvalFromText(value: string): boolean | null {
    const normalized = value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/  +/g, ' ').trim();
    const padded = ' ' + normalized + ' ';
    if (padded.includes(' not approved ') || padded.includes(' unapproved ') || padded.includes(' pending approval ') || padded.includes(' awaiting approval ') || padded.includes(' approval pending ') || padded.includes(' approved false ') || padded.includes(' status pending ') || padded.includes(' status draft ') || padded.includes(' status rejected ')) return false;
    if (padded.includes(' approved true ') || padded.includes(' status approved ') || padded.includes(' plan approved ')) return true;
    if (padded.includes(' approved ')) return true;
    if (padded.includes(' pending ') || padded.includes(' draft ') || padded.includes(' rejected ')) return false;
    return null;
  }
  function fromValue(source: Record<string, unknown>): string {
    const keys = ['--from', 'from', 'resumeFrom', 'startFrom', 'fromCheckpoint', 'resumeFromCheckpoint'];
    for (const key of keys) {
      const raw = source[key];
      if (raw === true) return 'true';
      const value = text(raw);
      if (value) return value;
    }
    const nestedKeys = ['flags', 'options'];
    for (const key of nestedKeys) {
      const nested = source[key];
      if (isRecord(nested)) {
        const value = fromValue(nested);
        if (value) return value;
      }
    }
    const listKeys = ['args', 'argv', 'arguments'];
    for (const key of listKeys) {
      const list = source[key];
      if (Array.isArray(list)) {
        for (let index = 0; index < list.length; index += 1) {
          const token = text(list[index]);
          if (token === '--from' && index + 1 < list.length) {
            const next = text(list[index + 1]);
            if (next) return next;
          }
          if (token.startsWith('--from=')) {
            const value = token.slice('--from='.length).trim();
            if (value) return value;
          }
        }
      } else if (isRecord(list)) {
        const value = fromValue(list);
        if (value) return value;
      }
    }
    const command = text(source['command']);
    if (command) {
      const parts = command.split(/\s+/).filter((part) => part.length > 0);
      for (let index = 0; index < parts.length; index += 1) {
        if (parts[index] === '--from' && index + 1 < parts.length) return parts[index + 1];
        if (parts[index].startsWith('--from=')) return parts[index].slice('--from='.length);
      }
    }
    return '';
  }
  function planIdFrom(source: Record<string, unknown>): string {
    const directKeys = ['planId', 'planItem', 'plan_id', 'planRef', 'plan-id'];
    for (const key of directKeys) {
      const value = text(source[key]);
      if (value) return value;
    }
    const plan = source['plan'];
    if (typeof plan === 'string') return plan.trim();
    if (isRecord(plan)) {
      const keys = ['id', 'item', 'planId', 'ref', 'key'];
      for (const key of keys) {
        const value = text(plan[key]);
        if (value) return value;
      }
    }
    return '';
  }
  function explicitApproval(source: Record<string, unknown>): boolean | null {
    if (typeof source['planApproved'] === 'boolean') return source['planApproved'] as boolean;
    if (typeof source['approved'] === 'boolean') return source['approved'] as boolean;
    const plan = source['plan'];
    if (isRecord(plan)) {
      if (typeof plan['approved'] === 'boolean') return plan['approved'] as boolean;
      if (typeof plan['planApproved'] === 'boolean') return plan['planApproved'] as boolean;
      const status = text(plan['status']) || text(plan['state']) || text(plan['approval']);
      if (status) {
        const parsed = approvalFromText(status);
        if (parsed !== null) return parsed;
      }
      const content = text(plan['content']);
      if (content) {
        const parsed = approvalFromText(content);
        if (parsed !== null) return parsed;
      }
    }
    const statusKeys = ['planStatus', 'approvalStatus', 'approval'];
    for (const key of statusKeys) {
      const value = text(source[key]);
      if (value) {
        const parsed = approvalFromText(value);
        if (parsed !== null) return parsed;
      }
    }
    const topStatus = text(source['status']);
    if (topStatus) {
      const parsed = approvalFromText(topStatus);
      if (parsed !== null) return parsed;
    }
    const planContent = text(source['planContent']);
    if (planContent) return approvalFromText(planContent);
    return null;
  }
  if (!isRecord(input)) { fail('PLAN_NOT_APPROVED', 'build-request is missing'); }
  const rawRequest = input['build-request'] !== undefined ? input['build-request'] : (input['buildRequest'] !== undefined ? input['buildRequest'] : input['build_request']);
  let request: Record<string, unknown> | null = isRecord(rawRequest) ? rawRequest : null;
  if (!request && typeof rawRequest === 'string' && rawRequest.trim()) { request = { planId: rawRequest.trim(), command: rawRequest.trim() }; }
  if (!request) {
    if (text(input['planId']) || text(input['plan']) || text(input['item']) || Array.isArray(input['inventory']) || Array.isArray(input['items'])) { request = input; } else { fail('PLAN_NOT_APPROVED', 'build-request is missing'); }
  }
  const req: Record<string, unknown> = request as Record<string, unknown>;
  let from = fromValue(req);
  if (!from) from = fromValue(input);
  const planId = planIdFrom(req);
  const approval = explicitApproval(req);
  let trackerItem = '';
  if (!from && approval === false) { fail('PLAN_NOT_APPROVED', 'plan is not approved'); }
  if (!from && approval === null) {
    trackerItem = planId || text(req['item']) || text(req['trackerItem']) || text(req['id']) || text(req['requestId']);
    if (!trackerItem) { fail('PLAN_NOT_APPROVED', 'an approved plan must be present when --from is not given'); }
    const reader = deps ? deps['tracker-read'] : undefined;
    if (typeof reader !== 'function') { fail('HOST_UNAVAILABLE', 'tracker-read is unavailable'); }
    let reply: Record<string, unknown> = {};
    try {
      reply = await reader('read', { item: trackerItem });
    } catch (caught) {
      const codeValue = (caught as { code?: unknown } | null | undefined)?.code;
      const allowed = ['PLAN_NOT_APPROVED', 'RECEIPT_EXISTS', 'BUDGET_CAP_REACHED', 'REGISTRY_SETTLE_FAILED', 'HOST_UNAVAILABLE', 'PAGE_TEST_FAILED', 'PUSH_REJECTED'];
      if (typeof codeValue === 'string' && allowed.includes(codeValue)) { fail(codeValue, 'tracker-read failed'); }
      fail('HOST_UNAVAILABLE', 'tracker-read failed');
    }
    const contentRaw = reply['content'];
    const content = typeof contentRaw === 'string' ? contentRaw : (contentRaw !== undefined && contentRaw !== null ? JSON.stringify(contentRaw) : '');
    if (!content.trim()) { fail('PLAN_NOT_APPROVED', 'an approved plan could not be confirmed'); }
    if (approvalFromText(content) !== true) { fail('PLAN_NOT_APPROVED', 'plan is not approved'); }
  } else if (!from && approval === true) {
    trackerItem = planId || text(req['item']) || text(req['id']) || text(req['requestId']);
  }
  const inventoryRaw = req['inventory'] !== undefined ? req['inventory'] : (req['items'] !== undefined ? req['items'] : (req['inventoryItems'] !== undefined ? req['inventoryItems'] : req['inventory-items']));
  const inventory: string[] = [];
  if (inventoryRaw !== undefined && inventoryRaw !== null) {
    if (!Array.isArray(inventoryRaw)) { fail('HOST_UNAVAILABLE', 'inventory must be a list'); }
    for (const entry of inventoryRaw) {
      let value = '';
      if (typeof entry === 'string') value = entry.trim();
      else if (isRecord(entry)) value = text(entry['id']) || text(entry['item']) || text(entry['key']) || text(entry['name']);
      else if (typeof entry === 'number') value = String(entry);
      if (!value) { fail('HOST_UNAVAILABLE', 'inventory entry is missing an identifier'); }
      if (!inventory.includes(value)) inventory.push(value);
    }
  }
  const requestId = text(req['id']) || text(req['requestId']) || text(req['request_id']) || trackerItem || planId;
  const title = text(req['title']) || text(req['summary']) || text(req['name']);
  const validated: Record<string, unknown> = {};
  for (const key of Object.keys(req)) { validated[key] = req[key]; }
  if (requestId) validated['id'] = requestId;
  if (title) validated['title'] = title;
  validated['planId'] = planId || trackerItem || null;
  validated['approved'] = true;
  validated['planApproved'] = true;
  validated['from'] = from ? from : null;
  validated['inventory'] = inventory;
  validated['items'] = inventory;
  validated['status'] = 'validated';
  return { 'validated-request': validated };
}