function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cloneValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => cloneValue(item));
  }
  if (isRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      out[key] = cloneValue(value[key]);
    }
    return out;
  }
  return value;
}

const UNAUTHORIZED_KEYS = [
  'unauthorizedResponseData',
  'rawResponseData',
  'responseData',
];

function containsUnauthorizedKey(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.some((item) => containsUnauthorizedKey(item));
  }
  if (isRecord(value)) {
    for (const key of Object.keys(value)) {
      if (UNAUTHORIZED_KEYS.includes(key)) return true;
      if (containsUnauthorizedKey(value[key])) return true;
    }
  }
  return false;
}

export async function executeHandleTracker(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    fail('MALFORMED_REQUEST', 'Input must be an object containing trackerRequest.');
  }
  const trackerRequest = (input as Record<string, unknown>).trackerRequest;
  if (trackerRequest === undefined || trackerRequest === null) {
    fail('MALFORMED_REQUEST', 'Missing required input: trackerRequest.');
  }
  if (typeof trackerRequest === 'string') {
    if (trackerRequest.trim().length === 0) {
      fail('MALFORMED_REQUEST', 'trackerRequest must not be empty.');
    }
    const trackerResult = {
      handled: true,
      status: 'ok',
      request: trackerRequest,
    };
    return { trackerResult };
  }
  if (!isRecord(trackerRequest)) {
    fail('MALFORMED_REQUEST', 'trackerRequest must be an object or a non-empty string.');
  }
  if (containsUnauthorizedKey(trackerRequest)) {
    fail('UNAUTHORIZED_RESPONSE_DATA', 'trackerRequest contains unauthorized response data.');
  }
  const trackerResult = {
    handled: true,
    status: 'ok',
    request: cloneValue(trackerRequest),
  };
  return { trackerResult };
}
