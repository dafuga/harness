export async function executeGeneratePart(input: Record<string, unknown>, deps: { "model-spend": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
  const textOf = (value: unknown): string => typeof value === 'string' ? value.trim().toLowerCase() : '';
  const hasRefusal = (value: Record<string, unknown>): boolean => {
    if (value['refused'] === true || value['refuse'] === true) {
      return true;
    }
    const fields = ['status', 'verdict', 'action', 'outcome', 'decision'];
    for (const field of fields) {
      const text = textOf(value[field]);
      if (text.indexOf('refus') !== -1 || text.indexOf('reject') !== -1) {
        return true;
      }
    }
    return false;
  };
  const fail = (code: string, message: string): never => {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    throw error;
  };
  const safeInput: Record<string, unknown> = isRecord(input) ? input : {};
  const waveContracts = safeInput['wave-contracts'];
  const reusableParts = safeInput['reusable-parts'];
  const spendReply = await deps['model-spend']('reserve', { amountUsd: 0.25 });
  if (!isRecord(spendReply) || spendReply['ok'] !== true) {
    fail('BUDGET_CAP_REACHED', 'The $0.25 model spend reservation for this attempt was not granted.');
  }
  const prompt = 'Generate and wire one part from its module task contract. Use the wave contract and reusable parts in facts, honour settled reuse verdicts, keep the attempt inside the wave pool limit of 12 and the 17 minute cap, and return generated-part as a structured object. If the guard refuses a proposed action, return generated-part with refused status and a reason.';
  const modelReply = await deps.model({
    prompt,
    facts: {
      'wave-contracts': waveContracts,
      'reusable-parts': reusableParts,
      constraints: {
        wavePoolLimit: 12,
        attemptTimeoutMinutes: 17,
        reservationUsd: 0.25,
        output: 'generated-part'
      }
    }
  });
  if (!isRecord(modelReply)) {
    fail('HOST_UNAVAILABLE', 'The model returned a non-object reply.');
  }
  const rawPart = modelReply['generated-part'];
  const topLevelRefused = hasRefusal(modelReply);
  let part: Record<string, unknown> = {};
  if (isRecord(rawPart) && Object.keys(rawPart).length > 0) {
    part = rawPart;
  } else if (topLevelRefused) {
    const reasonValue = modelReply['reason'];
    const reason = typeof reasonValue === 'string' && reasonValue.trim() !== '' ? reasonValue : 'The guard refused the proposed action.';
    part = { status: 'refused', refused: true, reason };
  } else if (typeof modelReply['partId'] === 'string' || typeof modelReply['id'] === 'string') {
    part = modelReply;
  } else {
    fail('HOST_UNAVAILABLE', 'The model reply did not contain a generated-part object.');
  }
  const queued = await deps.tools['queue-wave-contracts']({
    'wave-contracts': waveContracts,
    'reusable-parts': reusableParts
  });
  await deps.tools['prepare-judge']({
    'wave-contracts': waveContracts,
    'reusable-parts': reusableParts,
    'queue-wave-contracts': queued
  });
  if (topLevelRefused || hasRefusal(part)) {
    return { 'generated-part': { ...part, status: 'refused', refused: true } };
  }
  return { 'generated-part': part };
}
