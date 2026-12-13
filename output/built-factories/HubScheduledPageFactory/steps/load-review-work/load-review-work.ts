type CodedError = Error & { code: string };

function fail(code: string, message: string): never {
  const error = new Error(message) as CodedError;
  error.code = code;
  throw error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function executeLoadReviewWork(
  input: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    fail('MALFORMED_REQUEST', 'Input must be an object containing reviewWorkRequest.');
  }

  const request = (input as Record<string, unknown>).reviewWorkRequest;
  if (!isRecord(request)) {
    fail(
      'MALFORMED_REQUEST',
      'reviewWorkRequest is required and must be an object.',
    );
  }

  const req = request as Record<string, unknown>;

  if (
    req.authorized !== undefined &&
    typeof req.authorized !== 'boolean'
  ) {
    fail('MALFORMED_REQUEST', 'reviewWorkRequest.authorized must be a boolean when supplied.');
  }

  const hasResponseData =
    Object.prototype.hasOwnProperty.call(req, 'responseData') ||
    Object.prototype.hasOwnProperty.call(req, 'rawResponse') ||
    Object.prototype.hasOwnProperty.call(req, 'unauthorizedResponseData');

  if (
    req.authorized === false ||
    req.isAuthorized === false ||
    req.authorization === false ||
    req.authorization === 'denied' ||
    req.authorization === 'unauthorized' ||
    (hasResponseData && req.authorized !== true)
  ) {
    fail(
      'UNAUTHORIZED_RESPONSE_DATA',
      'reviewWorkRequest does not contain authorized data for reviewWork.',
    );
  }

  if (
    req.section !== undefined &&
    req.section !== 'reviewWork'
  ) {
    fail('MALFORMED_REQUEST', 'reviewWorkRequest.section must be "reviewWork" when supplied.');
  }

  const allowedKeys = [
    'cursor',
    'filter',
    'limit',
    'orgId',
    'page',
    'search',
    'since',
    'status',
    'until',
    'userId',
  ] as const;

  const query: Record<string, string | number | boolean> = {
    section: 'reviewWork',
  };

  for (const key of allowedKeys) {
    if (!Object.prototype.hasOwnProperty.call(req, key)) continue;
    const value = req[key];
    if (value === undefined || value === null) continue;
    if (
      typeof value !== 'string' &&
      typeof value !== 'number' &&
      typeof value !== 'boolean'
    ) {
      fail(
        'MALFORMED_REQUEST',
        'reviewWorkRequest.' + key + ' must be a string, number, or boolean.',
      );
    }
    if (typeof value === 'number' && !Number.isFinite(value)) {
      fail('MALFORMED_REQUEST', 'reviewWorkRequest.' + key + ' must be finite.');
    }
    query[key] = value as string | number | boolean;
  }

  if (query.limit !== undefined) {
    const limit = query.limit;
    if (
      typeof limit !== 'number' ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      fail('MALFORMED_REQUEST', 'reviewWorkRequest.limit must be an integer from 1 to 100.');
    }
  }

  if (query.page !== undefined) {
    const page = query.page;
    if (
      (typeof page === 'number' && (!Number.isInteger(page) || page < 1)) ||
      (typeof page === 'boolean')
    ) {
      fail('MALFORMED_REQUEST', 'reviewWorkRequest.page must be a positive integer or a string.');
    }
  }

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    params.set(key, String(value));
  }

  const reviewWorkApiRequest = {
    method: 'GET',
    path: '/api/hub-home',
    url: '/api/hub-home?' + params.toString(),
    query,
    headers: {
      Accept: 'application/json',
    },
  };

  return { reviewWorkApiRequest };
}
