export async function executePrepareMutations(input: Record<string, unknown>, deps: { tasks: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  void deps;
  function fail(code: string, message: string): never { const e = new Error(message) as Error & { code: string }; e.code = code; throw e; }
  function isRecord(v: unknown): v is Record<string, unknown> { return typeof v === 'object' && v !== null && !Array.isArray(v); }
  function asString(v: unknown): string | null { return typeof v === 'string' && v.trim() !== '' ? v : null; }
  function normalize(v: string): string { return v.trim().toLowerCase().replace(/\s+/g, ' '); }
  function questionTexts(row: Record<string, unknown>): string[] {
    const out: string[] = [];
    const singles = [row['openQuestion'], row['pendingQuestion'], row['currentQuestion'], row['question']];
    for (const s of singles) { const t = asString(s); if (t) out.push(t); }
    const lists = [row['openQuestions'], row['questions']];
    for (const list of lists) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (typeof item === 'string' && item.trim() !== '') { out.push(item); continue; }
        if (!isRecord(item)) continue;
        const state = asString(item['status']) || asString(item['state']);
        if (state && !['open', 'pending', 'unanswered', 'active'].includes(state.toLowerCase())) continue;
        const t = asString(item['text']) || asString(item['question']) || asString(item['title']);
        if (t) out.push(t);
      }
    }
    return out;
  }
  if (!isRecord(input)) fail('UNAUTHORIZED_TASKS', 'Missing required input');
  const rawRows = input['formatted-rows'];
  const selection = input['selection'];
  if (!Array.isArray(rawRows) || rawRows.length === 0) fail('UNAUTHORIZED_TASKS', 'Missing formatted-rows');
  if (!isRecord(selection)) fail('UNAUTHORIZED_TASKS', 'Missing selection');
  const rows: Record<string, unknown>[] = [];
  const sectionByTaskId = new Map<string, { sectionId: string | null; sectionTitle: string | null }>();
  for (const entry of rawRows) {
    if (!isRecord(entry)) continue;
    const nested = entry['rows'];
    if (Array.isArray(nested)) {
      const sid = asString(entry['id']) || asString(entry['sectionId']);
      const stitle = asString(entry['title']) || asString(entry['label']) || asString(entry['sectionTitle']);
      for (const r of nested) {
        if (!isRecord(r)) continue;
        rows.push(r);
        const rid = asString(r['taskId']) || asString(r['id']);
        if (rid) sectionByTaskId.set(rid, { sectionId: sid, sectionTitle: stitle });
      }
    } else if (asString(entry['taskId']) || asString(entry['id'])) {
      rows.push(entry);
      const rid = asString(entry['taskId']) || asString(entry['id']);
      if (rid) sectionByTaskId.set(rid, { sectionId: asString(entry['sectionId']), sectionTitle: asString(entry['sectionTitle']) });
    }
  }
  if (rows.length === 0) fail('UNAUTHORIZED_TASKS', 'No tasks in formatted-rows');
  const rowById = new Map<string, Record<string, unknown>>();
  for (const r of rows) { const rid = asString(r['taskId']) || asString(r['id']); if (rid && !rowById.has(rid)) rowById.set(rid, r); }
  const seenQuestions = new Map<string, string>();
  for (const r of rows) {
    const rid = asString(r['taskId']) || asString(r['id']) || 'unknown';
    for (const q of questionTexts(r)) {
      const key = normalize(q);
      if (!key) continue;
      if (seenQuestions.has(key)) fail('DUPLICATE_OPEN_QUESTION', 'Duplicate open question for task ' + rid);
      seenQuestions.set(key, rid);
    }
  }
  const ids: string[] = [];
  const rawIds = selection['ids'];
  if (Array.isArray(rawIds)) { for (const v of rawIds) { const s = asString(v); if (s && !ids.includes(s)) ids.push(s); } }
  if (ids.length === 0) { const one = asString(selection['selectedTaskId']) || asString(selection['selectedId']); if (one) ids.push(one); }
  if (ids.length === 0 && Array.isArray(selection['items'])) {
    for (const it of selection['items']) { if (isRecord(it)) { const s = asString(it['taskId']) || asString(it['id']); if (s && !ids.includes(s)) ids.push(s); } }
  }
  if (ids.length === 0) fail('UNAUTHORIZED_TASKS', 'Selection has no task id');
  const primaryId = asString(selection['selectedTaskId']) || asString(selection['selectedId']) || ids[0];
  if (!rowById.has(primaryId)) fail('UNAUTHORIZED_TASKS', 'Selected task is not in the authorized task list');
  for (const id of ids) { if (!rowById.has(id)) fail('UNAUTHORIZED_TASKS', 'Selected task ' + id + ' is not in the authorized task list'); }
  const mutations: Record<string, unknown>[] = [];
  const tasks: Record<string, unknown>[] = [];
  for (const id of ids) {
    const row = rowById.get(id) as Record<string, unknown>;
    const section = sectionByTaskId.get(id) || { sectionId: null, sectionTitle: null };
    const openQuestion = questionTexts(row)[0] || null;
    const title = asString(row['oneLineTitle']) || asString(row['title']);
    tasks.push({ id: id, taskId: id, title: title, scope: asString(row['scope']), status: asString(row['status']), statusLabel: asString(row['statusLabel']), sectionId: section.sectionId, sectionTitle: section.sectionTitle, openQuestion: openQuestion });
    mutations.push({ kind: 'add-task', action: 'add-task', taskId: null, sectionId: section.sectionId, sectionTitle: section.sectionTitle, status: 'prepared', payload: { title: null, scope: asString(row['scope']), parentTaskId: id } });
    mutations.push({ kind: 'reply', action: 'reply', taskId: id, sectionId: section.sectionId, sectionTitle: section.sectionTitle, status: 'prepared', payload: { taskId: id, text: null, question: openQuestion } });
    mutations.push({ kind: 'answer-choice', action: 'answer-choice', taskId: id, sectionId: section.sectionId, sectionTitle: section.sectionTitle, status: 'prepared', payload: { taskId: id, choice: null, question: openQuestion } });
    mutations.push({ kind: 'done', action: 'done', taskId: id, sectionId: section.sectionId, sectionTitle: section.sectionTitle, status: 'prepared', payload: { taskId: id, title: title } });
    mutations.push({ kind: 'undo', action: 'undo', taskId: id, sectionId: section.sectionId, sectionTitle: section.sectionTitle, status: 'prepared', payload: { taskId: id, undoes: 'done' } });
  }
  const primarySection = sectionByTaskId.get(primaryId) || { sectionId: null, sectionTitle: null };
  return { 'prepared-mutations': { status: 'ready', selectedTaskId: primaryId, selectedId: primaryId, selectedIds: ids, sectionId: asString(selection['sectionId']) || primarySection.sectionId, sectionTitle: asString(selection['sectionTitle']) || primarySection.sectionTitle, tasks: tasks, mutations: mutations, counts: { tasks: tasks.length, mutations: mutations.length } } };
}
