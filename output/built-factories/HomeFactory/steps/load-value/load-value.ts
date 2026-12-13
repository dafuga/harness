export async function executeLoadValue(input: Record<string, unknown>, deps: { https: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const loadFailed = (): Error => {
    const error = new Error('LOAD_FAILED') as Error & { code: string };
    error.code = 'LOAD_FAILED';
    return error;
  };
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw loadFailed();
  }
  let reply: Record<string, unknown>;
  try {
    reply = await deps.model({
      prompt: 'LoadValue: port the value for LinkedComputersAndQuotaStatus from GET /api/hub-home, the linked computers and quota remaining quiet line. Return an object with exactly the key "value".',
      facts: input,
    });
  } catch (error) {
    throw error;
  }
  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) {
    throw loadFailed();
  }
  if (reply['refused'] === true) {
    throw loadFailed();
  }
  if (!('value' in reply) || reply['value'] === undefined || reply['value'] === null || reply['value'] === '') {
    throw loadFailed();
  }
  return { value: reply['value'] };
}
