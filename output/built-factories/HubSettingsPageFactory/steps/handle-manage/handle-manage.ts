export async function executeHandleManage(input: Record<string, unknown>, deps: { api: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (message: string): Error => {
    const error = new Error(message) as Error & { code: string };
    error.code = 'STEP_FAILURE';
    return error;
  };
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw fail('Input must be an object.');
  }
  if (!deps || typeof deps.model !== 'function') {
    throw fail('Model dependency is unavailable.');
  }
  const reply = await deps.model({
    prompt: 'Handle manage port with real API GET /api/hub-home. Return the manage output only.',
    facts: { ...input },
  });
  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) {
    throw fail('Model reply must be an object.');
  }
  if (reply.refused === true) {
    throw fail('Model refused the manage action.');
  }
  if (!Object.prototype.hasOwnProperty.call(reply, 'manage') || reply.manage === undefined) {
    throw fail('Model reply is missing the manage output.');
  }
  return { manage: reply.manage };
}
