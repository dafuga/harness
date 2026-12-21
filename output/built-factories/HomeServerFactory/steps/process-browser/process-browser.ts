export async function executeProcessBrowser(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: number, message: string): never => {
    const error = new Error(message) as Error & { code: number };
    error.code = code;
    throw error;
  };
  for (const key of ['route', 'method', 'validated-body', 'stored-rows']) {
    if (input[key] === undefined || input[key] === null) fail(400, `Missing ${key}`);
  }
  const route = String(input.route).toLowerCase();
  const method = String(input.method).toUpperCase();
  const body = input['validated-body'];
  const rows = input['stored-rows'];
  if (typeof body !== 'object' || Array.isArray(body) || typeof rows !== 'object') fail(400, 'Invalid body or stored rows');
  const data = body as Record<string, unknown>;
  const stored = rows as Record<string, unknown> | unknown[];
  const allRows: Record<string, unknown>[] = Array.isArray(stored)
    ? stored.filter((row): row is Record<string, unknown> => !!row && typeof row === 'object' && !Array.isArray(row))
    : Object.entries(stored).flatMap(([kind, value]) => Array.isArray(value) ? value.filter((row): row is Record<string, unknown> => !!row && typeof row === 'object' && !Array.isArray(row)).map(row => ({ ...row, _collection: kind })) : []);
  const category = (row: Record<string, unknown>): string => String(row.type ?? row.kind ?? row.entityType ?? row.entity ?? row._collection ?? '').toLowerCase();
  const agents = allRows.filter(row => category(row).includes('agent'));
  const published = allRows.filter(row => {
    const kind = category(row);
    return (kind.includes('ask') || kind.includes('schedule') || kind.includes('agent')) && row.published !== false && row.status !== 'draft' && row.status !== 'unpublished' && row.status !== 'archived';
  });
  const intents: unknown[] = [];
  let result: unknown;
  if (route.includes('chat')) {
    const target = data.targetId ?? data.askId ?? data.scheduleId ?? data.agentId ?? data.target ?? data.message;
    if (target === undefined || target === null || String(target).trim() === '') fail(400, 'Missing chat target');
    const match = published.find(row => [row.id, row.name, row.title, row.slug, row.ask, row.text].some(value => value !== undefined && String(value).toLowerCase() === String(target).toLowerCase()));
    if (!match) fail(404, 'No current published target matches chat');
    result = { accepted: true, target: match };
  } else if ((route.includes('agent') || route.includes('control')) && method !== 'GET') {
    const id = data.agentId ?? data.id;
    if (id === undefined || id === null) fail(400, 'Missing agent id');
    const agent = agents.find(row => String(row.id) === String(id));
    if (!agent) fail(404, 'Agent not found');
    const changes = data.changes ?? data.controlled ?? data.enabled;
    if (changes === undefined) fail(400, 'Missing controlled-agent change');
    intents.push({ operation: 'update', collection: 'agents', id, changes: typeof changes === 'object' && changes !== null ? changes : { controlled: changes } });
    result = { agent, updated: true };
  } else if (route.includes('agent')) {
    result = { agents };
  } else if (route.includes('snapshot') || route === '/') {
    result = { snapshot: { version: 1, services: allRows.filter(row => category(row).includes('service')), agents, asks: allRows.filter(row => category(row).includes('ask')), schedules: allRows.filter(row => category(row).includes('schedule')) } };
  } else {
    fail(404, 'Unknown route');
  }
  return { 'browser-result': result, 'browser-store-intents': intents };
}