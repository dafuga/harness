type ErrCode = 'MALFORMED_REQUEST' | 'MISSING_AUTHORIZED_DATA' | 'MISSING_DIFFERENT_ANSWER';

function fail(code: ErrCode, message: string): never {
  const err = new Error(message) as Error & { code: ErrCode };
  err.code = code;
  throw err;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const ANSWER_KEYS = [
  'differentAnswer',
  'different_answer',
  'revisedAnswer',
  'revised_answer',
  'newAnswer',
  'new_answer',
  'correctedAnswer',
  'corrected_answer',
  'replacementAnswer',
  'replacement_answer',
  'alternativeAnswer',
  'alternative_answer',
] as const;

function extractFromRecord(rec: Record<string, unknown>, depth: number): string | undefined {
  for (const key of ANSWER_KEYS) {
    if (key in rec) {
      const v = rec[key];
      if (typeof v === 'string') {
        const t = v.trim();
        if (t.length > 0) return t;
        fail('MISSING_DIFFERENT_ANSWER', 'authorizedResponseData contains no different answer');
      }
      if (isRecord(v)) {
        for (const inner of ['text', 'value', 'answer', 'differentAnswer', 'content']) {
          const iv = v[inner];
          if (typeof iv === 'string' && iv.trim().length > 0) return iv.trim();
        }
        fail('MALFORMED_REQUEST', 'authorizedResponseData different answer is malformed');
      }
      fail('MALFORMED_REQUEST', 'authorizedResponseData different answer is malformed');
    }
  }
  if (depth < 2) {
    for (const nestKey of ['response', 'data', 'authorizedResponseData', 'payload', 'result']) {
      const nested = rec[nestKey];
      if (isRecord(nested)) {
        const found = extractFromRecord(nested, depth + 1);
        if (found !== undefined) return found;
      } else if (nested !== undefined && nestKey !== 'authorizedResponseData') {
        // ignore non-record nested containers; top-level shape already validated
      }
    }
  }
  // Fallback generic answer field, only if no specific different-answer key exists.
  if (typeof rec.answer === 'string' && rec.answer.trim().length > 0) {
    // Accept only when caller signals a difference, to avoid masking missing-different-answer.
    const signals = [rec.isDifferent, rec.hasDifferentAnswer, rec.different, rec.changed];
    if (signals.some((s) => s === true)) return rec.answer.trim();
    if ('different' in rec || 'hasDifferentAnswer' in rec) {
      fail('MISSING_DIFFERENT_ANSWER', 'authorizedResponseData contains no different answer');
    }
  }
  return undefined;
}

export async function executeHandleReviseRequestChangesBeforeWeContinue(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    fail('MISSING_AUTHORIZED_DATA', 'authorizedResponseData is missing');
  }
  const authorizedResponseData = (input as Record<string, unknown>).authorizedResponseData;
  if (authorizedResponseData === undefined || authorizedResponseData === null) {
    fail('MISSING_AUTHORIZED_DATA', 'authorizedResponseData is missing');
  }
  if (!isRecord(authorizedResponseData)) {
    fail('MALFORMED_REQUEST', 'authorizedResponseData is malformed');
  }
  // Reject clearly malformed shapes: known answer fields present with wrong types
  // are handled in extractFromRecord. Also reject array-valued answer containers.
  const differentAnswer = extractFromRecord(authorizedResponseData, 0);
  if (differentAnswer === undefined) {
    fail('MISSING_DIFFERENT_ANSWER', 'authorizedResponseData contains no different answer');
  }
  const originalRaw = authorizedResponseData.originalAnswer;
  const originalAnswer = typeof originalRaw === 'string' && originalRaw.trim().length > 0 ? originalRaw.trim() : undefined;
  const reasonRaw = authorizedResponseData.reason;
  const reason = typeof reasonRaw === 'string' && reasonRaw.trim().length > 0 ? reasonRaw.trim() : undefined;
  const query: Record<string, string> = {
    action: 'reviseRequestChangesBeforeWeContinue',
    label: 'Revise Request changes before we continue',
    differentAnswer,
  };
  if (originalAnswer !== undefined) query.originalAnswer = originalAnswer;
  if (reason !== undefined) query.reason = reason;
  const reviseRequestChangesRequest = {
    method: 'GET',
    url: '/api/tracker-overview',
    path: '/api/tracker-overview',
    query,
    headers: { accept: 'application/json' },
  };
  return { reviseRequestChangesRequest };
}
