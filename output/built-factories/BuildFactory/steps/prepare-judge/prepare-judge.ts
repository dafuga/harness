export async function executePrepareJudge(
  input: Record<string, unknown>,
  deps: { judge: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }
): Promise<Record<string, unknown>> {
  const { settledParts, buildReceipt } = readJudgeInput(input);
  const targets: string[] = [];
  for (const part of settledParts) targets.push(targetId(part));
  if (!deps || typeof deps.judge !== 'function') {
    fail('TEST_FACTORY_FAILED', 'judge dependency is missing');
  }

  let result: Record<string, unknown>;
  try {
    result = await deps.judge('prepare', { targets, plan: buildReceipt });
  } catch (error) {
    failPreparation(error);
  }
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    fail('TEST_FACTORY_FAILED', 'judge prepare returned an invalid result');
  }
  if (result.ok === false || result.prepared === false) {
    fail('TEST_FACTORY_FAILED', 'judge prepare did not prepare the judge');
  }
  const prepared = result.prepared === undefined ? true : result.prepared;
  return { 'judge-ready': { ready: true, prepared, targets, settledParts, buildReceipt } };
}

function readJudgeInput(input: Record<string, unknown>) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    fail('INVALID_REQUEST', 'input is missing');
  }
  const settledParts = input['settled-parts'] !== undefined ? input['settled-parts'] : input.settledParts;
  const buildReceipt = input['build-receipt'] !== undefined ? input['build-receipt'] : input.buildReceipt;
  if (settledParts === undefined || settledParts === null) {
    fail('INVALID_REQUEST', 'settled-parts is missing');
  }
  if (buildReceipt === undefined || buildReceipt === null) {
    fail('INVALID_REQUEST', 'build-receipt is missing');
  }
  if (!Array.isArray(settledParts) || settledParts.length === 0) {
    fail('INVALID_REQUEST', 'settled-parts must be a non-empty array');
  }
  return { settledParts, buildReceipt };
}

function targetId(part: unknown): string {
  if (typeof part === 'string' && part.length > 0) return part;
  if (part && typeof part === 'object' && !Array.isArray(part)) {
    const record = part as Record<string, unknown>;
    const id = record.id !== undefined ? record.id : record.name !== undefined ? record.name : record.kind;
    if (typeof id === 'string' && id.length > 0) return id;
    if (typeof id === 'number') return String(id);
  }
  fail('INVALID_REQUEST', 'settled part id is missing');
}

function failPreparation(error: unknown): never {
  const allowed = ['INVALID_REQUEST', 'ITEM_NOT_FOUND', 'CAP_EXCEEDED', 'MODULE_UNIT_TESTS_FAILED', 'TEST_FACTORY_FAILED'];
  let code = 'TEST_FACTORY_FAILED';
  let message = 'judge prepare failed';
  if (error && typeof error === 'object') {
    const cause = error as { code?: unknown; message?: unknown };
    if (typeof cause.code === 'string' && allowed.includes(cause.code)) code = cause.code;
    if (typeof cause.message === 'string' && cause.message.length > 0) message = cause.message;
  } else if (typeof error === 'string' && error.length > 0) {
    message = error;
  }
  fail(code, message);
}

function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}
