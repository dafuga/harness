export async function executeHandleOpenChat4(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  };
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    fail('MALFORMED_REQUEST', 'Input must be an object containing openChat4Request');
  }
  const request: unknown = (input as Record<string, unknown>).openChat4Request;
  if (request === undefined || request === null || (typeof request === 'string' && request.trim() === '') || (typeof request === 'object' && !Array.isArray(request) && Object.keys(request as Record<string, unknown>).length === 0)) {
    fail('MALFORMED_REQUEST', 'openChat4Request is required and must not be empty');
  }
  if (Array.isArray(request) || (typeof request !== 'string' && typeof request !== 'object')) {
    fail('MALFORMED_REQUEST', 'openChat4Request must be a string or an object');
  }
  const forbiddenKeys = new Set(['rawResponse', 'providerResponse', 'upstreamResponse', 'responseData', 'completionResponse', 'secret', 'apiKey', 'password', 'privateKey']);
  const authKeys = new Set(['authorization', 'authToken', 'accessToken', 'token']);
  let body: Record<string, unknown> = {};
  let authorization: string | undefined;
  if (typeof request === 'string') {
    body = { message: request };
  } else {
    const req = request as Record<string, unknown>;
    if (req.authorized === false || req.isAuthorized === false || req.unauthorized === true) {
      fail('UNAUTHORIZED_RESPONSE_DATA', 'openChat4Request is not authorized response data');
    }
    for (const key of Object.keys(req)) {
      if (forbiddenKeys.has(key)) {
        fail('UNAUTHORIZED_RESPONSE_DATA', 'openChat4Request contains unauthorized response data');
      }
    }
    const nestedHeaders = req.headers && typeof req.headers === 'object' && !Array.isArray(req.headers) ? (req.headers as Record<string, unknown>) : undefined;
    if (nestedHeaders) {
      for (const key of Object.keys(nestedHeaders)) {
        if (forbiddenKeys.has(key)) {
          fail('UNAUTHORIZED_RESPONSE_DATA', 'openChat4Request contains unauthorized response data');
        }
      }
    }
    for (const [key, value] of Object.entries(req)) {
      if (key === 'headers') continue;
      if (authKeys.has(key)) {
        if (typeof value === 'string' && value.length > 0 && !authorization) {
          authorization = value.toLowerCase().startsWith('bearer ') ? value : 'Bearer ' + value;
        }
        continue;
      }
      body[key] = value;
    }
    if (nestedHeaders) {
      const hdrs: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(nestedHeaders)) {
        const lk = k.toLowerCase();
        if (lk === 'authorization' && typeof v === 'string' && v.length > 0 && !authorization) {
          authorization = v;
        } else if (lk !== 'authorization') {
          hdrs[k] = v;
        }
      }
      if (Object.keys(hdrs).length > 0) body.headers = hdrs;
    }
    const messageCandidate = body.message ?? body.content ?? body.prompt ?? body.text ?? body.query ?? body.input;
    if (typeof messageCandidate === 'string' && messageCandidate.trim() !== '') {
      body.message = messageCandidate;
    }
    if (body.sessionId === undefined && typeof body.conversationId === 'string') body.sessionId = body.conversationId;
    if (body.sessionId === undefined && typeof body.chatId === 'string') body.sessionId = body.chatId;
  }
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (authorization) headers.authorization = authorization;
  body = { action: 'openChat4', chat: 'openChat4', ...body };
  const openChat4ApiRequest: Record<string, unknown> = {
    method: 'POST',
    url: '/api/hub-home/chat',
    path: '/api/hub-home/chat',
    endpoint: '/api/hub-home/chat',
    headers,
    body,
  };
  return { openChat4ApiRequest };
}
