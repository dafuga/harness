function failWith(code: string, detail?: string): never {
  const error = new Error(code) as Error & { code: string; detail?: string };
  error.code = code;
  if (detail) {
    error.detail = detail;
  }
  throw error;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function isUsable(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  if (typeof value === 'string') {
    return value.trim().length > 0;
  }
  if (isRecord(value)) {
    return Object.keys(value).length > 0;
  }
  return false;
}
function isUsableInventory(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.length > 0 && value.some((entry) => (isRecord(entry) && Object.keys(entry).length > 0) || (typeof entry === 'string' && entry.trim().length > 0));
  }
  return isUsable(value);
}
function normalized(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}
function hasNotApprovedFlag(record: Record<string, unknown>): boolean {
  const booleanKeys = ['approved', 'design-approved', 'designApproved', 'is-approved', 'isApproved'];
  for (const key of booleanKeys) {
    if (record[key] === false) {
      return true;
    }
  }
  const statusKeys = ['approval-status', 'approvalStatus', 'design-status', 'designStatus', 'status'];
  const refusedStatuses = ['not-approved', 'not approved', 'not_approved', 'unapproved', 'awaiting-approval', 'pending-approval', 'rejected', 'denied', 'refused'];
  for (const key of statusKeys) {
    if (refusedStatuses.includes(normalized(record[key]))) {
      return true;
    }
  }
  return false;
}
export async function executeInferData(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    failWith('INVALID_INPUTS', 'input must be an object');
  }
  const captures = input['artboard-captures'];
  const libraryIndex = input['shared-library-index'];
  if (!isUsable(captures) || !isUsable(libraryIndex)) {
    failWith('INVALID_INPUTS', 'artboard-captures and shared-library-index are required and must be non-empty');
  }
  const approvalCandidates: unknown[] = [input];
  if (isRecord(captures)) {
    approvalCandidates.push(captures);
  }
  if (Array.isArray(captures)) {
    for (const entry of captures) {
      approvalCandidates.push(entry);
    }
  }
  for (const candidate of approvalCandidates) {
    if (isRecord(candidate) && hasNotApprovedFlag(candidate)) {
      failWith('DESIGN_NOT_APPROVED', 'design approval is required before inference');
    }
  }
  if (!deps || typeof deps.model !== 'function') {
    failWith('INVALID_INPUTS', 'model dependency is required');
  }
  const facts: Record<string, unknown> = {};
  for (const key of Object.keys(input)) {
    if (key !== '$model') {
      facts[key] = input[key];
    }
  }
  const reply: unknown = await deps.model({
    prompt: 'Build a text-only DOM element inventory of the design. Use artboard-captures as the source of visible elements and text and shared-library-index to recognise shared components. Return element-inventory as a non-empty array of elements in reading order with tag, role, text, selector, artboardId and matched sharedComponent when known. Include landmarks, headings, navigation, forms, labels, inputs, buttons and links. Do not invent elements that are absent from the captures.',
    facts,
  });
  if (!isRecord(reply)) {
    failWith('VALIDATION_FAILED', 'model reply must be an object');
  }
  const replyRecord = reply as Record<string, unknown>;
  const refusalTexts: string[] = [];
  let refused = replyRecord['refused'] === true || replyRecord['refuse'] === true;
  for (const key of ['status', 'state', 'outcome', 'action']) {
    const value = normalized(replyRecord[key]);
    if (value) {
      refusalTexts.push(value);
    }
    if (value === 'refused' || value === 'rejected' || value === 'denied' || value === 'failed' || value === 'error') {
      refused = true;
    }
  }
  for (const key of ['reason', 'message', 'detail']) {
    const value = normalized(replyRecord[key]);
    if (value) {
      refusalTexts.push(value);
    }
  }
  const errorValue = replyRecord['error'];
  if (typeof errorValue === 'string' && errorValue.trim().length > 0) {
    refused = true;
    refusalTexts.push(errorValue.trim().toLowerCase());
  } else if (isRecord(errorValue)) {
    refused = true;
    for (const key of ['code', 'message', 'reason']) {
      const value = normalized(errorValue[key]);
      if (value) {
        refusalTexts.push(value);
      }
    }
    if (refusalTexts.length === 0) {
      refusalTexts.push('error');
    }
  }
  if (refused) {
    const combined = refusalTexts.join(' ');
    if (combined.includes('approv')) {
      failWith('DESIGN_NOT_APPROVED', 'model refused because the design is not approved');
    }
    failWith('VALIDATION_FAILED', 'model refused the action');
  }
  let source: Record<string, unknown> = replyRecord;
  if (!Object.prototype.hasOwnProperty.call(source, 'element-inventory')) {
    for (const key of ['outputs', 'output', 'data', 'result', 'results', 'response']) {
      const nested = replyRecord[key];
      if (isRecord(nested) && Object.prototype.hasOwnProperty.call(nested, 'element-inventory')) {
        source = nested;
        break;
      }
    }
  }
  if (!Object.prototype.hasOwnProperty.call(source, 'element-inventory')) {
    failWith('VALIDATION_FAILED', 'model reply is missing element-inventory');
  }
  const inventory = source['element-inventory'];
  if (!isUsableInventory(inventory)) {
    failWith('VALIDATION_FAILED', 'element-inventory must be a non-empty array, object or text value');
  }
  return { 'element-inventory': inventory };
}