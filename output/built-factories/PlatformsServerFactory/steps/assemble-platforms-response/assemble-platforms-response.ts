export async function executeAssemblePlatformsResponse(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const allowed: string[] = ['PROJECT_COMMIT_MISMATCH', 'PLATFORM_NEVER_RELEASED', 'VERSION_NOT_RECORDED', 'APP_STORE_UNAVAILABLE'];
  const fail = (code: string, message: string): never => { const err = new Error(message) as Error & { code: string }; err.code = allowed.includes(code) ? code : 'VERSION_NOT_RECORDED'; throw err; };
  if (!input || typeof input !== 'object') fail('VERSION_NOT_RECORDED', 'input missing');
  const actionsRaw: unknown = (input as Record<string, unknown>)['$actions'];
  const checkAction = (a: unknown): void => { if (!a || typeof a !== 'object') return; const r = a as Record<string, unknown>; const codeVal = r['code']; const statusVal = r['status']; const typeVal = r['type']; const isFatal = r['fatal'] === true || statusVal === 'failed' || statusVal === 'fatal' || statusVal === 'error' || typeVal === 'error' || !!r['error']; if (!isFatal) return; if (typeof codeVal === 'string' && allowed.includes(codeVal)) fail(codeVal, 'fatal action'); fail('APP_STORE_UNAVAILABLE', 'fatal action'); };
  if (Array.isArray(actionsRaw)) { for (const a of actionsRaw) checkAction(a); } else if (actionsRaw !== undefined) checkAction(actionsRaw);
  const platformsRaw: unknown = input['platforms-with-status'];
  const adaptersRaw: unknown = input['adapters-per-platform'];
  const countsRaw: unknown = input['counts-by-kind'];
  const versionRaw: unknown = input['version-and-build-per-platform'];
  if (!Array.isArray(platformsRaw) || platformsRaw.length === 0) fail('PLATFORM_NEVER_RELEASED', 'platforms-with-status missing');
  if (!adaptersRaw || typeof adaptersRaw !== 'object' || Array.isArray(adaptersRaw)) fail('PLATFORM_NEVER_RELEASED', 'adapters-per-platform missing');
  if (!countsRaw || typeof countsRaw !== 'object' || Array.isArray(countsRaw)) fail('VERSION_NOT_RECORDED', 'counts-by-kind missing');
  if (!Array.isArray(versionRaw) || versionRaw.length === 0) fail('VERSION_NOT_RECORDED', 'version-and-build-per-platform missing');
  const asRecord = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
  const asAdapters = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x: unknown): x is string => typeof x === 'string') : []);
  const commits = new Set<string>();
  for (const e of versionRaw as unknown[]) { const r = asRecord(e); const c = r ? r['commit'] : undefined; if (typeof c === 'string' && c.length > 0) commits.add(c); }
  if (commits.size > 1) fail('PROJECT_COMMIT_MISMATCH', 'mismatched commits');
  const sharedCommit: string | null = commits.size === 1 ? Array.from(commits)[0] : null;
  const adaptersOut: Record<string, string[]> = {};
  const adaptersObj = adaptersRaw as Record<string, unknown>;
  for (const k of Object.keys(adaptersObj)) adaptersOut[k] = asAdapters(adaptersObj[k]);
  const mergeAdapters = (platform: string, list: string[]): void => { const cur: string[] = adaptersOut[platform] ? adaptersOut[platform].slice() : []; for (const a of list) if (!cur.includes(a)) cur.push(a); adaptersOut[platform] = cur; };
  const statusByPlatform = new Map<string, Record<string, unknown>>();
  const universe: string[] = [];
  const addPlatform = (p: string): void => { if (!universe.includes(p)) universe.push(p); };
  for (const e of platformsRaw as unknown[]) { const r = asRecord(e); if (!r) continue; const p = r['platform']; if (typeof p !== 'string' || p.length === 0) continue; statusByPlatform.set(p, r); addPlatform(p); mergeAdapters(p, asAdapters(r['adapters'])); }
  const versionByPlatform = new Map<string, Record<string, unknown>>();
  for (const e of versionRaw as unknown[]) { const r = asRecord(e); if (!r) continue; const p = r['platform']; if (typeof p !== 'string' || p.length === 0) continue; versionByPlatform.set(p, r); addPlatform(p); mergeAdapters(p, asAdapters(r['adapters'])); }
  if (universe.length === 0) fail('PLATFORM_NEVER_RELEASED', 'no platforms found');
  for (const p of universe) if (!adaptersOut[p]) adaptersOut[p] = [];
  const platforms: Record<string, unknown>[] = [];
  const versionOut: Record<string, unknown>[] = [];
  for (const p of universe) {
    const s = statusByPlatform.get(p);
    const v = versionByPlatform.get(p);
    const adapters: string[] = (adaptersOut[p] ?? []).slice();
    const statusVal: unknown = v && v['status'] !== undefined ? v['status'] : s && s['status'] !== undefined ? s['status'] : 'unknown';
    const releasedVal: unknown = v && typeof v['released'] === 'boolean' ? v['released'] : s && typeof s['released'] === 'boolean' ? s['released'] : false;
    const projectVal: unknown = v && v['project'] !== undefined && v['project'] !== null ? v['project'] : s && s['project'] !== undefined && s['project'] !== null ? s['project'] : null;
    const commitVal: unknown = v && v['commit'] !== undefined && v['commit'] !== null ? v['commit'] : s && s['commit'] !== undefined && s['commit'] !== null ? s['commit'] : sharedCommit;
    const merged: Record<string, unknown> = { ...(s ? s : {}), ...(v ? v : {}), platform: p, status: statusVal, released: releasedVal, adapters: adapters.slice(), version: v && v['version'] !== undefined ? v['version'] : s && s['version'] !== undefined ? s['version'] : null, build: v && v['build'] !== undefined ? v['build'] : s && s['build'] !== undefined ? s['build'] : null, date: v && v['date'] !== undefined ? v['date'] : s && s['date'] !== undefined ? s['date'] : null, stale: v && typeof v['stale'] === 'boolean' ? v['stale'] : false, source: v && v['source'] !== undefined ? v['source'] : s && s['source'] !== undefined ? s['source'] : null, available: v && 'available' in v ? v['available'] : s && 'available' in s ? s['available'] : null, project: projectVal, commit: commitVal };
    platforms.push(merged);
    versionOut.push({ ...(v ? v : {}), platform: p, status: statusVal, released: releasedVal, adapters: adapters.slice(), version: merged['version'], build: merged['build'], date: merged['date'], stale: merged['stale'], source: merged['source'], available: merged['available'], project: projectVal, commit: commitVal });
  }
  return { 'platforms': platforms, 'adapters-per-platform': adaptersOut, 'version-and-build-per-platform': versionOut };
}
