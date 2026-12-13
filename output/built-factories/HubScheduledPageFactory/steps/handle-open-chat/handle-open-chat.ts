export async function executeHandleOpenChat(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const declared = new Set(['CHAT_REQUEST_FAILED', 'SNAPSHOT_UNAVAILABLE', 'MISSING_FIELD', 'INVALID_INPUT']);
  const fail = (code: string, message: string): Error => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    return err;
  };
  if (!deps || typeof deps.model !== 'function') {
    throw fail('INVALID_INPUT', 'A model dependency is required');
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw fail('INVALID_INPUT', 'Input must be an object');
  }
  if (!('openChat' in input) || input.openChat === undefined || input.openChat === null) {
    throw fail('MISSING_FIELD', 'Missing field: openChat');
  }
  if (!('HomeChatInput' in input) || input.HomeChatInput === undefined || input.HomeChatInput === null) {
    throw fail('MISSING_FIELD', 'Missing field: HomeChatInput');
  }
  const homeChatInput = input.HomeChatInput;
  if (typeof homeChatInput !== 'object' || Array.isArray(homeChatInput)) {
    throw fail('INVALID_INPUT', 'HomeChatInput must be an object');
  }
  const record = homeChatInput as Record<string, unknown>;
  const messageValue = record.message !== undefined ? record.message : record.text !== undefined ? record.text : record.prompt !== undefined ? record.prompt : record.content;
  if (messageValue === undefined || messageValue === null) {
    throw fail('MISSING_FIELD', 'Missing field: HomeChatInput.message');
  }
  if (typeof messageValue !== 'string' || messageValue.trim().length === 0) {
    throw fail('INVALID_INPUT', 'HomeChatInput.message must be a non-empty string');
  }
  const facts: Record<string, unknown> = {};
  for (const key of Object.keys(input)) {
    if (key !== '$model') {
      facts[key] = input[key];
    }
  }
  let reply: Record<string, unknown>;
  try {
    reply = await deps.model({
      prompt: 'Handle POST /api/hub-home/chat for the openChat port. Use the supplied HomeChatInput facts and return a HomeChatReceipt as HomeChatReceipt. If the request cannot be completed, report a declared error instead of a receipt.',
      facts,
    });
  } catch (caught) {
    if (caught instanceof Error) {
      const code = (caught as Error & { code?: unknown }).code;
      if (typeof code === 'string' && declared.has(code)) {
        throw caught;
      }
      const mapped = fail('CHAT_REQUEST_FAILED', caught.message || 'Chat request failed');
      throw mapped;
    }
    throw fail('CHAT_REQUEST_FAILED', 'Chat request failed');
  }
  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) {
    throw fail('CHAT_REQUEST_FAILED', 'Model reply must be an object');
  }
  const replyError = reply.error;
  if (typeof replyError === 'string' && replyError.length > 0) {
    throw fail(declared.has(replyError) ? replyError : 'CHAT_REQUEST_FAILED', typeof reply.message === 'string' ? reply.message : 'Chat request failed');
  }
  const replyCode = reply.code;
  if (reply.refused === true || reply.ok === false || reply.status === 'refused' || reply.status === 'failed' || reply.status === 'error') {
    const code = typeof replyCode === 'string' && declared.has(replyCode) ? replyCode : typeof replyError === 'string' && declared.has(replyError) ? replyError : 'CHAT_REQUEST_FAILED';
    throw fail(code, typeof reply.message === 'string' ? reply.message : typeof reply.reason === 'string' ? reply.reason : 'Chat request refused');
  }
  if (!('HomeChatReceipt' in reply) || reply.HomeChatReceipt === undefined) {
    throw fail('MISSING_FIELD', 'Missing field: HomeChatReceipt');
  }
  if (reply.HomeChatReceipt === null) {
    throw fail('CHAT_REQUEST_FAILED', 'Chat request failed');
  }
  return { HomeChatReceipt: reply.HomeChatReceipt };
}
