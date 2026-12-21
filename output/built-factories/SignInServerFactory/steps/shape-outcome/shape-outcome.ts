export async function executeShapeOutcome(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (): never => {
    const error = new Error('Required input is missing') as Error & { code: string };
    error.code = 'DUPLICATE_AUTHENTICATION_ROUTE';
    throw error;
  };
  if (!Object.prototype.hasOwnProperty.call(input, 'typed handler intent') || input['typed handler intent'] == null || !Object.prototype.hasOwnProperty.call(input, 'typed handler result or thrown handler error')) fail();
  const intent = input['typed handler intent'];
  const outcome = input['typed handler result or thrown handler error'];
  const details = typeof intent === 'object' && intent !== null ? intent as Record<string, unknown> : {};
  const kind = String(details.kind ?? details.type ?? details.status ?? intent).toLowerCase().replace(/[_\s]/g, '-');
  let response: unknown;
  if (kind === 'method-not-allowed' || kind === 'methodnotallowed') {
    response = { type: 'method-not-allowed' };
  } else if (kind === 'not-found' || kind === 'notfound') {
    response = { type: 'not-found' };
  } else if (outcome instanceof Error) {
    response = { type: 'authFailure', error: outcome };
  } else if (typeof outcome === 'object' && outcome !== null && ('error' in outcome) && ((outcome as Record<string, unknown>).thrown === true || (outcome as Record<string, unknown>).type === 'error')) {
    response = { type: 'authFailure', error: (outcome as Record<string, unknown>).error };
  } else {
    response = outcome;
  }
  return { 'auth response': response };
}