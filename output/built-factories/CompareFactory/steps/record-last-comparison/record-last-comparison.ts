type UnknownRecord = Record<string, unknown>;

const deviceStore = new Map<string, { record: UnknownRecord; signature: string; revision: number }>();

function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
}

function revisionOf(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function cloneRecord(record: UnknownRecord): UnknownRecord {
  return JSON.parse(JSON.stringify(record)) as UnknownRecord;
}

function pageListed(page: string, list: unknown): boolean | undefined {
  if (!Array.isArray(list) || list.length === 0) return undefined;
  for (const item of list) {
    if (isRecord(item)) {
      const key = text(item.key) ?? text(item.id) ?? text(item.page) ?? text(item.name);
      if (key === page) return true;
    } else if (text(item) === page) return true;
  }
  return false;
}

function checkPageLists(page: string, sources: UnknownRecord[]): void {
  const fields = ['pages', 'pageKeys', 'availablePages', 'validPages'];
  for (const source of sources) {
    for (const field of fields) {
      if (pageListed(page, source[field]) === false) {
        fail('PAGE_NOT_IN_VERSION', 'The requested page is not available in the selected version.');
      }
    }
  }
}

function isUnavailable(raw: UnknownRecord): boolean {
  const status = (text(raw.status) ?? '').toLowerCase();
  const buildStatus = (text(raw.buildStatus) ?? '').toLowerCase();
  return (
    raw.available === false ||
    raw.buildAvailable === false ||
    raw.oldBuildUnavailable === true ||
    status === 'unavailable' ||
    status === 'missing' ||
    status === 'expired' ||
    buildStatus === 'unavailable' ||
    buildStatus === 'missing' ||
    buildStatus === 'expired'
  );
}

function normalizeTarget(raw: UnknownRecord, revision: number): UnknownRecord {
  return {
    kind: text(raw.kind) ?? 'unknown',
    key: text(raw.key) ?? text(raw.id) ?? text(raw.version) ?? 'unknown',
    id: text(raw.id) ?? null,
    version: text(raw.version) ?? null,
    label: text(raw.label) ?? text(raw.key) ?? text(raw.id) ?? null,
    revision,
    buildId: text(raw.buildId) ?? null,
    environmentId: text(raw.environmentId) ?? null,
    selection: text(raw.selection) ?? null,
  };
}

export async function executeRecordLastComparison(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) fail('UNAUTHORIZED_ACCESS', 'An input object is needed.');
  const projectRaw: unknown = input['project'];
  const targetsRaw: unknown = input['comparison-targets'] ?? input.comparisonTargets ?? input.targets;
  if (projectRaw === undefined || projectRaw === null || (typeof projectRaw === 'string' && projectRaw.trim().length === 0)) {
    fail('UNAUTHORIZED_ACCESS', 'A project is needed for the per-device save.');
  }
  if (!isRecord(targetsRaw)) fail('REVISION_CONFLICT', 'comparison-targets is needed and must be an object.');
  const targets = targetsRaw;
  const leftRaw = targets.left;
  const rightRaw = targets.right;
  if (!isRecord(leftRaw) || !isRecord(rightRaw)) fail('REVISION_CONFLICT', 'comparison-targets must include left and right targets.');
  const left = leftRaw;
  const right = rightRaw;
  const projectRecord = isRecord(projectRaw) ? projectRaw : null;
  if (
    input.authorized === false ||
    input.accessGranted === false ||
    text(input.access) === 'denied' ||
    (projectRecord !== null && (projectRecord.authorized === false || projectRecord.accessGranted === false || text(projectRecord.access) === 'denied'))
  ) {
    fail('UNAUTHORIZED_ACCESS', 'This project/subject is not authorized for a per-device save.');
  }
  const page = text(targets.page) ?? text(targets.pageKey) ?? text(input.page) ?? text(left.page) ?? text(right.page);
  if (!page) fail('PAGE_NOT_IN_VERSION', 'A page is needed for the last comparison record.');
  checkPageLists(page, [targets, left, right]);
  const leftId = text(left.id);
  const rightId = text(right.id);
  const leftVersion = text(left.version);
  const rightVersion = text(right.version);
  const leftKeyRaw = text(left.key);
  const rightKeyRaw = text(right.key);
  if (
    (leftId !== undefined && rightId !== undefined && leftId === rightId) ||
    (leftId === undefined && rightId === undefined && leftVersion !== undefined && leftVersion === rightVersion && leftKeyRaw !== undefined && leftKeyRaw === rightKeyRaw)
  ) {
    fail('SAME_VERSION', 'The left and right comparison targets must differ.');
  }
  if (isUnavailable(left) || isUnavailable(right)) fail('OLD_BUILD_UNAVAILABLE', 'A comparison target build is unavailable.');
  const projectKey = (projectRecord !== null ? text(projectRecord.id) ?? text(projectRecord.key) ?? text(projectRecord.projectId) ?? text(projectRecord.projectKey) ?? text(projectRecord.name) : text(projectRaw));
  if (!projectKey) fail('UNAUTHORIZED_ACCESS', 'A project identifier is needed for the per-device save.');
  const explicitSubject =
    text(input.subject) ?? text(input.subjectId) ?? text(input['subject-id']) ?? text(input.deviceId) ?? text(input.deviceKey) ??
    (projectRecord !== null ? text(projectRecord.subject) ?? text(projectRecord.subjectId) ?? text(projectRecord.subjectKey) ?? text(projectRecord.ownerId) ?? text(projectRecord.userId) ?? text(projectRecord.deviceId) : undefined);
  const subjectKey = explicitSubject ?? page;
  const topRevision = revisionOf(targets.revision) ?? revisionOf(targets.comparisonRevision);
  const leftRevisionFound = revisionOf(left.revision) ?? revisionOf(left.versionRevision);
  const rightRevisionFound = revisionOf(right.revision) ?? revisionOf(right.versionRevision);
  if (leftRevisionFound === undefined && rightRevisionFound === undefined && topRevision === undefined) {
    fail('REVISION_CONFLICT', 'A revision is needed for the revision-checked save.');
  }
  const leftRevision = leftRevisionFound ?? topRevision ?? 0;
  const rightRevision = rightRevisionFound ?? topRevision ?? 0;
  const revision = Math.max(leftRevision, rightRevision);
  const leftTarget = normalizeTarget(left, leftRevision);
  const rightTarget = normalizeTarget(right, rightRevision);
  const leftKey = text(leftTarget.key) ?? 'unknown';
  const rightKey = text(rightTarget.key) ?? 'unknown';
  const storeKey = projectKey + '::' + subjectKey + '::' + page;
  const comparisonKey = leftKey + '->' + rightKey + '@' + page;
  const signature = JSON.stringify({ project: projectKey, subject: subjectKey, page, left: leftTarget, right: rightTarget });
  const existing = deviceStore.get(storeKey);
  const existingRevision = existing ? existing.revision : 0;
  const expectedRevision = revisionOf(input['expected-revision']) ?? revisionOf(input.expectedRevision) ?? revisionOf(targets['expected-revision']) ?? revisionOf(targets.expectedRevision);
  if (expectedRevision !== undefined && expectedRevision !== existingRevision) {
    fail('REVISION_CONFLICT', 'The expected revision does not match the stored last comparison revision.');
  }
  if (existing) {
    if (revision < existing.revision) fail('REVISION_CONFLICT', 'This comparison revision is older than the stored last comparison.');
    if (revision === existing.revision && signature !== existing.signature) fail('REVISION_CONFLICT', 'This comparison conflicts with the stored last comparison at the same revision.');
    if (revision === existing.revision && signature === existing.signature) {
      return { 'last-comparison-record': cloneRecord(existing.record) };
    }
  }
  const record: UnknownRecord = {
    key: storeKey,
    comparisonKey,
    lastComparisonKey: comparisonKey,
    project: projectKey,
    projectId: projectKey,
    projectKey,
    subject: subjectKey,
    page,
    left: leftTarget,
    right: rightTarget,
    leftKey,
    rightKey,
    leftId: text(leftTarget.id) ?? null,
    rightId: text(rightTarget.id) ?? null,
    leftVersion: text(leftTarget.version) ?? null,
    rightVersion: text(rightTarget.version) ?? null,
    leftRevision,
    rightRevision,
    revision,
    deviceOnly: true,
    sentToServer: false,
    scope: 'device-memory',
    storedIn: 'device-memory',
  };
  deviceStore.set(storeKey, { record: cloneRecord(record), signature, revision });
  return { 'last-comparison-record': cloneRecord(record) };
}
