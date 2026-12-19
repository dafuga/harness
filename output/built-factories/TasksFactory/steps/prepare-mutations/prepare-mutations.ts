export async function executePrepareMutations(input: Record<string, unknown>, deps: { tasks: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => { const e = new Error(message) as Error & { code: string }; e.code = code; throw e; };
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('UNAUTHORIZED_TASKS', 'Missing required inputs: formatted-rows and user-actions');
  const formattedRaw = (input as Record<string, unknown>)['formatted-rows'];
  const actionsRaw = (input as Record<string, unknown>)['user-actions'];
  if (formattedRaw === undefined || formattedRaw === null || actionsRaw === undefined || actionsRaw === null) fail('UNAUTHORIZED_TASKS', 'Missing required input: formatted-rows and user-actions are required');
  if (!Array.isArray(formattedRaw)) fail('UNAUTHORIZED_TASKS', 'Invalid formatted-rows: expected an array');
  const formatted = formattedRaw as Record<string, unknown>[];
  let authorizedList: string[] | null = null;
  let actionList: Record<string, unknown>[] = [];
  if (Array.isArray(actionsRaw)) { actionList = actionsRaw as Record<string, unknown>[]; }
  else if (typeof actionsRaw === 'object') {
    const o = actionsRaw as Record<string, unknown>;
    const inner = (o.actions || o.userActions || o.items || o.mutations) as unknown;
    if (Array.isArray(inner)) actionList = inner as Record<string, unknown>[]; else actionList = [o];
    const auth = (o.authorizedTaskIds || o.authorizedTasks || o.allowedTaskIds || o.authorized_task_ids) as unknown;
    if (Array.isArray(auth)) authorizedList = auth.map((x) => String(x));
    if (o.authorized === false) fail('UNAUTHORIZED_TASKS', 'Unauthorized tasks action');
  } else fail('UNAUTHORIZED_TASKS', 'Invalid user-actions: expected an array or object');
  const topAuth = ((input as Record<string, unknown>)['authorized-task-ids'] || (input as Record<string, unknown>)['authorizedTaskIds']) as unknown;
  if (Array.isArray(topAuth)) authorizedList = topAuth.map((x) => String(x));
  if (!Array.isArray(actionList) || actionList.length === 0) fail('UNAUTHORIZED_TASKS', 'Invalid user-actions: expected at least one action');
  const normKey = (s: string) => s.toLowerCase().replace(/[_\s-]/g, '');
  const byId = new Map<string, Record<string, unknown>>();
  for (const r of formatted) {
    if (r && typeof r === 'object') { const rec = r as Record<string, unknown>; if (rec.id !== undefined && rec.id !== null) byId.set(String(rec.id), rec); if (rec.taskId !== undefined && rec.taskId !== null) byId.set(String(rec.taskId), rec); if ((rec as Record<string, unknown>).task_id !== undefined) byId.set(String((rec as Record<string, unknown>).task_id), rec); }
  }
  const needsUserAction = (row: Record<string, unknown>): boolean => {
    if (row.showDone === false || row.canDone === false || row.showDoneButton === false) return false;
    if (row.needsInlineAnswerOptions === true || row.showInlineAnswerOptions === true) return false;
    if (Array.isArray(row.answerOptions) && row.answerOptions.length > 0) return false;
    const statusNorm = String(row.status || row.statusIconState || row.iconState || '').toLowerCase().replace(/[\s_]+/g, '-').trim();
    if (['working', 'in-progress', 'inprogress', 'running', 'active', 'blocked', 'waiting', 'waiting-on-agent', 'queued', 'scheduled', 'todo', 'to-do', 'done', 'completed', 'closed', 'archived'].includes(statusNorm)) return false;
    if (row.showDone === true || row.canDone === true || row.showDoneButton === true) return true;
    for (const k of Object.keys(row)) {
      const nk = normKey(k); const v = row[k];
      if (v === true && (nk.includes('needsuseraction') || nk.includes('requiresuseraction') || nk.includes('awaitinguser') || nk.includes('waitingonuser') || nk.includes('blockedonuser') || nk.includes('useractionneeded') || nk.includes('actionrequired') || nk === 'needsyou' || nk === 'readyforuser' || nk === 'danielaction')) return true;
    }
    if (['ready', 'ready-for-you', 'needs-you', 'waiting-on-user', 'awaiting-user'].includes(statusNorm)) return true;
    const texts = [row.status, row.statusIconState, row.iconState, row.needsUserAction, row.userAction, row.actionRequired].filter((x) => typeof x === 'string').join(' ').toLowerCase();
    if (/(awaiting-user|waiting-on-user|ready-for-you|needs-you|needs user|user action|action required|needs-user-action)/.test(texts)) return true;
    return false;
  };
  const normalizeType = (a: Record<string, unknown>): string => {
    const raw = String(a.type || a.kind || a.actionType || a.operation || a.action || '').toLowerCase().replace(/_/g, '-').trim();
    if (['add','add-task','create-task','create','new-task'].includes(raw)) return 'add-task';
    if (['reply','follow-up','followup','respond','comment','follow_up'].includes(raw)) return 'reply';
    if (['answer-choice','answer','choose','choice','answer_choice'].includes(raw)) return 'answer-choice';
    if (['done','complete','mark-done','close','finish'].includes(raw)) return 'done';
    if (['undo','revert'].includes(raw)) return 'undo';
    return raw;
  };
  const prepared: Record<string, unknown>[] = [];
  for (let i = 0; i < actionList.length; i++) {
    const a = actionList[i] as Record<string, unknown>;
    if (!a || typeof a !== 'object') fail('UNAUTHORIZED_TASKS', 'Invalid user action');
    const type = normalizeType(a);
    if (!type) fail('UNAUTHORIZED_TASKS', 'Invalid user action: missing action type');
    const taskIdRaw = a.taskId || a.task_id || a.targetTaskId || (type === 'add-task' ? undefined : a.id);
    const taskId = taskIdRaw !== undefined && taskIdRaw !== null && String(taskIdRaw) !== '' ? String(taskIdRaw) : null;
    const titleRaw = (a.title || a.text || a.body || a.message || a.reply || a.question);
    const title = typeof titleRaw === 'string' ? titleRaw : undefined;
    const choice = (a.choiceId !== undefined ? a.choiceId : (a.choice !== undefined ? a.choice : (a.answer !== undefined ? a.answer : (a.selectedChoice !== undefined ? a.selectedChoice : a.value))));
    if (type === 'add-task') {
      if (typeof title !== 'string' || !title.trim()) fail('UNAUTHORIZED_TASKS', 'Add-task requires a title');
      prepared.push({ id: 'mutation-' + (prepared.length + 1), type: 'add-task', kind: 'add-task', action: 'add-task', taskId: null, title, text: title, status: 'ready', ready: true, readyForDispatch: true, dispatchReady: true, payload: { title, text: title } });
      continue;
    }
    if (!taskId) fail('UNAUTHORIZED_TASKS', 'Unauthorized tasks action: missing taskId');
    if (authorizedList && !authorizedList.includes(taskId)) fail('UNAUTHORIZED_TASKS', 'Unauthorized task: ' + taskId);
    const row = byId.get(taskId);
    if (!row) fail('UNAUTHORIZED_TASKS', 'Unauthorized task: ' + taskId);
    if ((row as Record<string, unknown>).authorized === false || (row as Record<string, unknown>).isAuthorized === false || (row as Record<string, unknown>).canMutate === false || (row as Record<string, unknown>).authorised === false) fail('UNAUTHORIZED_TASKS', 'Unauthorized task: ' + taskId);
    if (type === 'done') {
      if (!needsUserAction(row)) fail('DONE_NOT_ELIGIBLE', 'Done is only eligible when the task needs user action');
    }
    if (type === 'reply') {
      if (a.duplicateOpenQuestion === true || a.duplicatesOpenQuestion === true || a.isDuplicate === true || a.duplicate === true) fail('DUPLICATE_OPEN_QUESTION', 'Reply would duplicate an open question');
      const openTexts: string[] = [];
      for (const k of ['openQuestion','pendingQuestion','currentQuestion','unansweredQuestion','question']) { const v = row[k]; if (typeof v === 'string' && v.trim()) openTexts.push(v); }
      const textNorm = typeof title === 'string' ? title.trim().toLowerCase().replace(/\s+/g, ' ') : '';
      if (textNorm) { for (const q of openTexts) { const qn = q.trim().toLowerCase().replace(/\s+/g, ' '); if (qn && (textNorm === qn || textNorm.includes(qn) || qn.includes(textNorm))) fail('DUPLICATE_OPEN_QUESTION', 'Reply would duplicate an open question'); } }
    }
    const mut: Record<string, unknown> = { id: 'mutation-' + (prepared.length + 1), type, kind: type, action: type, taskId, status: 'ready', ready: true, readyForDispatch: true, dispatchReady: true };
    if (typeof title === 'string') { mut.title = title; mut.text = title; }
    if (choice !== undefined) { mut.choice = choice; mut.choiceId = choice; }
    if (a.mutationId) { mut.undoesMutationId = a.mutationId; mut.mutationId = a.mutationId; }
    const payload: Record<string, unknown> = { taskId };
    if (typeof title === 'string') { payload.text = title; payload.title = title; }
    if (choice !== undefined) payload.choice = choice;
    if (a.mutationId) payload.mutationId = a.mutationId;
    mut.payload = payload;
    prepared.push(mut);
  }
  void deps;
  return { 'prepared-mutations': prepared };
}