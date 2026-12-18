type RowLike = Record<string, any>;

function makeError(code: string, message: string): Error {
  const err: any = new Error(message);
  err.code = code;
  return err;
}

function isRecord(v: unknown): v is RowLike {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function norm(v: unknown): string {
  return typeof v === 'string' ? v.trim().toLowerCase() : '';
}

function failUnauthorized(): void {
  throw makeError('UNAUTHORIZED_TASKS', 'Unauthorized tasks in formatted-rows');
}

function hasUnauthorizedMarker(value: unknown, depth: number): boolean {
  if (depth > 8 || value === null || value === undefined) return false;
  if (Array.isArray(value)) return value.some((v) => hasUnauthorizedMarker(v, depth + 1));
  if (!isRecord(value)) return false;
  // Structured authorization flags on any section/row/action.
  if (value['authorized'] === false) return true;
  if (value['unauthorized'] === true) return true;
  if (value['accessDenied'] === true) return true;
  if (value['permissionDenied'] === true) return true;
  if (value['forbidden'] === true) return true;
  const perm = norm(value['permission'] ?? value['access'] ?? value['visibility'] ?? value['auth'] ?? value['authorization']);
  if (perm === 'denied' || perm === 'unauthorized' || perm === 'forbidden' || perm === 'no-access' || perm === 'restricted') return true;
  const status = norm(value['status']);
  if (status === 'unauthorized' || status === 'forbidden') return true;
  // Error-shaped objects carrying a declared unauthorized code.
  const errCode = norm(value['errorCode'] ?? value['code']);
  if (errCode === 'unauthorized_tasks' || errCode === 'unauthorized' || errCode === 'forbidden' || errCode === 'permission_denied') return true;
  const errVal = value['error'];
  if (isRecord(errVal)) {
    const ec = norm(errVal['code'] ?? errVal['errorCode']);
    const em = norm(errVal['message']);
    if (ec.includes('unauthorized') || ec.includes('forbidden') || ec.includes('permission') || em.includes('unauthorized') || em.includes('permission denied')) return true;
    if (hasUnauthorizedMarker(errVal, depth + 1)) return true;
  } else if (typeof errVal === 'string') {
    const e = norm(errVal);
    if (e.includes('unauthorized_tasks') || e.includes('unauthorized') || e.includes('permission denied') || e.includes('forbidden')) return true;
  }
  const actions = value['$actions'] ?? value['actions'];
  if (actions !== undefined && hasUnauthorizedMarker(actions, depth + 1)) return true;
  for (const key of Object.keys(value)) {
    if (key === 'title' || key === 'oneLineTitle' || key === 'secondLine' || key === 'secondaryLine' || key === 'note' || key === 'label') continue;
    if (hasUnauthorizedMarker(value[key], depth + 1)) return true;
  }
  return false;
}

function rowId(row: RowLike): string {
  const v = row['taskId'] ?? row['id'] ?? row['task_id'];
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : '';
}

function rowTitle(row: RowLike): string {
  const v = row['oneLineTitle'] ?? row['title'] ?? row['label'] ?? row['name'];
  return typeof v === 'string' ? v.trim() : '';
}

function isOpenQuestion(row: RowLike, section: RowLike | null): boolean {
  if (row['isOpenQuestion'] === true || row['openQuestion'] === true || row['isQuestion'] === true) return true;
  const kind = norm(row['kind'] ?? row['type'] ?? row['category']);
  const status = norm(row['status'] ?? row['state']);
  const statusLabel = norm(row['statusLabel']);
  const closed = status === 'done' || status === 'completed' || status === 'closed' || status === 'archived' || status === 'cancelled' || status === 'canceled';
  if (closed) return false;
  if (status === 'open' || statusLabel === 'open') return true;
  if (status === 'question' || status === 'needs-answer' || status === 'needs_answer' || status === 'awaiting-answer' || status === 'awaiting_answer' || status === 'unanswered' || status === 'awaiting') return true;
  if (kind === 'question' && !closed) return true;
  if (typeof row['question'] === 'string' && row['question'].trim() !== '' && !closed) return true;
  // Rows placed in an explicit open-questions section count as open questions.
  if (section) {
    const sid = norm(section['id']);
    const stitle = norm(section['title'] ?? section['label']);
    if ((sid.includes('open-question') || sid === 'questions' || stitle.includes('open question')) && !closed) return true;
  }
  return false;
}

export async function executeResolveDesktopSelection(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!input || typeof input !== 'object') {
    throw makeError('UNAUTHORIZED_TASKS', 'Missing required input: formatted-rows');
  }
  const raw = (input as RowLike)['formatted-rows'] ?? (input as RowLike)['formattedRows'] ?? (input as RowLike)['rows'];
  if (raw === undefined || raw === null || !Array.isArray(raw)) {
    throw makeError('UNAUTHORIZED_TASKS', 'Missing or invalid required input: formatted-rows');
  }
  if (hasUnauthorizedMarker(raw, 0) || hasUnauthorizedMarker((input as RowLike)['$actions'], 0)) {
    failUnauthorized();
  }
  // Flatten sections -> rows, preserving order and section provenance.
  type Flat = { row: RowLike; section: RowLike | null; id: string; title: string };
  const flat: Flat[] = [];
  for (const sectionRaw of raw as unknown[]) {
    if (!isRecord(sectionRaw)) continue;
    const sectionRows = Array.isArray(sectionRaw['rows']) ? (sectionRaw['rows'] as unknown[]) : [];
    // A bare row-shaped entry (no nested rows) is treated as its own section.
    if (sectionRows.length === 0 && (typeof sectionRaw['taskId'] === 'string' || typeof sectionRaw['id'] === 'string') && typeof sectionRaw['status'] === 'string') {
      const id = rowId(sectionRaw);
      if (id) flat.push({ row: sectionRaw, section: null, id, title: rowTitle(sectionRaw) });
      continue;
    }
    for (const r of sectionRows) {
      if (!isRecord(r)) continue;
      const id = rowId(r);
      if (!id) continue;
      flat.push({ row: r, section: sectionRaw, id, title: rowTitle(r) });
    }
  }
  // An open question must never appear twice on desktop.
  const openFlat = flat.filter((f) => isOpenQuestion(f.row, f.section));
  const seen = new Map<string, number>();
  for (const f of openFlat) {
    const titleKey = norm(f.title);
    const key = f.id;
    const prev = seen.get(key);
    if (prev !== undefined || (titleKey !== '' && seen.has('title:' + titleKey) && flat.some((x) => x.id === f.id && isOpenQuestion(x.row, x.section) && norm(x.title) === titleKey && x !== f))) {
      throw makeError('DUPLICATE_OPEN_QUESTION', 'Open question appears twice on desktop: ' + f.id);
    }
    seen.set(key, 1);
    if (titleKey !== '') seen.set('title:' + titleKey, 1);
  }
  // Stronger duplicate check by id alone (in case titles differ between panes).
  const byId = new Map<string, number>();
  for (const f of openFlat) {
    const n = (byId.get(f.id) ?? 0) + 1;
    if (n > 1) throw makeError('DUPLICATE_OPEN_QUESTION', 'Open question appears twice on desktop: ' + f.id);
    byId.set(f.id, n);
  }
  const candidates = openFlat.length > 0 ? openFlat : flat;
  const total = candidates.length;
  let index = 0;
  const inp = input as RowLike;
  const wantedId = inp['selectedId'] ?? inp['selectionId'] ?? inp['currentId'] ?? inp['activeId'] ?? inp['selectedTaskId'];
  if (typeof wantedId === 'string' && wantedId.trim() !== '') {
    const found = candidates.findIndex((c) => c.id === wantedId.trim());
    if (found >= 0) index = found;
  } else {
    const rawIndex = inp['selectedIndex'] ?? inp['index'] ?? inp['positionIndex'];
    if (typeof rawIndex === 'number' && Number.isFinite(rawIndex)) index = Math.trunc(rawIndex);
    else if (typeof inp['position'] === 'number' && Number.isFinite(inp['position'])) index = Math.trunc(inp['position'] as number) - 1;
  }
  if (total === 0) index = 0;
  else index = Math.max(0, Math.min(index, total - 1));
  const selected = total > 0 ? candidates[index] : null;
  const prevItem = index > 0 ? candidates[index - 1] : null;
  const nextItem = total > 0 && index < total - 1 ? candidates[index + 1] : null;
  const position = total === 0 ? 0 : index + 1;
  const selection: RowLike = {
    selectedId: selected ? selected.id : null,
    selectedTaskId: selected ? selected.id : null,
    selectedTitle: selected ? selected.title : '',
    sectionId: selected && selected.section ? (typeof selected.section['id'] === 'string' ? selected.section['id'] : null) : null,
    sectionTitle: selected && selected.section ? (typeof (selected.section['title'] ?? selected.section['label']) === 'string' ? (selected.section['title'] ?? selected.section['label']) : null) : null,
    index,
    position,
    total,
    count: total,
    label: total === 0 ? '0 of 0' : position + ' of ' + total,
    prevId: prevItem ? prevItem.id : null,
    previousId: prevItem ? prevItem.id : null,
    nextId: nextItem ? nextItem.id : null,
    hasPrev: prevItem !== null,
    hasNext: nextItem !== null,
    ids: candidates.map((c) => c.id),
    items: candidates.map((c, i) => ({
      id: c.id,
      taskId: c.id,
      title: c.title,
      index: i,
      position: i + 1,
      label: (i + 1) + ' of ' + total,
      sectionId: c.section && typeof c.section['id'] === 'string' ? c.section['id'] : null,
    })),
  };
  return { selection };
}
