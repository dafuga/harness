export async function executeSettleRegistryParts(input: Record<string, unknown>, deps: { registry: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const allowedCodes: string[] = ['INVALID_REQUEST', 'ITEM_NOT_FOUND', 'CAP_EXCEEDED', 'MODULE_UNIT_TESTS_FAILED', 'TEST_FACTORY_FAILED'];
  const makeError = (code: string, message: string): Error & { code: string } => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    return err;
  };
  if (!input || typeof input !== 'object') {
    throw makeError('INVALID_REQUEST', 'input is required');
  }
  const buildReceipt = input['build-receipt'];
  const resolvedPlan = input['resolved-plan'];
  const parts = input['parts'];
  const isMissing = (value: unknown): boolean => value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
  if (isMissing(buildReceipt)) {
    throw makeError('INVALID_REQUEST', 'build-receipt is required');
  }
  if (isMissing(resolvedPlan)) {
    throw makeError('INVALID_REQUEST', 'resolved-plan is required');
  }
  if (isMissing(parts)) {
    throw makeError('INVALID_REQUEST', 'parts is required');
  }
  if (!deps || typeof deps.registry !== 'function') {
    throw makeError('INVALID_REQUEST', 'registry dependency is required');
  }
  let result: Record<string, unknown>;
  try {
    result = await deps.registry('settle-parts', { parts: parts, plan: resolvedPlan });
  } catch (caught) {
    const codeValue = caught && typeof caught === 'object' && 'code' in caught ? String((caught as { code: unknown }).code) : '';
    const messageValue = caught instanceof Error ? caught.message : 'registry:settle-parts failed';
    if (allowedCodes.indexOf(codeValue) !== -1) {
      throw makeError(codeValue, messageValue);
    }
    throw makeError('INVALID_REQUEST', messageValue);
  }
  if (!result || typeof result !== 'object') {
    throw makeError('INVALID_REQUEST', 'registry:settle-parts returned no result');
  }
  if (result['ok'] === false) {
    throw makeError('INVALID_REQUEST', 'registry:settle-parts could not settle the supplied parts');
  }
  if (!('settled' in result) || result['settled'] === undefined) {
    throw makeError('INVALID_REQUEST', 'registry:settle-parts returned no settled parts');
  }
  return { 'settled-parts': result['settled'] };
}
