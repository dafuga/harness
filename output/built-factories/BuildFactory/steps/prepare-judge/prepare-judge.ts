export async function executePrepareJudge(input: Record<string, unknown>, deps: { judge: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const allowed = ['INVALID_REQUEST', 'ITEM_NOT_FOUND', 'CAP_EXCEEDED', 'MODULE_UNIT_TESTS_FAILED', 'TEST_FACTORY_FAILED'];
  const fail = (code: string, message: string): never => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  };
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    fail('INVALID_REQUEST', 'input is missing');
  }
  const settledRaw = input['settled-parts'] !== undefined ? input['settled-parts'] : input['settledParts'];
  const buildRaw = input['build-receipt'] !== undefined ? input['build-receipt'] : input['buildReceipt'];
  if (settledRaw === undefined || settledRaw === null) {
    fail('INVALID_REQUEST', 'settled-parts is missing');
  }
  if (buildRaw === undefined || buildRaw === null) {
    fail('INVALID_REQUEST', 'build-receipt is missing');
  }
  if (!Array.isArray(settledRaw) || settledRaw.length === 0) {
    fail('INVALID_REQUEST', 'settled-parts must be a non-empty array');
  }
  const targets: string[] = [];
  for (const item of settledRaw) {
    if (typeof item === 'string') {
      if (item.length === 0) fail('INVALID_REQUEST', 'settled part id is missing');
      targets.push(item);
    } else if (item && typeof item === 'object' && !Array.isArray(item)) {
      const rec = item as Record<string, unknown>;
      const idVal = rec['id'] !== undefined ? rec['id'] : rec['name'] !== undefined ? rec['name'] : rec['kind'];
      if (typeof idVal === 'string' && idVal.length > 0) {
        targets.push(idVal);
      } else if (typeof idVal === 'number') {
        targets.push(String(idVal));
      } else {
        fail('INVALID_REQUEST', 'settled part id is missing');
      }
    } else {
      fail('INVALID_REQUEST', 'settled part id is missing');
    }
  }
  if (!deps || typeof deps.judge !== 'function') {
    fail('TEST_FACTORY_FAILED', 'judge dependency is missing');
  }
  let result: Record<string, unknown> = {};
  try {
    result = await deps.judge('prepare', { targets: targets, plan: buildRaw });
  } catch (e) {
    let code = 'TEST_FACTORY_FAILED';
    let message = 'judge prepare failed';
    if (e && typeof e === 'object') {
      const maybe = e as { code?: unknown; message?: unknown };
      if (typeof maybe.code === 'string' && allowed.indexOf(maybe.code) !== -1) {
        code = maybe.code;
      }
      if (typeof maybe.message === 'string' && maybe.message.length > 0) {
        message = maybe.message;
      }
    } else if (typeof e === 'string' && e.length > 0) {
      message = e;
    }
    fail(code, message);
  }
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    fail('TEST_FACTORY_FAILED', 'judge prepare returned an invalid result');
  }
  if (result['ok'] === false || result['prepared'] === false) {
    fail('TEST_FACTORY_FAILED', 'judge prepare did not prepare the judge');
  }
  const prepared = result['prepared'] === undefined ? true : result['prepared'];
  return {
    'judge-ready': {
      ready: true,
      prepared: prepared,
      targets: targets,
      settledParts: settledRaw,
      buildReceipt: buildRaw
    }
  };
}
