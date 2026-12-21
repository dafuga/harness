export async function executeCheckReadiness(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: number, message: string): never => {
    const error = new Error(message) as Error & { code: number };
    error.code = code;
    throw error;
  };
  const config = input['readiness configuration'];
  const request = input['request'];
  if (!config || typeof config !== 'object' || Array.isArray(config)) return fail(400, 'Readiness configuration is required');
  const c = config as Record<string, unknown>;
  if (c.notificationsOffered === false || c.offered === false || c.enabled === false) return fail(404, 'Notifications are not offered');
  if (!request || typeof request !== 'object' || Array.isArray(request)) return fail(400, 'Request is required');
  const r = request as Record<string, unknown>;
  if (!(c.vapidPublicKey || c.publicKey)) return fail(404, 'VAPID public key is required');
  if (!c.owner) return fail(404, 'Owner is required');
  if (!c.database) return fail(404, 'Database is required');
  const headers = r.headers && typeof r.headers === 'object' ? r.headers as Record<string, unknown> : {};
  const origin = r.origin ?? headers.origin ?? headers.Origin;
  let sameOrigin = r.sameOrigin === true;
  if (r.sameOrigin === false) return fail(403, 'Cross-origin request');
  if (!sameOrigin && typeof origin === 'string') {
    const target = r.url ?? r.targetUrl ?? c.origin;
    if (typeof target === 'string') {
      try { sameOrigin = new URL(origin).origin === new URL(target).origin; } catch { return fail(400, 'Invalid origin'); }
    }
  }
  if (!sameOrigin) return fail(403, 'Same-origin request required');
  return { 'readiness result': { ready: true } };
}