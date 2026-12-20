const TERMINAL = {
  answered: 'answered',
  rateLimited: 'rateLimited',
  refused: 'refused',
} as const;

type CodedError = Error & { code: string; state: string };

function makeError(code: string, message: string, state: string): CodedError {
  const err = new Error(message) as CodedError;
  err.code = code;
  err.state = state;
  return err;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pickString(obj: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === 'string' && value.trim().length > 0) {
      return value;
    }
  }
  return undefined;
}

function normalizeSignal(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
}

function signalCode(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const norm = normalizeSignal(value);
    if (norm.includes('RATE_LIMIT') || norm.includes('RATELIMIT') || norm.includes('TOO_MANY_REQUESTS')) {
      return 'RATE_LIMITED';
    }
    if (norm.includes('LIMIT_STORE_DOWN') || norm.includes('STORE_DOWN') || norm.includes('LIMITSTORE')) {
      return 'LIMIT_STORE_DOWN';
    }
    if (norm.includes('UNAUTHORIZED') || norm.includes('NOT_AUTHORIZED') || norm.includes('FORBIDDEN') || norm.includes('ACCESS_DENIED') || norm.includes('REFUSED')) {
      return 'UNAUTHORIZED';
    }
    return undefined;
  }
  if (isRecord(value)) {
    const direct = pickString(value, ['code', 'errorCode', 'error_code', 'status', 'state', 'outcome']);
    const fromDirect = signalCode(direct);
    if (fromDirect) {
      return fromDirect;
    }
    if ('error' in value) {
      return signalCode(value.error);
    }
  }
  return undefined;
}

function throwForCode(code: string): never {
  if (code === 'RATE_LIMITED') {
    throw makeError('RATE_LIMITED', 'Rate limited before the host answer could be confirmed.', TERMINAL.rateLimited);
  }
  if (code === 'LIMIT_STORE_DOWN') {
    throw makeError('LIMIT_STORE_DOWN', 'The limit store is unavailable.', TERMINAL.refused);
  }
  throw makeError('UNAUTHORIZED', 'The request was refused as unauthorized.', TERMINAL.refused);
}

function throwForSource(source: unknown): void {
  if (!isRecord(source)) {
    return;
  }
  if (source.rateLimited === true) {
    throwForCode('RATE_LIMITED');
  }
  if (source.limitStoreDown === true) {
    throwForCode('LIMIT_STORE_DOWN');
  }
  if (source.unauthorized === true) {
    throwForCode('UNAUTHORIZED');
  }
  const code = signalCode(source);
  if (code) {
    throwForCode(code);
  }
}

function throwForActions(value: unknown): void {
  if (!Array.isArray(value)) {
    return;
  }
  for (const item of value) {
    const code = signalCode(item);
    if (code) {
      throwForCode(code);
    }
  }
}

function isExplicitlyUntrusted(receipt: Record<string, unknown>): boolean {
  if (receipt.trusted === false || receipt.isTrusted === false || receipt.verified === false) {
    return true;
  }
  const level = pickString(receipt, ['trustLevel', 'trust', 'verification']);
  if (level) {
    const norm = normalizeSignal(level);
    if (norm.includes('UNTRUSTED') || norm.includes('UNVERIFIED') || norm === 'FALSE' || norm === 'NONE') {
      return true;
    }
  }
  return false;
}

export async function executeConfirmAnswerReceipt(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    throw makeError('HOST_RECEIPT_MISSING', 'A routed answer host receipt is missing.', TERMINAL.refused);
  }
  const intentCandidate = input.routedRequestIntent;
  const receiptCandidate = input.routedAnswerHostReceipt;
  throwForSource(input);
  if (isRecord(intentCandidate)) {
    throwForSource(intentCandidate);
  }
  if (isRecord(receiptCandidate)) {
    throwForSource(receiptCandidate);
  }
  throwForActions(input.$actions);
  const correlationId = pickString(input, ['correlationId', 'correlationID', 'correlation_id']);
  if (!correlationId) {
    throw makeError('HOST_RECEIPT_MISSING', 'correlationId is missing.', TERMINAL.refused);
  }
  if (!isRecord(intentCandidate)) {
    throw makeError('HOST_RECEIPT_MISSING', 'routedRequestIntent is missing.', TERMINAL.refused);
  }
  if (!isRecord(receiptCandidate)) {
    throw makeError('HOST_RECEIPT_MISSING', 'routedAnswerHostReceipt is missing.', TERMINAL.refused);
  }
  const intent = intentCandidate;
  const receipt = receiptCandidate;
  if (isExplicitlyUntrusted(receipt)) {
    throw makeError('UNAUTHORIZED', 'The routed answer host receipt is not trusted.', TERMINAL.refused);
  }
  const intentCorrelationId = pickString(intent, ['correlationId', 'correlationID', 'correlation_id']);
  if (intentCorrelationId && intentCorrelationId !== correlationId) {
    throw makeError('HOST_RECEIPT_MISSING', 'The routed request intent does not match correlationId.', TERMINAL.refused);
  }
  const receiptCorrelationId = pickString(receipt, ['correlationId', 'correlationID', 'correlation_id']);
  if (!receiptCorrelationId || receiptCorrelationId !== correlationId) {
    throw makeError('HOST_RECEIPT_MISSING', 'The routed answer host receipt does not match correlationId.', TERMINAL.refused);
  }
  const intentFactory = pickString(intent, ['targetFactory', 'factory', 'factoryRoute', 'routedFactory', 'destinationFactory']);
  const receiptFactory = pickString(receipt, ['targetFactory', 'factory', 'factoryRoute', 'hostFactory', 'routedFactory', 'destinationFactory']);
  if (intentFactory && receiptFactory && intentFactory !== receiptFactory) {
    throw makeError('HOST_RECEIPT_MISSING', 'The routed answer host receipt does not match the target factory.', TERMINAL.refused);
  }
  const matchKeys = ['resourceId', 'resourceType', 'operation', 'actorId', 'scope'];
  for (const key of matchKeys) {
    const intentValue = pickString(intent, [key]);
    const receiptValue = pickString(receipt, [key]);
    if (intentValue && receiptValue && intentValue !== receiptValue) {
      throw makeError('HOST_RECEIPT_MISSING', 'The routed answer host receipt does not match the routed request intent.', TERMINAL.refused);
    }
  }
  const payloadKeys = ['answer', 'result', 'data', 'payload', 'value', 'response', 'output'];
  let payload: unknown = undefined;
  let hasPayload = false;
  for (const key of payloadKeys) {
    if (key in receipt) {
      payload = receipt[key];
      hasPayload = true;
      break;
    }
  }
  const resourceId = pickString(receipt, ['resourceId']) ?? pickString(intent, ['resourceId']);
  const resourceType = pickString(receipt, ['resourceType']) ?? pickString(intent, ['resourceType']);
  const operation = pickString(receipt, ['operation']) ?? pickString(intent, ['operation']);
  const actorId = pickString(receipt, ['actorId']) ?? pickString(intent, ['actorId']);
  const scope = pickString(receipt, ['scope']) ?? pickString(intent, ['scope', 'authorizedScope']);
  const fallbackData: Record<string, unknown> = {};
  if (resourceId) {
    fallbackData.resourceId = resourceId;
  }
  if (resourceType) {
    fallbackData.resourceType = resourceType;
  }
  if (operation) {
    fallbackData.operation = operation;
  }
  const factory = intentFactory ?? receiptFactory ?? null;
  const receiptId = pickString(receipt, ['receiptId', 'hostReceiptId', 'id']) ?? null;
  const answer = {
    state: TERMINAL.answered,
    status: TERMINAL.answered,
    correlationId,
    factory,
    targetFactory: factory,
    resourceId: resourceId ?? null,
    resourceType: resourceType ?? null,
    operation: operation ?? null,
    actorId: actorId ?? null,
    scope: scope ?? null,
    receiptId,
    trusted: true,
    data: hasPayload ? payload : fallbackData,
  };
  return { answer };
}
