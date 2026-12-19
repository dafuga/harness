export async function executeEmitSendRequest(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  };
  if (!input || typeof input !== 'object') return fail('SEND_FAILED', 'Missing input for emit-send-request.');
  const toRecord = (value: unknown): Record<string, unknown> | null => {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed ? { text: trimmed } : null;
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
    return null;
  };
  const pickText = (record: Record<string, unknown> | null, keys: string[]): string => {
    if (!record) return '';
    for (const key of keys) {
      const raw = record[key];
      if (typeof raw === 'string' && raw.trim()) return raw.trim();
    }
    return '';
  };
  const agentRaw = input['agent-or-task'] ?? input['agentOrTask'];
  let agentOrTask = typeof agentRaw === 'string' ? agentRaw.trim() : '';
  if (!agentOrTask) agentOrTask = pickText(toRecord(agentRaw), ['id', 'agentOrTask', 'agent-or-task', 'task', 'agent']);
  const unsent = toRecord(input['unsent-text'] ?? input['unsentText']);
  const transcribed = toRecord(input['transcribed-text'] ?? input['transcribedText']);
  if (!agentOrTask || !unsent || !transcribed) return fail('SEND_FAILED', 'Missing agent-or-task, unsent-text, or transcribed-text for emit-send-request.');
  const unsentText = pickText(unsent, ['text', 'unsentText', 'sourceText']);
  const transcribedText = pickText(transcribed, ['transcribedText', 'text']);
  const sourceText = pickText(transcribed, ['sourceText']) || unsentText;
  const transcribedSourceId = pickText(transcribed, ['sourceId', 'source-id']);
  const transcribedId = pickText(transcribed, ['id']);
  const strippedId = transcribedId.startsWith('transcribed-text:') ? transcribedId.slice('transcribed-text:'.length) : transcribedId;
  const stableMessageId = pickText(unsent, ['id', 'messageId', 'stableMessageId']) || transcribedSourceId || strippedId;
  if (!stableMessageId || !transcribedText) return fail('SEND_FAILED', 'Missing stable message id or transcribed text for emit-send-request.');
  if (!unsentText && !sourceText) return fail('SEND_FAILED', 'Missing unsent source text for emit-send-request.');
  const unsentAgent = pickText(unsent, ['agentOrTask', 'agent-or-task']) || agentOrTask;
  const transcribedAgent = pickText(transcribed, ['agentOrTask', 'agent-or-task']) || agentOrTask;
  if (unsentAgent !== agentOrTask || transcribedAgent !== agentOrTask) return fail('CROSS_CONTEXT_RELAY', 'Refusing to relay text across agent-or-task contexts.');
  if (transcribedSourceId && pickText(unsent, ['id']) && transcribedSourceId !== pickText(unsent, ['id'])) return fail('CROSS_CONTEXT_RELAY', 'Transcribed text does not belong to the unsent message.');
  const receipt = toRecord(input['sent-receipt'] ?? input['sentReceipt'] ?? transcribed['sentReceipt'] ?? transcribed['sent-receipt'] ?? unsent['sentReceipt'] ?? unsent['sent-receipt']);
  const claimedSent = [input['status'], unsent['status'], transcribed['status']].some((entry) => typeof entry === 'string' && (entry === 'sent' || entry === 'delivered' || entry === 'confirmed-sent'));
  const claimedConfirmed = input['confirmedSent'] === true || input['sent'] === true || transcribed['confirmedSent'] === true || unsent['confirmedSent'] === true;
  if ((claimedSent || claimedConfirmed) && !receipt) return fail('MISSING_SENT_RECEIPT', 'A sent state was claimed without a sent receipt; only an accepted-for-delivery intent can be emitted.');
  return {
    'send-request': {
      type: 'send-request',
      intent: 'send',
      target: 'ChatServerFactory',
      'agent-or-task': agentOrTask,
      agentOrTask: agentOrTask,
      id: stableMessageId,
      messageId: stableMessageId,
      stableMessageId: stableMessageId,
      sourceId: stableMessageId,
      source: 'transcribed-text',
      text: transcribedText,
      transcribedText: transcribedText,
      sourceText: sourceText,
      status: 'accepted-for-delivery',
      deliveryState: 'accepted-for-delivery',
      acceptedForDelivery: true,
      sent: false,
      confirmedSent: false,
      awaitingSentReceipt: !receipt,
      confirmation: 'pending-sent-receipt'
    }
  };
}
