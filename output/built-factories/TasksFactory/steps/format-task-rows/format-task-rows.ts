export async function executeFormatTaskRows(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => { const e = new Error(message) as Error & { code: string }; e.code = code; throw e; };
  if (!input || !Array.isArray(input.sections)) return fail('UNAUTHORIZED_TASKS', 'sections is required and must be an array');
  const asRecord = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
  const collapse = (v: unknown): string => String(v ?? '').replace(/\s+/g, ' ').trim();
  const normStatus = (v: unknown): string => collapse(v).toLowerCase().replace(/[\s_]+/g, '-');
  const isOpenQuestion = (task: Record<string, unknown>): boolean => {
    const st = normStatus(task.status);
    if (['done', 'completed', 'closed', 'complete', 'answered'].includes(st)) return false;
    const boolKeys = ['openQuestion', 'isOpenQuestion', 'questionOpen', 'isQuestion', 'awaitingAnswer', 'needsAnswer', 'hasOpenQuestion', 'answerRequired'];
    if (boolKeys.some((k) => task[k] === true)) return true;
    if (['open-question', 'question', 'needs-answer', 'awaiting-answer', 'needs-input', 'awaiting-input'].includes(st)) return true;
    const type = collapse(task.type ?? task.kind).toLowerCase();
    if (type === 'question') return true;
    const q = task.question;
    if (q && typeof q === 'object') { const qo = q as Record<string, unknown>; if (qo.open !== false && qo.answered !== true && normStatus(qo.status) !== 'answered' && normStatus(qo.status) !== 'closed') return true; }
    if (typeof q === 'string' && q.trim().length > 0 && (st === 'open' || st === '')) return true;
    return false;
  };
  const iconFor = (st: string): string => {
    if (['done', 'completed', 'closed', 'complete'].includes(st)) return 'check-circle';
    if (['working', 'in-progress', 'inprogress', 'running', 'active'].includes(st)) return 'spinner';
    if (['waiting', 'pending', 'on-hold'].includes(st)) return 'clock';
    if (st === 'blocked') return 'alert-circle';
    if (['needs-answer', 'open-question', 'question', 'awaiting-answer', 'needs-input', 'awaiting-input'].includes(st)) return 'help-circle';
    if (st === 'ready') return 'circle-dot';
    return 'circle';
  };
  const shortTimeFor = (task: Record<string, unknown>): string => {
    const v = task.shortTime ?? task.timeLabel ?? task.dueLabel ?? task.dueAt ?? task.due ?? task.time ?? task.updatedAt ?? task.date;
    if (v === undefined || v === null || v === '') return '';
    const s = String(v).trim();
    const d = new Date(s);
    if (!Number.isNaN(d.getTime()) && /\d{4}-\d{2}-\d{2}/.test(s)) { const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']; const hh = String(d.getUTCHours()).padStart(2, '0'); const mm = String(d.getUTCMinutes()).padStart(2, '0'); return `${months[d.getUTCMonth()]} ${d.getUTCDate()} ${hh}:${mm}`; }
    return collapse(s).slice(0, 16);
  };
  let openQuestionCount = 0;
  const formattedRows: unknown[] = [];
  const sections = input.sections as unknown[];
  for (let si = 0; si < sections.length; si++) {
    const section = asRecord(sections[si]);
    const rawTasks: unknown[] = Array.isArray(section.tasks) ? (section.tasks as unknown[]) : Array.isArray(section.items) ? (section.items as unknown[]) : Array.isArray(section.rows) ? (section.rows as unknown[]) : [];
    const rows: unknown[] = [];
    for (let ti = 0; ti < rawTasks.length; ti++) {
      const task = asRecord(rawTasks[ti]);
      if (task.authorized === false || task.accessDenied === true || task.permission === 'denied' || task.access === 'denied') return fail('UNAUTHORIZED_TASKS', 'sections contain tasks the caller is not authorized to access');
      const isQ = isOpenQuestion(task);
      if (isQ) openQuestionCount++;
      const st = normStatus(task.status) || 'open';
      const id = String(task.id ?? task.taskId ?? `task-${ti + 1}`);
      let oneLineTitle = collapse(task.title ?? task.name ?? '');
      if (oneLineTitle.length > 120) oneLineTitle = `${oneLineTitle.slice(0, 117).trimEnd()}...`;
      const statusIcon = iconFor(st);
      const statusLabel = st.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      const shortTime = shortTimeFor(task);
      const explicitSecond = collapse(task.secondLine ?? task.subtitle ?? task.detail ?? task.summary);
      const scope = collapse(task.scope);
      const secondLine = explicitSecond || [scope, statusLabel].filter(Boolean).join(' | ');
      const qObj = task.question && typeof task.question === 'object' ? (task.question as Record<string, unknown>) : {};
      const rawOptions = task.answerOptions ?? task.options ?? task.questionOptions ?? qObj.options ?? qObj.answerOptions;
      const answerOptions = isQ && Array.isArray(rawOptions) ? rawOptions : [];
      const isDone = ['done', 'completed', 'closed', 'complete'].includes(st);
      const showDone = !isQ && !isDone;
      const row: Record<string, unknown> = {
        id, taskId: id, title: oneLineTitle, oneLineTitle, scope,
        status: st, statusLabel, statusIcon, statusIconState: statusIcon, iconState: statusIcon,
        shortTime, timeLabel: shortTime, time: shortTime,
        secondLine, secondaryLine: secondLine, secondLineStyle: 'grey', secondaryLineGrey: true,
        isOpenQuestion: isQ, hasOpenQuestion: isQ, needsAnswer: isQ,
        answerOptions, inlineAnswerOptions: answerOptions, showAnswerOptions: isQ,
        showDone, showDoneButton: showDone, canDone: showDone,
        doneAction: showDone ? { id: `done:${id}`, label: 'Done', action: 'complete', taskId: id } : null,
        showUndo: !isQ && isDone, showUndoButton: !isQ && isDone,
        undoAction: !isQ ? { id: `undo:${id}`, label: 'Undo', action: 'restore', taskId: id } : null,
        live: task.live !== false, authorized: task.authorized !== false,
      };
      rows.push(row);
    }
    formattedRows.push({
      id: String(section.id ?? `section-${si + 1}`),
      title: section.title ?? section.label ?? '', label: section.label ?? section.title ?? '',
      note: section.note ?? '', foldable: section.foldable === true, collapsed: section.collapsed === true,
      count: rows.length, rows, tasks: rows,
    });
  }
  if (openQuestionCount > 1) return fail('DUPLICATE_OPEN_QUESTION', 'sections contain more than one open question');
  return { 'formatted-rows': formattedRows };
}
