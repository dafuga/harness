function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function norm(v: unknown): string {
  return typeof v === 'string' ? v.trim().toLowerCase().replace(/[\s_-]+/g, ' ') : '';
}

function scopeOfValue(v: unknown): string {
  const s = norm(v);
  if (!s) return '';
  if (s === 'both' || s === 'all' || s === 'shared' || s === 'any') return 'both';
  if (s.includes('single')) return 'single-list';
  const hasWork = s.includes('work');
  const hasPersonal = s.includes('personal');
  if (hasWork && hasPersonal) return 'both';
  if (hasWork) return 'work';
  if (hasPersonal) return 'personal';
  return s;
}

function pickScopeString(obj: Record<string, unknown>): string {
  const keys = ['scope', 'selection', 'selectedScope', 'selected', 'value', 'filter', 'mode', 'scopeSelection', 'list', 'category', 'singleListScope', 'singleList', 'defaultScope'];
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === 'string' && v.trim()) return v;
    if (isRecord(v)) {
      const inner = pickScopeString(v);
      if (inner) return inner;
    }
  }
  return '';
}

function settingsInfo(settings: unknown): { singleList: boolean; scope: string; listName: string } {
  if (typeof settings === 'string') {
    const sc = scopeOfValue(settings);
    return { singleList: sc === 'single-list', scope: sc === 'single-list' ? '' : sc, listName: '' };
  }
  if (!isRecord(settings)) return { singleList: false, scope: '', listName: '' };
  const modeStr = norm(settings['mode']) + ' ' + norm(settings['listMode']) + ' ' + norm(settings['scopeMode']);
  const singleListFlag = settings['singleListMode'] === true || settings['singleList'] === true || settings['isSingleList'] === true;
  const singleList = singleListFlag || modeStr.includes('single');
  let scope = '';
  const keys = ['singleListScope', 'scope', 'defaultScope', 'selectedScope', 'listScope', 'activeScope'];
  for (const k of keys) {
    if (typeof settings[k] === 'string') { scope = scopeOfValue(settings[k]); break; }
  }
  if (!scope && singleList && typeof settings['singleList'] === 'string') scope = scopeOfValue(settings['singleList']);
  const listName = typeof settings['list'] === 'string' ? String(settings['list']) : (typeof settings['listName'] === 'string' ? String(settings['listName']) : '');
  if (!scope && listName) scope = scopeOfValue(listName);
  return { singleList, scope, listName };
}

function itemScope(item: Record<string, unknown>): string {
  const keys = ['scope', 'list', 'category', 'area', 'bucket', 'taskScope', 'listType'];
  for (const k of keys) {
    if (typeof item[k] === 'string') {
      const sc = scopeOfValue(item[k]);
      if (sc) return sc;
    }
  }
  return '';
}

function itemText(item: Record<string, unknown>): string {
  const keys = ['question', 'title', 'text', 'name', 'summary', 'label'];
  for (const k of keys) {
    if (typeof item[k] === 'string' && String(item[k]).trim()) return String(item[k]);
  }
  return '';
}

function isQuestionLike(item: Record<string, unknown>): boolean {
  if (typeof item['question'] === 'string' && String(item['question']).trim()) return true;
  if (item['isQuestion'] === true || item['isOpenQuestion'] === true || item['openQuestion'] === true) return true;
  const kind = norm(item['type']) + ' ' + norm(item['kind']) + ' ' + norm(item['category']);
  return kind.includes('question');
}

function isOpen(item: Record<string, unknown>): boolean {
  const st = norm(item['status']) || norm(item['state']);
  if (!st) return item['open'] !== false;
  return ['open', 'active', 'pending', 'todo', 'in progress', 'new', 'unanswered', 'awaiting'].includes(st) || st.includes('open');
}

export async function executeReadAndFilterTasks(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    fail('UNAUTHORIZED_TASKS', 'Missing required inputs: task-items, settings, scope-selection');
  }
  const rawItems = (input as Record<string, unknown>)['task-items'];
  const settings = (input as Record<string, unknown>)['settings'];
  const scopeSelection = (input as Record<string, unknown>)['scope-selection'];
  if (rawItems === undefined || rawItems === null || settings === undefined || settings === null || scopeSelection === undefined || scopeSelection === null || scopeSelection === '') {
    fail('UNAUTHORIZED_TASKS', 'Missing required inputs: task-items, settings, scope-selection');
  }

  if (isRecord(settings) && (settings['authorized'] === false || settings['isAuthorized'] === false)) {
    fail('UNAUTHORIZED_TASKS', 'Settings are not authorized for task filtering');
  }
  if (isRecord(scopeSelection) && (scopeSelection['authorized'] === false)) {
    fail('UNAUTHORIZED_TASKS', 'Scope selection is not authorized');
  }

  let items: unknown[] = [];
  if (Array.isArray(rawItems)) {
    items = rawItems;
  } else if (isRecord(rawItems)) {
    if (rawItems['authorized'] === false || rawItems['isAuthorized'] === false) {
      fail('UNAUTHORIZED_TASKS', 'Task items are not authorized');
    }
    const arrKeys = ['items', 'tasks', 'taskItems', 'liveTasks', 'data'];
    let found: unknown[] | null = null;
    for (const k of arrKeys) {
      if (Array.isArray(rawItems[k])) { found = rawItems[k] as unknown[]; break; }
    }
    if (!found) fail('UNAUTHORIZED_TASKS', 'Task items are not authorized or not readable');
    items = found as unknown[];
  } else {
    fail('UNAUTHORIZED_TASKS', 'Task items are not authorized or not readable');
  }

  const sInfo = settingsInfo(settings);
  let declaredScope = '';
  if (typeof scopeSelection === 'string') declaredScope = scopeOfValue(scopeSelection);
  else if (isRecord(scopeSelection)) declaredScope = scopeOfValue(pickScopeString(scopeSelection));

  let effectiveScope = '';
  if (declaredScope === 'single-list' || sInfo.singleList) {
    effectiveScope = sInfo.scope || (declaredScope !== 'single-list' ? declaredScope : '');
  } else {
    effectiveScope = declaredScope || sInfo.scope || 'both';
  }
  if (!['work', 'personal', 'both', 'single-list', ''].includes(effectiveScope)) {
    effectiveScope = 'both';
  }

  const seenQuestions = new Map<string, number>();
  const filtered: unknown[] = [];

  for (const raw of items) {
    let item: Record<string, unknown>;
    if (typeof raw === 'string') {
      item = { title: raw };
    } else if (isRecord(raw)) {
      item = raw;
    } else {
      fail('DONE_NOT_ELIGIBLE', 'A task item is not eligible for filtering');
    }

    if (item['authorized'] === false || item['isAuthorized'] === false || item['scopeAuthorized'] === false || item['authorizedForScope'] === false || item['duplicateOpenQuestion'] === true && false) {
      fail('UNAUTHORIZED_TASKS', 'Task items are not authorized for the selected scope');
    }
    const access = norm(item['access']) + ' ' + norm(item['permission']) + ' ' + norm(item['authorization']);
    if (access.includes('unauthorized') || access.includes('denied') || access.includes('forbidden')) {
      fail('UNAUTHORIZED_TASKS', 'Task items are not authorized for the selected scope');
    }
    if (item['eligible'] === false || item['isEligible'] === false || item['filterEligible'] === false || item['canFilter'] === false) {
      fail('DONE_NOT_ELIGIBLE', 'A task item is not eligible for filtering');
    }
    const status = norm(item['status']) || norm(item['state']);
    if (['done', 'completed', 'complete', 'closed', 'cancelled', 'canceled', 'archived'].includes(status)) {
      fail('DONE_NOT_ELIGIBLE', 'A task item is not eligible for filtering');
    }
    if (!itemText(item) && !item['id'] && !item['key']) {
      fail('DONE_NOT_ELIGIBLE', 'A task item is not eligible for filtering');
    }
    if (item['duplicateOpenQuestion'] === true || item['isDuplicateOpenQuestion'] === true) {
      fail('DUPLICATE_OPEN_QUESTION', 'Duplicate open question among task items');
    }
    if (isQuestionLike(item) && isOpen(item)) {
      const key = norm(itemText(item));
      if (key) {
        const count = (seenQuestions.get(key) || 0) + 1;
        seenQuestions.set(key, count);
        if (count > 1) fail('DUPLICATE_OPEN_QUESTION', 'Duplicate open question among task items');
      }
    }

    let include = true;
    if (!sInfo.singleList || effectiveScope) {
      const sc = itemScope(item);
      if (sInfo.singleList && sInfo.listName && typeof item['list'] === 'string') {
        include = String(item['list']) === sInfo.listName || sc === effectiveScope || !sc;
      } else if (effectiveScope === 'work') {
        include = !sc || sc === 'work' || sc === 'both';
      } else if (effectiveScope === 'personal') {
        include = !sc || sc === 'personal' || sc === 'both';
      } else {
        include = true;
      }
    }
    if (include) filtered.push(raw);
  }

  return { 'filtered-tasks': filtered };
}
