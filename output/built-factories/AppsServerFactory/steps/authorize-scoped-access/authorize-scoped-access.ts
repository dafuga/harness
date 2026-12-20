function fail(code: string): never {
  const err = new Error(code) as Error & { code: string };
  err.code = code;
  throw err;
}
function asObject(value: unknown): Record<string, unknown> | null {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}
function textOf(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim().length > 0) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
}
function lowerOf(value: unknown): string {
  const t = textOf(value);
  return t ? t.toLowerCase() : '';
}
function idOf(value: unknown): string | undefined {
  const direct = textOf(value);
  if (direct !== undefined) return direct;
  const obj = asObject(value);
  if (!obj) return undefined;
  const keys = ['id', 'userId', 'user_id', 'accountId', 'account_id', 'memberId', 'email', 'username', 'name', 'slug', 'key'];
  for (const k of keys) {
    const v = textOf(obj[k]);
    if (v !== undefined) return v;
  }
  return undefined;
}
function anyTrue(obj: Record<string, unknown>, keys: string[]): boolean {
  for (const k of keys) if (obj[k] === true) return true;
  return false;
}
function anyFalse(obj: Record<string, unknown>, keys: string[]): boolean {
  for (const k of keys) if (obj[k] === false) return true;
  return false;
}
function throwMapped(raw: unknown): never {
  const obj = asObject(raw);
  let text = '';
  if (obj) {
    text = [obj.code, obj.errorCode, obj.name, obj.message, obj.type, obj.reason].map(lowerOf).join(' ');
  } else {
    text = lowerOf(raw);
  }
  if (text.indexOf('production') >= 0 && text.indexOf('approval') >= 0) fail('PRODUCTION_APPROVAL_REQUIRED');
  if (text.indexOf('does_not_start') >= 0 || text.indexOf('does-not-start') >= 0 || text.indexOf('will_not_start') >= 0 || text.indexOf('cannot_start') >= 0 || text.indexOf('not_start') >= 0) fail('NEW_VERSION_DOES_NOT_START');
  if (text.indexOf('revision') >= 0 || text.indexOf('conflict') >= 0) fail('REVISION_CONFLICT');
  fail('PROJECT_NOT_FOUND');
}
function checkActions(container: Record<string, unknown> | null): void {
  if (!container) return;
  const directError = container.error;
  if (directError !== undefined && directError !== null && directError !== false && directError !== '') {
    throwMapped(directError);
  }
  const sources: unknown[] = [container['$actions'], container.actions, container.adapterResults, container.outsideActions, container.results];
  for (const source of sources) {
    if (!Array.isArray(source)) continue;
    for (const entryRaw of source) {
      const entry = asObject(entryRaw);
      if (!entry) continue;
      const status = lowerOf(entry.status !== undefined ? entry.status : entry.state !== undefined ? entry.state : entry.outcome);
      const failed = status === 'failed' || status === 'error' || status === 'failure';
      const errVal = entry.error !== undefined ? entry.error : entry.errorCode !== undefined ? entry.errorCode : entry.code !== undefined ? entry.code : entry.failure;
      if (errVal !== undefined && errVal !== null && errVal !== false && errVal !== '') {
        if (entry.error !== undefined || entry.errorCode !== undefined || entry.fatal === true || failed) throwMapped(errVal);
        if (asObject(errVal)) throwMapped(errVal);
        const t = lowerOf(errVal);
        if (t.indexOf('production') >= 0 || t.indexOf('revision') >= 0 || t.indexOf('conflict') >= 0 || t.indexOf('not_start') >= 0 || t.indexOf('not_found') >= 0) throwMapped(errVal);
      }
      if (entry.fatal === true && (failed || errVal !== undefined)) throwMapped(entry);
    }
  }
}
function resolveRequesterId(top: Record<string, unknown>, project: Record<string, unknown>): string | undefined {
  const idKeys = ['requesterId', 'requester_id', 'currentUserId', 'current_user_id', 'actorId', 'actor_id', 'userId', 'user_id', 'requestingUserId'];
  for (const src of [top, project]) {
    for (const k of idKeys) {
      const v = idOf(src[k]);
      if (v !== undefined) return v;
    }
  }
  const objKeys = ['requester', 'currentUser', 'actor', 'user', 'requestingUser'];
  for (const src of [top, project]) {
    for (const k of objKeys) {
      const v = idOf(src[k]);
      if (v !== undefined) return v;
    }
  }
  return undefined;
}
export async function executeAuthorizeScopedAccess(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!input || typeof input !== 'object') fail('PROJECT_NOT_FOUND');
  const top = input as Record<string, unknown>;
  checkActions(top);
  let projectRaw: unknown = top.project;
  if (projectRaw === undefined) {
    const pid = idOf(top.projectId) !== undefined ? idOf(top.projectId) : idOf(top.id);
    if (pid !== undefined) projectRaw = { id: pid };
  }
  if (projectRaw === undefined || projectRaw === null || projectRaw === '') fail('PROJECT_NOT_FOUND');
  if (typeof projectRaw === 'string') {
    const pid = projectRaw.trim();
    if (pid.length === 0) fail('PROJECT_NOT_FOUND');
    return { 'scoped-project': { id: pid } };
  }
  if (typeof projectRaw === 'number' && Number.isFinite(projectRaw)) {
    return { 'scoped-project': { id: String(projectRaw) } };
  }
  const project = asObject(projectRaw);
  if (!project) fail('PROJECT_NOT_FOUND');
  checkActions(project);
  const deniedKeys = ['authorized', 'hasAccess', 'has_access', 'isMember', 'is_member', 'member', 'accessGranted', 'access_granted', 'canAccess', 'can_access', 'isAuthorized', 'is_authorized'];
  for (const src of [top, project]) {
    if (anyFalse(src, deniedKeys)) fail('PROJECT_NOT_FOUND');
  }
  const accessVal: unknown = project.access;
  if (typeof accessVal === 'string') {
    const a = accessVal.toLowerCase();
    if (a === 'denied' || a === 'none' || a.indexOf('denied') >= 0 || a.indexOf('unauthorized') >= 0 || a.indexOf('forbidden') >= 0 || a.indexOf('no_access') >= 0 || a.indexOf('no-access') >= 0) fail('PROJECT_NOT_FOUND');
  }
  const accessObj = asObject(accessVal);
  if (accessObj && (accessObj.granted === false || accessObj.allowed === false || accessObj.authorized === false)) fail('PROJECT_NOT_FOUND');
  const statusText = [project.status, project.state, project.stage, project.accessStatus, project.access_status].map(lowerOf).join(' ');
  const deniedTexts = ['not_found', 'not-found', 'does_not_exist', 'not_exist', 'forbidden', 'unauthorized', 'access_denied', 'access-denied', 'no_access', 'no-access', 'not_a_member', 'not-a-member'];
  for (const d of deniedTexts) {
    if (statusText.indexOf(d) >= 0) fail('PROJECT_NOT_FOUND');
  }
  for (const src of [top, project]) {
    const reqKeys = ['requester', 'currentUser', 'actor'];
    for (const rk of reqKeys) {
      const robj = asObject(src[rk]);
      if (robj && anyFalse(robj, deniedKeys)) fail('PROJECT_NOT_FOUND');
    }
  }
  const requesterId = resolveRequesterId(top, project);
  const memberKeys = ['members', 'memberIds', 'memberUserIds', 'member_ids', 'authorizedUserIds', 'allowedUserIds', 'allowedUsers', 'principals'];
  for (const mk of memberKeys) {
    const list: unknown = project[mk];
    if (Array.isArray(list) && list.length > 0) {
      if (requesterId !== undefined) {
        const ids: string[] = [];
        for (const item of list) {
          const v = idOf(item);
          if (v !== undefined) ids.push(v);
        }
        if (ids.length > 0 && ids.indexOf(requesterId) < 0) {
          const owner = idOf(project.ownerId !== undefined ? project.ownerId : project.owner);
          if (owner !== requesterId) fail('PROJECT_NOT_FOUND');
        }
      }
      break;
    }
  }
  if (anyTrue(project, ['requiresProductionApproval', 'productionApprovalRequired', 'needsProductionApproval', 'production_approval_required', 'requires_production_approval'])) fail('PRODUCTION_APPROVAL_REQUIRED');
  const prodObj = asObject(project.production);
  if (prodObj && (prodObj.approvalRequired === true || prodObj.requiresApproval === true || prodObj.productionApprovalRequired === true)) fail('PRODUCTION_APPROVAL_REQUIRED');
  const approvalObj = asObject(project.approval);
  if (approvalObj) {
    if (approvalObj.productionApproval === true) fail('PRODUCTION_APPROVAL_REQUIRED');
    if (approvalObj.required === true) {
      const kind = [approvalObj.type, approvalObj.kind, approvalObj.name, approvalObj.stage].map(lowerOf).join(' ');
      if (kind.indexOf('production') >= 0) fail('PRODUCTION_APPROVAL_REQUIRED');
    }
  }
  const phaseText = statusText + ' ' + lowerOf(project.environmentPhase) + ' ' + lowerOf(project.phase);
  if (phaseText.indexOf('production_approval') >= 0 || phaseText.indexOf('production-approval') >= 0 || phaseText.indexOf('awaiting_production') >= 0) fail('PRODUCTION_APPROVAL_REQUIRED');
  if (phaseText.indexOf('pending_approval') >= 0 && lowerOf(project.environment) === 'production') fail('PRODUCTION_APPROVAL_REQUIRED');
  if (anyTrue(project, ['newVersionDoesNotStart', 'newVersionWillNotStart', 'versionDoesNotStart', 'doesNotStartNewVersion', 'new_version_does_not_start'])) fail('NEW_VERSION_DOES_NOT_START');
  if (anyFalse(project, ['newVersionStarts', 'startsNewVersion', 'canStartNewVersion', 'newVersionWillStart'])) fail('NEW_VERSION_DOES_NOT_START');
  const newVersionObj = asObject(project.newVersion);
  if (newVersionObj && (newVersionObj.starts === false || newVersionObj.doesNotStart === true || newVersionObj.willStart === false)) fail('NEW_VERSION_DOES_NOT_START');
  const versionText = statusText + ' ' + lowerOf(project.deploymentStatus) + ' ' + lowerOf(project.versionStatus);
  if (versionText.indexOf('does_not_start') >= 0 || versionText.indexOf('does-not-start') >= 0 || versionText.indexOf('will_not_start') >= 0 || versionText.indexOf('new_version_does_not_start') >= 0) fail('NEW_VERSION_DOES_NOT_START');
  if (anyTrue(project, ['revisionConflict', 'hasRevisionConflict', 'versionConflict', 'isRevisionConflict'])) fail('REVISION_CONFLICT');
  const pairs: unknown[][] = [[top.expectedRevision, project.revision], [top.expectedRevision, project.currentRevision], [top.baseRevision, project.revision], [top.baseRevision, project.currentRevision], [top.expectedVersion, project.version], [top.revision, project.revision], [top.ifMatch, project.etag]];
  for (const pair of pairs) {
    const expected = textOf(pair[0]);
    const actual = textOf(pair[1]);
    if (expected !== undefined && actual !== undefined && expected !== actual) fail('REVISION_CONFLICT');
  }
  const pid = idOf(project.id) !== undefined ? idOf(project.id) : idOf(project.projectId) !== undefined ? idOf(project.projectId) : textOf(project.name) !== undefined ? textOf(project.name) : textOf(project.slug) !== undefined ? textOf(project.slug) : textOf(project.key);
  const hasHost = project.host !== undefined || project.hostId !== undefined || project.hostname !== undefined;
  if (pid === undefined && !hasHost) fail('PROJECT_NOT_FOUND');
  return { 'scoped-project': { ...project } };
}
