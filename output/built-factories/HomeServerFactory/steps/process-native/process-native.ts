function fail(code: number, message: string): never {
  const error = new Error(message) as Error & { code: number };
  error.code = code;
  throw error;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function serviceDocuments(service: unknown): unknown[] {
  if (!isPlainObject(service)) return [];
  if (Array.isArray(service['wanted-plan-documents'])) return service['wanted-plan-documents'];
  if (Array.isArray(service.planDocuments)) return service.planDocuments;
  return [];
}

function wantedDocuments(snapshot: unknown): unknown[] {
  if (!isPlainObject(snapshot)) return fail(400, 'Invalid snapshot');
  if (snapshot.version !== 1 || !Array.isArray(snapshot.services)) return fail(400, 'Invalid snapshot');
  return snapshot.services.flatMap(serviceDocuments);
}

function storeIntent(path: string, verb: string, data: Record<string, unknown>): Record<string, unknown> {
  const writes = verb === 'POST' || verb === 'PUT';
  if (path.includes('chat') && writes) return { type: 'store-chat-outcome', outcome: data.outcome ?? data };
  if ((path.includes('plan') || path.includes('document')) && writes) return { type: 'store-plan-document', document: data.document ?? data };
  return fail(404, 'Unsupported route or method');
}

export async function executeProcessNative(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const route = input.route;
  const method = input.method;
  const body = input['validated-body'];
  const rows = input['stored-rows'];
  if (typeof route !== 'string' || typeof method !== 'string' || !isPlainObject(body) || rows === null || typeof rows !== 'object') {
    return fail(400, 'Missing or invalid required input');
  }
  const path = route.toLowerCase();
  const verb = method.toUpperCase();
  if (path.includes('snapshot') && verb === 'PUT') {
    const wanted = wantedDocuments(body.snapshot);
    const intent = { type: 'store-snapshot', snapshot: body.snapshot };
    return { 'native-result': { ok: true }, 'native-store-intents': [intent], 'wanted-plan-documents': wanted };
  }
  const intent = storeIntent(path, verb, body);
  return { 'native-result': { ok: true }, 'native-store-intents': [intent], 'wanted-plan-documents': [] };
}
