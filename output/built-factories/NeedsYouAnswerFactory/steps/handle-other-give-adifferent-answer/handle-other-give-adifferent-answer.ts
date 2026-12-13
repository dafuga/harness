function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}

function isBlankString(v: unknown): boolean {
  return typeof v !== 'string' || v.trim().length === 0;
}

function isEmptyObject(v: unknown): boolean {
  return (
    typeof v === 'object' &&
    v !== null &&
    !Array.isArray(v) &&
    Object.keys(v as Record<string, unknown>).length === 0
  );
}

export async function executeHandleOtherGiveAdifferentAnswer(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    fail('MALFORMED_REQUEST', 'Input must be an object');
  }
  const authorizedResponseData: unknown = input.authorizedResponseData;
  const differentAnswer: unknown = input.differentAnswer;

  if (
    authorizedResponseData === undefined ||
    authorizedResponseData === null ||
    (typeof authorizedResponseData === 'string' && authorizedResponseData.trim().length === 0) ||
    (Array.isArray(authorizedResponseData) && authorizedResponseData.length === 0) ||
    isEmptyObject(authorizedResponseData)
  ) {
    fail('MISSING_AUTHORIZED_DATA', 'authorizedResponseData is required');
  }
  if (differentAnswer === undefined || differentAnswer === null || isBlankString(differentAnswer)) {
    fail('MISSING_DIFFERENT_ANSWER', 'differentAnswer is required');
  }
  if (typeof differentAnswer !== 'string') {
    fail('MALFORMED_REQUEST', 'differentAnswer must be a string');
  }

  const trimmedAnswer = (differentAnswer as string).trim();

  const otherDifferentAnswerRequest: Record<string, unknown> = {
    method: 'GET',
    path: '/api/tracker-overview',
    endpoint: '/api/tracker-overview',
    url: '/api/tracker-overview',
    action: 'otherGiveADifferentAnswer',
    operation: 'otherGiveADifferentAnswer',
    label: 'Other Give a different answer',
    authorizedResponseData: authorizedResponseData,
    differentAnswer: trimmedAnswer,
    query: {
      action: 'otherGiveADifferentAnswer',
      differentAnswer: trimmedAnswer,
    },
    headers: {
      accept: 'application/json',
    },
  };

  return { otherDifferentAnswerRequest };
}
