function makeError(code: string, message: string): Error & { code: string } {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  return error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export async function executeReadDrafts(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    throw makeError('NOT_APPROVED', 'scopedRequest is missing');
  }
  const scopedRequest: unknown = input.scopedRequest;
  if (!isRecord(scopedRequest)) {
    throw makeError('NOT_APPROVED', 'scopedRequest is missing');
  }
  if (scopedRequest.service !== 'messagesserverfactory') {
    throw makeError('MISSING_OR_MISMATCHED_HOST_RECEIPT', 'scopedRequest service does not match messagesserverfactory');
  }
  if (scopedRequest.approved !== true) {
    throw makeError('NOT_APPROVED', 'scopedRequest was not approved');
  }
  if (!isNonEmptyString(scopedRequest.actor) || !isNonEmptyString(scopedRequest.correlationId)) {
    throw makeError('UNCONFIRMED', 'scopedRequest actor and correlationId must be confirmed');
  }
  const authorizedScope: unknown = scopedRequest.authorizedScope;
  if (!Array.isArray(authorizedScope) || !authorizedScope.includes('messages.read')) {
    throw makeError('SCOPE_DENIED', 'messages.read scope is not authorized');
  }
  const scopesChecked: unknown = scopedRequest.scopesChecked;
  if (!Array.isArray(scopesChecked)) {
    throw makeError('UNCONFIRMED', 'scope check was not confirmed');
  }
  if (!scopesChecked.includes('messages.read')) {
    throw makeError('SCOPE_DENIED', 'messages.read scope was not checked');
  }
  const draftRecords: unknown = input.draftRecords;
  if (draftRecords === undefined || draftRecords === null) {
    throw makeError('MISSING_OR_MISMATCHED_HOST_RECEIPT', 'draftRecords from GET /api/outgoing-drafts is missing');
  }
  let drafts: unknown[];
  if (Array.isArray(draftRecords)) {
    drafts = draftRecords;
  } else if (isRecord(draftRecords) && Array.isArray(draftRecords.drafts)) {
    drafts = draftRecords.drafts;
  } else {
    throw makeError('MISSING_OR_MISMATCHED_HOST_RECEIPT', 'draftRecords from GET /api/outgoing-drafts is missing or mismatched');
  }
  return { drafts: [...drafts] };
}
