export async function executeValidateRequest(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: number, message: string): never => { const error = new Error(message) as Error & { code: number }; error.code = code; throw error; };
  const request = input['request'];
  const owner = input['session owner'];
  const sender = input['sender verification'];
  if (!request || typeof request !== 'object' || Array.isArray(request)) return fail(400, 'Invalid request');
  if (!owner || (typeof owner !== 'string' && (typeof owner !== 'object' || Array.isArray(owner)))) return fail(401, 'Invalid session owner');
  if (typeof owner === 'string' && !owner.trim()) return fail(401, 'Invalid session owner');
  if (typeof owner === 'object' && owner !== null && Object.keys(owner).length === 0) return fail(401, 'Invalid session owner');
  if (!sender || typeof sender !== 'object' || (sender as Record<string, unknown>).verified !== true) return fail(403, 'Sender is not verified');
  const req = request as Record<string, unknown>;
  const body = req.body === undefined ? req : req.body;
  let serialized: string;
  try { serialized = typeof body === 'string' ? body : JSON.stringify(body); } catch { return fail(400, 'Invalid body'); }
  if (typeof serialized !== 'string') return fail(400, 'Invalid body');
  if (new TextEncoder().encode(serialized).length > 4096) return fail(400, 'Body too large');
  let parsed: unknown = body;
  if (typeof body === 'string') { try { parsed = JSON.parse(body); } catch { return fail(400, 'Invalid JSON'); } }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fail(400, 'Invalid body');
  const data = parsed as Record<string, unknown>;
  const type = data.type ?? data.action ?? data.kind ?? req.type ?? req.action;
  if (typeof type !== 'string' || !['subscription', 'subscribe', 'removal', 'remove', 'unsubscribe', 'quiet-hours', 'quietHours', 'report'].includes(type)) return fail(400, 'Invalid request type');
  const ownerRecord = typeof owner === 'object' && owner !== null ? owner as Record<string, unknown> : undefined;
  if (ownerRecord && (ownerRecord.valid === false || ownerRecord.authorized === false)) return fail(403, 'Unauthorized owner');
  const ownerId = typeof owner === 'string' ? owner : ownerRecord?.id ?? ownerRecord?.userId ?? ownerRecord?.ownerId;
  const requestedOwner = data.ownerId ?? data.userId;
  if (requestedOwner !== undefined && ownerId !== undefined && requestedOwner !== ownerId) return fail(403, 'Owner mismatch');
  return { 'validated request': parsed };
}