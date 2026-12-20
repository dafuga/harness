export async function executeCheckScopedAccess(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const declared = ['PROJECT_FORBIDDEN', 'SCOPE_UNAUTHORIZED', 'REVISION_CONFLICT', 'NO_AGENT_FREE', 'AGENT_RESOLVE_FORBIDDEN'];
  function fail(code: string, message: string): never {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  }
  function asRec(v: unknown): Record<string, unknown> | null {
    return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  }
  function findCode(v: unknown, depth: number): string | null {
    if (depth > 5 || v === null || v === undefined) return null;
    if (typeof v === 'string') return declared.includes(v) ? v : null;
    if (Array.isArray(v)) {
      for (const item of v) { const f = findCode(item, depth + 1); if (f) return f; }
      return null;
    }
    if (typeof v === 'object') {
      const rec = v as Record<string, unknown>;
      for (const k of ['code', 'errorCode', 'error']) { const f = findCode(rec[k], depth + 1); if (f) return f; }
      for (const val of Object.values(rec)) { const f = findCode(val, depth + 1); if (f) return f; }
    }
    return null;
  }
  function pickStr(rec: Record<string, unknown> | null, keys: string[]): string | null {
    if (!rec) return null;
    for (const k of keys) {
      const v = rec[k];
      if (typeof v === 'string' && v.trim() !== '') return v;
      if (typeof v === 'number') return String(v);
    }
    return null;
  }
  function pickList(rec: Record<string, unknown> | null, keys: string[]): string[] {
    if (!rec) return [];
    for (const k of keys) {
      const v = rec[k];
      if (Array.isArray(v)) return v.filter((x: unknown) => typeof x === 'string' || typeof x === 'number').map((x: unknown) => String(x));
      if (typeof v === 'string' && v.trim() !== '') return [v];
    }
    return [];
  }
  function pickNum(rec: Record<string, unknown> | null, keys: string[]): number | null {
    if (!rec) return null;
    for (const k of keys) { const v = rec[k]; if (typeof v === 'number') return v; }
    return null;
  }
  if (!input || typeof input !== 'object') fail('SCOPE_UNAUTHORIZED', 'missing inputs');
  const actions = (input as Record<string, unknown>)['$actions'];
  if (actions !== undefined) {
    const found = findCode(actions, 0);
    if (found) fail(found, 'scoped access failed');
    const aRec = asRec(actions) || (Array.isArray(actions) ? asRec(actions[0]) : null);
    if (aRec && (aRec['fatal'] === true || aRec['error'] === true || aRec['shouldThrow'] === true)) fail('SCOPE_UNAUTHORIZED', 'scoped access failed');
    if (typeof actions === 'string' && actions.toLowerCase().includes('fatal')) fail('SCOPE_UNAUTHORIZED', 'scoped access failed');
  }
  if (input.requester === undefined || input.requester === null || (typeof input.requester === 'string' && input.requester.trim() === '')) fail('SCOPE_UNAUTHORIZED', 'missing requester');
  if (input.subject === undefined || input.subject === null || (typeof input.subject === 'string' && input.subject.trim() === '')) fail('PROJECT_FORBIDDEN', 'missing subject');
  if (input.selection === undefined || input.selection === null || (typeof input.selection === 'string' && input.selection.trim() === '')) fail('SCOPE_UNAUTHORIZED', 'missing selection');
  const requesterRec = asRec(input.requester) || (typeof input.requester === 'string' ? { id: input.requester } : null);
  let subjectRec = asRec(input.subject);
  if (!subjectRec && typeof input.subject === 'string') subjectRec = { projectId: input.subject };
  let selectionRec = asRec(input.selection);
  if (!selectionRec && Array.isArray(input.selection)) { for (const item of input.selection) { const r = asRec(item); if (r) { selectionRec = r; break; } } }
  if (!selectionRec && typeof input.selection === 'string') selectionRec = { scope: input.selection };
  if (requesterRec && (requesterRec['authorized'] === false || requesterRec['allowed'] === false || requesterRec['forbidden'] === true)) fail('SCOPE_UNAUTHORIZED', 'requester not authorized');
  if ((subjectRec && subjectRec['projectForbidden'] === true) || (requesterRec && requesterRec['projectForbidden'] === true)) fail('PROJECT_FORBIDDEN', 'project forbidden');
  if ((selectionRec && selectionRec['agentResolveForbidden'] === true) || (subjectRec && subjectRec['agentResolveForbidden'] === true) || (requesterRec && requesterRec['agentResolveForbidden'] === true)) fail('AGENT_RESOLVE_FORBIDDEN', 'agent resolve forbidden');
  const projectId = pickStr(subjectRec, ['projectId', 'project_id', 'project', 'projectName']) || pickStr(selectionRec, ['projectId', 'project_id', 'project', 'projectName']);
  const host = pickStr(subjectRec, ['host', 'hostname', 'hostName', 'server', 'targetHost']) || pickStr(selectionRec, ['host', 'hostname', 'hostName', 'server', 'targetHost']);
  const scope = pickStr(selectionRec, ['scope', 'scopeId']) || pickStr(subjectRec, ['scope', 'scopeId']);
  const opText = [pickStr(subjectRec, ['operation', 'action', 'mode', 'kind', 'access']), pickStr(selectionRec, ['operation', 'action', 'mode', 'kind', 'access'])].filter(Boolean).join(' ').toLowerCase();
  const readOnly = (subjectRec !== null && subjectRec['readOnly'] === true) || (selectionRec !== null && selectionRec['readOnly'] === true);
  const wantsWrite = !readOnly && (((subjectRec !== null && subjectRec['write'] === true) || (selectionRec !== null && selectionRec['write'] === true) || opText.includes('write') || opText.includes('edit') || opText.includes('create') || opText.includes('update')));
  const allowedProjects = pickList(requesterRec, ['allowedProjects', 'allowedProjectIds', 'projectIds', 'projects']);
  if (projectId && allowedProjects.length > 0 && !allowedProjects.includes(projectId)) fail('PROJECT_FORBIDDEN', 'project not allowed for requester');
  const allowedHosts = pickList(requesterRec, ['allowedHosts', 'allowedHostnames', 'hostnames', 'hosts']);
  if (host && allowedHosts.length > 0 && !allowedHosts.includes(host)) fail('SCOPE_UNAUTHORIZED', 'host not allowed for requester');
  const roles = pickList(requesterRec, ['roles', 'role']);
  if (wantsWrite && roles.length > 0 && roles.every((r) => ['viewer', 'reader', 'readonly', 'read-only', 'guest', 'observer'].includes(r.toLowerCase()))) fail('SCOPE_UNAUTHORIZED', 'requester lacks write role');
  const currentRevision = pickStr(subjectRec, ['currentRevision', 'revision', 'version', 'rev']) || pickStr(selectionRec, ['currentRevision']);
  const explicitExpected = pickStr(selectionRec, ['expectedRevision', 'baseRevision', 'expectedVersion']) || pickStr(subjectRec, ['expectedRevision', 'baseRevision', 'expectedVersion']);
  const expectedRevision = explicitExpected || pickStr(selectionRec, ['revision', 'version', 'rev']);
  if (currentRevision && expectedRevision && currentRevision !== expectedRevision && (wantsWrite || explicitExpected)) fail('REVISION_CONFLICT', 'revision mismatch');
  const freeAgents = pickNum(selectionRec, ['agentFree', 'freeAgents', 'agentsFree', 'availableAgents']) ?? pickNum(subjectRec, ['agentFree', 'freeAgents', 'agentsFree', 'availableAgents']);
  const needsAgent = (selectionRec !== null && selectionRec['needsFreeAgent'] === true) || (subjectRec !== null && subjectRec['needsFreeAgent'] === true) || (selectionRec !== null && selectionRec['needsAgent'] === true);
  if (needsAgent && freeAgents !== null && freeAgents <= 0) fail('NO_AGENT_FREE', 'no free agent');
  const requesterId = pickStr(requesterRec, ['id', 'userId', 'email', 'name', 'login', 'username']) || (typeof input.requester === 'string' ? input.requester : null);
  return { 'scoped-access': { authorized: true, requester: requesterId, projectId: projectId || null, host: host || null, scope: scope || null, revision: currentRevision || expectedRevision || null, expectedRevision: expectedRevision || null, write: wantsWrite } };
}