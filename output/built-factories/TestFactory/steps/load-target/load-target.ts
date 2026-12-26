export async function executeLoadTarget(
  input: Record<string, unknown>,
  deps: {
    'read-target-files': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  },
): Promise<Record<string, unknown>> {
  const allowed = new Set([
    'TARGET_LOAD_FAILED',
    'CONTRACT_VALIDATION_FAILED',
    'SEAM_CHECK_FAILED',
    'BASELINE_COMPARE_FAILED',
    'BUDGET_CAP_EXCEEDED',
    'MOCK_GUARD_VIOLATION',
    'DIAGNOSIS_FAILED',
    'TEST_FAILED',
  ]);
  if (!isRecord(input)) fail('TARGET_LOAD_FAILED', 'input must be an object with targetType and targetPath');
  const targetType = input.targetType;
  const targetPath = input.targetPath;
  if (typeof targetType !== 'string' || targetType.trim() === '')
    fail('TARGET_LOAD_FAILED', 'targetType is required');
  if (typeof targetPath !== 'string' || targetPath.trim() === '')
    fail('TARGET_LOAD_FAILED', 'targetPath is required');
  const reader = deps ? deps['read-target-files'] : undefined;
  if (typeof reader !== 'function') fail('TARGET_LOAD_FAILED', 'read-target-files adapter is unavailable');
  let reply: Record<string, unknown>;
  try {
    reply = await reader('read', { path: targetPath });
  } catch (cause) {
    const code = cause instanceof Error ? (cause as { code?: unknown }).code : undefined;
    const message = cause instanceof Error ? cause.message : 'failed to read target files';
    if (typeof code === 'string' && allowed.has(code)) fail(code, message);
    fail('TARGET_LOAD_FAILED', message);
  }
  const effective = parseContract(reply.content);
  const hasSteps = Array.isArray(effective.steps) && effective.steps.length > 0;
  validateContract(effective, targetType, hasSteps);
  const declaredSchemas = readSchemas(effective, hasSteps);
  return { targetContract: effective, declaredSchemas };
}

function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function checkList(value: unknown, field: string): void {
  if (Array.isArray(value)) {
    for (const entry of value) {
      if (typeof entry === 'string' && entry.trim() !== '') continue;
      if (isRecord(entry) && typeof entry.name === 'string' && entry.name.trim() !== '') continue;
      fail('CONTRACT_VALIDATION_FAILED', field + ' entries must be non-empty names');
    }
    return;
  }
  if (isRecord(value)) return;
  fail('CONTRACT_VALIDATION_FAILED', field + ' must be an array or object');
}

function parseContract(content: unknown): Record<string, unknown> {
  if (typeof content !== 'string' || content.trim() === '')
    fail('TARGET_LOAD_FAILED', 'read-target-files must return non-empty content');
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch (parseError) {
    fail('CONTRACT_VALIDATION_FAILED', 'target contract must be valid JSON');
  }
  if (!isRecord(parsed)) fail('CONTRACT_VALIDATION_FAILED', 'target contract must be an object');
  const nested = parsed.contract;
  return isRecord(nested) ? nested : parsed;
}

function validateContract(effective: Record<string, unknown>, targetType: string, hasSteps: boolean): void {
  if (typeof effective.targetType === 'string' && effective.targetType !== targetType)
    fail('CONTRACT_VALIDATION_FAILED', 'contract targetType does not match requested targetType');
  if (!hasSteps) {
    if (!('inputs' in effective)) fail('CONTRACT_VALIDATION_FAILED', 'target contract must declare inputs');
    if (!('outputs' in effective)) fail('CONTRACT_VALIDATION_FAILED', 'target contract must declare outputs');
  }
  if (!hasSteps || 'inputs' in effective) checkList(effective.inputs, 'inputs');
  if (!hasSteps || 'outputs' in effective) checkList(effective.outputs, 'outputs');
}

function readSchemas(effective: Record<string, unknown>, hasSteps: boolean): Record<string, unknown> {
  const keys = ['declaredSchemas', 'declaredInterStepSchemas', 'interStepSchemas', 'schemas', 'interStep'];
  let declaredSchemas: Record<string, unknown> = {};
  for (const key of keys) {
    const candidate = effective[key];
    if (candidate === undefined) continue;
    if (!isRecord(candidate)) fail('SEAM_CHECK_FAILED', 'declared inter-step schemas must be an object');
    declaredSchemas = candidate;
    break;
  }
  if (hasSteps && Object.keys(declaredSchemas).length === 0) {
    declaredSchemas = deriveSchemas(effective.steps as unknown[]);
  }
  for (const name of Object.keys(declaredSchemas)) {
    if (!isRecord(declaredSchemas[name])) fail('SEAM_CHECK_FAILED', 'each declared schema must be an object');
  }
  return declaredSchemas;
}

function deriveSchemas(steps: unknown[]): Record<string, unknown> {
  const derived: Record<string, unknown> = {};
  for (const s of steps) {
    if (isRecord(s) && typeof s.id === 'string') {
      derived[s.id] = {
        stepId: s.id,
        inputSchema: { type: 'object' },
        outputSchema: { type: 'object' },
      };
    }
  }
  return derived;
}
