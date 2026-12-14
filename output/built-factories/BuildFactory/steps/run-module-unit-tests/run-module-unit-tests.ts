export async function executeRunModuleUnitTests(input: Record<string, unknown>, deps: { factory: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const makeError = (code: string, message: string): Error & { code: string } => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    return err;
  };
  if (!input || typeof input !== 'object') {
    throw makeError('INVALID_REQUEST', 'input must be an object containing generated-part');
  }
  let generatedPart: unknown = (input as Record<string, unknown>)['generated-part'];
  if (generatedPart === undefined || generatedPart === null) {
    generatedPart = (input as Record<string, unknown>)['generatedPart'];
  }
  if (generatedPart === undefined || generatedPart === null) {
    const direct = input as Record<string, unknown>;
    if ('part' in direct || 'path' in direct || 'content' in direct || 'contractId' in direct) {
      generatedPart = direct;
    }
  }
  if (generatedPart === undefined || generatedPart === null) {
    throw makeError('INVALID_REQUEST', 'generated-part is missing');
  }
  if (typeof generatedPart === 'string') {
    if (generatedPart.trim() === '') {
      throw makeError('INVALID_REQUEST', 'generated-part is missing');
    }
  } else if (typeof generatedPart === 'object') {
    if (Array.isArray(generatedPart) || Object.keys(generatedPart as Record<string, unknown>).length === 0) {
      throw makeError('INVALID_REQUEST', 'generated-part is missing');
    }
  } else {
    throw makeError('INVALID_REQUEST', 'generated-part has invalid shape');
  }
  if (!deps || typeof deps.factory !== 'function') {
    throw makeError('TEST_FACTORY_FAILED', 'factory adapter is unavailable');
  }
  const request: Record<string, unknown> = {};
  request['part'] = generatedPart;
  if (typeof generatedPart === 'object' && generatedPart !== null) {
    const gp = generatedPart as Record<string, unknown>;
    if (gp['contract'] !== undefined && gp['contract'] !== null) {
      request['contract'] = gp['contract'];
    }
  }
  let reply: Record<string, unknown>;
  try {
    reply = await deps.factory('run-module-unit-tests', request);
  } catch (caught) {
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
    const allowed = ['INVALID_REQUEST', 'ITEM_NOT_FOUND', 'CAP_EXCEEDED', 'MODULE_UNIT_TESTS_FAILED', 'TEST_FACTORY_FAILED'];
    if (typeof codeValue === 'string' && allowed.indexOf(codeValue) >= 0) {
      throw makeError(codeValue, messageValue);
    }
    throw makeError('TEST_FACTORY_FAILED', messageValue);
  }
  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) {
    throw makeError('TEST_FACTORY_FAILED', 'factory returned invalid shape');
  }
  if (reply['ok'] === false || reply['passed'] === false) {
    throw makeError('MODULE_UNIT_TESTS_FAILED', 'module unit tests failed');
  }
  const okValue = reply['ok'] === undefined ? true : reply['ok'];
  const passedValue = reply['passed'] === undefined ? (reply['ok'] === undefined ? true : reply['ok']) : reply['passed'];
  const result: Record<string, unknown> = { ok: okValue, passed: passedValue, status: 'passed' };
  if (typeof generatedPart === 'string') {
    result['part'] = generatedPart;
  } else if (typeof generatedPart === 'object' && generatedPart !== null) {
    const gp = generatedPart as Record<string, unknown>;
    if (typeof gp['part'] === 'string') {
      result['part'] = gp['part'];
    } else {
      result['part'] = generatedPart;
    }
    if (gp['contractId'] !== undefined) {
      result['contractId'] = gp['contractId'];
    }
    if (gp['path'] !== undefined) {
      result['path'] = gp['path'];
    }
  }
  return { 'module-unit-test-result': result };
}
