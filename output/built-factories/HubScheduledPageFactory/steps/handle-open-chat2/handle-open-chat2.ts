type AnyRecord = Record<string, unknown>;

function makeError(code: string, message: string): Error {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

function isPlainObject(value: unknown): value is AnyRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const DECLARED_ERRORS: string[] = ['CHAT_REQUEST_FAILED', 'SNAPSHOT_UNAVAILABLE', 'MISSING_FIELD', 'INVALID_INPUT'];

function declaredCode(value: unknown, fallback: string): string {
  return typeof value === 'string' && DECLARED_ERRORS.includes(value) ? value : fallback;
}

export async function executeHandleOpenChat2(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!isPlainObject(input)) {
    throw makeError('INVALID_INPUT', 'Input must be an object');
  }
  const facts: AnyRecord = {};
  for (const key of Object.keys(input)) {
    if (key !== '$model') {
      facts[key] = input[key];
    }
  }
  if (!('openChat2' in facts) || facts['openChat2'] === undefined || facts['openChat2'] === null) {
    throw makeError('MISSING_FIELD', 'Missing required field: openChat2');
  }
  if (!('HomeChatInput' in facts) || facts['HomeChatInput'] === undefined || facts['HomeChatInput'] === null) {
    throw makeError('MISSING_FIELD', 'Missing required field: HomeChatInput');
  }
  const openChat2 = facts['openChat2'];
  if (typeof openChat2 === 'string') {
    if (openChat2.trim().length === 0) {
      throw makeError('INVALID_INPUT', 'openChat2 must not be empty');
    }
  } else if (!isPlainObject(openChat2)) {
    throw makeError('INVALID_INPUT', 'openChat2 must be a string or an object');
  }
  const homeChatInput = facts['HomeChatInput'];
  if (!isPlainObject(homeChatInput)) {
    throw makeError('INVALID_INPUT', 'HomeChatInput must be an object');
  }
  if ('message' in homeChatInput && homeChatInput['message'] !== undefined && typeof homeChatInput['message'] !== 'string') {
    throw makeError('INVALID_INPUT', 'HomeChatInput.message must be a string');
  }
  if ('sessionId' in homeChatInput && homeChatInput['sessionId'] !== undefined && typeof homeChatInput['sessionId'] !== 'string') {
    throw makeError('INVALID_INPUT', 'HomeChatInput.sessionId must be a string');
  }
  let reply: unknown;
  try {
    reply = await deps.model({
      prompt: 'HandleOpenChat2: POST /api/hub-home/chat with HomeChatInput for the openChat2 port. Return an object whose only key is HomeChatReceipt containing the chat receipt. If the request is refused or fails, return an error field with a declared error code.',
      facts,
    });
  } catch (err) {
    if (err instanceof Error) {
      const code = (err as Error & { code?: unknown }).code;
      if (typeof code === 'string' && DECLARED_ERRORS.includes(code)) {
        throw err;
      }
      if (typeof code === 'string' && code.length > 0) {
        throw makeError('CHAT_REQUEST_FAILED', err.message || 'Chat request failed');
      }
      throw makeError('CHAT_REQUEST_FAILED', err.message || 'Chat request failed');
    }
    throw makeError('CHAT_REQUEST_FAILED', 'Chat request failed');
  }
  if (!isPlainObject(reply)) {
    throw makeError('INVALID_INPUT', 'Model reply must be an object');
  }
  const hasReceipt = 'HomeChatReceipt' in reply && reply['HomeChatReceipt'] !== undefined && reply['HomeChatReceipt'] !== null;
  const status = typeof reply['status'] === 'string' ? reply['status'] : '';
  const isRefused =
    reply['refused'] === true ||
    reply['ok'] === false ||
    status === 'refused' ||
    status === 'error' ||
    status === 'failed' ||
    ((typeof reply['error'] === 'string' || typeof reply['refusal'] === 'string') && !hasReceipt) ||
    (typeof reply['code'] === 'string' && !hasReceipt);
  if (isRefused) {
    const rawCode =
      typeof reply['error'] === 'string'
        ? reply['error']
        : typeof reply['code'] === 'string'
          ? reply['code']
          : typeof reply['errorCode'] === 'string'
            ? reply['errorCode']
            : typeof reply['error_code'] === 'string'
              ? reply['error_code']
              : 'CHAT_REQUEST_FAILED';
    const reason =
      typeof reply['reason'] === 'string'
        ? reply['reason']
        : typeof reply['message'] === 'string'
          ? reply['message']
          : typeof reply['refusal'] === 'string'
            ? reply['refusal']
            : 'Chat request refused';
    throw makeError(declaredCode(rawCode, 'CHAT_REQUEST_FAILED'), reason);
  }
  if (!('HomeChatReceipt' in reply) || reply['HomeChatReceipt'] === undefined) {
    throw makeError('MISSING_FIELD', 'Model reply is missing required field: HomeChatReceipt');
  }
  if (reply['HomeChatReceipt'] === null) {
    throw makeError('MISSING_FIELD', 'Model reply is missing required field: HomeChatReceipt');
  }
  const receipt = reply['HomeChatReceipt'];
  if (isPlainObject(receipt) && Object.keys(receipt).length === 0) {
    throw makeError('INVALID_INPUT', 'HomeChatReceipt must not be empty');
  }
  return { HomeChatReceipt: receipt };
}
