type ConfirmDeliveryErrorCode = 'UNAUTHENTICATED' | 'FOREIGN_CALLER' | 'INVALID_ACK' | 'INVALID_RECEIPT';

function fail(code: ConfirmDeliveryErrorCode): never {
  const error = new Error(code) as Error & { code: ConfirmDeliveryErrorCode };
  error.code = code;
  throw error;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

export async function executeConfirmDelivery(
  input: Record<string, unknown>,
  deps: {
    chief_inbox: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
    chief_outbox: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
    webhook: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  }
): Promise<Record<string, unknown>> {
  const intent = record(input['outbox-write-intent']);
  const receiptInput = input['delivery-receipt'];
  const generation = input['active-fence-generation'];
  if (!intent || receiptInput === undefined || generation === undefined) fail('INVALID_ACK');

  if (receiptInput === null || receiptInput === false) {
    fail('INVALID_RECEIPT');
  }

  const receipt = record(receiptInput);
  if (!receipt) fail('INVALID_RECEIPT');

  const rowId = intent['outbox-row-id'] ?? intent['row-id'];
  const nodeHeader = intent['node-header'];
  const receiptRowId = receipt['outbox-row-id'] ?? receipt['row-id'];
  const receiptNodeHeader = receipt['node-header'];
  const receiptGeneration = receipt['fence-generation'];
  const signature = receipt['signature'];

  if (typeof rowId !== 'string' || typeof nodeHeader !== 'string' ||
      typeof receiptRowId !== 'string' || typeof receiptNodeHeader !== 'string' ||
      receiptGeneration === undefined || typeof signature !== 'string' || !signature) {
    return { 'answered-or-sent-status': 'held' };
  }
  if (receiptRowId !== rowId || receiptNodeHeader !== nodeHeader || receiptGeneration !== generation) {
    return { 'answered-or-sent-status': 'held' };
  }

  return { 'answered-or-sent-status': 'sent' };
}