export async function executeResolveVersions(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  };
  const asRecord = (v: unknown): Record<string, unknown> | null =>
    typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  const str = (v: unknown): string => {
    if (typeof v === 'string') return v.trim();
    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
    return '';
  };
  const firstStr = (r: Record<string, unknown>, keys: string[]): string => {
    for (const k of keys) { const s = str(r[k]); if (s) return s; }
    return '';
  };
  const firstVal = (r: Record<string, unknown>, keys: string[]): unknown => {
    for (const k of keys) { const v = r[k]; if (v !== undefined && v !== null && v !== '') return v; }
    return null;
  };
  const root = asRecord(input);
  if (!root) return fail('PLATFORM_NOT_SET_UP', 'platforms are not set up: input is missing');
  const platformsRaw = root['platforms'];
  const versionsRaw = root['versions'];
  if (!Array.isArray(platformsRaw) || platformsRaw.length === 0) return fail('PLATFORM_NOT_SET_UP', 'platforms are not set up: no platforms supplied');
  if (!Array.isArray(versionsRaw) || versionsRaw.length === 0) return fail('VERSION_NOT_RECORDED', 'version not recorded: no version records supplied');
  const versions: Record<string, unknown>[] = [];
  for (const v of versionsRaw) { const r = asRecord(v); if (r) versions.push(r); }
  if (versions.length === 0) return fail('VERSION_NOT_RECORDED', 'version not recorded: no usable version records supplied');
  const platformVersions: Record<string, unknown>[] = [];
  for (const pRaw of platformsRaw) {
    const p = asRecord(pRaw);
    if (!p) return fail('PLATFORM_NOT_SET_UP', 'platforms are not set up: platform entry is not an object');
    const platformId = firstStr(p, ['id', 'platformId', 'name']);
    if (!platformId) return fail('PLATFORM_NOT_SET_UP', 'platforms are not set up: platform has no id or name');
    const projectId = firstStr(p, ['projectId', 'project_id', 'project']);
    if (!projectId) return fail('PROJECT_MISMATCH', 'project mismatch: platform has no projectId');
    const candidates = versions.filter((v) => {
      const vp = firstStr(v, ['projectId', 'project_id', 'project']);
      if (vp) return vp === projectId;
      return firstStr(v, ['id']) === projectId;
    });
    if (candidates.length === 0) return fail('PROJECT_MISMATCH', 'project mismatch: no version record for project ' + projectId);
    const placement = firstStr(p, ['placement', 'partPlacement', 'platformPlacement']);
    const placeOf = (v: Record<string, unknown>): string => firstStr(v, ['partPlacement', 'placement', 'platformPlacement', 'platform']);
    let pool: Record<string, unknown>[];
    if (placement) {
      const matching = candidates.filter((v) => placeOf(v) === placement);
      const unplaced = candidates.filter((v) => placeOf(v) === '');
      if (matching.length > 0) pool = matching;
      else if (unplaced.length > 0) pool = unplaced;
      else return fail('PART_PLACEMENT_UNKNOWN', 'part placement unknown: no version record for placement ' + placement);
    } else {
      const inferred = candidates.filter((v) => placeOf(v) === firstStr(p, ['name']) || placeOf(v) === platformId);
      if (inferred.length > 0) pool = inferred;
      else if (candidates.length === 1 && placeOf(candidates[0]) === '') pool = candidates;
      else return fail('PART_PLACEMENT_UNKNOWN', 'part placement unknown: platform has no placement');
    }
    const pCommit = firstStr(p, ['commit']);
    const exact = pCommit ? pool.filter((v) => firstStr(v, ['commit']) === pCommit) : [];
    let record: Record<string, unknown>;
    let stale: boolean;
    if (exact.length > 0) { record = exact[0]; stale = false; } else {
      stale = pCommit !== '';
      // Stale data: keep the newest supplied record and its own date; never relabel it as the current commit.
      record = pool[0];
      for (const v of pool) {
        const cur = str(firstVal(record, ['date', 'recordedAt', 'releasedAt', 'releaseDate', 'timestamp']));
        const nxt = str(firstVal(v, ['date', 'recordedAt', 'releasedAt', 'releaseDate', 'timestamp']));
        if (nxt && (!cur || nxt > cur)) record = v;
      }
    }
    // Never fall back to the platform entry: an unrecorded version is an error, not a guess.
    const versionValue = firstStr(record, ['platformVersion', 'version']);
    const lv = versionValue.toLowerCase();
    if (!versionValue || lv === 'not recorded' || lv === 'unknown' || lv === 'n/a' || lv === 'none' || lv === 'null') {
      return fail('VERSION_NOT_RECORDED', 'version not recorded for platform ' + platformId);
    }
    const dateValue = firstVal(record, ['date', 'recordedAt', 'releasedAt', 'releaseDate', 'timestamp']);
    const rCommit = firstStr(record, ['commit']);
    const outPlacement = placement || placeOf(record) || null;
    platformVersions.push({
      id: platformId,
      platformId: platformId,
      name: firstStr(p, ['name']) || platformId,
      projectId: projectId,
      placement: outPlacement,
      partPlacement: outPlacement,
      version: versionValue,
      platformVersion: versionValue,
      commit: rCommit || null,
      recordCommit: rCommit || null,
      platformCommit: pCommit || null,
      date: dateValue,
      recordedAt: dateValue,
      stale: stale,
      status: stale ? 'stale' : 'recorded',
    });
  }
  return { platformVersions: platformVersions };
}
