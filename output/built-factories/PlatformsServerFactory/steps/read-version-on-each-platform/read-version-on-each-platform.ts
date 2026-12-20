type CandidateInfo = { version: string | undefined; build: string | undefined; date: string | number | null; commit: string | undefined; project: string | undefined; source: string | null; stale: boolean; available: boolean | undefined; priority: number; index: number; };
function failWith(code: string, message: string): never { const error = new Error(message) as Error & { code: string }; error.code = code; throw error; }
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); }
function asText(value: unknown): string | undefined {
  if (typeof value === 'string') { const trimmed = value.trim(); return trimmed.length > 0 ? trimmed : undefined; }
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (isRecord(value)) {
    const keys = ['number', 'name', 'value', 'version', 'buildNumber', 'build', 'code', 'label', 'id'];
    for (const key of keys) {
      const inner = value[key];
      if (typeof inner === 'string' && inner.trim().length > 0) return inner.trim();
      if (typeof inner === 'number' && Number.isFinite(inner)) return String(inner);
    }
  }
  return undefined;
}
function pickText(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) { const text = asText(record[key]); if (text !== undefined) return text; }
  return undefined;
}
function pickDate(record: Record<string, unknown>): string | number | null {
  const keys = ['date', 'releasedAt', 'deployedAt', 'updatedAt', 'lastUpdated', 'timestamp', 'recordedAt', 'releaseDate', 'deployDate', 'publishedAt', 'time'];
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim().length > 0) return value;
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (isRecord(value)) { const nested = pickDate(value); if (nested !== null) return nested; }
  }
  return null;
}
function extractCandidate(record: Record<string, unknown>, sourceHint: string | null, priority: number, index: number): CandidateInfo {
  let available: boolean | undefined;
  const availableValue = record.available ?? record.isAvailable ?? record.appStoreAvailable ?? record.storeAvailable ?? record['app-store-available'];
  if (typeof availableValue === 'boolean') available = availableValue;
  const statusText = pickText(record, ['status', 'availability', 'storeStatus', 'appStoreStatus']);
  const statusLower = statusText ? statusText.toLowerCase() : '';
  if (available === undefined) {
    if (statusLower === 'available') available = true;
    if (statusLower === 'unavailable' || statusLower === 'not-available' || statusLower === 'app-store-unavailable' || statusLower === 'store-unavailable') available = false;
  }
  const freshness = pickText(record, ['freshness']);
  const staleFlag = record.stale === true || record.isStale === true || statusLower === 'stale' || (freshness !== undefined && freshness.toLowerCase() === 'stale');
  return {
    version: pickText(record, ['version', 'versionName', 'releaseVersion', 'currentVersion', 'appVersion', 'semver', 'tag']),
    build: pickText(record, ['build', 'buildNumber', 'versionCode', 'buildId', 'buildVersion']),
    date: pickDate(record),
    commit: pickText(record, ['commit', 'sha', 'commitSha', 'gitSha', 'revision']),
    project: pickText(record, ['project', 'projectName']),
    source: pickText(record, ['source', 'origin']) ?? sourceHint,
    stale: staleFlag,
    available,
    priority,
    index
  };
}
function collectCandidates(record: Record<string, unknown>, sourceHint: string | null, priority: number, out: CandidateInfo[], depth: number): void {
  if (depth > 3) return;
  out.push(extractCandidate(record, sourceHint, priority, out.length));
  const objectSources: Array<[string, string, number]> = [
    ['release', 'release', 30], ['releaseRecord', 'release', 30], ['deploy', 'deploy', 20], ['deployment', 'deploy', 20], ['deployRecord', 'deploy', 20], ['appStore', 'app-store', 40], ['app-store', 'app-store', 40], ['store', 'app-store', 40], ['appStoreRecord', 'app-store', 40], ['record', 'record', 25], ['versionRecord', 'record', 25], ['versionInfo', 'record', 28], ['latest', 'record', 28], ['latestVersion', 'record', 28], ['info', 'record', 15]
  ];
  for (const entry of objectSources) { const value = record[entry[0]]; if (isRecord(value)) collectCandidates(value, entry[1], entry[2], out, depth + 1); }
  const arraySources: Array<[string, string, number]> = [
    ['releases', 'release', 32], ['releaseRecords', 'release', 32], ['records', 'record', 28], ['deployRecords', 'deploy', 24], ['deployments', 'deploy', 24], ['appStoreRecords', 'app-store', 42], ['storeRecords', 'app-store', 42], ['versionRecords', 'record', 28]
  ];
  for (const entry of arraySources) {
    const value = record[entry[0]];
    if (Array.isArray(value)) { for (const item of value) { if (isRecord(item)) collectCandidates(item, entry[1], entry[2], out, depth + 1); } }
  }
}
export async function executeReadVersionOnEachPlatform(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) failWith('PROJECT_COMMIT_MISMATCH', 'Verified project commit input is missing.');
  const verifiedRaw = input['verified-project-commit'] ?? input.verifiedProjectCommit;
  if (!isRecord(verifiedRaw)) failWith('PROJECT_COMMIT_MISMATCH', 'Verified project commit input is missing.');
  const verifiedProject = pickText(verifiedRaw, ['project', 'projectName', 'name']);
  const verifiedCommit = pickText(verifiedRaw, ['commit', 'sha', 'commitSha', 'gitSha']);
  if (!verifiedProject || !verifiedCommit || verifiedRaw.verified === false) failWith('PROJECT_COMMIT_MISMATCH', 'Verified project commit does not match the supplied project.');
  const platformsRaw = input['platforms-with-status'] ?? input.platformsWithStatus;
  if (!Array.isArray(platformsRaw) || platformsRaw.length === 0) failWith('VERSION_NOT_RECORDED', 'Platforms with status input is missing, so no version can be read.');
  const topLevelSources: Array<[string, string, number]> = [
    ['release-records', 'release', 34], ['releaseRecords', 'release', 34], ['deploy-records', 'deploy', 24], ['deployRecords', 'deploy', 24], ['app-store-records', 'app-store', 44], ['appStoreRecords', 'app-store', 44], ['platform-records', 'record', 30], ['version-records', 'record', 30], ['versionRecords', 'record', 30]
  ];
  const results: Array<Record<string, unknown>> = [];
  for (const rawPlatform of platformsRaw) {
    let entry: Record<string, unknown>;
    if (typeof rawPlatform === 'string' && rawPlatform.trim().length > 0) { entry = { platform: rawPlatform, status: 'unknown', released: false, adapters: [] }; }
    else if (isRecord(rawPlatform)) { entry = rawPlatform; }
    else { failWith('VERSION_NOT_RECORDED', 'A platform entry is missing its platform name.'); }
    const platform = pickText(entry, ['platform', 'platformName', 'platformId', 'name', 'id']);
    if (!platform) failWith('VERSION_NOT_RECORDED', 'A platform entry is missing its platform name.');
    const status = pickText(entry, ['status']) ?? 'unknown';
    const statusLower = status.toLowerCase();
    let releasedFlag: boolean | undefined;
    if (typeof entry.released === 'boolean') releasedFlag = entry.released;
    else if (typeof entry.isReleased === 'boolean') releasedFlag = entry.isReleased;
    else if (['released', 'only-here', 'live', 'deployed', 'available', 'published'].includes(statusLower)) releasedFlag = true;
    else if (['not-set-up', 'never-released', 'not-released', 'unknown', 'not-available', 'unreleased', 'planned'].includes(statusLower)) releasedFlag = false;
    let adapters: string[] = [];
    if (Array.isArray(entry.adapters)) { for (const item of entry.adapters) { const text = asText(item); if (text !== undefined) adapters.push(text); } }
    else { const single = asText(entry.adapters); if (single !== undefined) adapters = [single]; }
    const candidates: CandidateInfo[] = [];
    collectCandidates(entry, null, 10, candidates, 0);
    const platformLower = platform.toLowerCase();
    for (const sourceEntry of topLevelSources) {
      const value = input[sourceEntry[0]];
      const items: unknown[] = Array.isArray(value) ? value : isRecord(value) ? [value] : [];
      for (const item of items) {
        if (!isRecord(item)) continue;
        const recordPlatform = pickText(item, ['platform', 'platformName', 'name', 'id']);
        if (recordPlatform !== undefined && recordPlatform.toLowerCase() !== platformLower) continue;
        if (recordPlatform === undefined && platformsRaw.length !== 1) continue;
        collectCandidates(item, sourceEntry[1], sourceEntry[2], candidates, 0);
      }
    }
    const unavailableExplicit = candidates.some((candidate) => candidate.available === false);
    const scored = candidates.map((candidate) => {
      const mismatch = (candidate.commit !== undefined && candidate.commit !== verifiedCommit) || (candidate.project !== undefined && candidate.project !== verifiedProject);
      let score = candidate.priority;
      if (!candidate.stale) score += 100;
      if (candidate.commit === verifiedCommit) score += 50;
      if (candidate.project === verifiedProject) score += 10;
      if (candidate.build !== undefined) score += 5;
      if (candidate.date !== null) score += 2;
      return { candidate, mismatch, score };
    });
    const usable = scored.filter((item) => !item.mismatch && item.candidate.version !== undefined);
    usable.sort((a, b) => (b.score - a.score) || (a.candidate.index - b.candidate.index));
    const bestEntry = usable.length > 0 ? usable[0] : undefined;
    if (!bestEntry) {
      results.push({ platform, status, released: releasedFlag ?? false, adapters, version: null, build: null, date: null, stale: unavailableExplicit, source: null, available: unavailableExplicit ? false : null, project: verifiedProject, commit: verifiedCommit });
      continue;
    }
    const best = bestEntry.candidate;
    let buildValue = best.build;
    let dateValue = best.date;
    for (const item of usable.slice(1)) {
      if (item.candidate.version !== best.version) continue;
      if (buildValue === undefined) buildValue = item.candidate.build;
      if (dateValue === null) dateValue = item.candidate.date;
    }
    const stale = best.stale || best.available === false;
    results.push({ platform, status, released: releasedFlag ?? true, adapters, version: best.version ?? null, build: buildValue ?? null, date: dateValue, stale, source: best.source, available: best.available ?? (unavailableExplicit ? false : null), project: best.project ?? verifiedProject, commit: best.commit ?? verifiedCommit });
  }
  return { 'version-and-build-per-platform': results };
}
