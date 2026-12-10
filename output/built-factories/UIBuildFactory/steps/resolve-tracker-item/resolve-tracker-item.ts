type CodedError = Error & { code: string };
function makeError(code: string, message: string): CodedError { const err = new Error(message) as CodedError; err.code = code; return err; }
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); }
function asString(value: unknown): string | undefined { return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined; }
function firstString(source: Record<string, unknown> | null | undefined, keys: string[]): string | undefined { if (!source) { return undefined; } for (const key of keys) { const found = asString(source[key]); if (found) { return found; } } return undefined; }
function lowerString(value: unknown): string | undefined { const found = asString(value); return found ? found.toLowerCase() : undefined; }
function slugify(value: string): string { return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').replace(/-+$/, ''); }
function rethrowCoded(err: unknown, fallbackCode: string, fallbackMessage: string): never { if (err instanceof Error) { const coded = err as CodedError; if (typeof coded.code === 'string' && coded.code !== '') { throw err; } throw makeError(fallbackCode, err.message !== '' ? err.message : fallbackMessage); } if (isRecord(err) && typeof err.code === 'string' && err.code !== '') { const msg = asString(err.message) || fallbackMessage; throw makeError(err.code, msg); } throw makeError(fallbackCode, fallbackMessage); }
export async function executeResolveTrackerItem(input: Record<string, unknown>, deps: { git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!isRecord(input)) { throw makeError('INVALID_BUILD_REQUEST', 'Input must contain validated-request, published-plan, and item.'); }
  const validatedRaw = input['validated-request'];
  const planRaw = input['published-plan'];
  const itemRaw = input['item'];
  if (validatedRaw === undefined || validatedRaw === null || (typeof validatedRaw === 'string' && validatedRaw.trim() === '')) { throw makeError('INVALID_BUILD_REQUEST', 'Missing validated-request.'); }
  if (planRaw === undefined || planRaw === null || (typeof planRaw === 'string' && planRaw.trim() === '')) { throw makeError('PLAN_NOT_APPROVED', 'Missing published-plan.'); }
  if (itemRaw === undefined || itemRaw === null || (typeof itemRaw === 'string' && itemRaw.trim() === '') || (isRecord(itemRaw) && Object.keys(itemRaw).length === 0)) { throw makeError('ITEM_NOT_FOUND', 'Missing item.'); }
  if (!isRecord(validatedRaw) && typeof validatedRaw !== 'string') { throw makeError('INVALID_BUILD_REQUEST', 'Invalid validated-request.'); }
  if (!isRecord(planRaw) && typeof planRaw !== 'string') { throw makeError('PLAN_NOT_APPROVED', 'Invalid published-plan.'); }
  if (!isRecord(itemRaw) && typeof itemRaw !== 'string') { throw makeError('ITEM_NOT_FOUND', 'Invalid item.'); }
  const validated: Record<string, unknown> = isRecord(validatedRaw) ? validatedRaw : { topic: validatedRaw as string };
  const plan: Record<string, unknown> = isRecord(planRaw) ? planRaw : { status: planRaw as string };
  const itemObj: Record<string, unknown> | null = isRecord(itemRaw) ? itemRaw : null;
  const itemString = typeof itemRaw === 'string' ? itemRaw.trim() : undefined;
  const validatedItemString = asString(validated['item']);
  const planItemString = asString(plan['item']);
  const displayName = firstString(itemObj, ['name', 'title', 'pageName', 'page', 'topic', 'label']) || firstString(validated, ['name', 'title', 'pageName', 'page', 'topic', 'itemName']) || firstString(plan, ['name', 'title', 'pageName', 'page', 'topic', 'itemName']) || itemString || validatedItemString || planItemString;
  const itemKeyRaw = firstString(itemObj, ['id', 'itemId', 'key', 'slug', 'code', 'item']) || firstString(validated, ['itemId', 'id', 'key', 'slug', 'item']) || firstString(plan, ['itemId', 'id', 'key', 'slug', 'item']) || displayName;
  if (!displayName || !itemKeyRaw) { throw makeError('ITEM_NOT_FOUND', 'Item name is missing.'); }
  const itemKey = slugify(itemKeyRaw) || slugify(displayName);
  if (!itemKey) { throw makeError('ITEM_NOT_FOUND', 'Item name is missing.'); }
  if (validated['valid'] === false || validated['validated'] === false || validated['isValid'] === false) { throw makeError('INVALID_BUILD_REQUEST', 'Validated request is not valid.'); }
  const validatedStatus = lowerString(validated['status']) || lowerString(validated['state']);
  if (validatedStatus === 'invalid' || validatedStatus === 'rejected' || validatedStatus === 'failed' || validatedStatus === 'error') { throw makeError('INVALID_BUILD_REQUEST', 'Validated request is not valid.'); }
  if (validated['budgetExhausted'] === true || validated['budgetExceeded'] === true) { throw makeError('BUDGET_EXHAUSTED', 'Budget is exhausted.'); }
  const remainingBudget = validated['remainingBudget'];
  if (typeof remainingBudget === 'number' && remainingBudget <= 0) { throw makeError('BUDGET_EXHAUSTED', 'Budget is exhausted.'); }
  let budgetValue: number | undefined;
  for (const candidate of [validated['budget'], validated['budgetLimit'], validated['maxBudget']]) { if (typeof candidate === 'number') { budgetValue = candidate; break; } }
  let costValue: number | undefined;
  for (const candidate of [validated['estimatedCost'], validated['estimate'], validated['projectedCost'], validated['cost']]) { if (typeof candidate === 'number') { costValue = candidate; break; } }
  if (typeof budgetValue === 'number' && budgetValue <= 0) { throw makeError('BUDGET_EXHAUSTED', 'Budget is exhausted.'); }
  if (typeof budgetValue === 'number' && typeof costValue === 'number' && costValue > budgetValue) { throw makeError('BUDGET_EXHAUSTED', 'Budget is exhausted.'); }
  if (plan['stale'] === true || plan['isStale'] === true || plan['superseded'] === true) { throw makeError('PLAN_STALE', 'Published plan is stale.'); }
  const planStatus = lowerString(plan['status']) || lowerString(plan['state']) || lowerString(plan['approvalStatus']) || lowerString(plan['planStatus']);
  if (planStatus === 'stale' || planStatus === 'superseded' || planStatus === 'expired') { throw makeError('PLAN_STALE', 'Published plan is stale.'); }
  const planVersionValue = plan['version'] !== undefined ? plan['version'] : plan['planVersion'] !== undefined ? plan['planVersion'] : plan['publishedVersion'];
  const expectedVersionValue = validated['planVersion'] !== undefined ? validated['planVersion'] : validated['expectedPlanVersion'] !== undefined ? validated['expectedPlanVersion'] : validated['publishedPlanVersion'];
  if (planVersionValue !== undefined && expectedVersionValue !== undefined && String(planVersionValue) !== String(expectedVersionValue)) { throw makeError('PLAN_STALE', 'Published plan is stale.'); }
  if (plan['approved'] === false || plan['isApproved'] === false) { throw makeError('PLAN_NOT_APPROVED', 'Published plan is not approved.'); }
  if (isRecord(plan['approval']) && plan['approval']['approved'] === false) { throw makeError('PLAN_NOT_APPROVED', 'Published plan is not approved.'); }
  if (planStatus) { const approvedValues = ['approved', 'published', 'publish', 'ready', 'accepted', 'complete', 'completed', 'done']; if (!approvedValues.includes(planStatus)) { throw makeError('PLAN_NOT_APPROVED', 'Published plan is not approved.'); } }
  const receiptSources: Record<string, unknown>[] = [validated, plan];
  if (itemObj) { receiptSources.push(itemObj); }
  for (const src of receiptSources) {
    if (src['liveReceiptExists'] === true || src['receiptExists'] === true || src['hasLiveReceipt'] === true || src['liveReceipt'] === true) { throw makeError('LIVE_RECEIPT_EXISTS', 'Live receipt already exists.'); }
    if (asString(src['liveReceiptPath'])) { throw makeError('LIVE_RECEIPT_EXISTS', 'Live receipt already exists.'); }
    const lr = src['liveReceipt'] !== undefined ? src['liveReceipt'] : src['existingReceipt'] !== undefined ? src['existingReceipt'] : src['buildReceipt'] !== undefined ? src['buildReceipt'] : src['receipt'];
    if (isRecord(lr)) {
      const lrStatus = lowerString(lr['status']) || lowerString(lr['state']);
      const lrPath = firstString(lr, ['path', 'receiptPath', 'file']);
      if (lr['live'] === true || lr['exists'] === true || lrStatus === 'live' || lrStatus === 'exists' || lrStatus === 'active') { throw makeError('LIVE_RECEIPT_EXISTS', 'Live receipt already exists.'); }
      if (lrPath && lrPath.includes('build.json') && lr['missing'] !== true && lr['exists'] !== false) { throw makeError('LIVE_RECEIPT_EXISTS', 'Live receipt already exists.'); }
    } else if (typeof lr === 'string' && lr.trim() !== '') { throw makeError('LIVE_RECEIPT_EXISTS', 'Live receipt already exists.'); }
  }
  let gitResult: Record<string, unknown> = {};
  try { gitResult = await deps.git('read', {}); } catch (err) { rethrowCoded(err, 'PAGE_TEST_FAILED', 'Git read failed.'); }
  const stagedPaths: string[] = [];
  const stagedRaw = gitResult['staged'];
  if (Array.isArray(stagedRaw)) {
    for (const entry of stagedRaw) { if (typeof entry === 'string' && entry.trim() !== '') { stagedPaths.push(entry.trim()); } else if (isRecord(entry)) { const p = firstString(entry, ['path', 'file', 'name', 'filename', 'filepath']); if (p) { stagedPaths.push(p); } } }
  } else if (typeof stagedRaw === 'string' && stagedRaw.trim() !== '') { stagedPaths.push(stagedRaw.trim()); }
  else if (isRecord(stagedRaw)) {
    const inner = stagedRaw['paths'] !== undefined ? stagedRaw['paths'] : stagedRaw['files'];
    if (Array.isArray(inner)) { for (const entry of inner) { if (typeof entry === 'string' && entry.trim() !== '') { stagedPaths.push(entry.trim()); } else if (isRecord(entry)) { const p = firstString(entry, ['path', 'file', 'name', 'filename']); if (p) { stagedPaths.push(p); } } } }
    else { for (const key of Object.keys(stagedRaw)) { stagedPaths.push(key); } }
  }
  const receiptPath = 'build/' + itemKey + ':build.json';
  const altReceiptA = 'build/' + itemKey + '/build.json';
  const altReceiptB = 'build/' + itemKey + '.build.json';
  for (const rawPath of stagedPaths) { const p = rawPath.trim(); if (p === receiptPath || p === altReceiptA || p === altReceiptB) { throw makeError('LIVE_RECEIPT_EXISTS', 'Live receipt already exists at ' + receiptPath + '.'); } if (p.startsWith('build/') && p.includes(itemKey) && p.includes('build.json')) { throw makeError('LIVE_RECEIPT_EXISTS', 'Live receipt already exists at ' + receiptPath + '.'); } }
  const buildTitle = 'Build page: ' + displayName;
  let checkResult: Record<string, unknown> = {};
  try { checkResult = await deps.tracker('check', { topic: buildTitle }); } catch (err) { rethrowCoded(err, 'PAGE_TEST_FAILED', 'Tracker check failed.'); }
  if (checkResult['ok'] === false) { throw makeError('PAGE_TEST_FAILED', 'Tracker check failed.'); }
  const matchesRaw = checkResult['matches'];
  const matches: unknown[] = Array.isArray(matchesRaw) ? matchesRaw : [];
  const candidates: { id: string; title: string }[] = [];
  for (const entry of matches) { if (typeof entry === 'string' && entry.trim() !== '') { candidates.push({ id: entry.trim(), title: entry.trim() }); } else if (isRecord(entry)) { const cid = firstString(entry, ['id', 'trackerId', 'itemId', 'key']) || itemKey; const ctitle = firstString(entry, ['title', 'name', 'topic']) || buildTitle; candidates.push({ id: cid, title: ctitle }); } }
  let selected: { id: string; title: string } | undefined;
  for (const candidate of candidates) { if (candidate.title === buildTitle || candidate.title.includes(displayName) || candidate.id === itemKey || candidate.id.includes(itemKey)) { selected = candidate; break; } }
  if (!selected && candidates.length > 0) { selected = candidates[0]; }
  let trackerItem: Record<string, unknown> = {};
  if (selected) { trackerItem = { id: selected.id, title: selected.title, ok: true }; }
  else {
    const addBody = 'Build page for ' + displayName + ' (' + itemKey + ') prepared from the published plan.';
    let addResult: Record<string, unknown> = {};
    try { addResult = await deps.tracker('add', { title: buildTitle, body: addBody }); } catch (err) { rethrowCoded(err, 'PAGE_TEST_FAILED', 'Tracker add failed.'); }
    if (addResult['ok'] === false) { throw makeError('PAGE_TEST_FAILED', 'Tracker add failed.'); }
    const addIdRaw = addResult['id'];
    const addId = typeof addIdRaw === 'string' && addIdRaw.trim() !== '' ? addIdRaw.trim() : typeof addIdRaw === 'number' ? String(addIdRaw) : undefined;
    if (!addId) { throw makeError('ITEM_NOT_FOUND', 'Tracker add returned no id.'); }
    trackerItem = { id: addId, title: buildTitle, ok: true };
  }
  const taskContainers: Record<string, unknown>[] = [plan];
  if (isRecord(plan['build'])) { taskContainers.push(plan['build']); }
  if (isRecord(plan['plan'])) { taskContainers.push(plan['plan']); }
  let rawTasks: unknown[] = [];
  let foundTasks = false;
  for (const container of taskContainers) { if (foundTasks) { break; } for (const key of ['tasks', 'steps', 'buildTasks', 'taskBuild', 'items', 'workItems']) { const v = container[key]; if (Array.isArray(v) && v.length > 0) { rawTasks = v; foundTasks = true; break; } } }
  const reuseKeySet = new Set<string>();
  const reuseSources: unknown[] = [plan['reuseMarks'], plan['reuse'], validated['reuseMarks'], validated['reuse']];
  if (itemObj) { reuseSources.push(itemObj['reuseMarks']); }
  for (const src of reuseSources) { if (Array.isArray(src)) { for (const entry of src) { if (typeof entry === 'string' && entry.trim() !== '') { reuseKeySet.add(entry.trim()); reuseKeySet.add(slugify(entry.trim())); } else if (isRecord(entry)) { const rid = firstString(entry, ['id', 'title', 'name']); if (rid) { reuseKeySet.add(rid); reuseKeySet.add(slugify(rid)); } } } } }
  const normalizedTasks: Record<string, unknown>[] = [];
  for (let i = 0; i < rawTasks.length; i += 1) {
    const entry = rawTasks[i];
    let base: Record<string, unknown> = {};
    let taskId = 'task-' + String(i + 1);
    let taskTitle = taskId;
    if (typeof entry === 'string' && entry.trim() !== '') { base = { title: entry.trim() }; taskTitle = entry.trim(); }
    else if (isRecord(entry)) { base = { ...entry }; taskId = firstString(entry, ['id', 'key', 'taskId']) || taskId; taskTitle = firstString(entry, ['title', 'name']) || taskId; }
    else { base = { title: taskTitle }; }
    let reuse = false;
    const reuseFlag = base['reuse'];
    const reusableFlag = base['reusable'];
    const reuseMarkValue = base['reuseMark'];
    const markValue = base['mark'];
    if (typeof reuseFlag === 'boolean') { reuse = reuseFlag; }
    else if (typeof reusableFlag === 'boolean') { reuse = reusableFlag; }
    else if (typeof reuseMarkValue === 'string') { reuse = reuseMarkValue.toLowerCase().includes('reuse'); }
    else if (typeof markValue === 'string') { reuse = markValue.toLowerCase().includes('reuse'); }
    else if (base['existing'] === true || base['isExisting'] === true) { reuse = true; }
    else { const st = lowerString(base['status']) || lowerString(base['state']); if (st === 'existing' || st === 'done' || st === 'complete' || st === 'completed' || st === 'reuse') { reuse = true; } else if (reuseKeySet.has(taskId) || reuseKeySet.has(taskTitle) || reuseKeySet.has(slugify(taskId)) || reuseKeySet.has(slugify(taskTitle))) { reuse = true; } }
    normalizedTasks.push({ ...base, id: taskId, title: taskTitle, reuse: reuse, reuseMark: reuse ? 'reuse' : 'rebuild' });
  }
  if (normalizedTasks.length === 0) { normalizedTasks.push({ id: itemKey + '-build', title: buildTitle, reuse: false, reuseMark: 'rebuild' }); }
  const reuseMarksOut: string[] = [];
  for (const t of normalizedTasks) { if (t['reuse'] === true && typeof t['id'] === 'string') { reuseMarksOut.push(t['id']); } }
  const planVersionOut = planVersionValue !== undefined ? planVersionValue : expectedVersionValue !== undefined ? expectedVersionValue : 1;
  const taskBuild: Record<string, unknown> = { item: itemKey, name: displayName, title: buildTitle, trackerItemId: trackerItem['id'], planVersion: planVersionOut, receiptPath: receiptPath, tasks: normalizedTasks, reuseMarks: reuseMarksOut, status: 'prepared', source: 'published-plan' };
  return { 'tracker-item': trackerItem, 'task-build': taskBuild };
}