export async function executeRunModuleUnitTests(
  input: Record<string, unknown>,
  deps: { factory: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> },
): Promise<Record<string, unknown>> {
  const generatedPart = readGeneratedPart(input);
  if (!deps || typeof deps.factory !== 'function') {
    throw makeError('TEST_FACTORY_FAILED', 'factory adapter is unavailable');
  }
  const request = moduleTestRequest(generatedPart);
  let reply: Record<string, unknown>;
  try {
    reply = await deps.factory('run-module-unit-tests', request);
  } catch (caught) {
    failModuleRun(caught);
  }
  return { 'module-unit-test-result': moduleTestResult(reply, generatedPart) };
}

const makeError = (code: string, message: string): Error & { code: string } => {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
};

function readGeneratedPart(input: Record<string, unknown>): string | Record<string, unknown> {
  if (!input || typeof input !== 'object') {
    throw makeError('INVALID_REQUEST', 'input must be an object containing generated-part');
  }
  let part = input['generated-part'] ?? input.generatedPart;
  if (part === undefined || part === null) {
    if ('part' in input || 'path' in input || 'content' in input || 'contractId' in input) part = input;
    else throw makeError('INVALID_REQUEST', 'generated-part is missing');
  }
  if (typeof part === 'string') {
    if (!part.trim()) throw makeError('INVALID_REQUEST', 'generated-part is missing');
    return part;
  }
  if (part === null || typeof part !== 'object') throw makeError('INVALID_REQUEST', 'generated-part has invalid shape');
  if (Array.isArray(part) || Object.keys(part).length === 0)
    throw makeError('INVALID_REQUEST', 'generated-part is missing');
  return part as Record<string, unknown>;
}

function moduleTestRequest(part: string | Record<string, unknown>) {
  const request: Record<string, unknown> = { part };
  if (typeof part === 'object' && part.contract !== undefined && part.contract !== null)
    request.contract = part.contract;
  return request;
}

function failModuleRun(caught: unknown): never {
  let codeValue: unknown;
  let messageValue = 'factory run-module-unit-tests failed';
  if (caught && typeof caught === 'object') {
    codeValue = (caught as { code?: unknown }).code;
    const msg = (caught as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.length > 0) {
      messageValue = msg;
    }
  } else if (typeof caught === 'string' && caught.length > 0) {
    messageValue = caught;
  }
  const allowed = [
    'INVALID_REQUEST',
    'ITEM_NOT_FOUND',
    'CAP_EXCEEDED',
    'MODULE_UNIT_TESTS_FAILED',
    'TEST_FACTORY_FAILED',
  ];
  if (typeof codeValue === 'string' && allowed.indexOf(codeValue) >= 0) {
    throw makeError(codeValue, messageValue);
  }
  throw makeError('TEST_FACTORY_FAILED', messageValue);
}

function moduleTestResult(reply: Record<string, unknown>, generatedPart: string | Record<string, unknown>) {
  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) {
    throw makeError('TEST_FACTORY_FAILED', 'factory returned invalid shape');
  }
  if (reply['ok'] === false || reply['passed'] === false) {
    throw makeError('MODULE_UNIT_TESTS_FAILED', 'module unit tests failed');
  }
  const okValue = reply['ok'] === undefined ? true : reply['ok'];
  const passedValue =
    reply['passed'] === undefined ? (reply['ok'] === undefined ? true : reply['ok']) : reply['passed'];
  const result: Record<string, unknown> = { ok: okValue, passed: passedValue, status: 'passed' };
  if (typeof generatedPart === 'string') result.part = generatedPart;
  else {
    result.part = typeof generatedPart.part === 'string' ? generatedPart.part : generatedPart;
    if (generatedPart.contractId !== undefined) result.contractId = generatedPart.contractId;
    if (generatedPart.path !== undefined) result.path = generatedPart.path;
  }
  return result;
}
