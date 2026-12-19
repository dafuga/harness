function makeError(code: string, message: string): Error {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function norm(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function isDone(row: Record<string, unknown>): boolean {
  if (row.done === true || row.completed === true) return true;
  const doneStates = ['done', 'completed', 'complete', 'closed', 'archived', 'finished'];
  const fields = [row.status, row.statusIconState, row.iconState, row.state];
  for (const f of fields) {
    if (doneStates.indexOf(norm(f)) >= 0) return true;
  }
  return false;
}

function isOpen(row: Record<string, unknown>): boolean {
  const openStates = ['open', 'pending', 'active', 'todo', 'to-do', 'in-progress', 'in_progress'];
  const fields = [row.status, row.statusIconState, row.iconState, row.state];
  for (const f of fields) {
    if (openStates.indexOf(norm(f)) >= 0) return true;
  }
  return false;
}

function isEligibleOverride(row: Record<string, unknown>): boolean {
  return row.eligible === true || row.doneEligible === true || row.isEligible === true;
}

function isUnauthorized(row: Record<string, unknown>): boolean {
  if (row.authorized === false || row.isAuthorized === false || row.allowed === false) return true;
  if (row.unauthorized === true || row.isUnauthorized === true) return true;
  const access = norm(row.access);
  if (access === 'unauthorized' || access === 'denied' || access === 'forbidden') return true;
  const status = norm(row.status);
  if (status === 'unauthorized' || status === 'forbidden') return true;
  const perms = row.permissions;
  if (Array.isArray(perms)) {
    for (const p of perms) {
      const np = norm(p);
      if (np === 'unauthorized' || np === 'denied' || np === 'forbidden') return true;
    }
  }
  const perm = norm(row.permission);
  if (perm === 'unauthorized' || perm === 'denied' || perm === 'forbidden') return true;
  return false;
}

function isQuestion(row: Record<string, unknown>): boolean {
  if (row.isQuestion === true || row.question === true || row.isOpenQuestion === true) return true;
  if (norm(row.type) === 'question' || norm(row.kind) === 'question' || norm(row.category) === 'question') return true;
  const title = str(row.title) || str(row.oneLineTitle);
  const text = str(row.questionText) || str(row.text);
  if (text.length > 0 && (row.isQuestion === true || row.questionText !== undefined)) return true;
  return title.endsWith('?');
}

function taskKey(row: Record<string, unknown>): string {
  return str(row.taskId) || str(row.id);
}

export async function executeResolveDesktopSelection(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!input || typeof input !== 'object') {
    throw makeError('UNAUTHORIZED_TASKS', 'formatted-rows input is required');
  }
  const raw = input['formatted-rows'];
  if (!Array.isArray(raw)) {
    throw makeError('UNAUTHORIZED_TASKS', 'formatted-rows must be an array');
  }
  const rows: Record<string, unknown>[] = [];
  for (const entry of raw) {
    const rec = asRecord(entry);
    if (rec) rows.push(rec);
  }
  if (rows.length === 0) {
    throw makeError('DONE_NOT_ELIGIBLE', 'no eligible task in formatted-rows');
  }

  for (const row of rows) {
    if (isUnauthorized(row)) {
      throw makeError('UNAUTHORIZED_TASKS', 'formatted-rows contains an unauthorized task');
    }
    if (row.duplicateOpenQuestion === true || row.isDuplicateOpenQuestion === true) {
      throw makeError('DUPLICATE_OPEN_QUESTION', 'an open question would appear twice on desktop');
    }
  }

  const seenTasks = new Map<string, number>();
  const seenQuestions = new Map<string, number>();
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!isOpen(row) && !isQuestion(row)) continue;
    const key = taskKey(row);
    if (key.length > 0) {
      if (seenTasks.has(key)) {
        throw makeError('DUPLICATE_OPEN_QUESTION', 'an open question would appear twice on desktop');
      }
      seenTasks.set(key, i);
    }
    if (isQuestion(row) && isOpen(row)) {
      const qText = (str(row.questionText) || str(row.title) || str(row.oneLineTitle)).toLowerCase().replace(/\s+/g, ' ').trim();
      if (qText.length > 0) {
        if (seenQuestions.has(qText)) {
          throw makeError('DUPLICATE_OPEN_QUESTION', 'an open question would appear twice on desktop');
        }
        seenQuestions.set(qText, i);
      }
    }
  }

  function assertEligible(row: Record<string, unknown>): void {
    if (isDone(row) && !isEligibleOverride(row)) {
      throw makeError('DONE_NOT_ELIGIBLE', 'the selected task is done and not eligible');
    }
  }

  const explicitId = str(input['selected-task-id']) || str(input['selectedTaskId']) || str(input['selected-id']) || str(input['selectedId']) || str(input['selectedTask']);
  let selectedIndex = -1;

  if (explicitId.length > 0) {
    for (let i = 0; i < rows.length; i++) {
      if (taskKey(rows[i]) === explicitId || str(rows[i].id) === explicitId) {
        selectedIndex = i;
        break;
      }
    }
    if (selectedIndex < 0) {
      throw makeError('DONE_NOT_ELIGIBLE', 'the selected task is not eligible');
    }
    assertEligible(rows[selectedIndex]);
  } else {
    let flagged = -1;
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].selected === true || rows[i].isSelected === true) { flagged = i; break; }
    }
    if (flagged >= 0) {
      assertEligible(rows[flagged]);
      selectedIndex = flagged;
    } else {
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (isDone(row) && !isEligibleOverride(row)) continue;
        if (row.collapsed === true || row.sectionCollapsed === true) continue;
        selectedIndex = i;
        break;
      }
      if (selectedIndex < 0) {
        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          if (isDone(row) && !isEligibleOverride(row)) continue;
          selectedIndex = i;
          break;
        }
      }
      if (selectedIndex < 0) {
        throw makeError('DONE_NOT_ELIGIBLE', 'no eligible task for desktop selection');
      }
    }
  }

  const selected = rows[selectedIndex];
  const selectedTask: Record<string, unknown> = {};
  for (const k of Object.keys(selected)) selectedTask[k] = selected[k];

  return {
    'selected-task': selectedTask,
    'selection-index': selectedIndex,
  };
}
