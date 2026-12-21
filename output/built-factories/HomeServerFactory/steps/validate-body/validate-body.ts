export async function executeValidateBody(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (message: string, code = 400): never => {
    throw Object.assign(new Error(message), { code });
  };
  const route = input['route'];
  const method = input['method'];
  const body = input['parsed-body'];
  const owner = input['owner-verification'];
  if (typeof route !== 'string' || typeof method !== 'string' || body === undefined || owner === undefined) fail('Missing required input');
  if (typeof owner !== 'object' || owner === null || (owner as Record<string, unknown>).granted !== true) fail('Owner verification failed');
  if (method.toUpperCase() !== 'POST') fail('Unsupported method', 404);
  const path = route.split('?')[0].replace(/\/+$/, '');
  const kind = path.split('/').pop();
  if (kind !== 'snapshot' && kind !== 'chat' && kind !== 'agents') fail('Unknown route', 404);
  if (typeof body !== 'object' || body === null || Array.isArray(body)) fail('Invalid body');
  let serialized: string;
  try { serialized = JSON.stringify(body); } catch { return fail('Invalid body'); }
  if (typeof serialized !== 'string') fail('Invalid body');
  const size = new TextEncoder().encode(serialized).length;
  const cap = kind === 'snapshot' ? 8 * 1024 * 1024 : kind === 'chat' ? 8 * 1024 : 1024;
  if (size > cap) fail('Body exceeds route size cap');
  const record = body as Record<string, unknown>;
  if (Object.keys(record).length === 0) fail('Invalid body');
  return { 'validated-body': body };
}