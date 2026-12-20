function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
function asString(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}
function asBool(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}
function pick(rec: Record<string, unknown> | null, keys: string[]): unknown {
  if (!rec) return null;
  for (const key of keys) {
    if (rec[key] !== undefined && rec[key] !== null) return rec[key];
  }
  return null;
}
function firstString(rec: Record<string, unknown> | null, keys: string[]): string | null {
  return asString(pick(rec, keys));
}
function firstBool(rec: Record<string, unknown> | null, keys: string[]): boolean | null {
  return asBool(pick(rec, keys));
}
function envName(value: unknown): string | null {
  if (typeof value === 'string') return asString(value);
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (isRecord(value)) return firstString(value, ['name', 'slug', 'key', 'environment', 'env', 'environmentId', 'id']);
  return null;
}
function envList(value: unknown): string[] {
  if (value === null || value === undefined) return [];
  if (typeof value === 'string' || typeof value === 'number') {
    const name = envName(value);
    return name ? [name] : [];
  }
  if (isRecord(value)) {
    const name = envName(value);
    return name ? [name] : [];
  }
  const out: string[] = [];
  for (const item of asArray(value)) {
    const name = envName(item);
    if (name && !out.includes(name)) out.push(name);
  }
  return out;
}
function safeHttpsUrl(value: unknown): string | null {
  const raw = asString(value);
  if (!raw) return null;
  if (raw.split('').some((ch) => ch <= ' ')) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return null;
  if (host === '::1' || host === '0.0.0.0') return null;
  const parts = host.split('.');
  let isIpv4 = false;
  let firstOctet = 0;
  let secondOctet = 0;
  if (parts.length === 4) {
    const allNumeric = parts.every((part) => part.length > 0 && part.length <= 3 && part.split('').every((ch) => ch >= '0' && ch <= '9'));
    if (allNumeric) {
      isIpv4 = true;
      firstOctet = Number(parts[0]);
      secondOctet = Number(parts[1]);
      if (firstOctet === 10 || firstOctet === 127 || firstOctet === 0) return null;
      if (firstOctet === 192 && secondOctet === 168) return null;
      if (firstOctet === 172 && secondOctet >= 16 && secondOctet <= 31) return null;
      if (firstOctet === 169 && secondOctet === 254) return null;
    }
  }
  if (!host.includes('.') && !isIpv4) return null;
  return parsed.href;
}
function parseTimeMs(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value > 100000000000 ? value : value * 1000;
  const text = asString(value);
  if (!text) return null;
  const numeric = Number(text);
  if (!Number.isNaN(numeric) && numeric > 0 && text.split('').every((ch) => (ch >= '0' && ch <= '9') || ch === '.')) {
    return numeric > 100000000000 ? numeric : numeric * 1000;
  }
  const parsed = Date.parse(text);
  return Number.isNaN(parsed) ? null : parsed;
}
function versionKey(version: string | null): number[] {
  if (!version) return [];
  let text = version.trim();
  if (text.startsWith('v') || text.startsWith('V')) text = text.slice(1);
  const parts: number[] = [];
  let current = '';
  for (const ch of text) {
    if (ch >= '0' && ch <= '9') current += ch;
    else if (current) { parts.push(Number(current)); current = ''; }
  }
  if (current) parts.push(Number(current));
  return parts;
}
function compareVersionDesc(a: string | null, b: string | null): number {
  const pa = versionKey(a);
  const pb = versionKey(b);
  const length = Math.max(pa.length, pb.length);
  for (let i = 0; i < length; i += 1) {
    const diff = (pb[i] || 0) - (pa[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}
function findArray(sources: Array<Record<string, unknown> | null>, keys: string[]): unknown[] {
  for (const source of sources) {
    if (!source) continue;
    for (const key of keys) {
      if (Array.isArray(source[key])) return source[key] as unknown[];
    }
  }
  return [];
}
export async function executeListPublishedBuilds(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) fail('PROJECT_NOT_FOUND', 'Scoped project is required.');
  const scopedRaw = pick(input, ['scoped-project', 'scopedProject', 'scoped_project', 'projectData']);
  if (scopedRaw === null || scopedRaw === undefined) fail('PROJECT_NOT_FOUND', 'Scoped project is required.');
  let scoped: Record<string, unknown>;
  if (Array.isArray(scopedRaw)) scoped = { builds: scopedRaw };
  else if (isRecord(scopedRaw)) scoped = scopedRaw;
  else fail('PROJECT_NOT_FOUND', 'Scoped project is required.');
  const projectRec = isRecord(scoped.project) ? scoped.project : null;
  if (firstBool(scoped, ['projectNotFound', 'notFound']) === true) fail('PROJECT_NOT_FOUND', 'Scoped project was not found.');
  if (firstBool(projectRec, ['projectNotFound', 'notFound']) === true) fail('PROJECT_NOT_FOUND', 'Scoped project was not found.');
  let ownerId = firstString(scoped, ['ownerId', 'owner_id', 'ownerUserId', 'owner_user_id']) || firstString(projectRec, ['ownerId', 'owner_id', 'ownerUserId', 'owner_user_id']);
  if (!ownerId && isRecord(scoped.owner)) ownerId = firstString(scoped.owner, ['id', 'ownerId', 'userId']);
  if (!ownerId && typeof scoped.owner === 'string') ownerId = asString(scoped.owner);
  const requesterKeys = ['requesterId', 'requester_id', 'viewerId', 'viewer_id', 'currentUserId', 'current_user_id', 'actorId', 'actor_id'];
  const requesterId = firstString(scoped, requesterKeys) || firstString(projectRec, requesterKeys) || firstString(input, requesterKeys);
  if (ownerId && requesterId && ownerId !== requesterId) fail('PROJECT_NOT_FOUND', 'Scoped project was not found for this owner.');
  const projectId = firstString(scoped, ['projectId', 'project_id', 'id', 'slug', 'projectSlug']) || firstString(projectRec, ['projectId', 'project_id', 'id', 'slug', 'name']) || firstString(scoped, ['name']) || (typeof scoped.project === 'string' ? asString(scoped.project) : null);
  const dataRec = isRecord(scoped.data) ? scoped.data : null;
  const publishedRec = isRecord(scoped.published) ? scoped.published : null;
  const projectDataRec = isRecord(scoped.projectData) ? scoped.projectData : null;
  const projectDataInner = projectRec && isRecord(projectRec.data) ? projectRec.data : null;
  const sources: Array<Record<string, unknown> | null> = [scoped, projectRec, dataRec, publishedRec, projectDataRec, projectDataInner];
  const rawBuilds = findArray(sources, ['publishedBuilds', 'published_builds', 'builds', 'versions', 'publishedVersions', 'releases', 'buildList', 'build-list']);
  const rawCommits = findArray(sources, ['commits', 'publishedCommits', 'gitCommits']);
  if (!projectId && rawBuilds.length === 0) fail('PROJECT_NOT_FOUND', 'Scoped project is required.');
  const commitBySha = new Map<string, Record<string, unknown>>();
  for (const commit of rawCommits) {
    if (!isRecord(commit)) continue;
    const sha = firstString(commit, ['sha', 'commitSha', 'commit_sha', 'id', 'hash', 'commit']);
    if (sha) commitBySha.set(sha.toLowerCase(), commit);
  }
  const knownEnvNames: string[] = [];
  const envValues: unknown[] = [
    pick(scoped, ['environments', 'environment']),
    pick(projectRec, ['environments', 'environment']),
    pick(input, ['environments', 'environment', 'requestedEnvironments', 'environmentFilter']),
    pick(scoped, ['requestedEnvironments', 'environmentFilter', 'projectEnvironments', 'targetEnvironments']),
  ];
  for (const value of envValues) {
    for (const name of envList(value)) {
      if (!knownEnvNames.includes(name)) knownEnvNames.push(name);
    }
  }
  const envCanonical = new Map<string, string>();
  for (const name of knownEnvNames) envCanonical.set(name.toLowerCase(), name);
  type Entry = { output: Record<string, unknown>; timeMs: number | null; seq: number | null; version: string | null; buildId: string | null; openable: boolean; index: number };
  const entries: Entry[] = [];
  for (let index = 0; index < rawBuilds.length; index += 1) {
    const raw = rawBuilds[index];
    if (!isRecord(raw)) continue;
    if (firstBool(raw, ['published', 'isPublished', 'is_published']) === false) continue;
    const statusRaw = firstString(raw, ['status', 'state', 'phase', 'publishStatus', 'publish_status']);
    const statusNorm = statusRaw ? statusRaw.toLowerCase() : '';
    if (['draft', 'unpublished', 'pending', 'queued', 'building', 'archived', 'deleted', 'unreleased'].includes(statusNorm)) continue;
    const buildId = firstString(raw, ['buildId', 'build_id', 'id', 'versionId', 'version_id', 'releaseId']);
    const version = firstString(raw, ['version', 'versionNumber', 'version_number', 'semver', 'tag', 'releaseVersion']) || buildId;
    let commitSha = firstString(raw, ['commitSha', 'commit_sha', 'sha', 'gitSha', 'git_sha', 'commitId', 'commit_id', 'revision']);
    let commitRec: Record<string, unknown> | null = null;
    if (isRecord(raw.commit)) {
      commitRec = raw.commit;
      if (!commitSha) commitSha = firstString(commitRec, ['sha', 'id', 'hash', 'commitSha']);
    } else if (!commitSha) {
      commitSha = firstString(raw, ['commit']);
    }
    if (commitSha) commitRec = commitRec || commitBySha.get(commitSha.toLowerCase()) || null;
    const commitMessage = firstString(raw, ['commitMessage', 'commit_message', 'message']) || (commitRec ? firstString(commitRec, ['message', 'subject', 'title']) : null);
    const timeRaw = pick(raw, ['publishedAt', 'published_at', 'releasedAt', 'released_at', 'createdAt', 'created_at', 'deployedAt', 'deployed_at', 'date', 'timestamp', 'time', 'releaseDate']);
    let timeMs = parseTimeMs(timeRaw);
    if (timeMs === null && commitRec) timeMs = parseTimeMs(pick(commitRec, ['date', 'timestamp', 'committedAt', 'createdAt']));
    const publishedAt = timeMs !== null ? new Date(timeMs).toISOString() : asString(timeRaw);
    const buildEnvs = envList(pick(raw, ['environments', 'environment', 'env', 'targetEnvironments', 'targetEnvironment', 'targets', 'deployments', 'deploymentEnvironments']));
    const matchingEnvironments: string[] = [];
    for (const envNameValue of buildEnvs) {
      const canonical = knownEnvNames.length > 0 ? envCanonical.get(envNameValue.toLowerCase()) : envNameValue;
      if (canonical && !matchingEnvironments.includes(canonical)) matchingEnvironments.push(canonical);
    }
    const environmentMatches = knownEnvNames.length > 0 ? matchingEnvironments.length > 0 : buildEnvs.length > 0;
    const safeUrl = safeHttpsUrl(pick(raw, ['safeHttpsUrl', 'httpsUrl', 'url', 'previewUrl', 'deployedUrl', 'liveUrl', 'appUrl', 'startUrl', 'deploymentUrl', 'href']));
    const explicitStart = firstBool(raw, ['doesStart', 'starts', 'canStart', 'isOpenable', 'openable', 'canOpen', 'runnable', 'isRunnable', 'healthy', 'willStart']);
    const explicitDoesNotStart = firstBool(raw, ['doesNotStart', 'does_not_start', 'newVersionDoesNotStart', 'cannotStart', 'unopenable', 'isUnopenable']);
    const startErrorRaw = firstString(raw, ['startError', 'start_error', 'startupError', 'failureCode', 'errorCode']);
    const unavailableFlag = firstBool(raw, ['unavailable', 'isUnavailable']);
    const availableFlag = firstBool(raw, ['available', 'isAvailable']);
    const negativeStatus = ['does-not-start', 'does_not_start', 'new-version-does-not-start', 'new_version_does_not_start', 'unavailable', 'unopenable', 'not-openable', 'broken', 'crashed', 'crash-loop', 'failed-to-start', 'startup-failed', 'failed_startup'];
    const positiveStatus = ['starts', 'running', 'healthy', 'openable', 'available', 'live', 'deployed', 'published', 'released', 'active', 'ok', 'success', 'succeeded'];
    let starts = true;
    if (explicitDoesNotStart === true) starts = false;
    else if (explicitStart !== null) starts = explicitStart;
    else if (statusNorm && negativeStatus.includes(statusNorm)) starts = false;
    else if (statusNorm && positiveStatus.includes(statusNorm)) starts = true;
    else if (startErrorRaw) starts = false;
    else if (firstString(raw, ['error', 'startFailure', 'failureReason'])) starts = false;
    if (unavailableFlag === true || availableFlag === false) starts = false;
    let reason: string | null = null;
    if (!starts) {
      const candidate = (startErrorRaw || firstString(raw, ['reason', 'failureReason', 'unavailableReason']) || '').toUpperCase();
      if (candidate === 'BUILD_UNAVAILABLE' || unavailableFlag === true || availableFlag === false || statusNorm.includes('unavailable')) reason = 'BUILD_UNAVAILABLE';
      else reason = 'NEW_VERSION_DOES_NOT_START';
    } else if (!safeUrl) reason = 'BUILD_UNAVAILABLE';
    const openable = starts && safeUrl !== null;
    if (openable) reason = null;
    if (!openable && !reason) reason = 'BUILD_UNAVAILABLE';
    const seqRaw = pick(raw, ['sequence', 'seq', 'publishedSeq', 'revisionNumber', 'buildNumber']);
    const seq = typeof seqRaw === 'number' && Number.isFinite(seqRaw) ? seqRaw : null;
    const slug = firstString(scoped, ['slug']) || firstString(projectRec, ['slug']);
    const output: Record<string, unknown> = {
      buildId: buildId,
      id: buildId,
      version: version,
      projectId: projectId || firstString(raw, ['projectId', 'project_id']),
      slug: slug,
      commitSha: commitSha,
      commit: commitSha,
      commitMessage: commitMessage,
      publishedAt: publishedAt,
      createdAt: publishedAt,
      timestamp: publishedAt,
      environments: buildEnvs,
      matchingEnvironments: matchingEnvironments,
      environmentMatches: environmentMatches,
      openable: openable,
      isOpenable: openable,
      canOpen: openable,
      starts: starts,
      url: openable ? safeUrl : null,
      openUrl: openable ? safeUrl : null,
      httpsUrl: safeUrl,
      safeHttpsUrl: safeUrl,
      nearestOpenableVersion: null,
      nearestOpenableBuildId: null,
      reason: reason,
      failureReason: reason,
      startError: starts ? null : reason,
      status: statusRaw || (openable ? 'published' : reason),
    };
    entries.push({ output: output, timeMs: timeMs, seq: seq, version: version, buildId: buildId, openable: openable, index: index });
  }
  entries.sort((a, b) => {
    if (a.timeMs !== b.timeMs) {
      if (a.timeMs === null) return 1;
      if (b.timeMs === null) return -1;
      return b.timeMs - a.timeMs;
    }
    if (a.seq !== b.seq) {
      if (a.seq === null) return 1;
      if (b.seq === null) return -1;
      return b.seq - a.seq;
    }
    const versionDiff = compareVersionDesc(a.version, b.version);
    if (versionDiff !== 0) return versionDiff;
    return a.index - b.index;
  });
  for (let idx = 0; idx < entries.length; idx += 1) {
    const entry = entries[idx];
    if (entry.openable) continue;
    let best: Entry | null = null;
    let bestScore = Number.POSITIVE_INFINITY;
    let bestIndexDistance = Number.POSITIVE_INFINITY;
    let bestSortedIndex = -1;
    for (let j = 0; j < entries.length; j += 1) {
      const candidate = entries[j];
      if (!candidate.openable || j === idx) continue;
      let score: number;
      if (entry.timeMs !== null && candidate.timeMs !== null) score = Math.abs(entry.timeMs - candidate.timeMs);
      else score = Math.abs(idx - j) * 1000000000000;
      const indexDistance = Math.abs(idx - j);
      let take = false;
      if (!best) take = true;
      else if (score < bestScore) take = true;
      else if (score === bestScore && indexDistance < bestIndexDistance) take = true;
      else if (score === bestScore && indexDistance === bestIndexDistance && j > bestSortedIndex) take = true;
      if (take) {
        best = candidate;
        bestScore = score;
        bestIndexDistance = indexDistance;
        bestSortedIndex = j;
      }
    }
    entry.output.nearestOpenableVersion = best ? (best.version || best.buildId) : null;
    entry.output.nearestOpenableBuildId = best ? best.buildId : null;
  }
  return { 'build-list': entries.map((entry) => entry.output) };
}
