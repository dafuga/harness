type CodedError = Error & { code: string };
const ALLOWED_CODES: ReadonlySet<string> = new Set<string>(['PLAN_NOT_APPROVED', 'RECEIPT_EXISTS', 'BUDGET_CAP_REACHED', 'REGISTRY_SETTLE_FAILED', 'HOST_UNAVAILABLE', 'PAGE_TEST_FAILED', 'PUSH_REJECTED']);
function codedError(code: string, message: string): CodedError { const error = new Error(message) as CodedError; error.code = code; return error; }
function propagateError(error: unknown, fallback: string): CodedError {
  if (error instanceof Error) {
    const code = (error as CodedError).code;
    if (typeof code === 'string' && ALLOWED_CODES.has(code)) { return error as CodedError; }
    return codedError(fallback, error.message);
  }
  return codedError(fallback, 'Outside action failed');
}
function asRecord(value: unknown): Record<string, unknown> | null {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) { return value as Record<string, unknown>; }
  return null;
}
function firstString(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) { const value = record[key]; if (typeof value === 'string' && value.length > 0) { return value; } }
  return undefined;
}
function firstNumber(record: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) { const value = record[key]; if (typeof value === 'number' && Number.isFinite(value)) { return value; } }
  return undefined;
}
function uniqueStrings(values: string[]): string[] {
  const seen = new Set<string>(); const result: string[] = [];
  for (const value of values) { if (!seen.has(value)) { seen.add(value); result.push(value); } }
  return result;
}
export async function executeRecordOutcome(input: Record<string, unknown>, deps: { "git-commit": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; "git-push-build-branch": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; "model-spend": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; "registry-git-push": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; "ssh-dcnuc3": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; "tracker-check-add": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; "tracker-claim-note": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; "tracker-read": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const requeueDecision = asRecord(input['requeue-decision']);
  if (!requeueDecision) { throw codedError('PLAN_NOT_APPROVED', 'requeue-decision is missing and must be an object'); }
  const buildReceipt = asRecord(input['build-receipt']);
  if (!buildReceipt) { throw codedError('PLAN_NOT_APPROVED', 'build-receipt is missing and must be an object'); }
  const landedRaw = input['landed-parts'];
  if (landedRaw === undefined || landedRaw === null) { throw codedError('PLAN_NOT_APPROVED', 'landed-parts is missing'); }
  const planValue = requeueDecision['planApproved'] ?? requeueDecision['approved'];
  let planApproved = false;
  if (planValue === true) { planApproved = true; } else if (planValue === false) { planApproved = false; } else {
    const approvalText = firstString(requeueDecision, ['approval', 'planStatus', 'approvalStatus']);
    const decisionText = firstString(requeueDecision, ['decision', 'outcome', 'status']);
    if (approvalText === 'approved' || approvalText === 'approve' || decisionText === 'approved' || decisionText === 'complete' || decisionText === 'proceed' || decisionText === 'finalize') { planApproved = true; }
  }
  if (!planApproved) { throw codedError('PLAN_NOT_APPROVED', 'Plan is not approved for recording the outcome'); }
  const receiptStatus = firstString(buildReceipt, ['status', 'state']);
  if (buildReceipt['receiptPushed'] === true || buildReceipt['finalized'] === true || buildReceipt['exists'] === true || buildReceipt['pushed'] === true || receiptStatus === 'pushed' || receiptStatus === 'final-pushed') { throw codedError('RECEIPT_EXISTS', 'Final receipt already exists'); }
  let rawParts: unknown[] = [];
  if (Array.isArray(landedRaw)) { rawParts = landedRaw; } else {
    const landedRecord = asRecord(landedRaw);
    if (!landedRecord) { throw codedError('PLAN_NOT_APPROVED', 'landed-parts must be an array or an object containing parts'); }
    const nestedParts = landedRecord['parts'];
    const altParts = landedRecord['landed-parts'];
    if (Array.isArray(nestedParts)) { rawParts = nestedParts; } else if (Array.isArray(altParts)) { rawParts = altParts; } else if (firstString(landedRecord, ['id', 'name', 'path', 'title']) !== undefined) { rawParts = [landedRecord]; } else { rawParts = Object.values(landedRecord).filter((value) => asRecord(value) !== null); }
  }
  if (rawParts.length === 0) { throw codedError('PLAN_NOT_APPROVED', 'landed-parts must contain at least one landed part'); }
  const parts = rawParts.map((rawPart, index) => {
    if (typeof rawPart === 'string' && rawPart.length > 0) { return { id: rawPart, title: rawPart, path: 'parts/' + rawPart + '.md', pages: 1 }; }
    const partRecord = asRecord(rawPart);
    if (!partRecord) { throw codedError('PLAN_NOT_APPROVED', 'Each landed part must be an object'); }
    const id = firstString(partRecord, ['id', 'name', 'title']) ?? 'part-' + String(index + 1);
    const title = firstString(partRecord, ['title', 'name']) ?? id;
    const path = firstString(partRecord, ['path', 'file', 'sheetPath']) ?? 'parts/' + id + '.md';
    const pages = firstNumber(partRecord, ['pages', 'pageCount', 'pagePages']) ?? 1;
    return { id, title, path, pages };
  });
  const totalPages = parts.reduce((sum, part) => sum + part.pages, 0);
  const maxPages = firstNumber(requeueDecision, ['maxPages', 'pageLimit', 'maxPageCount']) ?? firstNumber(buildReceipt, ['maxPages', 'pageLimit', 'maxPageCount']) ?? 12;
  const pageJudgment = totalPages <= maxPages ? 'within-limit' : 'exceeds-limit';
  if (totalPages > maxPages) { throw codedError('PAGE_TEST_FAILED', 'Build sheet exceeds the page limit'); }
  const itemId = firstString(requeueDecision, ['item', 'itemId', 'trackerItem', 'trackerItemId']) ?? firstString(buildReceipt, ['item', 'itemId', 'trackerItem', 'trackerItemId']);
  const receiptId = firstString(buildReceipt, ['receiptId', 'id']) ?? firstString(requeueDecision, ['receiptId']) ?? (itemId ? 'receipt-' + itemId : 'receipt-build');
  const branch = firstString(requeueDecision, ['branch']) ?? firstString(buildReceipt, ['branch']) ?? (itemId ? 'build/' + itemId : 'build/record-outcome');
  const decision = firstString(requeueDecision, ['decision']) ?? 'complete';
  const outcome = firstString(requeueDecision, ['outcome']) ?? firstString(buildReceipt, ['outcome']) ?? decision;
  const outcomePath = firstString(requeueDecision, ['outcomePath']) ?? firstString(buildReceipt, ['outcomePath']) ?? 'docs/build-outcome.json';
  const sheetPath = firstString(requeueDecision, ['sheetPath', 'buildSheetPath']) ?? firstString(buildReceipt, ['sheetPath', 'buildSheetPath']) ?? 'docs/build-sheet.md';
  const receiptPath = firstString(buildReceipt, ['receiptPath', 'finalReceiptPath']) ?? firstString(requeueDecision, ['receiptPath']) ?? 'docs/final-receipt.json';
  const sheetTitle = firstString(buildReceipt, ['sheetTitle', 'title']) ?? firstString(requeueDecision, ['sheetTitle', 'title']) ?? 'Build Sheet';
  const budgetCapUsd = firstNumber(requeueDecision, ['budgetCapUsd', 'capUsd', 'budgetCap']) ?? firstNumber(buildReceipt, ['budgetCapUsd', 'capUsd', 'budgetCap']) ?? firstNumber(requeueDecision, ['budgetUsd']) ?? firstNumber(buildReceipt, ['budgetUsd']);
  const amountUsd = firstNumber(requeueDecision, ['amountUsd', 'spendUsd']) ?? firstNumber(buildReceipt, ['amountUsd', 'spendUsd']) ?? Math.round(parts.length * 25) / 100;
  if (budgetCapUsd !== undefined && amountUsd > budgetCapUsd) { throw codedError('BUDGET_CAP_REACHED', 'Recording amount exceeds the budget cap'); }
  if (itemId !== undefined) {
    try {
      const trackerReply = await deps['tracker-read']('read', { item: itemId });
      const contentValue = trackerReply['content'];
      const content = typeof contentValue === 'string' ? contentValue : '';
      const normalized = content.toLowerCase();
      if (normalized.includes('final-receipt-pushed') || normalized.includes(receiptId.toLowerCase() + ':pushed')) { throw codedError('RECEIPT_EXISTS', 'Final receipt already exists for this build'); }
    } catch (error) { throw propagateError(error, 'HOST_UNAVAILABLE'); }
  }
  let reservedUsd = amountUsd;
  try {
    const spendReply = await deps['model-spend']('reserve', { amountUsd, stepId: 'record-outcome' });
    if (spendReply['ok'] !== true) { throw codedError('BUDGET_CAP_REACHED', 'Budget reservation for recording the outcome was not granted'); }
    const reservedValue = spendReply['reservedUsd'];
    if (typeof reservedValue === 'number' && Number.isFinite(reservedValue)) { reservedUsd = reservedValue; }
  } catch (error) { throw propagateError(error, 'BUDGET_CAP_REACHED'); }
  if (budgetCapUsd !== undefined && reservedUsd > budgetCapUsd) { throw codedError('BUDGET_CAP_REACHED', 'Reserved amount exceeds the budget cap'); }
  let pageStdout = '';
  try {
    const sshReply = await deps['ssh-dcnuc3']('run', { command: 'page-test --sheet ' + sheetPath + ' --max-pages ' + String(maxPages) });
    if (sshReply['ok'] !== true) { throw codedError('PAGE_TEST_FAILED', 'Page test did not pass on the build host'); }
    const stdoutValue = sshReply['stdout'];
    if (typeof stdoutValue === 'string') { pageStdout = stdoutValue; }
  } catch (error) { throw propagateError(error, 'HOST_UNAVAILABLE'); }
  if (pageStdout.includes('PAGE_TEST_FAILED') || pageStdout.includes('page-test: failed')) { throw codedError('PAGE_TEST_FAILED', 'Page test reported a failed page size judgment'); }
  const commitPaths = uniqueStrings([outcomePath, sheetPath]);
  let commit = '';
  try {
    const commitReply = await deps['git-commit']('commit', { paths: commitPaths, message: 'Record outcome for ' + (itemId ?? receiptId) });
    const commitValue = commitReply['commit'];
    if (typeof commitValue !== 'string' || commitValue.length === 0) { throw codedError('PUSH_REJECTED', 'git-commit did not return a commit'); }
    commit = commitValue;
  } catch (error) { throw propagateError(error, 'PUSH_REJECTED'); }
  if (itemId !== undefined) {
    try {
      const noteReply = await deps['tracker-claim-note']('note', { item: itemId, body: 'Outcome recorded: ' + outcome + '. Commit ' + commit + '. Build sheet ' + sheetPath + '. Page judgment ' + pageJudgment + ' (' + String(totalPages) + '/' + String(maxPages) + ' pages).', paths: commitPaths });
      if (noteReply['ok'] !== true) { throw codedError('HOST_UNAVAILABLE', 'tracker-claim-note did not record the outcome'); }
    } catch (error) { throw propagateError(error, 'HOST_UNAVAILABLE'); }
  }
  try {
    const checkReply = await deps['tracker-check-add']('add', { title: 'Build outcome recorded for ' + (itemId ?? receiptId), body: 'Final receipt ' + receiptId + ' is ready to push on ' + branch + '. Commit ' + commit + '.' });
    if (checkReply['ok'] !== true) { throw codedError('HOST_UNAVAILABLE', 'tracker-check-add did not add the recording check'); }
  } catch (error) { throw propagateError(error, 'HOST_UNAVAILABLE'); }
  const registryPaths = uniqueStrings([sheetPath, receiptPath]);
  let registryCommit = '';
  try {
    const registryReply = await deps['registry-git-push']('push', { paths: registryPaths, message: 'Settle registry for ' + receiptId });
    if (registryReply['ok'] !== true) { throw codedError('REGISTRY_SETTLE_FAILED', 'Registry settle push was not accepted'); }
    const registryValue = registryReply['commit'];
    if (typeof registryValue !== 'string' || registryValue.length === 0) { throw codedError('REGISTRY_SETTLE_FAILED', 'registry-git-push did not return a commit'); }
    registryCommit = registryValue;
  } catch (error) { throw propagateError(error, 'REGISTRY_SETTLE_FAILED'); }
  let pushedBranch = branch;
  try {
    const pushReply = await deps['git-push-build-branch']('push', { branch });
    if (pushReply['ok'] !== true) { throw codedError('PUSH_REJECTED', 'Pushing the final receipt branch was rejected'); }
    const pushedValue = pushReply['branch'];
    if (typeof pushedValue === 'string' && pushedValue.length > 0) { pushedBranch = pushedValue; }
  } catch (error) { throw propagateError(error, 'PUSH_REJECTED'); }
  const buildOutcome = { item: itemId ?? receiptId, receiptId, decision, outcome, status: 'recorded', planApproved: true, branch: pushedBranch, commit, registryCommit, amountUsd, reservedUsd, budgetCapUsd: budgetCapUsd ?? null, pageJudgment, pageTest: { passed: true, pages: totalPages, maxPages, stdout: pageStdout }, landedPartIds: parts.map((part) => part.id), landedPartCount: parts.length, sheetPath, outcomePath, receiptPath };
  const buildSheet = { title: sheetTitle, item: itemId ?? receiptId, receiptId, branch: pushedBranch, path: sheetPath, commit, registryCommit, totalPages, maxPages, pageJudgment, partCount: parts.length, parts: parts.map((part) => ({ id: part.id, title: part.title, path: part.path, pages: part.pages })) };
  const finalReceipt = { receiptId, item: itemId ?? receiptId, status: 'pushed', pushed: true, branch: pushedBranch, commit, registryCommit, outcome, decision, sheetPath, outcomePath, path: receiptPath, reservedUsd, pageJudgment };
  return { 'build-outcome': buildOutcome, 'build-sheet': buildSheet, 'final-receipt': finalReceipt };
}