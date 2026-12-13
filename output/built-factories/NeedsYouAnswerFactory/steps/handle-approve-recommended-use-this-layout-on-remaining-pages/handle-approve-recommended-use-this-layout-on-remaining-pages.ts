type Err = Error & { code: string };
function fail(code: string, message: string): never {
  const err = new Error(message) as Err;
  err.code = code;
  throw err;
}
function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function nonEmptyString(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim().length > 0 ? v : undefined;
}
export async function executeHandleApproveRecommendedUseThisLayoutOnRemainingPages(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input) || input.authorizedResponseData === undefined || input.authorizedResponseData === null) {
    fail('MISSING_AUTHORIZED_DATA', 'authorizedResponseData is required');
  }
  const data = (input as Record<string, unknown>).authorizedResponseData;
  if (!isRecord(data)) {
    fail('MALFORMED_REQUEST', 'authorizedResponseData must be an object');
  }
  const record = data as Record<string, unknown>;
  const aliasKeys = ['differentAnswer', 'different_answer', 'differentResponse', 'otherAnswer', 'selectedAnswer', 'answer', 'response', 'choice', 'decision', 'approvedAction', 'recommendedAction'];
  let differentAnswer: string | undefined;
  let presentKey: string | undefined;
  for (const key of aliasKeys) {
    if (Object.prototype.hasOwnProperty.call(record, key)) {
      presentKey = key;
      differentAnswer = nonEmptyString(record[key]);
      break;
    }
  }
  if (presentKey === undefined) {
    const nested = record.different;
    if (isRecord(nested) && Object.prototype.hasOwnProperty.call(nested, 'answer')) {
      presentKey = 'different.answer';
      differentAnswer = nonEmptyString((nested as Record<string, unknown>).answer);
    }
  }
  if (presentKey === undefined) {
    fail('MISSING_DIFFERENT_ANSWER', 'authorizedResponseData lacks a different answer');
  }
  if (differentAnswer === undefined) {
    fail('MALFORMED_REQUEST', 'different answer must be a non-empty string');
  }
  const query: Record<string, unknown> = {
    action: 'approveRecommendedUseThisLayoutOnRemainingPages',
    operation: 'approveRecommendedUseThisLayoutOnRemainingPages',
    differentAnswer: differentAnswer,
  };
  const idKeys = ['decisionId', 'itemId', 'trackerId', 'questionId', 'responseId', 'id'];
  for (const key of idKeys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim().length > 0) {
      query[key] = value;
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      query[key] = value;
    }
  }
  const approveRecommendedRequest = {
    method: 'GET',
    type: 'GET',
    url: '/api/tracker-overview',
    path: '/api/tracker-overview',
    endpoint: '/api/tracker-overview',
    operation: 'approveRecommendedUseThisLayoutOnRemainingPages',
    label: 'Approve Recommended Use this layout on remaining pages',
    differentAnswer: differentAnswer,
    query: query,
    params: query,
    headers: { Accept: 'application/json' },
  };
  return { approveRecommendedRequest: approveRecommendedRequest };
}
