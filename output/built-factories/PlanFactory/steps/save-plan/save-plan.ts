const NL = String.fromCharCode(10);
const ALLOWED_CODES: string[] = ['INVALID_INPUTS', 'DESIGN_NOT_APPROVED', 'VALIDATION_FAILED', 'BUDGET_CAP_REACHED', 'LOCAL_WRITE_FAILED'];
function makeError(code: string, message: string): Error & { code: string } {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}
function fail(code: string, message: string): never {
  throw makeError(code, message);
}
function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}
function textField(rec: Record<string, unknown> | null, keys: string[]): string | undefined {
  if (!rec) return undefined;
  for (const key of keys) {
    const value = rec[key];
    if (typeof value === 'string' && value.trim().length > 0) return value;
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return undefined;
}
function numericField(rec: Record<string, unknown> | null, keys: string[]): number | undefined {
  if (!rec) return undefined;
  for (const key of keys) {
    const value = rec[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
  }
  return undefined;
}
function isUsable(value: unknown): boolean {
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0 && value.every((item) => isUsable(item));
  const rec = asRecord(value);
  if (rec) return Object.keys(rec).length > 0;
  return false;
}
function describeValue(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map((item) => describeValue(item)).filter((part) => part.length > 0).join(', ');
  const rec = asRecord(value);
  if (rec) return JSON.stringify(rec);
  if (value === null || value === undefined) return '';
  return String(value);
}
function describeItem(item: unknown): string {
  if (typeof item === 'string') return item;
  const rec = asRecord(item);
  if (!rec) return describeValue(item);
  const parts: string[] = [];
  const add = (value: string | undefined): void => {
    if (value && parts.indexOf(value) === -1) parts.push(value);
  };
  add(textField(rec, ['id']));
  add(textField(rec, ['name']));
  add(textField(rec, ['title']));
  add(textField(rec, ['label']));
  const location = textField(rec, ['path', 'source', 'file']);
  if (location) add('(' + location + ')');
  const status = textField(rec, ['status']);
  if (status) add('[' + status + ']');
  if (parts.length > 0) return parts.join(' ');
  return JSON.stringify(rec);
}
function bulletList(items: unknown[]): string {
  if (items.length === 0) return '- none';
  return items.map((item) => '- ' + describeItem(item)).join(NL);
}
function describeClassification(value: unknown): string {
  if (typeof value === 'string') return '- ' + value;
  if (Array.isArray(value)) return bulletList(value);
  const rec = asRecord(value);
  if (rec) {
    const lines: string[] = [];
    for (const key of Object.keys(rec)) {
      lines.push('- ' + key + ': ' + describeValue(rec[key]));
    }
    return lines.join(NL);
  }
  return '- ' + describeValue(value);
}
function identifierOf(item: unknown): string | undefined {
  if (typeof item === 'string') return item;
  const rec = asRecord(item);
  if (!rec) return undefined;
  return textField(rec, ['id', 'name', 'path', 'source']);
}
function locationOf(item: unknown): string | undefined {
  const rec = asRecord(item);
  if (!rec) return undefined;
  return textField(rec, ['path', 'source', 'file']);
}
function assertNoDuplicates(values: string[], label: string): void {
  const seen: string[] = [];
  for (const value of values) {
    if (seen.indexOf(value) !== -1) fail('VALIDATION_FAILED', 'Duplicate ' + label + ': ' + value);
    seen.push(value);
  }
}
function errorCode(err: unknown): string | undefined {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const code = (err as { code: unknown }).code;
    if (typeof code === 'string' && code.length > 0) return code;
  }
  return undefined;
}
function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  return 'unknown error';
}
function takeInput(input: Record<string, unknown>, key: string): unknown {
  if (!(key in input)) fail('INVALID_INPUTS', 'Missing input: ' + key);
  const value = input[key];
  if (value === undefined || value === null) fail('INVALID_INPUTS', 'Missing input: ' + key);
  return value;
}
function checkDeclaredApproval(value: unknown, label: string): void {
  const rec = asRecord(value);
  if (!rec) return;
  if (rec['approved'] === false || rec['isApproved'] === false || rec['designApproved'] === false) {
    fail('DESIGN_NOT_APPROVED', label + ' is not approved');
  }
  const status = textField(rec, ['approvalStatus', 'designStatus', 'status']);
  if (status) {
    const lower = status.toLowerCase();
    if (lower === 'draft' || lower === 'pending' || lower === 'rejected' || lower.indexOf('not approved') !== -1 || lower.indexOf('unapproved') !== -1 || lower.indexOf('awaiting') !== -1) {
      fail('DESIGN_NOT_APPROVED', label + ' is not approved');
    }
  }
}
export async function executeSavePlan(input: Record<string, unknown>, deps: { 'read-design': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'write-plan-files': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const sectionPlan = takeInput(input, 'section-plan');
  const sharedPlan = takeInput(input, 'shared-plan');
  const partCropsRaw = takeInput(input, 'part-crops');
  const partClassification = takeInput(input, 'part-classification');
  const otherPlansRaw = takeInput(input, 'other-plans');
  const repoModulesRaw = takeInput(input, 'repo-modules');
  if (!isUsable(sectionPlan)) fail('INVALID_INPUTS', 'Input section-plan must be a non-empty value');
  if (!isUsable(sharedPlan)) fail('INVALID_INPUTS', 'Input shared-plan must be a non-empty value');
  if (!isUsable(partClassification)) fail('INVALID_INPUTS', 'Input part-classification must be a non-empty value');
  if (!Array.isArray(partCropsRaw)) fail('INVALID_INPUTS', 'Input part-crops must be an array');
  const partCrops: unknown[] = partCropsRaw;
  if (partCrops.length === 0 || !partCrops.every((item) => isUsable(item))) fail('INVALID_INPUTS', 'Input part-crops must be a non-empty array');
  if (!Array.isArray(otherPlansRaw)) fail('INVALID_INPUTS', 'Input other-plans must be an array');
  const otherPlans: unknown[] = otherPlansRaw;
  if (!otherPlans.every((item) => isUsable(item))) fail('INVALID_INPUTS', 'Input other-plans must contain usable entries');
  if (!Array.isArray(repoModulesRaw)) fail('INVALID_INPUTS', 'Input repo-modules must be an array');
  const repoModules: unknown[] = repoModulesRaw;
  if (repoModules.length === 0 || !repoModules.every((item) => isUsable(item))) fail('INVALID_INPUTS', 'Input repo-modules must be a non-empty array');
  const sectionRec = asRecord(sectionPlan);
  const sharedRec = asRecord(sharedPlan);
  const designPath = textField(sharedRec, ['designPath', 'design-path']) || textField(sectionRec, ['designPath', 'design-path']) || 'docs/design.md';
  let designResult: Record<string, unknown> = {};
  try {
    designResult = await deps['read-design']('read', { path: designPath });
  } catch (err) {
    const code = errorCode(err);
    const message = errorMessage(err);
    if (code && ALLOWED_CODES.indexOf(code) !== -1) fail(code, message);
    fail('DESIGN_NOT_APPROVED', 'Design could not be confirmed as approved: ' + message);
  }
  const designContentRaw = designResult['content'];
  if (typeof designContentRaw !== 'string' || designContentRaw.trim().length === 0) {
    fail('DESIGN_NOT_APPROVED', 'Design content is missing');
  }
  const designContent = designContentRaw as string;
  const lowerDesign = designContent.toLowerCase();
  const blockedParts: string[] = ['not approved', 'unapproved', 'pending approval', 'awaiting approval', 'status: draft', 'status:draft', 'status: pending', 'status:pending', 'status: rejected', 'status:rejected'];
  for (const part of blockedParts) {
    if (lowerDesign.indexOf(part) !== -1) fail('DESIGN_NOT_APPROVED', 'Design is not approved');
  }
  if (lowerDesign.indexOf('approved') === -1) {
    fail('DESIGN_NOT_APPROVED', 'Design is not approved');
  }
  checkDeclaredApproval(sectionPlan, 'Section plan');
  checkDeclaredApproval(sharedPlan, 'Shared plan');
  const otherIds = otherPlans.map((item) => identifierOf(item)).filter((value): value is string => typeof value === 'string');
  assertNoDuplicates(otherIds, 'other plan');
  const repoIds = repoModules.map((item) => identifierOf(item)).filter((value): value is string => typeof value === 'string');
  assertNoDuplicates(repoIds, 'repo module');
  const cropIds = partCrops.map((item) => identifierOf(item)).filter((value): value is string => typeof value === 'string');
  assertNoDuplicates(cropIds, 'part crop');
  const repoLocations = repoModules.map((item) => locationOf(item)).filter((value): value is string => typeof value === 'string');
  assertNoDuplicates(repoLocations, 'repo module location');
  const sectionId = textField(sectionRec, ['id']);
  if (sectionId && otherIds.indexOf(sectionId) !== -1) {
    fail('VALIDATION_FAILED', 'Section plan overlaps an other plan: ' + sectionId);
  }
  const estimatedCost = numericField(sectionRec, ['estimatedCost', 'costEstimate', 'estimatedBudget']) ?? numericField(sharedRec, ['estimatedCost', 'costEstimate', 'estimatedBudget']);
  const budgetCap = numericField(sharedRec, ['budgetCap', 'budgetLimit', 'maxBudget', 'costCap']) ?? numericField(sectionRec, ['budgetCap', 'budgetLimit', 'maxBudget', 'costCap']);
  if (estimatedCost !== undefined && budgetCap !== undefined && estimatedCost > budgetCap) {
    fail('BUDGET_CAP_REACHED', 'Estimated cost exceeds the budget cap');
  }
  const sectionTitle = textField(sectionRec, ['title', 'name', 'id']) || (typeof sectionPlan === 'string' ? sectionPlan : 'Section plan');
  const sharedTitle = textField(sharedRec, ['title', 'name', 'id']) || (typeof sharedPlan === 'string' ? sharedPlan : 'Shared plan');
  const sectionSummary = textField(sectionRec, ['summary', 'description', 'overview', 'content']) || (typeof sectionPlan === 'string' ? sectionPlan : '');
  const sharedSummary = textField(sharedRec, ['summary', 'description', 'overview', 'content']) || (typeof sharedPlan === 'string' ? sharedPlan : '');
  let tasksText = '- none specified';
  const tasksRaw = sectionRec ? sectionRec['tasks'] : undefined;
  if (Array.isArray(tasksRaw)) tasksText = bulletList(tasksRaw);
  else if (typeof tasksRaw === 'string' && tasksRaw.trim().length > 0) tasksText = '- ' + tasksRaw;
  const txtLines: string[] = [
    'Plan: ' + sectionTitle,
    'Section plan: ' + describeItem(sectionPlan),
    'Shared plan: ' + describeItem(sharedPlan),
    '',
    'Summary',
    sectionSummary || sectionTitle,
    '',
    'Shared summary',
    sharedSummary || sharedTitle,
    '',
    'Part crops',
    bulletList(partCrops),
    '',
    'Part classification',
    describeClassification(partClassification),
    '',
    'Settled against other plans',
    bulletList(otherPlans),
    '',
    'Repo modules settled',
    bulletList(repoModules),
    '',
    'Tasks',
    tasksText,
    '',
    'Status: settled'
  ];
  const planTxt = txtLines.join(NL);
  const mdLines: string[] = [
    '# ' + sectionTitle,
    '',
    '## Summary',
    '',
    sectionSummary || sectionTitle,
    '',
    'Shared plan: ' + sharedTitle,
    '',
    sharedSummary || sharedTitle,
    '',
    '## Part crops',
    '',
    bulletList(partCrops),
    '',
    '## Part classification',
    '',
    describeClassification(partClassification),
    '',
    '## Settlement',
    '',
    'Settled against other plans:',
    '',
    bulletList(otherPlans),
    '',
    'Repo modules settled:',
    '',
    bulletList(repoModules),
    '',
    '## Tasks',
    '',
    tasksText,
    '',
    'Status: settled'
  ];
  const planMd = mdLines.join(NL);
  const writeFile = async (path: string, content: string): Promise<void> => {
    let result: Record<string, unknown> = {};
    try {
      result = await deps['write-plan-files']('write', { path, content });
    } catch (err) {
      const message = errorMessage(err);
      const code = errorCode(err);
      if (code === 'LOCAL_WRITE_FAILED') fail(code, message);
      fail('LOCAL_WRITE_FAILED', 'Failed to write ' + path + ': ' + message);
    }
    const okValue = result['ok'];
    if (okValue !== undefined && okValue !== true) {
      fail('LOCAL_WRITE_FAILED', 'Failed to write ' + path);
    }
  };
  await writeFile('plan.txt', planTxt);
  await writeFile('plan.md', planMd);
  return { 'plan.txt': planTxt, 'plan.md': planMd };
}
