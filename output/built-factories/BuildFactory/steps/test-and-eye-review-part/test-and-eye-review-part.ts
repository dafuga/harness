export async function executeTestAndEyeReviewPart(
  input: Record<string, unknown>,
  deps: {
    test: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
    tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>;
    model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>>;
  },
): Promise<Record<string, unknown>> {
  const { generatedPart, moduleTestResult, eye, partName, partPath } = reviewInput(input);
  checkModuleTests(moduleTestResult);
  if (!deps || typeof deps.test !== 'function') {
    fail('TEST_FACTORY_FAILED', 'part tester is unavailable');
  }
  const testerRequest = partTesterRequest(partName, partPath);
  let testerResult: Record<string, unknown>;
  try {
    testerResult = await deps.test('run-part-tester', testerRequest);
  } catch (cause) {
    failTester(cause);
  }
  checkTesterResult(testerResult);
  const prompt =
    'Run the AI eye review for part ' +
    (partName || partPath) +
    '. Examine the generated part, the module unit test result, and the eye input, and produce the part-review output.';
  const facts: Record<string, unknown> = {
    'generated-part': generatedPart,
    'module-unit-test-result': moduleTestResult,
    eye,
  };
  const reply = await deps.model({ prompt, facts });
  return reviewOutput(reply);
}

function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}

function reviewInput(input: Record<string, unknown>) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    fail('INVALID_REQUEST', 'input must be an object');
  }
  const generatedPart = input['generated-part'];
  const moduleTestResult = input['module-unit-test-result'];
  const eye = input['eye'];
  if (!generatedPart || typeof generatedPart !== 'object' || Array.isArray(generatedPart)) {
    fail('INVALID_REQUEST', 'generated-part is required');
  }
  if (!moduleTestResult || typeof moduleTestResult !== 'object' || Array.isArray(moduleTestResult)) {
    fail('INVALID_REQUEST', 'module-unit-test-result is required');
  }
  if (eye === undefined || eye === null) {
    fail('INVALID_REQUEST', 'eye is required');
  }
  const generatedRecord = generatedPart as Record<string, unknown>;
  const partName =
    typeof generatedRecord['part'] === 'string' ? (generatedRecord['part'] as string).trim() : '';
  const partPath =
    typeof generatedRecord['path'] === 'string' ? (generatedRecord['path'] as string).trim() : '';
  if (!partName && !partPath) {
    fail('ITEM_NOT_FOUND', 'generated part not found');
  }
  return {
    generatedPart,
    moduleTestResult: moduleTestResult as Record<string, unknown>,
    eye,
    partName,
    partPath,
  };
}

function checkModuleTests(moduleRecord: Record<string, unknown>) {
  const moduleStatus =
    typeof moduleRecord['status'] === 'string' ? (moduleRecord['status'] as string).toLowerCase() : '';
  if (
    moduleRecord['ok'] === false ||
    moduleRecord['passed'] === false ||
    moduleStatus === 'failed' ||
    moduleStatus === 'failure' ||
    moduleStatus === 'error'
  ) {
    fail('MODULE_UNIT_TESTS_FAILED', 'module unit tests failed');
  }
}

function partTesterRequest(partName: string, partPath: string) {
  const testerRequest: Record<string, unknown> = {};
  if (partName) {
    testerRequest['part'] = partName;
  }
  if (partPath) {
    testerRequest['target'] = partPath;
  }
  return testerRequest;
}

function failTester(cause: unknown): never {
  const code = cause && typeof cause === 'object' ? (cause as Record<string, unknown>)['code'] : undefined;
  if (
    code === 'INVALID_REQUEST' ||
    code === 'ITEM_NOT_FOUND' ||
    code === 'CAP_EXCEEDED' ||
    code === 'MODULE_UNIT_TESTS_FAILED' ||
    code === 'TEST_FACTORY_FAILED'
  ) {
    throw cause;
  }
  fail('TEST_FACTORY_FAILED', 'part tester failed');
}

function checkTesterResult(testerResult: Record<string, unknown>) {
  if (!testerResult || typeof testerResult !== 'object' || Array.isArray(testerResult)) {
    fail('TEST_FACTORY_FAILED', 'part tester failed');
  }
  if (testerResult['ok'] === false || testerResult['passed'] === false) {
    fail('TEST_FACTORY_FAILED', 'part tester failed');
  }
}

function reviewOutput(reply: Record<string, unknown>) {
  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) {
    fail('INVALID_REQUEST', 'model reply must be an object containing part-review');
  }
  if (!Object.prototype.hasOwnProperty.call(reply, 'part-review')) {
    fail('INVALID_REQUEST', 'model reply is missing part-review');
  }
  const partReview = reply['part-review'];
  if (
    partReview === undefined ||
    partReview === null ||
    (typeof partReview === 'string' && partReview.trim() === '')
  ) {
    fail('INVALID_REQUEST', 'model reply is missing part-review');
  }
  return { 'part-review': partReview };
}
