export async function executePlanResume(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  function fail(code: string, message: string): never {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  }
  function obj(v: unknown): Record<string, unknown> {
    return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  }
  function str(v: unknown): string {
    if (typeof v === 'string') return v;
    if (v === null || v === undefined) return '';
    return String(v);
  }
  function first(o: Record<string, unknown>, keys: string[]): unknown {
    for (const k of keys) {
      const v = o[k];
      if (v !== undefined && v !== null && v !== '') return v;
    }
    return undefined;
  }
  const src = obj(input);
  const validatedRequest = obj(first(src, ['validated-request', 'validatedRequest', 'validated_request']));
  const run = obj(first(src, ['run']));
  const liveStatus = obj(first(src, ['live-status', 'liveStatus', 'live_status', 'live']));
  const checks = obj(validatedRequest.checks);
  const actor = str(first(validatedRequest, ['actor']));
  const accountFromRequest = str(first(validatedRequest, ['account']));
  const account = accountFromRequest || actor;
  if (validatedRequest.validated === false || checks.identity === false || !actor || !account) {
    fail('MISSING_IDENTITY', 'Missing validated identity for resume');
  }
  const action = obj(validatedRequest.action);
  const authorizedRaw = first(validatedRequest, ['authorized-scope', 'authorizedScope', 'scopes', 'scope']);
  const authorizedScope: string[] = Array.isArray(authorizedRaw) ? authorizedRaw.map((x) => str(x)).filter((x) => x !== '') : (typeof authorizedRaw === 'string' && authorizedRaw !== '' ? [authorizedRaw] : []);
  const requiredScope = str(first(action, ['scope'])) || str(first(validatedRequest, ['required-scope', 'requiredScope'])) || (authorizedScope.includes('hub:write') ? 'hub:write' : '');
  if (checks.scope === false || authorizedScope.length === 0 || (requiredScope !== '' && !authorizedScope.includes(requiredScope))) {
    fail('SCOPE_UNAUTHORIZED', 'Required scope is not authorized for resume');
  }
  const hostIdentity = obj(first(validatedRequest, ['host-identity', 'hostIdentity', 'host_identity']));
  const receipt = str(first(hostIdentity, ['receipt', 'host-receipt', 'hostReceipt'])) || str(first(validatedRequest, ['host-receipt', 'hostReceipt', 'receipt']));
  if (checks.host === false || hostIdentity.confirmed === false || receipt === '') {
    fail('HOST_RECEIPT_MISSING', 'Confirmed host receipt is missing for resume');
  }
  const correlationId = str(first(validatedRequest, ['correlation-id', 'correlationId'])) || str(first(hostIdentity, ['correlation-id', 'correlationId'])) || str(first(run, ['correlation-id', 'correlationId'])) || str(first(liveStatus, ['correlation-id', 'correlationId']));
  const runId = str(first(run, ['run-id', 'runId', 'id'])) || str(first(validatedRequest, ['run-id', 'runId'])) || str(first(liveStatus, ['run-id', 'runId'])) || str(first(hostIdentity, ['run-id', 'runId']));
  if (runId === '') {
    fail('MISSING_IDENTITY', 'Missing run identity for resume');
  }
  const task = str(first(validatedRequest, ['task'])) || str(first(action, ['resource'])) || 'resume';
  const hostId = str(first(hostIdentity, ['id', 'host-id', 'hostId', 'machine-id', 'machine'])) || str(first(liveStatus, ['host-id', 'hostId', 'machine-id', 'machine'])) || str(first(run, ['machine-id', 'machineId', 'machine', 'host-id', 'hostId'])) || str(first(validatedRequest, ['host-id', 'hostId', 'machine-id', 'machine']));
  if (hostId === '') {
    fail('HOST_RECEIPT_MISSING', 'Missing host identity for resume');
  }
  if (Object.keys(run).length === 0 || Object.keys(liveStatus).length === 0) {
    fail('WAITING_FOR_COMPUTER', 'Run or live computer status is not available yet');
  }
  const stalled = run.stalled === true || liveStatus.stalled === true || str(run.status) === 'stalled' || str(liveStatus.status) === 'stalled';
  const notResumable = run.resumable === false || liveStatus.resumable === false;
  if (notResumable || (stalled && liveStatus.responding === false)) {
    fail('RUN_STALLED', 'Stalled run cannot be resumed keeping its place');
  }
  const liveStatusValue = str(first(liveStatus, ['status']));
  const liveHostIds = [str(first(liveStatus, ['host-id', 'hostId'])), str(first(liveStatus, ['machine-id', 'machine']))].filter((x) => x !== '');
  const expectedHostId = str(first(hostIdentity, ['id', 'host-id', 'hostId']));
  if (liveStatus.responding === false || ['offline', 'waiting', 'unreachable', 'unavailable', 'waiting-for-computer'].includes(liveStatusValue) || (expectedHostId !== '' && liveHostIds.length > 0 && !liveHostIds.includes(expectedHostId))) {
    fail('WAITING_FOR_COMPUTER', 'Waiting for the identified computer to respond');
  }
  const place = first(run, ['place', 'checkpoint', 'cursor', 'progress', 'resume-from', 'resumeFrom']);
  const checkpoint = first(run, ['checkpoint']) || first(liveStatus, ['checkpoint']) || place || null;
  const resolvedPlace = place || first(liveStatus, ['place', 'checkpoint', 'cursor', 'progress', 'resume-from', 'resumeFrom']) || null;
  const endpoint = '/api/runs/' + runId + '/resume';
  const intent: Record<string, unknown> = {
    type: 'resume-intent',
    kind: 'resume',
    operation: 'resume',
    action: 'resume',
    method: 'POST',
    route: '/api/runs/[id]/resume',
    path: endpoint,
    endpoint: endpoint,
    url: endpoint,
    'run-id': runId,
    runId: runId,
    id: runId,
    account: account,
    actor: actor,
    task: task,
    scope: requiredScope,
    'authorized-scope': authorizedScope,
    host: hostId,
    'host-id': hostId,
    hostId: hostId,
    machine: hostId,
    'machine-id': hostId,
    computer: str(first(liveStatus, ['computer', 'machine-name', 'machineName'])) || hostId,
    'host-receipt': receipt,
    receipt: receipt,
    'correlation-id': correlationId,
    correlationId: correlationId,
    stalled: stalled,
    'stalled-run': stalled,
    isStalledRun: stalled,
    keepsPlace: true,
    'keeps-its-place': true,
    preservePlace: true,
    'preserve-place': true,
    resumeKeepingPlace: true,
    'resume-keeps-place': true,
    resumesStalledRun: true,
    'resumes-stalled-run': true,
    stalledRunHandling: 'resume-keeping-place',
    place: resolvedPlace,
    checkpoint: checkpoint,
    'resume-from': resolvedPlace,
    'run-status': str(run.status) || liveStatusValue,
    status: liveStatusValue || str(run.status),
    ownedBy: 'calling-handler',
    ioOwner: 'calling-handler',
    ownsAllRealIO: true,
    'owns-all-real-io': true,
    description: 'POST ' + endpoint + ' to resume run ' + runId + ' for account ' + account + ' task ' + task + ' host ' + hostId + ' correlation-id ' + correlationId + '; a stalled run resumes keeping its place with its checkpoint preserved.'
  };
  return { 'resume-intent': intent };
}