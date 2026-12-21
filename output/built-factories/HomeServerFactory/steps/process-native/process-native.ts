export async function executeProcessNative(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: number, message: string): never => {
    const error = new Error(message) as Error & { code: number };
    error.code = code;
    throw error;
  };
  const route = input.route;
  const method = input.method;
  const body = input['validated-body'];
  const rows = input['stored-rows'];
  if (typeof route !== 'string' || typeof method !== 'string' || body === null || typeof body !== 'object' || Array.isArray(body) || rows === null || typeof rows !== 'object') {
    return fail(400, 'Missing or invalid required input');
  }
  const data = body as Record<string, unknown>;
  const path = route.toLowerCase();
  const verb = method.toUpperCase();
  let intent: Record<string, unknown>;
  let wanted: unknown[] = [];
  if (path.includes('snapshot') && verb === 'PUT') {
    const snapshot = data.snapshot;
    if (snapshot === null || typeof snapshot !== 'object' || Array.isArray(snapshot)) return fail(400, 'Invalid snapshot');
    const value = snapshot as Record<string, unknown>;
    if (value.version !== 1 || !Array.isArray(value.services)) return fail(400, 'Invalid snapshot');
    for (const service of value.services) {
      if (service && typeof service === 'object' && !Array.isArray(service)) {
        const item = service as Record<string, unknown>;
        if (Array.isArray(item['wanted-plan-documents'])) wanted.push(...item['wanted-plan-documents']);
        else if (Array.isArray(item.planDocuments)) wanted.push(...item.planDocuments);
      }
    }
    intent = { type: 'store-snapshot', snapshot };
  } else if (path.includes('chat') && (verb === 'POST' || verb === 'PUT')) {
    const outcome = data.outcome ?? data;
    intent = { type: 'store-chat-outcome', outcome };
  } else if ((path.includes('plan') || path.includes('document')) && (verb === 'POST' || verb === 'PUT')) {
    const document = data.document ?? data;
    intent = { type: 'store-plan-document', document };
  } else {
    return fail(404, 'Unsupported route or method');
  }
  return { 'native-result': { ok: true }, 'native-store-intents': [intent], 'wanted-plan-documents': wanted };
}