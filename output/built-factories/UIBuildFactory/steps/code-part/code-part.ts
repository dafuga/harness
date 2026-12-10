export async function executeCodePart(input: Record<string, unknown>, deps: { spend: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    throw error;
  };
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    fail('INVALID_BUILD_REQUEST', 'input must be an object');
  }
  if (input['planApproved'] === false) {
    fail('PLAN_NOT_APPROVED', 'plan is not approved');
  }
  if (input['liveReceiptExists'] === true || input['receiptExists'] === true) {
    fail('LIVE_RECEIPT_EXISTS', 'a live receipt already exists');
  }
  if (input['planStale'] === true || input['stale'] === true) {
    fail('PLAN_STALE', 'plan is stale');
  }
  let effectiveConcurrency = 12;
  const rawConcurrency = input['concurrency'];
  if (rawConcurrency !== undefined) {
    let parsedConcurrency = Number.NaN;
    if (typeof rawConcurrency === 'number') {
      parsedConcurrency = rawConcurrency;
    } else if (typeof rawConcurrency === 'string' && rawConcurrency.trim() !== '') {
      parsedConcurrency = Number(rawConcurrency);
    } else {
      fail('INVALID_BUILD_REQUEST', 'concurrency must be a positive number');
    }
    if (!Number.isFinite(parsedConcurrency) || parsedConcurrency < 1) {
      fail('INVALID_BUILD_REQUEST', 'concurrency must be a positive number');
    }
    effectiveConcurrency = Math.min(12, Math.max(1, Math.floor(parsedConcurrency)));
  }
  const waveContracts = input['wave-contracts'];
  if (!Array.isArray(waveContracts) || waveContracts.length === 0) {
    fail('INVALID_BUILD_REQUEST', 'wave-contracts must be a non-empty array');
  }
  let contractCount = 0;
  for (const waveValue of waveContracts as unknown[]) {
    if (!waveValue || typeof waveValue !== 'object' || Array.isArray(waveValue)) {
      fail('INVALID_BUILD_REQUEST', 'wave entries must be objects');
    }
    const wave = waveValue as Record<string, unknown>;
    if (wave['planApproved'] === false) {
      fail('PLAN_NOT_APPROVED', 'plan is not approved');
    }
    if (wave['liveReceiptExists'] === true || wave['receiptExists'] === true) {
      fail('LIVE_RECEIPT_EXISTS', 'a live receipt already exists');
    }
    if (wave['planStale'] === true || wave['stale'] === true) {
      fail('PLAN_STALE', 'plan is stale');
    }
    if (wave['affordable'] === false) {
      fail('BUDGET_EXHAUSTED', 'wave is not affordable');
    }
    const budgetUsd = wave['budgetUsd'];
    if (typeof budgetUsd === 'number' && budgetUsd < 0.25) {
      fail('BUDGET_EXHAUSTED', 'wave budget is below the per-attempt reserve');
    }
    const contracts = wave['contracts'];
    if (!Array.isArray(contracts) || contracts.length === 0) {
      fail('INVALID_BUILD_REQUEST', 'each wave must contain contracts');
    }
    for (const contractValue of contracts as unknown[]) {
      if (!contractValue || typeof contractValue !== 'object' || Array.isArray(contractValue)) {
        fail('INVALID_BUILD_REQUEST', 'contract entries must be objects');
      }
      const contract = contractValue as Record<string, unknown>;
      if (contract['planApproved'] === false) {
        fail('PLAN_NOT_APPROVED', 'plan is not approved');
      }
      if (contract['liveReceiptExists'] === true || contract['receiptExists'] === true) {
        fail('LIVE_RECEIPT_EXISTS', 'a live receipt already exists');
      }
      if (contract['planStale'] === true || contract['stale'] === true) {
        fail('PLAN_STALE', 'plan is stale');
      }
      if (contract['pageTestFailed'] === true) {
        fail('PAGE_TEST_FAILED', 'page test failed for a coded part');
      }
      const partValue = contract['part'] ?? contract['item'] ?? contract['id'] ?? contract['taskId'];
      const hasPart = (typeof partValue === 'string' && partValue.trim() !== '') || (typeof partValue === 'number' && Number.isFinite(partValue));
      if (!hasPart) {
        fail('ITEM_NOT_FOUND', 'contract is missing its part identifier');
      }
      contractCount += 1;
    }
  }
  if (contractCount === 0) {
    fail('ITEM_NOT_FOUND', 'wave-contracts contains no items');
  }
  const amountUsd = 0.25 * contractCount;
  const reservation = await deps.spend('reserve', { amountUsd });
  if (!reservation || typeof reservation !== 'object' || Array.isArray(reservation)) {
    fail('BUDGET_EXHAUSTED', 'spend reserve returned an invalid reply');
  }
  if ((reservation as Record<string, unknown>)['ok'] === false) {
    fail('BUDGET_EXHAUSTED', 'spend reserve was refused');
  }
  const prompt = [
    'Code each part in the wave on the local worker after reserving spend ($0.25/attempt).',
    'Use the bounded ladder: script wire, Ember wire x2, Ember write x3, 17-min cap, free infra retry.',
    `Run parts in parallel up to concurrency ${effectiveConcurrency} (cap 12).`,
    'Return coded-part for every contract in wave-contracts, preserving part, item, page, target, receipt, and task identifiers.'
  ].join(' ');
  const reply = await deps.model({ prompt, facts: input });
  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) {
    fail('INVALID_BUILD_REQUEST', 'model reply must be an object with coded-part');
  }
  const codedPart = (reply as Record<string, unknown>)['coded-part'];
  if (codedPart === undefined || codedPart === null) {
    fail('INVALID_BUILD_REQUEST', 'model reply is missing coded-part');
  }
  if (typeof codedPart === 'string' && codedPart.trim() === '') {
    fail('INVALID_BUILD_REQUEST', 'model reply coded-part must not be empty');
  }
  if (Array.isArray(codedPart) && codedPart.length === 0) {
    fail('INVALID_BUILD_REQUEST', 'model reply coded-part must not be empty');
  }
  function hasPageTestFailure(value: unknown): boolean {
    if (Array.isArray(value)) {
      return value.some((entry: unknown) => hasPageTestFailure(entry));
    }
    if (value && typeof value === 'object') {
      const entry = value as Record<string, unknown>;
      return entry['pageTestFailed'] === true || entry['status'] === 'page-test-failed' || entry['error'] === 'PAGE_TEST_FAILED' || entry['code'] === 'PAGE_TEST_FAILED';
    }
    return false;
  }
  if (hasPageTestFailure(codedPart)) {
    fail('PAGE_TEST_FAILED', 'page test failed for a coded part');
  }
  return { 'coded-part': codedPart } as Record<string, unknown>;
}
