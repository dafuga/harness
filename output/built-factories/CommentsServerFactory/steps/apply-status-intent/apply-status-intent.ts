export async function executeApplyStatusIntent(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const allowed: string[] = ['PROJECT_FORBIDDEN', 'SCOPE_UNAUTHORIZED', 'REVISION_CONFLICT', 'NO_AGENT_FREE', 'AGENT_RESOLVE_FORBIDDEN'];
  const fail = (code: string, message: string): never => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  };
  const isRec = (v: unknown): boolean => typeof v === 'object' && v !== null && !Array.isArray(v);
  const rec = (v: unknown): Record<string, unknown> => v as Record<string, unknown>;
  const str = (v: unknown): string => (typeof v === 'string' ? v : '');
  const norm = (v: string): string => {
    let out = '';
    const s = v.toLowerCase();
    for (let i = 0; i < s.length; i++) {
      const c = s.charAt(i);
      if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')) out += c;
    }
    return out;
  };
  const field = (o: Record<string, unknown>, keys: string[]): unknown => {
    for (let i = 0; i < keys.length; i++) {
      if (keys[i] in o && o[keys[i]] !== undefined) return o[keys[i]];
    }
    return undefined;
  };
  const checkActions = (container: unknown): void => {
    if (!isRec(container)) return;
    const actions = rec(container)['$actions'];
    if (!Array.isArray(actions)) return;
    for (let i = 0; i < actions.length; i++) {
      const a = actions[i];
      if (!isRec(a)) continue;
      const ar = rec(a);
      const errVal = ar['error'] !== undefined ? ar['error'] : ar['failure'];
      if (isRec(errVal)) {
        const c = str(rec(errVal)['code']);
        if (allowed.indexOf(c) >= 0) fail(c, 'upstream action failed');
      }
      if (ar['fatal'] === true || ar['error'] === true) {
        const c = str(ar['code']);
        if (allowed.indexOf(c) >= 0) fail(c, 'upstream action failed');
      }
    }
  };
  if (!isRec(input)) fail('PROJECT_FORBIDDEN', 'missing agent-wake-intent input');
  checkActions(input);
  const intentRaw = field(input, ['agent-wake-intent', 'agentWakeIntent', 'agent_wake_intent', 'wakeIntent', 'intent']);
  if (!isRec(intentRaw)) fail('PROJECT_FORBIDDEN', 'missing agent-wake-intent input');
  const intent = rec(intentRaw);
  checkActions(intent);
  const replyKeys: string[] = ['replies', 'reply', 'commentReplies', 'replyList'];
  let hasReplies = false;
  for (let i = 0; i < replyKeys.length; i++) {
    if (replyKeys[i] in input && input[replyKeys[i]] !== undefined) hasReplies = true;
  }
  if (!hasReplies) fail('PROJECT_FORBIDDEN', 'missing replies input');
  const repliesRaw = field(input, replyKeys);
  const replies: Record<string, unknown>[] = [];
  if (Array.isArray(repliesRaw)) {
    for (let i = 0; i < repliesRaw.length; i++) {
      if (isRec(repliesRaw[i])) replies.push(rec(repliesRaw[i]));
    }
  } else if (isRec(repliesRaw)) {
    replies.push(rec(repliesRaw));
  }
  const resolveKeys: string[] = ['operation', 'action', 'intent', 'intenttype', 'desiredstatus', 'targetstatus', 'nextstatus', 'newstatus', 'statusintent', 'requestedstatus', 'tostatus', 'applystatus', 'projectedstatus', 'intendedstatus', 'transition', 'command', 'status', 'goalstatus'];
  const resolveBoolKeys: string[] = ['resolve', 'resolved', 'markresolved', 'resolvecomment', 'resolvescomment', 'shouldresolve', 'agentresolve', 'resolveattempt'];
  const hasResolve = (value: unknown, depth: number): boolean => {
    if (depth > 3) return false;
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        if (hasResolve(value[i], depth + 1)) return true;
      }
      return false;
    }
    if (!isRec(value)) return false;
    const obj = rec(value);
    const keys = Object.keys(obj);
    for (let i = 0; i < keys.length; i++) {
      const nk = norm(keys[i]);
      const v = obj[keys[i]];
      if (resolveKeys.indexOf(nk) >= 0 && typeof v === 'string' && norm(v).indexOf('resolv') >= 0) return true;
      if (resolveBoolKeys.indexOf(nk) >= 0 && v === true) return true;
      if ((isRec(v) || Array.isArray(v)) && hasResolve(v, depth + 1)) return true;
    }
    return false;
  };
  if (hasResolve(intent, 0)) fail('AGENT_RESOLVE_FORBIDDEN', 'agent cannot resolve a comment; only people resolve');
  let projectId = str(field(intent, ['projectId', 'project_id']));
  if (!projectId && isRec(intent['project'])) projectId = str(rec(intent['project'])['id']);
  if (!projectId) {
    const parts = str(intent['id']).split(':');
    if (parts.length > 1 && norm(parts[0]).indexOf('agentwakeintent') >= 0) projectId = parts[1];
  }
  if (!projectId) fail('PROJECT_FORBIDDEN', 'missing projectId');
  const access = norm(str(intent['access']));
  if (intent['projectForbidden'] === true || intent['forbidden'] === true || access === 'denied' || access === 'forbidden') {
    fail('PROJECT_FORBIDDEN', 'project access forbidden');
  }
  if (intent['authorized'] === false || intent['scopeAuthorized'] === false || intent['outOfScope'] === true) {
    fail('SCOPE_UNAUTHORIZED', 'scope unauthorized');
  }
  const scopeProjectId = str(intent['scopeProjectId']);
  if (scopeProjectId && scopeProjectId !== projectId) fail('SCOPE_UNAUTHORIZED', 'scope project mismatch');
  if (isRec(intent['scope'])) {
    const sp = str(rec(intent['scope'])['projectId']);
    if (sp && sp !== projectId) fail('SCOPE_UNAUTHORIZED', 'scope project mismatch');
  }
  const projectIds = intent['projectIds'];
  if (Array.isArray(projectIds) && projectIds.length > 0 && projectIds.indexOf(projectId) < 0) {
    fail('SCOPE_UNAUTHORIZED', 'scope project mismatch');
  }
  for (let i = 0; i < replies.length; i++) {
    const rp = str(replies[i]['projectId']);
    if (rp && rp !== projectId) fail('SCOPE_UNAUTHORIZED', 'reply project scope mismatch');
  }
  if (intent['revisionConflict'] === true || intent['conflict'] === true) {
    fail('REVISION_CONFLICT', 'revision conflict');
  }
  const revVal = field(intent, ['revision']);
  const curVal = field(intent, ['currentRevision']);
  const expVal = field(intent, ['expectedRevision', 'expectedRev']);
  if (expVal !== undefined && revVal !== undefined && String(expVal) !== String(revVal)) {
    fail('REVISION_CONFLICT', 'revision conflict');
  }
  if (expVal !== undefined && curVal !== undefined && String(expVal) !== String(curVal)) {
    fail('REVISION_CONFLICT', 'revision conflict');
  }
  if (revVal !== undefined && curVal !== undefined && String(revVal) !== String(curVal)) {
    fail('REVISION_CONFLICT', 'revision conflict');
  }
  if (intent['noAgentFree'] === true || intent['noAgentAvailable'] === true || intent['agentAvailable'] === false || intent['hasFreeAgent'] === false) {
    fail('NO_AGENT_FREE', 'no free agent');
  }
  const freeCount = field(intent, ['freeAgents', 'availableAgentCount', 'freeAgentCount', 'availableAgents']);
  if (typeof freeCount === 'number' && freeCount === 0) fail('NO_AGENT_FREE', 'no free agent');
  const agentSource = norm(str(intent['agentSource']));
  if (agentSource === 'none' || agentSource === 'noagent' || agentSource === 'unconfigured') {
    fail('NO_AGENT_FREE', 'no free agent');
  }
  const statusKeys: string[] = ['statusIntent', 'desiredStatus', 'targetStatus', 'requestedStatus', 'newStatus', 'nextStatus', 'toStatus', 'applyStatus', 'projectedStatus', 'intendedStatus', 'status'];
  let explicit = '';
  for (let i = 0; i < statusKeys.length && !explicit; i++) {
    const raw = intent[statusKeys[i]];
    if (typeof raw !== 'string') continue;
    const n = norm(raw);
    if (n === 'working' || n === 'inprogress' || n === 'processing' || n === 'pickedup') explicit = 'working';
    else if (n === 'updated' || n === 'edited' || n === 'modified') explicit = 'updated';
    else if (n === 'answered' || n === 'replied' || n === 'responded') explicit = 'answered';
  }
  const agentIds: string[] = [];
  const agentKeys: string[] = ['agentId', 'targetAgentId', 'assignedAgentId'];
  for (let i = 0; i < agentKeys.length; i++) {
    const aid = str(intent[agentKeys[i]]);
    if (aid && agentIds.indexOf(aid) < 0) agentIds.push(aid);
  }
  if (isRec(intent['agent'])) {
    const aid = str(rec(intent['agent'])['id']);
    if (aid && agentIds.indexOf(aid) < 0) agentIds.push(aid);
  }
  if (isRec(intent['targetAgent'])) {
    const aid = str(rec(intent['targetAgent'])['id']);
    if (aid && agentIds.indexOf(aid) < 0) agentIds.push(aid);
  }
  let sawAgentReply = false;
  let sawHumanReply = false;
  for (let i = 0; i < replies.length; i++) {
    const r = replies[i];
    if (r['visible'] === false || r['deleted'] === true) continue;
    if ('body' in r && str(r['body']).trim() === '') continue;
    const authorId = str(field(r, ['authorId', 'author_id', 'userId']));
    const authorKind = norm(str(field(r, ['authorType', 'authorRole', 'role', 'type', 'actorType'])));
    const replyAgentId = str(r['agentId']);
    const byAgent = r['isAgent'] === true || agentIds.indexOf(authorId) >= 0 || (replyAgentId !== '' && agentIds.indexOf(replyAgentId) >= 0) || authorKind.indexOf('agent') >= 0 || authorId.indexOf('agent-') === 0;
    if (byAgent) sawAgentReply = true;
    else sawHumanReply = true;
  }
  let status = 'working';
  if (explicit) status = explicit;
  else if (sawAgentReply) status = 'answered';
  else if (sawHumanReply) status = 'updated';
  return { status };
}