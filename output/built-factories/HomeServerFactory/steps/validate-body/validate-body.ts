const routeCaps: Record<string, number> = { snapshot: 8 * 1024 * 1024, chat: 8 * 1024, agents: 1024 };

function fail(message: string, code = 400): never {
  throw Object.assign(new Error(message), { code });
}

function routeKind(route: string): string {
  const kind = route.split('?')[0].replace(/\/+$/, '').split('/').pop();
  if (kind !== 'snapshot' && kind !== 'chat' && kind !== 'agents') fail('Unknown route', 404);
  return kind;
}

function serializedSize(body: unknown): number {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) fail('Invalid body');
  let serialized: string;
  try { serialized = JSON.stringify(body); } catch { return fail('Invalid body'); }
  if (typeof serialized !== 'string') fail('Invalid body');
  return new TextEncoder().encode(serialized).length;
}

function checkOwner(owner: unknown): void {
  if (typeof owner !== 'object' || owner === null || (owner as Record<string, unknown>).granted !== true) fail('Owner verification failed');
}

export async function executeValidateBody(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const route = input['route'];
  const method = input['method'];
  const body = input['parsed-body'];
  const owner = input['owner-verification'];
  if (typeof route !== 'string' || typeof method !== 'string' || body === undefined || owner === undefined) fail('Missing required input');
  checkOwner(owner);
  if (method.toUpperCase() !== 'POST') fail('Unsupported method', 404);
  const kind = routeKind(route);
  if (serializedSize(body) > routeCaps[kind]) fail('Body exceeds route size cap');
  if (Object.keys(body as Record<string, unknown>).length === 0) fail('Invalid body');
  return { 'validated-body': body };
}
