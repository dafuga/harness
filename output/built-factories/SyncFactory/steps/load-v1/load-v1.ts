export async function executeLoadV1(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (message: string): never => {
    const err = new Error(`MALFORMED_REQUEST: ${message}`) as Error & { code: string };
    err.code = 'MALFORMED_REQUEST';
    throw err;
  };
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    fail('input must be an object containing request');
  }
  if (!('request' in input) || input.request === undefined || input.request === null) {
    fail('request is required');
  }
  const request = input.request;
  let morningSync: unknown;
  if (typeof request === 'string') {
    if (request.trim().length === 0) fail('request must not be empty');
    morningSync = request;
  } else if (Array.isArray(request)) {
    if (request.length === 0) fail('request must not be empty');
    try {
      morningSync = JSON.parse(JSON.stringify(request)) as unknown;
    } catch {
      fail('request must be serializable data');
    }
  } else if (typeof request === 'object') {
    const reqObj = request as Record<string, unknown>;
    if (Object.keys(reqObj).length === 0) fail('request must not be empty');
    let cloned: Record<string, unknown>;
    try {
      cloned = JSON.parse(JSON.stringify(reqObj)) as Record<string, unknown>;
    } catch {
      fail('request must be serializable data');
    }
    morningSync = cloned!.morningSync !== undefined ? cloned!.morningSync : cloned!;
    if (morningSync === null || morningSync === undefined || (typeof morningSync === 'object' && Object.keys(morningSync as Record<string, unknown>).length === 0)) {
      fail('request must contain morning sync data');
    }
  } else {
    fail('request must be an object, array, or non-empty string');
  }
  return { morningSync };
}
