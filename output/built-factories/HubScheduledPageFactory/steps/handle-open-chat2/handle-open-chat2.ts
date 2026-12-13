type ServiceError = Error & { code: string };

function serviceError(code: string, message: string): ServiceError {
  const error = new Error(message) as ServiceError;
  error.code = code;
  return error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function executeHandleOpenChat2(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    throw serviceError('MALFORMED_REQUEST', 'Input must be an object containing openChat2Request.');
  }
  const request = input.openChat2Request;
  if (!isRecord(request)) {
    throw serviceError('MALFORMED_REQUEST', 'openChat2Request is required and must be an object.');
  }
  const unauthorizedKeys = ['apiKey', 'apikey', 'secret', 'password', 'accessToken', 'refreshToken', 'authorization', 'cookie', 'privateKey'];
  for (const key of unauthorizedKeys) {
    if (key in request) {
      throw serviceError('UNAUTHORIZED_RESPONSE_DATA', 'openChat2Request contains unauthorized data: ' + key + '.');
    }
  }
  const promptRaw = request.prompt ?? request.message ?? request.text;
  if (typeof promptRaw !== 'string' || promptRaw.trim().length === 0) {
    throw serviceError('MALFORMED_REQUEST', 'openChat2Request.prompt is required and must be a non-empty string.');
  }
  const body: Record<string, unknown> = { prompt: promptRaw.trim() };
  const stringFields = ['sessionId', 'conversationId', 'pageId', 'hubId', 'chatId'];
  for (const field of stringFields) {
    const value = request[field];
    if (value !== undefined) {
      if (typeof value !== 'string' || value.trim().length === 0) {
        throw serviceError('MALFORMED_REQUEST', 'openChat2Request.' + field + ' must be a non-empty string when supplied.');
      }
      body[field] = value.trim();
    }
  }
  if (request.context !== undefined) {
    if (!isRecord(request.context) && !Array.isArray(request.context)) {
      throw serviceError('MALFORMED_REQUEST', 'openChat2Request.context must be an object or array when supplied.');
    }
    body.context = request.context;
  }
  if (request.messages !== undefined) {
    if (!Array.isArray(request.messages)) {
      throw serviceError('MALFORMED_REQUEST', 'openChat2Request.messages must be an array when supplied.');
    }
    body.messages = request.messages;
  }
  if (request.metadata !== undefined) {
    if (!isRecord(request.metadata)) {
      throw serviceError('MALFORMED_REQUEST', 'openChat2Request.metadata must be an object when supplied.');
    }
    body.metadata = request.metadata;
  }
  const openChat2ApiRequest = {
    method: 'POST',
    url: '/api/hub-home/chat',
    path: '/api/hub-home/chat',
    headers: { 'content-type': 'application/json' },
    body,
  };
  return { openChat2ApiRequest };
}
