function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}
function isMissing(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
}
function asRecord(value: unknown): Record<string, unknown> | null {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}
function pickString(values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string' && value.trim() !== '') {
      return value;
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value);
    }
  }
  return undefined;
}
const ALLOWED_ERRORS: ReadonlySet<string> = new Set(['INVALID_REQUEST', 'ITEM_NOT_FOUND', 'CAP_EXCEEDED', 'MODULE_UNIT_TESTS_FAILED', 'TEST_FACTORY_FAILED']);
export async function executeRunTestFactory(input: Record<string, unknown>, deps: { factory: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!input || typeof input !== 'object') {
    fail('INVALID_REQUEST', 'Input is needed');
  }
  const neededKeys: string[] = ['landed-wave-parts', 'requeued-children', 'build-receipt', 'item', 'kind', 'environment'];
  for (const key of neededKeys) {
    if (isMissing(input[key])) {
      fail('INVALID_REQUEST', 'Missing needed input: ' + key);
    }
  }
  if (!deps || typeof deps.factory !== 'function') {
    fail('INVALID_REQUEST', 'deps.factory is needed');
  }
  const landedRec = asRecord(input['landed-wave-parts']);
  const buildRec = asRecord(input['build-receipt']);
  const itemRec = asRecord(input['item']);
  const envRec = asRecord(input['environment']);
  const target = pickString([
    input['item'],
    itemRec ? itemRec['id'] : undefined,
    itemRec ? itemRec['name'] : undefined,
    itemRec ? itemRec['part'] : undefined,
    itemRec ? itemRec['path'] : undefined,
    itemRec ? itemRec['contractId'] : undefined,
    landedRec ? landedRec['path'] : undefined,
    landedRec ? landedRec['part'] : undefined,
    landedRec ? landedRec['contractId'] : undefined,
    landedRec ? landedRec['commit'] : undefined,
    buildRec ? buildRec['path'] : undefined,
    buildRec ? buildRec['part'] : undefined,
    typeof input['build-receipt'] === 'string' ? input['build-receipt'] : undefined,
    typeof input['landed-wave-parts'] === 'string' ? input['landed-wave-parts'] : undefined
  ]);
  if (!target) {
    fail('ITEM_NOT_FOUND', 'Built item not found');
  }
  const modes: string[] = ['unit'];
  let budgetUsd = 10;
  const budgetCandidates: unknown[] = [input['budgetUsd'], buildRec ? buildRec['budgetUsd'] : undefined, envRec ? envRec['budgetUsd'] : undefined, itemRec ? itemRec['budgetUsd'] : undefined];
  for (const candidate of budgetCandidates) {
    if (typeof candidate === 'number' && Number.isFinite(candidate) && candidate > 0) {
      budgetUsd = candidate;
      break;
    }
  }
  if (!(budgetUsd > 0)) {
    fail('CAP_EXCEEDED', 'TestFactory budget exceeded');
  }
  let reply: Record<string, unknown> = {};
  try {
    reply = await deps.factory('run-test-factory', { target: target, modes: modes, budgetUsd: budgetUsd });
  } catch (caught: unknown) {
    let code = 'TEST_FACTORY_FAILED';
    if (caught !== null && typeof caught === 'object' && 'code' in caught) {
      const rawCode = String((caught as { code: unknown }).code);
      if (ALLOWED_ERRORS.has(rawCode)) {
        code = rawCode;
      }
    }
    if (code === 'TEST_FACTORY_FAILED' && caught instanceof Error && ALLOWED_ERRORS.has(caught.message)) {
      code = caught.message;
    }
    if (typeof caught === 'string' && ALLOWED_ERRORS.has(caught)) {
      code = caught;
    }
    fail(code, 'TestFactory failed with ' + code);
  }
  if (!reply || typeof reply !== 'object') {
    fail('TEST_FACTORY_FAILED', 'TestFactory returned no result');
  }
  const okValue: unknown = reply['ok'];
  const passedValue: unknown = reply['passed'];
  const isOk = okValue === true || (okValue === undefined && passedValue === true);
  const isPassed = passedValue === true || (passedValue === undefined && okValue === true);
  if (!isOk || !isPassed) {
    fail('TEST_FACTORY_FAILED', 'TestFactory did not pass');
  }
  return {
    'test-factory-result': {
      ok: true,
      passed: true,
      target: target,
      modes: modes,
      budgetUsd: budgetUsd
    }
  };
}
