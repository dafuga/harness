function makeCodedError(code: string, message: string): Error & { code: string } {
  const error = new Error(code + ': ' + message) as Error & { code: string };
  error.code = code;
  return error;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function isNonEmptyText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}
function hasContent(value: unknown): boolean {
  if (isNonEmptyText(value)) {
    return true;
  }
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  if (isRecord(value)) {
    return Object.keys(value).length > 0;
  }
  return false;
}
function isValidPartCrops(value: unknown): boolean {
  if (isNonEmptyText(value)) {
    return true;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return false;
    }
    for (const item of value) {
      if (isNonEmptyText(item)) {
        continue;
      }
      if (isRecord(item) && Object.keys(item).length > 0) {
        continue;
      }
      if (Array.isArray(item) && item.length > 0) {
        continue;
      }
      return false;
    }
    return true;
  }
  if (isRecord(value)) {
    return Object.keys(value).length > 0;
  }
  return false;
}
function isRefusalReply(reply: Record<string, unknown>): boolean {
  if (reply['refused'] === true || reply['ok'] === false) {
    return true;
  }
  const labelValues = [reply['status'], reply['action']];
  for (const labelValue of labelValues) {
    if (typeof labelValue === 'string') {
      const labelText = labelValue.trim().toLowerCase();
      if (labelText === 'refused' || labelText === 'refusal' || labelText === 'rejected' || labelText === 'denied') {
        return true;
      }
    }
  }
  const errorValue = reply['error'];
  if (isNonEmptyText(errorValue) || isRecord(errorValue) || Array.isArray(errorValue)) {
    return true;
  }
  const sheetReview = reply['sheet-review'];
  if (isNonEmptyText(sheetReview)) {
    const text = sheetReview.trim().toLowerCase();
    const prefixes = ['refused', 'refusal', 'i cannot', 'i can not', 'unable to review', 'unable to perform', 'cannot review'];
    for (const prefix of prefixes) {
      if (text.startsWith(prefix)) {
        return true;
      }
    }
  }
  if (isRecord(sheetReview) && sheetReview['refused'] === true) {
    return true;
  }
  return false;
}
export async function executeReviewPartsSheet(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    throw makeCodedError('INVALID_INPUTS', 'input must be an object with plan.txt, plan.md, and part-crops');
  }
  const planTxt = input['plan.txt'];
  const planMd = input['plan.md'];
  const partCrops = input['part-crops'];
  if (!isNonEmptyText(planTxt)) {
    throw makeCodedError('INVALID_INPUTS', 'plan.txt must be a non-empty string');
  }
  if (!isNonEmptyText(planMd)) {
    throw makeCodedError('INVALID_INPUTS', 'plan.md must be a non-empty string');
  }
  if (!isValidPartCrops(partCrops)) {
    throw makeCodedError('INVALID_INPUTS', 'part-crops must be a non-empty string, list, or object');
  }
  if (!deps || typeof deps.model !== 'function') {
    throw makeCodedError('VALIDATION_FAILED', 'model access is unavailable');
  }
  const facts: Record<string, unknown> = { 'plan.txt': planTxt, 'plan.md': planMd, 'part-crops': partCrops };
  const prompt = [
    'Review the generated parts sheet against the plan.',
    'Use plan.txt and plan.md as the plan source of truth and part-crops as the cropped part evidence.',
    'Check part names, quantities, dimensions, materials, and ordering in the generated parts sheet against the plan.',
    'List matching items, discrepancies, missing parts, extra parts, and correction suggestions.',
    'Return sheet-review as the review result.'
  ].join('\n');
  const reply: unknown = await deps.model({ prompt: prompt, facts: facts });
  if (!isRecord(reply)) {
    throw makeCodedError('VALIDATION_FAILED', 'model reply must be an object containing sheet-review');
  }
  if (isRefusalReply(reply)) {
    throw makeCodedError('VALIDATION_FAILED', 'model reply refused the review action');
  }
  const sheetReview = reply['sheet-review'];
  if (!hasContent(sheetReview)) {
    throw makeCodedError('VALIDATION_FAILED', 'model reply must contain a non-empty sheet-review');
  }
  const output: Record<string, unknown> = { 'sheet-review': sheetReview };
  return output;
}