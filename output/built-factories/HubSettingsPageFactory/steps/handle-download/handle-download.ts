export async function executeHandleDownload(input: Record<string, unknown>, deps: { api: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const facts: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input ?? {})) {
    if (key !== '$model' && key !== '$actions') facts[key] = value;
  }
  const reply = await deps.model({
    prompt: 'HandleDownload: handle the download port with real API GET /api/hub-home. There are no inputs. Return an object with exactly the output field download.',
    facts,
  });
  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) {
    const err = new Error('STEP_FAILURE: model reply is not an object') as Error & { code: string };
    err.code = 'STEP_FAILURE';
    throw err;
  }
  const download = (reply as Record<string, unknown>).download;
  if (download === undefined || download === null || download === '') {
    const err = new Error('STEP_FAILURE: model reply is missing download') as Error & { code: string };
    err.code = 'STEP_FAILURE';
    throw err;
  }
  return { download };
}
