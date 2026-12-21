export async function executeDecideStoreIntent(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (message: string): never => {
    const error = new Error(message) as Error & { code: number };
    error.code = 400;
    throw error;
  };
  const request = input['validated request'];
  const rows = input['stored push rows'];
  if (!request || typeof request !== 'object' || Array.isArray(request)) fail('Missing validated request');
  if (rows === undefined || rows === null || typeof rows !== 'object') fail('Missing stored push rows');
  const req = request as Record<string, unknown>;
  const raw = req.action ?? req.operation ?? req.intent ?? req.type;
  if (typeof raw !== 'string') fail('Missing request type');
  const action = (raw as string).toLowerCase().replace(/[_\s]+/g, '-');
  let kind: string;
  if (action === 'subscription') {
    const method = typeof req.method === 'string' ? req.method.toUpperCase() : '';
    kind = method === 'DELETE' || req.remove === true ? 'remove-subscription' : 'save-subscription';
  } else if (action === 'quiet-hours') {
    kind = req.method === 'GET' || req.read === true ? 'read-quiet-hours' : 'save-quiet-hours';
  } else if (action === 'delivery') {
    kind = 'record-delivery';
  } else {
    kind = action;
  }
  const allowed = ['save-subscription', 'remove-subscription', 'read-quiet-hours', 'save-quiet-hours', 'record-delivery'];
  if (!allowed.includes(kind)) fail('Unsupported request type');
  let body: Record<string, unknown> = { ok: true };
  let intent: Record<string, unknown> = { type: kind, ...req };
  intent.type = kind;
  if (kind === 'read-quiet-hours') {
    const rowList = Array.isArray(rows) ? rows : [rows];
    let quietHours: unknown = null;
    for (const row of rowList) {
      if (row && typeof row === 'object') {
        const record = row as Record<string, unknown>;
        if (record.quietHours !== undefined || record.quiet_hours !== undefined) {
          quietHours = record.quietHours ?? record.quiet_hours;
          break;
        }
        if (record.type === 'quiet-hours' || record.type === 'quiet_hours') {
          quietHours = record.value ?? record;
          break;
        }
      }
    }
    body = { ok: true, quietHours };
    intent = { type: 'none' };
  }
  return {
    'JSON response': { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' }, body },
    'store intent': intent
  };
}