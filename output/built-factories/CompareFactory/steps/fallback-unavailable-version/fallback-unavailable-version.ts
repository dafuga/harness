type AnyObj = Record<string, unknown>;
function fail(code: string, message: string): Error { const e = new Error(message) as Error & { code: string }; e.code = code; return e; }
function asObj(v: unknown): AnyObj | null { return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as AnyObj) : null; }
function asList(v: unknown): AnyObj[] { if (Array.isArray(v)) return v.filter((x): x is AnyObj => asObj(x) !== null); const o = asObj(v); if (!o) return []; const inner = o.items ?? o.data ?? o.results ?? o.values; if (Array.isArray(inner)) return inner.filter((x): x is AnyObj => asObj(x) !== null); return Object.values(o).filter((x): x is AnyObj => asObj(x) !== null); }
function str(o: AnyObj | null, ...keys: string[]): string | undefined { if (!o) return undefined; for (const k of keys) { const v = o[k]; if (typeof v === 'string' && v.length > 0) return v; if (typeof v === 'number') return String(v); } return undefined; }
function norm(s: string | undefined): string { return (s ?? '').toLowerCase().trim().split('_').join('-').split(' ').join('-'); }
function isUnavailableStatus(s: string): boolean { return ['off','soon','asleep','sleeping','not-live','notlive','offline','stopped','stop','down','unavailable','disabled','archived','deleted','expired','suspended','coming-soon','not-started','not-available'].includes(s); }
function isLiveStatus(s: string): boolean { return ['live','running','available','online','awake','ready','active','started','up'].includes(s); }
function statusOf(o: AnyObj | null): string | undefined { if (!o) return undefined; if (o.live === true) return 'live'; if (o.available === false) return 'off'; const s = str(o, 'status', 'state', 'availability', 'lifecycle', 'health', 'runningState', 'runState'); return s ? norm(s) : undefined; }
function versionTuple(v: string | undefined): number[] { if (!v) return [0, 0, 0]; return v.replace(/^v/i, '').split(/[.-]/).map((p) => { const n = parseInt(p, 10); return Number.isFinite(n) ? n : 0; }); }
function versionDistance(a: string | undefined, b: string | undefined): number { const x = versionTuple(a); const y = versionTuple(b); let d = 0; const len = Math.max(x.length, y.length); for (let i = 0; i < len; i += 1) { const w = Math.pow(10, Math.max(0, 3 - i)); d += Math.abs((x[i] ?? 0) - (y[i] ?? 0)) * w; } return d; }
function findById(list: AnyObj[], id: string | undefined): AnyObj | undefined { if (!id) return undefined; return list.find((e) => str(e, 'id', '_id', 'key', 'buildId', 'environmentId') === id); }
function findBuildForTarget(builds: AnyObj[], t: AnyObj): AnyObj | undefined { const byId = findById(builds, str(t, 'buildId')); if (byId) return byId; const byTid = findById(builds, str(t, 'id')); if (byTid) return byTid; const ver = str(t, 'version'); if (ver) { const m = builds.find((b) => str(b, 'version', 'versionLabel') === ver); if (m) return m; } const rev = t.revision; if (typeof rev === 'number') { const m = builds.find((b) => b.revision === rev); if (m) return m; } return undefined; }
function findEnvForTarget(envs: AnyObj[], t: AnyObj): AnyObj | undefined { return findById(envs, str(t, 'environmentId', 'envId')); }
export async function executeFallbackUnavailableVersion(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const ctRaw = input['comparison-targets'] ?? input.comparisonTargets ?? input.targets;
  const ct = asObj(ctRaw);
  if (!ct) throw fail('PAGE_NOT_IN_VERSION', 'comparison-targets input is required');
  const envsIn = input.environments;
  const buildsIn = input.builds;
  if (envsIn === undefined || envsIn === null) throw fail('OLD_BUILD_UNAVAILABLE', 'environments input is required');
  if (buildsIn === undefined || buildsIn === null) throw fail('OLD_BUILD_UNAVAILABLE', 'builds input is required');
  const environments = asList(envsIn);
  const builds = asList(buildsIn);
  const left = asObj(ct.left) ?? asObj(ct.old) ?? asObj(ct.before) ?? asObj(ct.source);
  const right = asObj(ct.right) ?? asObj(ct.new) ?? asObj(ct.after) ?? asObj(ct.target);
  if (!left) throw fail('PAGE_NOT_IN_VERSION', 'comparison-targets.left is required');
  const page = str(ct, 'page', 'route') ?? 'home';
  if (right) { const lid = str(left, 'id'); const rid = str(right, 'id'); if (lid && rid && lid === rid) throw fail('SAME_VERSION', 'comparison targets are the same version'); }
  const oldBuild = findBuildForTarget(builds, left);
  const oldEnv = findEnvForTarget(environments, left);
  const rightBuild = right ? findBuildForTarget(builds, right) : undefined;
  for (const e of [oldBuild, oldEnv]) { if (e && (e.authorized === false || norm(str(e, 'access', 'accessLevel')) === 'denied')) throw fail('UNAUTHORIZED_ACCESS', 'old build or environment is not authorized'); }
  const knownPages = new Set<string>();
  for (const b of [oldBuild, rightBuild]) { if (!b) continue; const p = b.pages ?? b.pageList ?? b.routes; if (Array.isArray(p)) { for (const x of p) { if (typeof x === 'string') knownPages.add(x); } } }
  if (knownPages.size > 0 && !knownPages.has(page)) throw fail('PAGE_NOT_IN_VERSION', 'page is not in version');
  const buildStatus = statusOf(oldBuild ?? null);
  const envStatus = statusOf(oldEnv ?? null);
  let reason = 'live';
  let unavailable = false;
  if (buildStatus && isUnavailableStatus(buildStatus)) { unavailable = true; reason = buildStatus; }
  else if (envStatus && isUnavailableStatus(envStatus)) { unavailable = true; reason = envStatus; }
  else if (str(left, 'buildId') && !oldBuild) { unavailable = true; reason = 'not-live'; }
  else if (!oldBuild && !oldEnv) { unavailable = true; reason = 'not-live'; }
  else if (buildStatus && !isLiveStatus(buildStatus)) { unavailable = true; reason = buildStatus; }
  else if (envStatus && !isLiveStatus(envStatus)) { unavailable = true; reason = envStatus; }
  else { reason = buildStatus ?? envStatus ?? 'live'; }
  const leftVersion = str(left, 'version');
  const rightEnvId = right ? str(right, 'environmentId', 'envId') : undefined;
  const leftEnvId = str(left, 'environmentId', 'envId');
  const oldBuildId = oldBuild ? str(oldBuild, 'id', '_id', 'buildId') : undefined;
  const candidates = builds.filter((b) => { const s = statusOf(b); if (oldBuildId && str(b, 'id', '_id', 'buildId') === oldBuildId) return false; if (s && !isLiveStatus(s)) return false; return true; });
  candidates.sort((a, b2) => { const da = versionDistance(str(a, 'version', 'versionLabel'), leftVersion); const db = versionDistance(str(b2, 'version', 'versionLabel'), leftVersion); if (da !== db) return da - db; const aLive = isLiveStatus(statusOf(a) ?? '') ? 0 : 1; const bLive = isLiveStatus(statusOf(b2) ?? '') ? 0 : 1; if (aLive !== bLive) return aLive - bLive; const aEnv = str(a, 'environmentId', 'envId'); const bEnv = str(b2, 'environmentId', 'envId'); const aPref = aEnv && (aEnv === rightEnvId || aEnv === leftEnvId) ? 0 : 1; const bPref = bEnv && (bEnv === rightEnvId || bEnv === leftEnvId) ? 0 : 1; return aPref - bPref; });
  const fb = candidates[0];
  let fallback: AnyObj | null = null;
  if (fb) { fallback = { kind: 'build', buildId: str(fb, 'id', '_id', 'buildId') ?? null, version: str(fb, 'version', 'versionLabel') ?? null, label: str(fb, 'label', 'name') ?? null, environmentId: str(fb, 'environmentId', 'envId') ?? rightEnvId ?? null, status: statusOf(fb) ?? 'live' }; }
  else { const envC = environments.find((e) => { const s = statusOf(e); return !s || isLiveStatus(s); }) ?? environments[0]; if (envC) fallback = { kind: 'environment', environmentId: str(envC, 'id', '_id', 'environmentId') ?? null, label: str(envC, 'label', 'name') ?? null, status: statusOf(envC) ?? 'live' }; }
  if (!fallback && right) { fallback = { kind: rightBuild ? 'build' : 'environment', buildId: str(right, 'buildId') ?? null, environmentId: str(right, 'environmentId', 'envId') ?? null, version: str(right, 'version') ?? null, label: str(right, 'label') ?? null }; }
  const fbId = fb ? str(fb, 'id', '_id', 'buildId') ?? null : null;
  const original: AnyObj = { id: str(left, 'id') ?? null, kind: str(left, 'kind') ?? null, version: leftVersion ?? null, label: str(left, 'label') ?? null, revision: typeof left.revision === 'number' ? left.revision : null, buildId: str(left, 'buildId') ?? oldBuildId ?? null, environmentId: str(left, 'environmentId', 'envId') ?? (oldEnv ? str(oldEnv, 'id', '_id', 'environmentId') ?? null : null), status: buildStatus ?? envStatus ?? reason };
  const unavailableFallback: AnyObj = { status: unavailable ? 'unavailable' : 'available', available: !unavailable, reason: reason, page: page, original: original, target: right ? { id: str(right, 'id') ?? null, version: str(right, 'version') ?? null, label: str(right, 'label') ?? null, buildId: str(right, 'buildId') ?? null, environmentId: str(right, 'environmentId', 'envId') ?? null } : null, fallback: fallback, fallbackBuildId: fbId, fallbackEnvironmentId: fallback ? str(fallback, 'environmentId', 'envId') ?? null : null, message: unavailable ? 'Old version ' + (leftVersion ?? str(left, 'id') ?? '') + ' is ' + reason + '; nearest startable build is ' + (fbId ?? 'the selected target') + '.' : 'Old version is available.' };
  return { 'unavailable-fallback': unavailableFallback };
}
