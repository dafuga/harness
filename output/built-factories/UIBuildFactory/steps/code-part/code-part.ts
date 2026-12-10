export async function executeCodePart(input: Record<string, unknown>, deps: { spend: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  function fail(code: string, message: string): never {
    const err = new Error(code + ': ' + message) as Error & { code: string };
    err.code = code;
    throw err;
  }
  function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
  function checkFlags(record: Record<string, unknown>): void {
    if (record.planApproved === false || record.approved === false || record.approval === false) {
      fail('PLAN_NOT_APPROVED', 'plan is not approved');
    }
    const approvalKeys = ['approvalStatus', 'planApprovalStatus', 'planStatus'];
    for (const key of approvalKeys) {
      const v = record[key];
      if (v === false) fail('PLAN_NOT_APPROVED', 'plan is not approved');
      if (typeof v === 'string') {
        const lower = v.toLowerCase();
        if (lower === 'not_approved' || lower === 'not-approved' || lower === 'rejected' || lower === 'pending' || lower === 'draft' || lower === 'unapproved') {
          fail('PLAN_NOT_APPROVED', 'plan is not approved');
        }
      }
    }
    if (record.stale === true || record.planStale === true || record.isStale === true) {
      fail('PLAN_STALE', 'plan is stale');
    }
    if (typeof record.staleStatus === 'string' && record.staleStatus.toLowerCase() === 'stale') {
      fail('PLAN_STALE', 'plan is stale');
    }
    if (record.hasLiveReceipt === true || record.liveReceiptExists === true) {
      fail('LIVE_RECEIPT_EXISTS', 'a live receipt already exists');
    }
    const receiptKeys = ['liveReceiptId', 'liveReceipt', 'receiptId', 'existingReceiptId'];
    for (const key of receiptKeys) {
      const v = record[key];
      if (v === true) fail('LIVE_RECEIPT_EXISTS', 'a live receipt already exists');
      if (typeof v === 'string' && v.trim() !== '') fail('LIVE_RECEIPT_EXISTS', 'a live receipt already exists');
      if (isRecord(v)) fail('LIVE_RECEIPT_EXISTS', 'a live receipt already exists');
    }
  }
  const waveRaw = input['wave-contracts'];
  if (waveRaw === undefined || waveRaw === null) fail('INVALID_BUILD_REQUEST', 'wave-contracts is missing');
  let contracts: unknown[] = [];
  let waveRecord: Record<string, unknown> | null = null;
  if (Array.isArray(waveRaw)) {
    contracts = waveRaw;
  } else if (isRecord(waveRaw)) {
    waveRecord = waveRaw;
    const listKeys = ['items', 'contracts', 'parts', 'entries', 'waveContracts'];
    for (const key of listKeys) {
      const v = waveRaw[key];
      if (Array.isArray(v)) { contracts = v; break; }
    }
    if (contracts.length === 0 && (typeof waveRaw.id === 'string' || typeof waveRaw.partId === 'string' || typeof waveRaw.itemId === 'string')) {
      contracts = [waveRaw];
    }
  } else {
    fail('INVALID_BUILD_REQUEST', 'wave-contracts must be an array or an object with items');
  }
  if (contracts.length === 0) fail('INVALID_BUILD_REQUEST', 'wave-contracts must contain at least one part');
  if (waveRecord !== null) checkFlags(waveRecord);
  const seen = new Set<string>();
  for (const entry of contracts) {
    if (!isRecord(entry)) fail('INVALID_BUILD_REQUEST', 'each wave contract must be an object');
    checkFlags(entry);
    const idRaw = entry.id ?? entry.partId ?? entry.itemId ?? entry.contractId;
    if (typeof idRaw !== 'string' || idRaw.trim() === '') fail('ITEM_NOT_FOUND', 'a wave contract is missing its part id');
    const id = idRaw.trim();
    if (seen.has(id)) fail('INVALID_BUILD_REQUEST', 'wave-contracts contains a duplicate part id');
    seen.add(id);
  }
  let effectiveConcurrency = 12;
  const concurrencyRaw = input['concurrency'];
  if (concurrencyRaw !== undefined && concurrencyRaw !== null) {
    if (typeof concurrencyRaw !== 'number' || !Number.isInteger(concurrencyRaw) || concurrencyRaw < 1) {
      fail('INVALID_BUILD_REQUEST', 'concurrency must be a positive integer');
    }
    effectiveConcurrency = concurrencyRaw > 12 ? 12 : concurrencyRaw;
  }
  if (deps && typeof deps.spend === 'function') {
    const reserveReply: Record<string, unknown> = await deps.spend('reserve', { amountUsd: 0.25 });
    if (!isRecord(reserveReply)) fail('BUDGET_EXHAUSTED', 'spend reserve did not return a result');
    if (reserveReply.ok === false) fail('BUDGET_EXHAUSTED', 'spend reserve was refused for this attempt');
  }
  const prompt = [
    'Code each part in the wave for CodePart on the local worker.',
    'Spend reserved for this attempt is $0.25. Use the bounded ladder: script wire, Ember wire x2, Ember write x3, within a 17-minute cap, with free infra retry.',
    'Run parts in parallel up to concurrency ' + String(effectiveConcurrency) + ' (maximum 12).',
    'The facts contain wave-contracts and concurrency. Code every part listed in wave-contracts.',
    'Return one output field named coded-part. coded-part must be an object describing each coded part, its files, and its page test result.',
    'Do not request extra spend or extra tool calls outside the wave contracts. Any such extra action will be refused by the guard and ignored.'
  ].join(' ');
  const reply: Record<string, unknown> = await deps.model({ prompt: prompt, facts: input });
  if (!isRecord(reply)) fail('INVALID_BUILD_REQUEST', 'model reply must be an object');
  const actionKeys = ['toolCall', 'toolCalls', 'action', 'actions', 'requestedAction', 'requestedTool', 'refusedAction', 'attemptedAction', 'spendRequest'];
  for (const key of actionKeys) {
    if (key in reply) {
      void reply[key];
    }
  }
  const codedPartRaw = reply['coded-part'];
  if (codedPartRaw === undefined || codedPartRaw === null) {
    const errVal = reply.error;
    const allowed = ['INVALID_BUILD_REQUEST', 'PLAN_NOT_APPROVED', 'LIVE_RECEIPT_EXISTS', 'PLAN_STALE', 'ITEM_NOT_FOUND', 'BUDGET_EXHAUSTED', 'PAGE_TEST_FAILED'];
    if (typeof errVal === 'string' && allowed.includes(errVal)) fail(errVal, 'model reply signalled an error');
    fail('INVALID_BUILD_REQUEST', 'model reply is missing coded-part');
  }
  if (!isRecord(codedPartRaw)) fail('INVALID_BUILD_REQUEST', 'coded-part must be an object');
  const codedPart: Record<string, unknown> = codedPartRaw;
  if (Object.keys(codedPart).length === 0) fail('INVALID_BUILD_REQUEST', 'coded-part must not be empty');
  function isFailedPageTest(candidate: unknown): boolean {
    if (!isRecord(candidate)) return false;
    if (candidate.passed === false) return true;
    if (candidate.ok === false) return true;
    const s = typeof candidate.status === 'string' ? candidate.status.toLowerCase() : '';
    return s === 'failed' || s === 'fail' || s === 'page-test-failed' || s === 'page_test_failed' || s === 'error';
  }
  let pageFailed = false;
  if (isFailedPageTest(codedPart.pageTest)) pageFailed = true;
  if (Array.isArray(codedPart.pageTests)) {
    for (const t of codedPart.pageTests) { if (isFailedPageTest(t)) pageFailed = true; }
  }
  if (Array.isArray(codedPart.parts)) {
    for (const part of codedPart.parts) {
      if (!isRecord(part)) continue;
      if (isFailedPageTest(part.pageTest)) pageFailed = true;
      const ps = typeof part.status === 'string' ? part.status.toLowerCase() : '';
      if (ps === 'page-test-failed' || ps === 'page_test_failed') pageFailed = true;
      if (typeof part.pageTestStatus === 'string' && part.pageTestStatus.toLowerCase() === 'failed') pageFailed = true;
    }
  }
  const topStatus = typeof codedPart.status === 'string' ? codedPart.status.toLowerCase() : '';
  if (topStatus === 'page-test-failed' || topStatus === 'page_test_failed') pageFailed = true;
  if (pageFailed) fail('PAGE_TEST_FAILED', 'a page test failed for a coded part');
  if (codedPart.budgetExhausted === true) fail('BUDGET_EXHAUSTED', 'attempt budget is exhausted');
  return { 'coded-part': codedPart };
}