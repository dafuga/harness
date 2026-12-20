export async function executeListEnvironments(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const src: Record<string, unknown> = input && typeof input === 'object' ? input : {};
  const fail = (code: string, message: string): never => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  };
  const asRecord = (v: unknown): Record<string, unknown> | null => v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  const asList = (v: unknown): unknown[] => {
    if (Array.isArray(v)) return v;
    const r = asRecord(v);
    return r ? Object.values(r) : [];
  };
  const pick = (r: Record<string, unknown> | null, keys: string[]): unknown => {
    if (!r) return undefined;
    for (const k of keys) {
      const v = r[k];
      if (v !== undefined && v !== null && v !== '') return v;
    }
    return undefined;
  };
  const text = (v: unknown): string => {
    if (typeof v === 'string') return v.trim();
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    return '';
  };
  const firstList = (cands: unknown[]): unknown[] => {
    for (const c of cands) {
      const list = asList(c);
      if (list.length > 0) return list;
    }
    return [];
  };
  const wrappedRaw = src['scoped-project'] !== undefined ? src['scoped-project'] : src['scopedProject'] !== undefined ? src['scopedProject'] : src['project'];
  let project: Record<string, unknown> | null = asRecord(wrappedRaw);
  if (!project && (src['id'] || src['slug'] || src['name'])) project = src;
  if (!project || (!text(project['id']) && !text(project['slug']) && !text(project['name']))) {
    fail('PROJECT_NOT_FOUND', 'scoped project is missing or has no identity');
  }
  const proj: Record<string, unknown> = project as Record<string, unknown>;
  const projStatus = text(proj['status']).toLowerCase();
  if (projStatus === 'not-found' || projStatus === 'deleted' || projStatus === 'missing') {
    fail('PROJECT_NOT_FOUND', 'scoped project was not found');
  }
  const expectedRev = pick(src, ['expectedRevision', 'ifRevisionMatch']);
  if (expectedRev !== undefined && proj['revision'] !== undefined && String(expectedRev) !== String(proj['revision'])) {
    fail('REVISION_CONFLICT', 'revision does not match the scoped project revision');
  }
  const host: Record<string, unknown> = asRecord(proj['host']) || asRecord(src['host']) || {};
  const settings: Record<string, unknown> = asRecord(src['project-settings']) || asRecord(src['projectSettings']) || asRecord(proj['projectSettings']) || asRecord(proj['settings']) || {};
  const deps: Record<string, unknown> = asRecord(src['deps']) || {};
  const canon = (raw: string): string => {
    let s = '';
    for (const ch of raw.trim().toLowerCase()) {
      if ((ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9')) s += ch;
      else if (s && !s.endsWith('-')) s += '-';
    }
    while (s.endsWith('-')) s = s.slice(0, -1);
    const aliases: Record<string, string> = { dev: 'development', prod: 'production', stage: 'staging', live: 'production', qa: 'staging', test: 'staging' };
    return aliases[s] || s;
  };
  const orderOf = (name: string): number => {
    const m: Record<string, number> = { development: 0, preview: 1, staging: 2, production: 3 };
    return m[name] !== undefined ? m[name] : 4;
  };
  const slugify = (raw: string): string => {
    let s = '';
    for (const ch of raw.trim().toLowerCase()) {
      if ((ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9')) s += ch;
      else if (s && !s.endsWith('-')) s += '-';
    }
    while (s.endsWith('-')) s = s.slice(0, -1);
    return s;
  };
  const stripScheme = (raw: string): string => {
    let x = raw.trim().toLowerCase();
    const marker = '://';
    const at = x.indexOf(marker);
    if (at >= 0) x = x.slice(at + marker.length);
    while (x.endsWith('/')) x = x.slice(0, -1);
    const slash = x.indexOf('/');
    if (slash >= 0) x = x.slice(0, slash);
    return x;
  };
  const trimSlash = (raw: string): string => {
    let x = raw.trim();
    while (x.endsWith('/')) x = x.slice(0, -1);
    return x;
  };
  const normHealth = (v: unknown): string => {
    if (typeof v === 'boolean') return v ? 'healthy' : 'unhealthy';
    const r = asRecord(v);
    if (r) {
      if (typeof r['healthy'] === 'boolean') return r['healthy'] ? 'healthy' : 'unhealthy';
      return normHealth(pick(r, ['health', 'status', 'state']));
    }
    const s = text(v).toLowerCase();
    if (s === 'healthy' || s === 'ok' || s === 'up' || s === 'active' || s === 'deployed' || s === 'succeeded' || s === 'success') return 'healthy';
    if (s === 'unhealthy' || s === 'down' || s === 'failed' || s === 'error') return 'unhealthy';
    if (s === 'degraded' || s === 'warning' || s === 'at-risk') return 'degraded';
    return s;
  };
  const envNames: string[] = [];
  const addEnv = (raw: unknown): void => {
    const c = canon(text(raw));
    if (c && !envNames.includes(c)) envNames.push(c);
  };
  const releaseList = firstList([src['scoped-releases'], src['scopedReleases'], src['releases'], proj['releases'], proj['scopedReleases'], deps['releases'], deps['scopedReleases']]);
  const healthList = firstList([src['health-checks'], src['healthChecks'], src['health'], proj['healthChecks'], proj['health-checks'], deps['healthChecks'], deps['health-checks']]);
  const byEnv: Record<string, Record<string, unknown>> = {};
  for (const item of releaseList) {
    const rec = asRecord(item);
    if (!rec) continue;
    const env = canon(text(pick(rec, ['environment', 'env', 'target', 'stage', 'name', 'id'])));
    if (env) {
      if (!byEnv[env]) byEnv[env] = rec;
      if (!envNames.includes(env)) envNames.push(env);
    }
  }
  const healthByEnv: Record<string, string> = {};
  for (const item of healthList) {
    const rec = asRecord(item);
    if (!rec) continue;
    const env = canon(text(pick(rec, ['environment', 'env', 'target', 'stage', 'name', 'id'])));
    if (env) {
      healthByEnv[env] = normHealth(pick(rec, ['health', 'status', 'state', 'healthy']));
      if (!envNames.includes(env)) envNames.push(env);
    }
  }
  const explicitSources: unknown[] = [proj['environments'], src['environments'], settings['environments']];
  for (const source of explicitSources) {
    for (const item of asList(source)) {
      const rec = asRecord(item);
      if (rec) {
        const env = canon(text(pick(rec, ['environment', 'env', 'name', 'id'])));
        if (env && !byEnv[env]) byEnv[env] = rec;
        if (env && !envNames.includes(env)) envNames.push(env);
      } else {
        addEnv(item);
      }
    }
  }
  const orderedNames = (envNames.length > 0 ? envNames.slice() : ['development', 'staging', 'production']).sort((a, b) => {
    const d = orderOf(a) - orderOf(b);
    return d !== 0 ? d : a.localeCompare(b);
  });
  const baseHost = stripScheme(text(pick(host, ['hostname', 'host', 'name', 'id'])) || text(pick(proj, ['hostname', 'domain', 'hostName'])) || text(pick(settings, ['hostname', 'domain', 'baseHost', 'host'])) || 'apps.example.com');
  const slug = slugify(text(pick(proj, ['slug', 'id', 'name'])) || 'project') || 'project';
  const rev = proj['revision'];
  const defaultVersion = text(pick(proj, ['version', 'currentVersion', 'tag'])) || text(pick(settings, ['version', 'currentVersion'])) || (rev !== undefined && rev !== null && rev !== '' ? 'v' + String(rev) : 'v1');
  const projHealth = normHealth(pick(proj, ['health']));
  const defaultHealth = projHealth || (projStatus === 'active' ? 'healthy' : 'unknown');
  const environments = orderedNames.map((env, idx) => {
    const rel: Record<string, unknown> = byEnv[env] || {};
    const relAddress = text(pick(rel, ['address', 'url', 'hostname', 'host']));
    let address = '';
    if (relAddress) {
      address = relAddress.indexOf('://') >= 0 ? trimSlash(relAddress) : 'https://' + stripScheme(relAddress);
    } else if (env === 'production') {
      address = 'https://' + slug + '.' + baseHost;
    } else {
      const seg = env === 'development' ? 'dev' : env;
      address = 'https://' + slug + '.' + seg + '.' + baseHost;
    }
    const version = text(pick(rel, ['version', 'tag', 'release', 'versionId'])) || defaultVersion;
    const health = healthByEnv[env] || normHealth(pick(rel, ['health', 'status'])) || defaultHealth;
    return { id: env, name: env, environment: env, order: idx, address, url: address, hostname: stripScheme(address), version, health, status: health };
  });
  const detailList = environments.map((e) => ({ environment: e.environment, address: e.address, version: e.version, health: e.health }));
  const byEnvironment: Record<string, unknown> = {};
  const addressVersionAndHealth: Record<string, unknown> = { environments: detailList, byEnvironment };
  for (const e of environments) {
    const detail = { address: e.address, version: e.version, health: e.health };
    byEnvironment[e.environment] = detail;
    addressVersionAndHealth[e.environment] = detail;
  }
  return { 'environments-in-order': environments, 'address-version-and-health': addressVersionAndHealth };
}