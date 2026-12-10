type GuardError = Error & { code: string };
const MODEL_LADDER: string[] = ['muse-ember-1.1', 'claude-haiku-5-5:max', 'claude-sonnet-5-5:medium'];
const MAX_RUN_USD = 1;

function fail(code: string, message: string): never {
  const err = new Error(message) as GuardError;
  err.code = code;
  throw err;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string') {
    const text = value.trim();
    if (text === '') {
      return null;
    }
    const parsed = Number(text);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function modeTextOf(raw: unknown): string {
  if (typeof raw === 'string') {
    return raw.trim().toLowerCase();
  }
  if (isRecord(raw)) {
    const candidate = raw.mode ?? raw.name ?? raw.kind ?? raw.type;
    if (typeof candidate === 'string') {
      return candidate.trim().toLowerCase();
    }
  }
  return '';
}

function hasExplicitPaidIntent(input: Record<string, unknown>): boolean {
  const keys = Object.keys(input);
  for (const key of keys) {
    if (key === 'targetContract' || key === 'mode' || key === 'budgetUsd') {
      continue;
    }
    const lowerKey = key.toLowerCase();
    const value = input[key];
    if (lowerKey.includes('paid') || lowerKey.includes('live')) {
      if (value === true) {
        return true;
      }
      const numeric = toFiniteNumber(value);
      if (numeric !== null && numeric > 0) {
        return true;
      }
      if (typeof value === 'string') {
        const text = value.trim().toLowerCase();
        if (text === 'true' || text === 'yes' || text === 'paid' || text === 'live' || text === '1') {
          return true;
        }
      }
    }
    if ((lowerKey.includes('fake') || lowerKey === 'offline') && value === false) {
      return true;
    }
    if (lowerKey === 'intent' || lowerKey === 'action' || lowerKey === 'calltype') {
      if (typeof value === 'string') {
        const text = value.toLowerCase();
        if (text.includes('paid') || text.includes('live')) {
          return true;
        }
      }
    }
  }
  return false;
}

export async function executePrepareEnv(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    fail('MOCK_GUARD_VIOLATION', 'MOCK_GUARD_VIOLATION: missing input object');
  }
  const targetContract = input.targetContract;
  const contractOk =
    (typeof targetContract === 'string' && targetContract.trim() !== '') ||
    (isRecord(targetContract) && Object.keys(targetContract).length > 0) ||
    (Array.isArray(targetContract) && targetContract.length > 0);
  if (!contractOk) {
    fail('MOCK_GUARD_VIOLATION', 'MOCK_GUARD_VIOLATION: missing input targetContract');
  }
  const modeText = modeTextOf(input.mode);
  if (modeText === '') {
    fail('MOCK_GUARD_VIOLATION', 'MOCK_GUARD_VIOLATION: missing input mode');
  }
  const tokens = modeText.split(/[^a-z0-9]+/).filter(Boolean);
  const hasMockWord = modeText.includes('mock') || tokens.includes('offline') || tokens.includes('fake') || tokens.includes('fakes');
  const hasLiveWord = tokens.includes('ai') || tokens.includes('live') || tokens.includes('online') || tokens.includes('paid') || modeText.includes('live') || modeText.includes('paid');
  if (hasMockWord && hasLiveWord) {
    fail('MOCK_GUARD_VIOLATION', 'MOCK_GUARD_VIOLATION: mock mode refuses live or paid calls, fakes only, 0 paid calls');
  }
  if (!hasMockWord && !hasLiveWord) {
    fail('MOCK_GUARD_VIOLATION', 'MOCK_GUARD_VIOLATION: unsupported mode, expected mock or ai');
  }
  const isMock = hasMockWord;
  let budgetValue = toFiniteNumber(input.budgetUsd);
  if (budgetValue === null && isRecord(input.budget)) {
    budgetValue = toFiniteNumber(input.budget.budgetUsd) ?? toFiniteNumber(input.budget.amount) ?? toFiniteNumber(input.budget.usd) ?? toFiniteNumber(input.budget.value);
  }
  if (budgetValue === null && typeof input.budget === 'number') {
    budgetValue = toFiniteNumber(input.budget);
  }
  if (isMock) {
    if (hasExplicitPaidIntent(input)) {
      fail('MOCK_GUARD_VIOLATION', 'MOCK_GUARD_VIOLATION: mock mode refuses paid calls, fakes only, 0 paid calls');
    }
    if (budgetValue !== null && budgetValue > 0) {
      fail('MOCK_GUARD_VIOLATION', 'MOCK_GUARD_VIOLATION: mock mode with positive budgetUsd requests paid spend, fakes only, 0 paid calls');
    }
  }
  if (budgetValue === null) {
    fail('BUDGET_CAP_EXCEEDED', 'BUDGET_CAP_EXCEEDED: missing or invalid input budgetUsd');
  }
  const authorizedUsd = budgetValue as number;
  if (authorizedUsd < 0 || authorizedUsd > MAX_RUN_USD) {
    fail('BUDGET_CAP_EXCEEDED', 'BUDGET_CAP_EXCEEDED: budgetUsd exceeds budget.maxRunUsd cap of 1');
  }
  if (isRecord(input.budget)) {
    const nestedCap = toFiniteNumber(input.budget.maxRunUsd);
    if (nestedCap !== null && nestedCap > MAX_RUN_USD) {
      fail('BUDGET_CAP_EXCEEDED', 'BUDGET_CAP_EXCEEDED: budget.maxRunUsd exceeds cap of 1');
    }
  }
  const topCap = toFiniteNumber(input.maxRunUsd);
  if (topCap !== null && topCap > MAX_RUN_USD) {
    fail('BUDGET_CAP_EXCEEDED', 'BUDGET_CAP_EXCEEDED: maxRunUsd exceeds cap of 1');
  }
  if (isMock) {
    const environmentGuard: Record<string, unknown> = {
      mode: '--mock',
      offline: true,
      fakesOnly: true,
      useFakesOnly: true,
      paidCallsAllowed: false,
      maxPaidCalls: 0,
      paidCalls: 0,
      paidCallCount: 0,
      liveCallsAllowed: false,
      enforcement: '0 paid calls, fakes only'
    };
    const budgetLedger: Record<string, unknown> = {
      budgetUsd: 0,
      authorizedUsd: 0,
      maxRunUsd: MAX_RUN_USD,
      capUsd: MAX_RUN_USD,
      spentUsd: 0,
      remainingUsd: 0,
      paidCalls: 0,
      paidCallCount: 0,
      currency: 'USD',
      fakesOnly: true,
      modelLadder: [],
      models: [],
      ladder: [],
      budget: {
        maxRunUsd: MAX_RUN_USD,
        capUsd: MAX_RUN_USD,
        budgetUsd: 0,
        authorizedUsd: 0,
        spentUsd: 0,
        remainingUsd: 0
      },
      enforcement: '0 paid calls, fakes only'
    };
    return { environmentGuard, budgetLedger };
  }
  const environmentGuard: Record<string, unknown> = {
    mode: '--ai',
    offline: false,
    fakesOnly: false,
    useFakesOnly: false,
    paidCallsAllowed: true,
    paidCalls: 0,
    paidCallCount: 0,
    liveCallsAllowed: true,
    enforcement: 'live calls only within budget ledger cap'
  };
  const budgetLedger: Record<string, unknown> = {
    budgetUsd: authorizedUsd,
    authorizedUsd,
    maxRunUsd: MAX_RUN_USD,
    capUsd: MAX_RUN_USD,
    spentUsd: 0,
    remainingUsd: authorizedUsd,
    paidCalls: 0,
    paidCallCount: 0,
    currency: 'USD',
    fakesOnly: false,
    modelLadder: [...MODEL_LADDER],
    models: [...MODEL_LADDER],
    ladder: [...MODEL_LADDER],
    primaryModel: MODEL_LADDER[0] ?? 'muse-ember-1.1',
    fallbackModels: MODEL_LADDER.slice(1),
    budget: {
      maxRunUsd: MAX_RUN_USD,
      capUsd: MAX_RUN_USD,
      budgetUsd: authorizedUsd,
      authorizedUsd,
      spentUsd: 0,
      remainingUsd: authorizedUsd
    },
    enforcement: 'live calls only within budget ledger cap'
  };
  return { environmentGuard, budgetLedger };
}
