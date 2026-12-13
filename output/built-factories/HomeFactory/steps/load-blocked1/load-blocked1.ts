export async function executeLoadBlocked1(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (message: string): Error => { const e = new Error(message) as Error & { code: string }; e.code = 'LOAD_FAILED'; return e; };
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw fail('LOAD_FAILED: input must be an object');
  if (!deps || typeof deps.model !== 'function') throw fail('LOAD_FAILED: model unavailable');
  const facts: Record<string, unknown> = {};
  for (const k of Object.keys(input)) { if (k !== '$model') facts[k] = input[k]; }
  let reply: Record<string, unknown>;
  try {
    reply = await deps.model({ prompt: 'Port blocked1 for NeedsYouTilesGrid from GET /api/tracker-overview (second ny-grid tile count). Return only {blocked1} from the facts. If refused or data cannot be loaded, reply with refused or error instead of blocked1.', facts });
  } catch (err) {
    const code = (err as { code?: unknown })?.code;
    if (code === 'LOAD_FAILED') throw err;
    const msg = err instanceof Error ? err.message : 'model failure';
    throw fail(msg ? 'LOAD_FAILED: ' + msg : 'LOAD_FAILED');
  }
  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) throw fail('LOAD_FAILED: invalid model reply');
  if (reply.refused === true || reply.error || reply.status === 'refused' || reply.status === 'error') throw fail('LOAD_FAILED: refused');
  if (!('blocked1' in reply) || reply.blocked1 === undefined) throw fail('LOAD_FAILED: missing blocked1');
  return { blocked1: reply.blocked1 };
}
