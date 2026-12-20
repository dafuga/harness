export async function executeProjectWaitingWork(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const declared: string[] = ['MICROPHONE_NOT_ALLOWED', 'PICKED_PART_GONE', 'AGENT_CANNOT_MAKE_CHANGE'];
  const fail = (code: string, message: string): never => { const e = new Error(message) as Error & { code: string }; e.code = code; throw e; };
  if (!input || typeof input !== 'object' || Array.isArray(input)) { fail('AGENT_CANNOT_MAKE_CHANGE', 'Missing inputs: comment threads, markers, tasks made from them'); }
  const nested = (input as Record<string, unknown>)['input'];
  const src: Record<string, unknown> = nested && typeof nested === 'object' && !Array.isArray(nested) ? { ...input, ...(nested as Record<string, unknown>) } : input;
  const pickVal = (o: Record<string, unknown>, keys: string[]): unknown => { for (const k of keys) { if (o[k] !== undefined) return o[k]; } return undefined; };
  const str = (o: Record<string, unknown>, keys: string[]): string => { const v = pickVal(o, keys); return typeof v === 'string' ? v : v == null ? '' : String(v); };
  const asList = (v: unknown): Array<Record<string, unknown>> | undefined => { if (v === undefined || v === null) return undefined; if (Array.isArray(v)) return v.filter((x) => x && typeof x === 'object').map((x) => x as Record<string, unknown>); if (typeof v === 'object') return [v as Record<string, unknown>]; return undefined; };
  const codeFrom = (v: unknown): string => { if (typeof v === 'string') return v; if (v && typeof v === 'object' && !Array.isArray(v)) { const o = v as Record<string, unknown>; const c = str(o, ['code', 'errorCode']); if (c) return c; const inner = o['error']; if (typeof inner === 'string') return inner; if (inner && typeof inner === 'object') return str(inner as Record<string, unknown>, ['code', 'errorCode']); } return ''; };
  const actCode = codeFrom(src['$actions']) || codeFrom(src['error']) || str(src, ['errorCode', 'failureCode']);
  if (declared.indexOf(actCode) >= 0) { fail(actCode, 'Declared failure: ' + actCode); }
  const actRawList = Array.isArray(src['$actions']) ? (src['$actions'] as unknown[]) : [];
  for (const a of actRawList) { const c = codeFrom(a); if (declared.indexOf(c) >= 0) { fail(c, 'Declared failure: ' + c); } }
  const actList = asList(src['$actions']);
  if (actList) { for (const a of actList) { const c = codeFrom(a); if (declared.indexOf(c) >= 0) { fail(c, 'Declared failure: ' + c); } } }
  if (src['microphoneAllowed'] === false || src['micAllowed'] === false || str(src, ['microphonePermission', 'microphone']) === 'denied' || str(src, ['microphonePermission']) === 'not-allowed') { fail('MICROPHONE_NOT_ALLOWED', 'Microphone access is not allowed.'); }
  if (src['pickedPartGone'] === true) { fail('PICKED_PART_GONE', 'The picked part is gone.'); }
  const threads = asList(pickVal(src, ['comment threads', 'commentThreads', 'comment_threads', 'threads', 'comments', 'commentThread']));
  const markers = asList(pickVal(src, ['markers', 'marker', 'pickedParts', 'picked parts']));
  const tasks = asList(pickVal(src, ['tasks made from them', 'tasksMadeFromThem', 'tasksMadeFromComments', 'tasks made', 'tasks', 'projectTasks', 'project tasks']));
  if (threads === undefined && markers === undefined && tasks === undefined) { fail('AGENT_CANNOT_MAKE_CHANGE', 'Missing inputs: comment threads, markers, tasks made from them'); }
  const threadList = threads || [];
  const markerList = markers || [];
  const taskList = tasks || [];
  for (const m of markerList) { const picked = m['picked'] === true || m['selected'] === true; const gone = m['exists'] === false || m['gone'] === true || m['missing'] === true || m['pickedPartGone'] === true || str(m, ['status']) === 'gone'; if (picked && gone) { fail('PICKED_PART_GONE', 'The picked part is gone.'); } }
  const strictAgent = src['throwOnAgentCannotMakeChange'] === true || src['failOnAgentCannotMakeChange'] === true;
  const waiting: Array<Record<string, unknown>> = [];
  const seen: string[] = [];
  const covered: string[] = [];
  const pushItem = (item: Record<string, unknown>): void => { const k = str(item, ['id']); if (k && seen.indexOf(k) >= 0) return; if (k) seen.push(k); waiting.push(item); };
  for (const t of taskList) { const status = str(t, ['status', 'state']).toLowerCase(); if (['done', 'completed', 'closed', 'cancelled', 'canceled', 'finished', 'resolved'].indexOf(status) >= 0) continue; const waitFor = str(t, ['waitingFor', 'waiting_for', 'assignee', 'assignedTo', 'owner']).toLowerCase(); const isWaiting = status.indexOf('waiting') >= 0 || waitFor === 'you' || waitFor === 'human' || waitFor === 'daniel' || status === '' || status === 'open' || status === 'todo' || status === 'needs-review' || status === 'blocked'; if (!isWaiting) continue; const srcThread = str(t, ['sourceThreadId', 'threadId', 'commentThreadId', 'sourceId', 'fromThreadId']); if (srcThread && covered.indexOf(srcThread) < 0) covered.push(srcThread); const item: Record<string, unknown> = { id: str(t, ['id', 'taskId']) || 'task', title: str(t, ['title', 'summary', 'name', 'text', 'body']) || 'Untitled task', reason: str(t, ['reason', 'whyWaiting', 'blocker', 'waitingReason', 'cannotMakeChangeReason', 'agentCannotMakeChangeReason']), status: 'waiting-for-you', kind: 'task' }; if (srcThread) item['sourceThreadId'] = srcThread; pushItem(item); }
  for (const th of threadList) { const cannot = th['agentCanMakeChange'] === false || th['canMakeChange'] === false || th['agentCannotMakeChange'] === true || th['cannotMakeChange'] === true; if (strictAgent && cannot) { fail('AGENT_CANNOT_MAKE_CHANGE', str(th, ['reason', 'whyWaiting', 'blocker', 'cannotMakeChangeReason']) || 'Agent cannot make the change.'); } const tid = str(th, ['id', 'threadId']); if (tid && covered.indexOf(tid) >= 0) continue; const status = str(th, ['status', 'state']).toLowerCase(); if (!cannot) continue; if (status === 'resolved' || status === 'closed' || status === 'done' || status === 'completed') continue; const item2: Record<string, unknown> = { id: tid || 'thread', title: str(th, ['title', 'summary', 'name', 'text', 'body']) || 'Untitled thread', reason: str(th, ['reason', 'whyWaiting', 'blocker', 'waitingReason', 'cannotMakeChangeReason', 'agentCannotMakeChangeReason']) || 'Agent cannot make the change.', status: 'waiting-for-you', kind: 'thread' }; pushItem(item2); }
  return { 'what waits for you': waiting };
}
