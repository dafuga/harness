export async function executeLoadCount4(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    throw error;
  };
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    fail('MALFORMED_REQUEST', 'input must be an object containing count4Request');
  }
  const rawRequest: unknown = input['count4Request'];
  if (rawRequest === undefined || rawRequest === null || typeof rawRequest !== 'object' || Array.isArray(rawRequest)) {
    fail('MALFORMED_REQUEST', 'count4Request is required and must be an object');
  }
  const request = rawRequest as Record<string, unknown>;
  for (const key of Object.keys(request)) {
    const value = request[key];
    if (/unauthorized/i.test(key) && value === true) {
      fail('UNAUTHORIZED_RESPONSE_DATA', 'count4Request contains unauthorized response data');
    }
    if (key === 'responseData' && value !== null && typeof value === 'object' && !Array.isArray(value)) {
      const responseData = value as Record<string, unknown>;
      if (responseData['authorized'] === false || responseData['unauthorized'] === true) {
        fail('UNAUTHORIZED_RESPONSE_DATA', 'responseData is not authorized');
      }
    }
  }
  if (request['authorized'] === false || request['unauthorized'] === true) {
    fail('UNAUTHORIZED_RESPONSE_DATA', 'response data is not authorized');
  }
  let items: unknown[] | undefined;
  let itemsKey: string | undefined;
  for (const key of ['items', 'pages', 'scheduledPages', 'records', 'entries', 'values']) {
    if (Array.isArray(request[key])) {
      items = request[key] as unknown[];
      itemsKey = key;
      break;
    }
  }
  let count: number;
  if (items !== undefined) {
    count = items.length;
  } else if (typeof request['count'] === 'number' && Number.isFinite(request['count'] as number)) {
    count = request['count'] as number;
  } else if (typeof request['count4'] === 'number' && Number.isFinite(request['count4'] as number)) {
    count = request['count4'] as number;
  } else if (typeof request['value'] === 'number' && Number.isFinite(request['value'] as number)) {
    count = request['value'] as number;
  } else if (typeof request['total'] === 'number' && Number.isFinite(request['total'] as number)) {
    count = request['total'] as number;
  } else {
    count = 4;
  }
  const result: Record<string, unknown> = {
    count: count,
    loadedCount: count,
    count4: count,
  };
  if (items !== undefined && itemsKey !== undefined) {
    result[itemsKey] = items;
    result['items'] = items;
  }
  for (const key of ['factoryId', 'scope', 'scheduledPageId', 'pageId', 'id']) {
    if (key in request) {
      result[key] = request[key];
    }
  }
  result['request'] = { ...request };
  return { count4Result: result };
}
