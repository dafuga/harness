const BUDGET_CAP_USD = 100;
const MAX_NAME_LENGTH = 80;
const NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 _.-]*$/;

type CodedError = Error & { code: string };

function codedError(code: string, message: string): CodedError {
  const error = new Error(message) as CodedError;
  error.code = code;
  return error;
}

function invalidRequest(message: string): CodedError {
  return codedError('INVALID_REQUEST', message);
}

function flagValueOn(value: unknown): boolean {
  if (value === true || value === 1) {
    return true;
  }
  if (typeof value === 'string') {
    const text = value.trim().toLowerCase();
    return text === 'true' || text === '1' || text === 'yes' || text === 'on' || text === '--mock';
  }
  return false;
}

function normalizedKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function parseName(value: unknown, field: string): string {
  if (typeof value !== 'string') {
    throw invalidRequest(field + ' is missing or invalid');
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_NAME_LENGTH || !NAME_PATTERN.test(trimmed)) {
    throw invalidRequest(field + ' is missing or invalid');
  }
  return trimmed;
}

function parseBudget(value: unknown): number {
  let amount: number;
  if (typeof value === 'number') {
    amount = value;
  } else if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') {
      throw invalidRequest('budget-usd is missing or invalid');
    }
    amount = Number(trimmed);
  } else {
    throw invalidRequest('budget-usd is missing or invalid');
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    throw invalidRequest('budget-usd is missing or invalid');
  }
  if (amount > BUDGET_CAP_USD) {
    throw codedError('BUDGET_CAP_HIT', 'budget-usd exceeds the permitted budget cap');
  }
  return amount;
}

function parseMockField(value: unknown): boolean {
  if (value === undefined) {
    return false;
  }
  if (value === true || value === false) {
    return value;
  }
  if (value === 1 || value === 0) {
    return value === 1;
  }
  if (typeof value === 'string') {
    const text = value.trim().toLowerCase();
    if (text === 'true' || text === '1' || text === 'yes' || text === 'on' || text === '--mock' || text === 'mock') {
      return true;
    }
    if (text === 'false' || text === '0' || text === 'no' || text === 'off' || text === '') {
      return false;
    }
    throw invalidRequest('mock must be a boolean switch');
  }
  throw invalidRequest('mock must be a boolean switch');
}

function mockAliasActive(input: Record<string, unknown>): boolean {
  if (flagValueOn(input['--mock'])) {
    return true;
  }
  for (const key of Object.keys(input)) {
    const normalized = normalizedKey(key);
    if ((normalized === 'harnessbuildmock' || normalized === 'mockactive') && flagValueOn(input[key])) {
      return true;
    }
  }
  return false;
}

function paidCallNeeded(input: Record<string, unknown>): boolean {
  for (const key of Object.keys(input)) {
    const normalized = normalizedKey(key);
    if (normalized.includes('paidcall') || normalized === 'paid') {
      const value: unknown = input[key];
      if (flagValueOn(value)) {
        return true;
      }
      if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
        return true;
      }
    }
  }
  return false;
}

function firstValue(input: Record<string, unknown>, names: string[]): unknown {
  for (const name of names) {
    if (input[name] !== undefined) {
      return input[name];
    }
  }
  return undefined;
}

export async function executeValidateRequest(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw invalidRequest('input must be an object with page-name, canvas-name, budget-usd, and mock');
  }
  const pageName = parseName(firstValue(input, ['page-name', 'pageName', 'page_name']), 'page-name');
  const canvasName = parseName(firstValue(input, ['canvas-name', 'canvasName', 'canvas_name']), 'canvas-name');
  const budgetUsd = parseBudget(firstValue(input, ['budget-usd', 'budgetUsd', 'budget_usd', 'budgetUSD']));
  const mockSwitch = parseMockField(input['mock']);
  const mockActive = mockSwitch || mockAliasActive(input);
  if (mockActive && paidCallNeeded(input)) {
    throw codedError('PAID_CALL_REFUSED_IN_MOCK', 'paid call refused while mock switch is active');
  }
  return {
    'validated-request': {
      'page-name': pageName,
      'canvas-name': canvasName,
      'budget-usd': budgetUsd,
      'mock': mockActive
    }
  };
}
