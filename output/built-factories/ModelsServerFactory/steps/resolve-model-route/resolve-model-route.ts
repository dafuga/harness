export async function executeResolveModelRoute(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const taskKind = input.task_kind;
  const published = input.confirmed_published_version;
  const quota = input.quota_status;
  if (typeof taskKind !== 'string' || !taskKind.trim() || !published || typeof published !== 'object' || Array.isArray(published) || !quota || typeof quota !== 'object' || Array.isArray(quota)) {
    throw Object.assign(new Error('INVALID_PAYLOAD'), { code: 'INVALID_PAYLOAD' });
  }
  const config = published as Record<string, unknown>;
  if (config.published !== true) throw Object.assign(new Error('NOT_PUBLISHED'), { code: 'NOT_PUBLISHED' });
  if (config.confirmed !== true) throw Object.assign(new Error('UNCONFIRMED_PROPAGATION'), { code: 'UNCONFIRMED_PROPAGATION' });
  const routes = config.routes;
  if (typeof config.version !== 'string' || typeof config.set_at !== 'string' || typeof config.hash !== 'string' || !routes || typeof routes !== 'object' || Array.isArray(routes)) {
    throw Object.assign(new Error('INVALID_PAYLOAD'), { code: 'INVALID_PAYLOAD' });
  }
  const candidates = (routes as Record<string, unknown>)[taskKind];
  if (!Array.isArray(candidates) || candidates.length === 0) throw Object.assign(new Error('INVALID_PAYLOAD'), { code: 'INVALID_PAYLOAD' });
  const availability = quota as Record<string, unknown>;
  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    if (!candidate || typeof candidate !== 'object' || typeof candidate.model !== 'string' || typeof candidate.effort !== 'string' || typeof availability[candidate.model] !== 'boolean') {
      throw Object.assign(new Error('INVALID_PAYLOAD'), { code: 'INVALID_PAYLOAD' });
    }
    if (availability[candidate.model] === true) {
      return { model: candidate.model, effort: candidate.effort, reason: i === 0 ? 'preferred model available' : 'fallback: earlier model quota unavailable', version: config.version, set_at: config.set_at, hash: config.hash };
    }
  }
  throw Object.assign(new Error('INVALID_PAYLOAD'), { code: 'INVALID_PAYLOAD' });
}