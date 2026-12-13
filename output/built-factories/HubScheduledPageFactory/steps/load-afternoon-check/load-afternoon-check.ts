export async function executeLoadAfternoonCheck(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const makeError = (code: string, message: string): Error & { code: string } => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    return err;
  };
  const malformed = (): never => {
    throw makeError('MALFORMED_REQUEST', 'afternoonCheckRequest is required and must be a non-empty string, object, or array');
  };
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    malformed();
  }
  if (!Object.prototype.hasOwnProperty.call(input, 'afternoonCheckRequest')) {
    malformed();
  }
  const request: unknown = input.afternoonCheckRequest;
  if (request === undefined || request === null) {
    malformed();
  }
  if (typeof request === 'string') {
    if (request.trim().length === 0) {
      malformed();
    }
    return { afternoonCheckResult: { request: request.trim() } };
  }
  if (typeof request !== 'object') {
    malformed();
  }
  if (Array.isArray(request)) {
    if (request.length === 0) {
      malformed();
    }
  } else if (Object.keys(request as Record<string, unknown>).length === 0) {
    malformed();
  }
  const unauthorizedKeys = new Set([
    'unauthorizedResponseData',
    '__unauthorizedResponseData',
    'apiKey',
    'apikey',
    'secret',
    'password',
    'accessToken',
    'token',
    'authorization',
    'credential',
    'credentials'
  ]);
  const seen = new Set<unknown>();
  const cloneDerived = (value: unknown): unknown => {
    if (value === null || typeof value !== 'object') {
      return value;
    }
    if (seen.has(value)) {
      malformed();
    }
    seen.add(value);
    if (Array.isArray(value)) {
      const arr: unknown[] = value.map((item) => cloneDerived(item));
      seen.delete(value);
      return arr;
    }
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (unauthorizedKeys.has(key)) {
        throw makeError('UNAUTHORIZED_RESPONSE_DATA', 'afternoonCheckRequest contains unauthorized response data');
      }
      out[key] = cloneDerived(val);
    }
    seen.delete(value);
    return out;
  };
  const derived = cloneDerived(request);
  return { afternoonCheckResult: derived };
}
