export async function executeRecordReceipt(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  };
  const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
  const text = (value: unknown): string | undefined => typeof value === 'string' && value.trim().length > 0 ? value : undefined;
  if (!isRecord(input)) {
    fail('MISSING_OR_MISMATCHED_HOST_RECEIPT', 'Missing input for record receipt.');
  }
  const sendIntent: unknown = input.sendIntent;
  const hostReceipt: unknown = input.hostReceipt;
  const correlationId = text(input.correlationId);
  if (!isRecord(sendIntent)) {
    fail('NOT_APPROVED', 'Missing send intent.');
  }
  if (!correlationId) {
    fail('MISSING_OR_MISMATCHED_HOST_RECEIPT', 'Missing correlationId.');
  }
  if (!isRecord(hostReceipt)) {
    fail('MISSING_OR_MISMATCHED_HOST_RECEIPT', 'Missing host receipt.');
  }
  const intent = sendIntent as Record<string, unknown>;
  const receiptInput = hostReceipt as Record<string, unknown>;
  if (intent.approved === false) {
    fail('NOT_APPROVED', 'Send intent is not approved.');
  }
  const approvalStatus = text(intent.approvalStatus)?.toLowerCase();
  if (approvalStatus && ['not_approved', 'unapproved', 'denied', 'rejected', 'pending_approval'].includes(approvalStatus)) {
    fail('NOT_APPROVED', 'Send intent is not approved.');
  }
  const scope = isRecord(intent.authorizedScope) ? intent.authorizedScope : undefined;
  if (scope) {
    const actors = Array.isArray(scope.actors) ? scope.actors.filter((value): value is string => typeof value === 'string') : [];
    const actions = Array.isArray(scope.actions) ? scope.actions.filter((value): value is string => typeof value === 'string') : [];
    const actor = text(intent.actor);
    const method = text(intent.method);
    const endpoint = text(intent.endpoint);
    const action = text(intent.action) ?? (method && endpoint ? method + ' ' + endpoint : undefined);
    if (actor && actors.length > 0 && !actors.includes(actor)) {
      fail('SCOPE_DENIED', 'Actor is outside authorized scope.');
    }
    if (action && actions.length > 0 && !actions.includes(action)) {
      fail('SCOPE_DENIED', 'Action is outside authorized scope.');
    }
  }
  const intentCorrelationId = text(intent.correlationId);
  const receiptCorrelationId = text(receiptInput.correlationId);
  if (!intentCorrelationId || !receiptCorrelationId || intentCorrelationId !== correlationId || receiptCorrelationId !== correlationId) {
    fail('MISSING_OR_MISMATCHED_HOST_RECEIPT', 'Host receipt does not match send intent by correlationId.');
  }
  if (receiptInput.trusted === false || receiptInput.untrusted === true) {
    fail('MISSING_OR_MISMATCHED_HOST_RECEIPT', 'Host receipt is not trusted.');
  }
  if (receiptInput.confirmed === false || receiptInput.unconfirmed === true) {
    fail('UNCONFIRMED', 'Host receipt is not confirmed.');
  }
  if (receiptInput.approved === false) {
    fail('NOT_APPROVED', 'Host receipt is not approved.');
  }
  const receiptStatus = text(receiptInput.status) ?? text(receiptInput.receiptStatus) ?? text(receiptInput.state);
  if (receiptStatus) {
    const normalizedStatus = receiptStatus.toLowerCase();
    if (['pending', 'unconfirmed', 'awaiting_confirmation', 'awaiting', 'in_progress', 'failed', 'error', 'rejected', 'denied'].includes(normalizedStatus)) {
      fail('UNCONFIRMED', 'Host receipt is not confirmed.');
    }
  }
  const draftRecord = isRecord(intent.draft) ? intent.draft : undefined;
  const draftId = text(intent.draftId) ?? (draftRecord ? text(draftRecord.draftId) ?? text(draftRecord.id) : undefined);
  const receiptDraftId = text(receiptInput.draftId);
  if (draftId && receiptDraftId && draftId !== receiptDraftId) {
    fail('MISSING_OR_MISMATCHED_HOST_RECEIPT', 'Host receipt draft does not match send intent.');
  }
  const receipt: Record<string, unknown> = { ...receiptInput, correlationId, recorded: true, trusted: true, confirmed: true };
  if (!text(receipt.status)) {
    receipt.status = 'recorded';
  }
  if (draftId && !text(receipt.draftId)) {
    receipt.draftId = draftId;
  }
  const recipient = text(intent.recipient) ?? text(receiptInput.recipient);
  if (recipient && !text(receipt.recipient)) {
    receipt.recipient = recipient;
  }
  return { receipt };
}
