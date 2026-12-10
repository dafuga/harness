function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function toRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}
function toList(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
function textValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value : undefined;
}
function pickText(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const found = textValue(record[key]);
    if (found !== undefined) return found;
  }
  return undefined;
}
function pickNumber(record: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const raw = record[key];
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
    if (typeof raw === 'string' && raw.trim().length > 0) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return undefined;
}
function pickBool(record: Record<string, unknown>, keys: string[]): boolean | undefined {
  for (const key of keys) {
    const raw = record[key];
    if (typeof raw === 'boolean') return raw;
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  }
  return undefined;
}
function errorWithCode(code: string, message: string): Error & { code: string } {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}
function textList(value: unknown): string[] {
  const out: string[] = [];
  for (const item of toList(value)) {
    const found = textValue(item);
    if (found !== undefined) out.push(found);
  }
  return out;
}
export async function executeFinishBuild(input: Record<string, unknown>, deps: { budget: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; inventory: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; plan: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; registry: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; spend: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; ssh: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; task: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tester: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    throw errorWithCode('INVALID_BUILD_REQUEST', 'Finish-build input is missing.');
  }
  const landedRaw = input['landed-wave'];
  const registryRaw = input['updated-registry'];
  const initialRaw = input['initial-receipt'];
  const testedRaw = input['tested-part'];
  if (landedRaw === undefined || registryRaw === undefined || initialRaw === undefined || testedRaw === undefined) {
    throw errorWithCode('INVALID_BUILD_REQUEST', 'Finish-build needs landed-wave, updated-registry, initial-receipt and tested-part.');
  }
  if ((!isRecord(landedRaw) && !Array.isArray(landedRaw)) || (!isRecord(registryRaw) && !Array.isArray(registryRaw)) || !isRecord(initialRaw) || !isRecord(testedRaw)) {
    throw errorWithCode('INVALID_BUILD_REQUEST', 'Finish-build inputs must be objects with the declared shapes.');
  }
  const landedWave: Record<string, unknown> = Array.isArray(landedRaw) ? { children: landedRaw } : toRecord(landedRaw);
  const registryRecord: Record<string, unknown> = Array.isArray(registryRaw) ? { entries: registryRaw } : toRecord(registryRaw);
  const initialReceipt: Record<string, unknown> = toRecord(initialRaw);
  const testedPart: Record<string, unknown> = toRecord(testedRaw);
  const initialStatus = (pickText(initialReceipt, ['status', 'state', 'receiptStatus']) ?? '').toLowerCase();
  if (initialStatus === 'cancelled' || initialStatus === 'canceled') {
    const terminalStatus = 'cancelled';
    throw errorWithCode('INVALID_BUILD_REQUEST', `Finish-build ${terminalStatus}: initial receipt is cancelled.`);
  }
  if (pickBool(initialReceipt, ['live', 'isLive', 'hasLiveReceipt']) === true || initialReceipt['finalReceipt'] !== undefined || pickText(initialReceipt, ['finalReceiptId']) !== undefined || ['live', 'final', 'finalized', 'pushed', 'completed'].includes(initialStatus)) {
    const terminalStatus = 'refused';
    throw errorWithCode('LIVE_RECEIPT_EXISTS', `Finish-build ${terminalStatus}: a live final receipt already exists.`);
  }
  const waveId = pickText(landedWave, ['waveId', 'wave']) ?? pickText(initialReceipt, ['waveId']) ?? pickText(landedWave, ['id']) ?? 'unknown-wave';
  const pageId = pickText(landedWave, ['pageId']) ?? pickText(initialReceipt, ['pageId']) ?? pickText(testedPart, ['pageId']) ?? pickText(landedWave, ['name', 'pageName']) ?? pickText(initialReceipt, ['name']) ?? 'unknown-page';
  const planId = pickText(initialReceipt, ['planId']) ?? pickText(landedWave, ['planId']) ?? pickText(registryRecord, ['planId']) ?? pickText(testedPart, ['planId']);
  const planName = pickText(initialReceipt, ['planName', 'name']) ?? pickText(landedWave, ['planName', 'name']);
  const landedPlanId = pickText(landedWave, ['planId']);
  const registryPlanId = pickText(registryRecord, ['planId', 'basePlanId']);
  const initialPlanVersion = pickText(initialReceipt, ['planVersion']);
  const registryPlanVersion = pickText(registryRecord, ['planVersion']);
  if ((planId !== undefined && landedPlanId !== undefined && planId !== landedPlanId) || (planId !== undefined && registryPlanId !== undefined && planId !== registryPlanId) || (initialPlanVersion !== undefined && registryPlanVersion !== undefined && initialPlanVersion !== registryPlanVersion) || pickBool(registryRecord, ['stale', 'planStale']) === true || pickBool(initialReceipt, ['planStale']) === true) {
    const terminalStatus = 'refused';
    throw errorWithCode('PLAN_STALE', `Finish-build ${terminalStatus}: the plan no longer matches the landed wave or updated registry.`);
  }
  const childrenRaw = toList(landedWave['children'] ?? landedWave['items'] ?? landedWave['parts'] ?? landedWave['childIds']);
  if (childrenRaw.length === 0) {
    throw errorWithCode('ITEM_NOT_FOUND', 'Finish-build refused: landed-wave has no children to finish.');
  }
  type ChildRow = { id: string; title: string; paths: string[]; sizeKb: number; lines: number; status: string; requeuedOnce: boolean };
  const children: ChildRow[] = [];
  for (let index = 0; index < childrenRaw.length; index += 1) {
    const rawChild = childrenRaw[index];
    if (typeof rawChild === 'string') {
      children.push({ id: rawChild, title: rawChild, paths: [], sizeKb: 0, lines: 0, status: 'landed', requeuedOnce: false });
      continue;
    }
    const childRecord = toRecord(rawChild);
    const childId = pickText(childRecord, ['id', 'childId', 'itemId', 'partId', 'name']) ?? `child-${index + 1}`;
    let childPaths = textList(childRecord['paths'] ?? childRecord['files']);
    if (childPaths.length === 0) {
      const singlePath = textValue(childRecord['path']);
      if (singlePath !== undefined) childPaths = [singlePath];
    }
    children.push({ id: childId, title: pickText(childRecord, ['title', 'name']) ?? childId, paths: childPaths, sizeKb: pickNumber(childRecord, ['sizeKb', 'sizeKB']) ?? 0, lines: pickNumber(childRecord, ['lines', 'lineCount']) ?? 0, status: pickText(childRecord, ['status', 'state']) ?? 'landed', requeuedOnce: pickBool(childRecord, ['requeuedOnce', 'alreadyRequeued']) ?? false });
  }
  const childById = new Map<string, ChildRow>();
  for (const child of children) childById.set(child.id, child);
  const registryEntriesRaw = toList(registryRecord['entries'] ?? registryRecord['items'] ?? registryRecord['children']);
  const registryEntryIds: string[] = [];
  for (const entry of registryEntriesRaw) {
    if (typeof entry === 'string') {
      registryEntryIds.push(entry);
      continue;
    }
    const entryRecord = toRecord(entry);
    const entryId = pickText(entryRecord, ['id', 'entryId', 'path', 'name']);
    if (entryId !== undefined) registryEntryIds.push(entryId);
  }
  let totalSizeKb = 0;
  let totalLines = 0;
  for (const child of children) {
    totalSizeKb += child.sizeKb;
    totalLines += child.lines;
  }
  if (totalSizeKb === 0 && totalLines > 0) totalSizeKb = Math.round(totalLines * 0.15);
  const sizeLimitKb = pickNumber(initialReceipt, ['maxPageSizeKb', 'pageSizeLimitKb', 'sizeLimitKb', 'maxSizeKb']) ?? pickNumber(registryRecord, ['maxPageSizeKb', 'pageSizeLimitKb', 'sizeLimitKb']) ?? pickNumber(landedWave, ['maxPageSizeKb', 'pageSizeLimitKb', 'sizeLimitKb']) ?? 500;
  const pageSizeJudgment = totalSizeKb <= sizeLimitKb ? 'within-limit' : 'oversize';
  const nestedTester = toRecord(testedPart['tester'] ?? testedPart['pageTester'] ?? testedPart['result']);
  const failuresRaw = toList(testedPart['failures'] ?? testedPart['failure'] ?? nestedTester['failures']);
  const failureRecords: Record<string, unknown>[] = [];
  const failureKinds: string[] = [];
  for (const failure of failuresRaw) {
    const failureRecord = toRecord(failure);
    failureRecords.push(failureRecord);
    const kind = pickText(failureRecord, ['kind', 'failureKind', 'type', 'fault', 'faultType']);
    if (kind !== undefined) failureKinds.push(kind.toLowerCase());
  }
  const blamedIds: string[] = [];
  const addBlamed = (candidate: string | undefined): void => {
    if (candidate !== undefined && !blamedIds.includes(candidate)) blamedIds.push(candidate);
  };
  const addBlamedList = (value: unknown): void => {
    const single = textValue(value);
    if (single !== undefined) {
      addBlamed(single);
      return;
    }
    for (const item of textList(value)) addBlamed(item);
  };
  addBlamedList(testedPart['blamedChildren']);
  addBlamedList(testedPart['blamedChildIds']);
  addBlamedList(testedPart['blamed']);
  addBlamedList(testedPart['blame']);
  addBlamed(pickText(testedPart, ['blamedChildId', 'childId']));
  for (const failureRecord of failureRecords) addBlamed(pickText(failureRecord, ['childId', 'child', 'itemId']));
  for (const failure of failuresRaw) {
    if (typeof failure === 'string') addBlamed(failure);
  }
  let initialPassed = pickBool(testedPart, ['passed', 'pass']) ?? pickBool(nestedTester, ['passed', 'pass']);
  const initialOkValue = pickBool(testedPart, ['ok']) ?? pickBool(nestedTester, ['ok']);
  if (initialPassed === undefined) initialPassed = failuresRaw.length === 0 && initialOkValue !== false;
  const faultText = pickText(testedPart, ['fault', 'faultType', 'failureFault', 'faultKind']) ?? pickText(nestedTester, ['fault', 'faultType']);
  const faultLower = (faultText ?? '').toLowerCase();
  const remedyText = pickText(testedPart, ['remedy', 'settlement', 'resolution']) ?? '';
  const remedyLower = remedyText.toLowerCase();
  if (!initialPassed) {
    for (const blamedId of blamedIds) {
      if (!childById.has(blamedId)) {
        const terminalStatus = 'refused';
        throw errorWithCode('ITEM_NOT_FOUND', `Finish-build ${terminalStatus}: blamed child ${blamedId} is not in the landed wave.`);
      }
    }
    if (blamedIds.length === 0 && faultLower !== 'tester' && faultLower !== 'host' && remedyLower !== 'rejudge' && remedyLower !== 'free-rejudge') {
      const terminalStatus = 'failed';
      throw errorWithCode('PAGE_TEST_FAILED', `Finish-build ${terminalStatus}: page tester failed with no blamed child to requeue.`);
    }
  }
  if (planId !== undefined || planName !== undefined) {
    const verifyRequest: Record<string, unknown> = {};
    if (planId !== undefined) verifyRequest['planId'] = planId;
    else if (planName !== undefined) verifyRequest['name'] = planName;
    const verifyReply = await deps.plan('verify', verifyRequest);
    if (verifyReply['approved'] === false || verifyReply['ok'] === false) {
      const terminalStatus = 'refused';
      throw errorWithCode('PLAN_NOT_APPROVED', `Finish-build ${terminalStatus}: plan ${planId ?? planName ?? ''} is not approved.`);
    }
  }
  const amountUsd = pickNumber(initialReceipt, ['amountUsd', 'estimatedCostUsd', 'costUsd', 'estimatedUsd']) ?? pickNumber(landedWave, ['amountUsd', 'costUsd']) ?? pickNumber(testedPart, ['amountUsd', 'costUsd']);
  const budgetUsd = pickNumber(initialReceipt, ['budgetUsd', 'maxBudgetUsd', 'budget']) ?? pickNumber(registryRecord, ['budgetUsd']);
  if (amountUsd !== undefined || budgetUsd !== undefined) {
    const budgetRequest: Record<string, unknown> = {};
    if (amountUsd !== undefined) budgetRequest['amountUsd'] = amountUsd;
    if (budgetUsd !== undefined) budgetRequest['budgetUsd'] = budgetUsd;
    const budgetReply = await deps.budget('check', budgetRequest);
    if (budgetReply['affordable'] === false || budgetReply['ok'] === false) {
      const terminalStatus = 'refused';
      throw errorWithCode('BUDGET_EXHAUSTED', `Finish-build ${terminalStatus}: the budget check did not allow this finish-build.`);
    }
  }
  let reservedUsd: number | undefined;
  if (amountUsd !== undefined) {
    const stepId = pickText(initialReceipt, ['stepId']) ?? 'finish-build';
    const spendReply = await deps.spend('reserve', { amountUsd, stepId });
    if (spendReply['ok'] === false) {
      const terminalStatus = 'refused';
      throw errorWithCode('BUDGET_EXHAUSTED', `Finish-build ${terminalStatus}: spend could not be reserved for finish-build.`);
    }
    reservedUsd = pickNumber(spendReply, ['reservedUsd']) ?? amountUsd;
  }
  let testerPassed = initialPassed;
  const requeuedChildren: string[] = [];
  const requeueTaskIds: string[] = [];
  let rejudgeCount = 0;
  let settlement: Record<string, unknown> | null = null;
  let toolFixTrackerId: string | undefined;
  let splitTaskId: string | undefined;
  const commandText = pickText(testedPart, ['command', 'testCommand']) ?? pickText(nestedTester, ['command']) ?? 'npm run test:page';
  const makeTesterRequest = (): Record<string, unknown> => {
    const request: Record<string, unknown> = { command: commandText };
    request['target'] = pageId;
    return request;
  };
  if (!testerPassed && blamedIds.length > 0) {
    for (const blamedId of blamedIds) {
      const child = childById.get(blamedId);
      if (child !== undefined && child.requeuedOnce) continue;
      const taskReply = await deps.task('add', { title: `Requeue ${blamedId} for ${pageId}`, body: `Page tester failed for ${blamedId} on ${pageId}. Requeue this child once before finish-build settlement.` });
      if (taskReply['ok'] === false) {
        throw errorWithCode('PAGE_TEST_FAILED', `Finish-build failed: requeue task for ${blamedId} was not accepted.`);
      }
      const taskId = pickText(taskReply, ['id', 'taskId']);
      if (taskId !== undefined) requeueTaskIds.push(taskId);
      requeuedChildren.push(blamedId);
    }
    const rerunReply = await deps.tester('run', makeTesterRequest());
    rejudgeCount += 1;
    if (rerunReply['passed'] === true) testerPassed = true;
    else if (rerunReply['passed'] === false) testerPassed = false;
    else testerPassed = rerunReply['ok'] === true;
  }
  if (!testerPassed) {
    const isTesterFault = faultLower === 'tester' || faultLower === 'host' || remedyLower === 'rejudge' || remedyLower === 'free-rejudge' || failureKinds.includes('tester') || failureKinds.includes('host');
    const isSplitRemedy = remedyLower === 'split' || remedyLower === 'variant' || remedyLower === 'split-variant';
    const isSizeFailure = faultLower === 'size' || pageSizeJudgment === 'oversize' || failureKinds.includes('size');
    if (isSplitRemedy || (!isTesterFault && isSizeFailure)) {
      const splitReply = await deps.task('add', { title: `Split/variant request for ${pageId}`, body: `Remaining page failures for ${pageId} need a split or variant. Page size judgment: ${pageSizeJudgment}.` });
      if (splitReply['ok'] === false) {
        throw errorWithCode('PAGE_TEST_FAILED', 'Finish-build failed: split/variant request was not accepted.');
      }
      splitTaskId = pickText(splitReply, ['id', 'taskId']);
      settlement = { type: 'split-variant', taskId: splitTaskId ?? null, fault: faultLower || 'size', pageSizeJudgment };
    } else if (isTesterFault) {
      const rejudgeReply = await deps.tester('run', makeTesterRequest());
      rejudgeCount += 1;
      const rejudgePassed = rejudgeReply['passed'] === true || (rejudgeReply['passed'] === undefined && rejudgeReply['ok'] === true);
      settlement = { type: 'free-rejudge', fault: faultLower || 'tester', chargeUsd: 0, rejudgeCount, passed: rejudgePassed };
      if (rejudgePassed) testerPassed = true;
    } else {
      const trackerReply = await deps.tracker('add', { title: `Tool fix for ${pageId} page test failure`, body: `Remaining page failures: ${blamedIds.join(', ') || 'unknown'}. Open one tool-fix item for ${pageId}.` });
      if (trackerReply['ok'] === false) {
        throw errorWithCode('PAGE_TEST_FAILED', 'Finish-build failed: tool-fix tracker item was not accepted.');
      }
      toolFixTrackerId = pickText(trackerReply, ['id', 'trackerId']);
      settlement = { type: 'tool-fix', trackerId: toolFixTrackerId ?? null, fault: faultLower || 'tool' };
    }
  }
  if (testerPassed && pageSizeJudgment === 'oversize' && settlement === null) {
    const splitReply = await deps.task('add', { title: `Split/variant request for oversize page ${pageId}`, body: `Page ${pageId} is oversize at ${totalSizeKb}kb over a ${sizeLimitKb}kb limit. Request a split or variant.` });
    if (splitReply['ok'] === false) {
      throw errorWithCode('PAGE_TEST_FAILED', 'Finish-build failed: split/variant request for the oversize page was not accepted.');
    }
    splitTaskId = pickText(splitReply, ['id', 'taskId']);
    settlement = { type: 'split-variant', taskId: splitTaskId ?? null, reason: 'oversize', pageSizeJudgment };
  }
  const failuresRemaining: string[] = [];
  if (!testerPassed) {
    for (const blamedId of blamedIds) failuresRemaining.push(blamedId);
    if (blamedIds.length === 0) failuresRemaining.push('page-tester');
  }
  if (pageSizeJudgment === 'oversize') failuresRemaining.push('page-size');
  if (failuresRemaining.length > 0 && settlement === null) {
    const terminalStatus = 'failed';
    throw errorWithCode('PAGE_TEST_FAILED', `Finish-build ${terminalStatus}: remaining failures had no settlement.`);
  }
  const terminalStatus: string = failuresRemaining.length > 0 ? 'failed' : 'built';
  const buildSheet: Record<string, unknown> = { adapter: 'adapter.uibuildfactory-finish-build', pageId, waveId, planId: planId ?? null, status: terminalStatus, outcome: terminalStatus, testerPassed, initialTesterPassed: initialPassed, rejudgeCount, reservedUsd: reservedUsd ?? null, requeuedChildren, requeueTaskIds, settlement, toolFixTrackerId: toolFixTrackerId ?? null, splitTaskId: splitTaskId ?? null, pageSizeJudgment, sizeJudgment: pageSizeJudgment, pageSize: { totalSizeKb, totalLines, sizeLimitKb, judgment: pageSizeJudgment, pageSizeJudgment }, totalSizeKb, totalLines, childCount: children.length, children: children.map((child) => ({ id: child.id, title: child.title, paths: child.paths, sizeKb: child.sizeKb, lines: child.lines, landedStatus: child.status, status: requeuedChildren.includes(child.id) ? 'requeued' : child.status, requeued: requeuedChildren.includes(child.id) })), registryEntryIds, failuresRemaining, failureCount: failuresRemaining.length };
  const initialReceiptId = pickText(initialReceipt, ['receiptId', 'initialReceiptId', 'id']) ?? null;
  const receiptId = initialReceiptId !== null ? `final-${initialReceiptId}` : `final-${pageId}`;
  const buildJsonPath = pickText(initialReceipt, ['buildJsonPath', 'receiptPath']) ?? pickText(landedWave, ['buildJsonPath']) ?? 'build.json';
  const commitReply = await deps.git('commit', { paths: [buildJsonPath], message: `Finish build ${pageId}: ${terminalStatus}` });
  const commitRef = pickText(commitReply, ['commit', 'id', 'hash']) ?? pickText(registryRecord, ['ref']) ?? 'main';
  const pushReply = await deps.git('push', { ref: commitRef });
  if (pushReply['ok'] === false) {
    const failedStatus = 'refused';
    throw errorWithCode('INVALID_BUILD_REQUEST', `Finish-build ${failedStatus}: pushing the build.json receipt failed.`);
  }
  const pushedRef = pickText(pushReply, ['ref']) ?? commitRef;
  const registryPushReply = await deps.registry('push', { ref: pushedRef });
  if (registryPushReply['ok'] === false) {
    const failedStatus = 'refused';
    throw errorWithCode('INVALID_BUILD_REQUEST', `Finish-build ${failedStatus}: publishing the final receipt ref failed.`);
  }
  const registryRef = pickText(registryPushReply, ['ref']) ?? pushedRef;
  const finalReceipt: Record<string, unknown> = { receiptId, initialReceiptId, pageId, waveId, planId: planId ?? null, status: terminalStatus, outcome: terminalStatus, testerPassed, initialTesterPassed: initialPassed, pageSizeJudgment, sizeJudgment: pageSizeJudgment, totalSizeKb, totalLines, reservedUsd: reservedUsd ?? null, buildJsonPath, commit: commitRef, pushedRef, registryRef, requeuedChildren, requeueTaskIds, settlement, toolFixTrackerId: toolFixTrackerId ?? null, splitTaskId: splitTaskId ?? null, failuresRemaining, failureCount: failuresRemaining.length, buildSheet };
  const pageOutcome: Record<string, unknown> = { pageId, waveId, planId: planId ?? null, status: terminalStatus, outcome: terminalStatus, terminalStatus, passed: failuresRemaining.length === 0, testerPassed, initialTesterPassed: initialPassed, pageSizeJudgment, sizeJudgment: pageSizeJudgment, requeuedChildren, requeueTaskIds, rejudgeCount, settlement, toolFixTrackerId: toolFixTrackerId ?? null, splitTaskId: splitTaskId ?? null, failuresRemaining, failureCount: failuresRemaining.length, totalSizeKb, totalLines, childCount: children.length, receiptId, buildJsonPath, commit: commitRef, registryRef };
  return { 'final-receipt': finalReceipt, 'build-sheet': buildSheet, 'page-outcome': pageOutcome };
}
