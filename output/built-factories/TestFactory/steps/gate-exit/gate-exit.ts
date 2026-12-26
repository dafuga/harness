export async function executeGateExit(
  input: Record<string, unknown>,
  deps: {
    'model-spend': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
    'read-target-files': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
    'run-baseline-command': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
    'write-test-artifacts': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  },
): Promise<Record<string, unknown>> {
  void deps;
  const makeErr = (msg: string) => {
    const e = new Error(msg) as Error & { code: string };
    e.code = 'CONTRACT_VALIDATION_FAILED';
    return e;
  };
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw makeErr('Missing input');
  }
  const keys = ['stepResults', 'seamChecks', 'seamFailures', 'baselinePassed', 'stepSummary'];
  for (const k of keys) {
    if (!(k in input) || input[k] === undefined) {
      throw makeErr('Missing input: ' + k);
    }
  }
  if (keys.some((key) => input[key] === null)) throw makeErr('Invalid input value');
  const stepsOk = collectionPassed(input.stepResults, false);
  const seamsOk = collectionPassed(input.seamChecks, true);
  const seamFailed = hasSeamFailures(input.seamFailures);
  const baselineOk = baselineIsPassed(input.baselinePassed);
  const summaryOk = summaryPassed(input.stepSummary);
  const passed = stepsOk && seamsOk && !seamFailed && baselineOk && summaryOk;
  return { exitCode: passed ? 0 : 1, gateResult: passed ? 'passed' : 'failed' };
}

const passWords = new Set(['passed', 'pass', 'ok', 'okay', 'success', 'succeeded', 'successful', 'true', 'yes', 'done', 'completed']);
const failWords = new Set([
  'failed', 'fail', 'failure', 'error', 'errored', 'false', 'no', 'pending', 'running',
  'skipped', 'cancelled', 'canceled', 'timeout', 'blocked', 'aborted', 'incomplete', 'queued',
]);

function verdict(value: unknown, flag = false): boolean | null {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return flag ? value !== 0 : value === 0;
  if (typeof value !== 'string') return null;
  const word = value.trim().toLowerCase();
  if (word === '0') return !flag;
  if (word === '1') return flag;
  if (passWords.has(word)) return true;
  if (failWords.has(word)) return false;
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function lowerKeys(record: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(record)) result[key.toLowerCase()] = record[key];
  return result;
}

function firstNumber(record: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'number') return value;
  }
  return null;
}

function collect(results: boolean[], result: boolean | null) {
  if (result !== null) results.push(result);
}

function itemFlags(item: Record<string, unknown>, results: boolean[]) {
  const total = firstNumber(item, ['total', 'totalSteps', 'totalCount', 'stepCount', 'totalChecks']);
  const count = firstNumber(item, ['passedCount', 'passedSteps', 'passCount', 'passedChecks']);
  const passed = item.passed;
  const numeric = count ?? (typeof passed === 'number' ? passed : null);
  const paired = total !== null && numeric !== null;
  if (paired) results.push(numeric >= total);
  for (const key of ['passed', 'ok', 'success', 'allPassed', 'succeeded', 'pass']) {
    if (key in item && !(key === 'passed' && paired)) collect(results, verdict(item[key], true));
  }
}

function noFailures(value: unknown): boolean | null {
  if (Array.isArray(value)) return value.length === 0;
  const failed = verdict(value, true);
  return failed === null ? null : !failed;
}

function itemErrors(item: Record<string, unknown>, results: boolean[]) {
  for (const key of ['failed', 'fail', 'failure']) {
    if (key in item) collect(results, noFailures(item[key]));
  }
  if ('failures' in item) {
    const value = item.failures;
    if (Array.isArray(value) || typeof value === 'number' || typeof value === 'boolean') collect(results, noFailures(value));
  }
  if ('error' in item) {
    const error = item.error;
    results.push(error === null || error === undefined || error === false || error === '' || (Array.isArray(error) && error.length === 0));
  }
}

const statusKeys = ['status', 'result', 'state', 'outcome'];

function itemPassed(item: unknown): boolean {
  if (Array.isArray(item)) return item.length > 0 && item.every(itemPassed);
  if (!isRecord(item)) return verdict(item) === true;
  const results: boolean[] = [];
  itemFlags(item, results);
  itemErrors(item, results);
  let unknownStatus = false;
  for (const key of statusKeys) {
    if (!(key in item)) continue;
    const result = verdict(item[key]);
    if (result === null) unknownStatus = true;
    else results.push(result);
  }
  for (const key of ['exitCode', 'exit_code']) {
    if (key in item) collect(results, verdict(item[key]));
  }
  if ('code' in item && typeof item.code === 'number') results.push(item.code === 0);
  return results.length ? results.every(Boolean) : !unknownStatus;
}

function summaryCounts(low: Record<string, unknown>, results: boolean[]) {
  const total = firstNumber(low, ['total', 'totalsteps', 'totalcount', 'stepcount', 'steps', 'count', 'totalchecks']);
  const count = firstNumber(low, ['passedcount', 'passedsteps', 'passcount', 'passedchecks', 'succeededcount']);
  if (total !== null && count !== null) results.push(count >= total);
  else if (total !== null && typeof low.passed === 'number') results.push(low.passed >= total);
  const keys = ['failed', 'failedcount', 'failedsteps', 'failcount', 'failures', 'failurecount', 'failure', 'errors', 'errorcount'];
  for (const key of keys) {
    if (key in low) collect(results, noFailures(low[key]));
  }
}

function summaryPassed(value: unknown): boolean {
  if (Array.isArray(value)) return value.every(itemPassed);
  if (typeof value === 'number') return true;
  if (!isRecord(value)) return verdict(value) !== false;
  const low = lowerKeys(value);
  const results: boolean[] = [];
  summaryCounts(low, results);
  for (const key of ['allpassed', 'ok', 'success', 'succeeded']) {
    if (key in low) collect(results, verdict(low[key], true));
  }
  if ('passed' in low && typeof low.passed !== 'number') collect(results, verdict(low.passed, true));
  for (const key of [...statusKeys, 'exitcode']) {
    if (key in low) collect(results, verdict(low[key]));
  }
  return results.every(Boolean);
}

const indicators = ['passed', 'ok', 'success', 'allpassed', ...statusKeys, 'exitcode'];
const collectionKeys = [...indicators, 'exit_code', 'total', 'totalsteps', 'failed', 'passedcount', 'passedsteps', 'failedsteps', 'pass'];

function collectionPassed(value: unknown, emptyPass: boolean): boolean {
  if (Array.isArray(value)) return value.length ? value.every(itemPassed) : emptyPass;
  if (typeof value === 'number') return value > 0;
  if (!isRecord(value)) return verdict(value) === true;
  const keys = Object.keys(value);
  if (keys.length === 0) return emptyPass;
  if (keys.some((key) => collectionKeys.includes(key.toLowerCase()))) return summaryPassed(value) && itemPassed(value);
  return Object.values(value).every(itemPassed);
}

function meaningful(value: unknown): boolean {
  return value !== null && value !== undefined && value !== false && value !== 0 && value !== '';
}

function seamItemFailed(value: unknown): boolean {
  if (!isRecord(value)) return true;
  const keys = [...indicators, 'failed', 'error'];
  return !Object.keys(value).some((key) => keys.includes(key.toLowerCase())) || !itemPassed(value);
}

function seamRecordFailed(value: Record<string, unknown>): boolean {
  if (!Object.keys(value).length) return false;
  const low = lowerKeys(value);
  for (const key of ['count', 'failed', 'failures', 'totalfailures', 'numfailures', 'errorcount', 'errors']) {
    if (!(key in low)) continue;
    const count = low[key];
    if (typeof count === 'number') return count !== 0;
    if (Array.isArray(count)) return count.length !== 0;
    if (typeof count === 'boolean') return count;
  }
  if (Object.keys(low).some((key) => indicators.includes(key))) return !itemPassed(value) || !summaryPassed(value);
  return Object.values(value).some(meaningful);
}

function hasSeamFailures(value: unknown): boolean {
  if (Array.isArray(value)) return value.filter(meaningful).some(seamItemFailed);
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') return !['', 'none', 'no', '0', 'passed', 'pass', 'ok', 'false'].includes(value.trim().toLowerCase());
  return isRecord(value) && seamRecordFailed(value);
}

function baselineIsPassed(value: unknown): boolean {
  if (typeof value === 'number') return value !== 0;
  return collectionPassed(value, false);
}
