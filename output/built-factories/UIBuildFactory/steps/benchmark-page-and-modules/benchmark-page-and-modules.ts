function makeError(code: string, message: string): Error & { code: string } {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  return error;
}
export async function executeBenchmarkPageAndModules(input: Record<string, unknown>, deps: { benchmark: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!deps || typeof deps.benchmark !== 'function') {
    throw makeError('INVALID_BUILD_REQUEST', 'Missing benchmark dependency');
  }
  if (!input || typeof input !== 'object') {
    throw makeError('INVALID_BUILD_REQUEST', 'Missing required input');
  }
  const landed: unknown = input['landed-parts'];
  const codeValue: unknown = input['ui-part-code'];
  const initial: unknown = input['initial-receipt'];
  if (landed == null || codeValue == null || initial == null) {
    throw makeError('INVALID_BUILD_REQUEST', 'Missing required input');
  }
  if (typeof codeValue !== 'string' || !codeValue.trim()) {
    throw makeError('INVALID_BUILD_REQUEST', 'Invalid ui-part-code');
  }
  const code: string = codeValue;
  let reply: unknown;
  try {
    reply = await deps.benchmark('run', { 'landed-parts': landed, 'ui-part-code': code, 'initial-receipt': initial });
  } catch (err) {
    const errCode: unknown = (err as { code?: unknown } | null | undefined)?.code;
    const errMessage: unknown = (err as { message?: unknown } | null | undefined)?.message;
    const message: string = typeof errMessage === 'string' && errMessage ? errMessage : 'Benchmark failed';
    const preserved: readonly string[] = ['INVALID_BUILD_REQUEST', 'TRACKER_ITEM_NOT_FOUND', 'RECEIPT_NOT_FOUND', 'BUDGET_CAP_EXCEEDED', 'MODULE_UNIT_TESTS_FAILED', 'PART_REVIEW_FAILED', 'BENCHMARK_BUDGET_EXCEEDED', 'TEST_FACTORY_FAILED', 'BUILD_CANCELLED'];
    if (typeof errCode === 'string' && preserved.includes(errCode)) {
      if (err instanceof Error) {
        throw err;
      }
      throw makeError(errCode, message);
    }
    throw makeError('BENCHMARK_BUDGET_EXCEEDED', message);
  }
  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) {
    throw makeError('BENCHMARK_BUDGET_EXCEEDED', 'Benchmark failed');
  }
  const record = reply as Record<string, unknown>;
  const benchmarkField: unknown = record['benchmark'];
  const benchPassed: unknown = (benchmarkField as { passed?: unknown } | null | undefined)?.passed;
  if (record['ok'] === false || record['passed'] === false || benchPassed === false) {
    throw makeError('BENCHMARK_BUDGET_EXCEEDED', 'Benchmark failed');
  }
  if (benchPassed !== true && (benchmarkField !== undefined || (record['ok'] !== true && record['passed'] !== true))) {
    throw makeError('BENCHMARK_BUDGET_EXCEEDED', 'Benchmark failed');
  }
  return { 'benchmark-result': benchmarkField ?? record };
}
