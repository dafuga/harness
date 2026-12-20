function makeError(code: string, message: string): Error & { code: string } {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  return error;
}
export async function executeBenchmarkPageAndModules(input: Record<string, unknown>, deps: { benchmark: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!deps || typeof deps.benchmark !== 'function') {
    throw makeError('INVALID_REQUEST', 'Missing benchmark dependency');
  }
  if (!input || typeof input !== 'object') {
    throw makeError('INVALID_REQUEST', 'Missing required input');
  }
  const requeued: unknown = input['requeued-children'];
  const landed: unknown = input['landed-wave-parts'];
  const receipt: unknown = input['build-receipt'];
  const item: unknown = input['item'];
  const kind: unknown = input['kind'];
  if (requeued == null || landed == null || receipt == null || item == null || kind == null) {
    throw makeError('INVALID_REQUEST', 'Missing required input');
  }
  let reply: unknown;
  try {
    reply = await deps.benchmark('run', { item, kind, 'build-receipt': receipt, 'landed-wave-parts': landed, 'requeued-children': requeued });
  } catch (err) {
    const errCode: unknown = (err as { code?: unknown } | null | undefined)?.code;
    const errMessage: unknown = (err as { message?: unknown } | null | undefined)?.message;
    const message: string = typeof errMessage === 'string' && errMessage ? errMessage : 'Benchmark failed';
    const preserved: readonly string[] = ['INVALID_REQUEST', 'ITEM_NOT_FOUND', 'CAP_EXCEEDED', 'MODULE_UNIT_TESTS_FAILED', 'BENCHMARK_BUDGET_EXCEEDED', 'TEST_FACTORY_FAILED'];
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
