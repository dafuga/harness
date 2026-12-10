const BUDGET_CAP_USD = 100;

function failWith(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizedKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function lookupByNormalized(input: Record<string, unknown>, names: string[]): unknown {
  for (const name of names) {
    for (const key of Object.keys(input)) {
      if (normalizedKey(key) === name) {
        return input[key];
      }
    }
  }
  return undefined;
}

function isFalseyString(value: string): boolean {
  const t = value.trim().toLowerCase();
  return t === '' || t === '0' || t === 'false' || t === 'no' || t === 'n' || t === 'off' || t === 'none' || t === 'null';
}

function flagIsOn(value: unknown): boolean {
  if (value === true) {
    return true;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) && value !== 0;
  }
  if (typeof value === 'string') {
    return !isFalseyString(value);
  }
  if (Array.isArray(value)) {
    return value.some((item) => flagIsOn(item));
  }
  return false;
}

function mockIsActive(input: Record<string, unknown>): boolean {
  for (const key of Object.keys(input)) {
    const nk = normalizedKey(key);
    const value = input[key];
    if (nk.startsWith('mockup')) {
      continue;
    }
    if (nk.includes('mock') && !nk.startsWith('nomock') && !nk.startsWith('unmock')) {
      if (flagIsOn(value)) {
        return true;
      }
      if (typeof value === 'string' && value.toLowerCase().includes('--mock')) {
        return true;
      }
    }
    if (['argv', 'args', 'cliargs', 'commandline', 'cmdline'].includes(nk)) {
      if (typeof value === 'string' && value.toLowerCase().includes('--mock')) {
        return true;
      }
      if (Array.isArray(value) && value.some((item) => typeof item === 'string' && item.toLowerCase().includes('--mock'))) {
        return true;
      }
    }
    if ((nk === 'env' || nk === 'environment') && isRecord(value)) {
      for (const nestedKey of Object.keys(value)) {
        const nn = normalizedKey(nestedKey);
        if (nn.includes('mock') && !nn.startsWith('mockup') && flagIsOn(value[nestedKey])) {
          return true;
        }
      }
    }
    if (typeof value === 'string') {
      const lv = value.toLowerCase();
      const envText = lv.includes('harness_build_mock=1') || lv.includes('harness-build-mock=1');
      const envKey = nk.includes('env') || nk.includes('mock') || nk.includes('harness') || nk.includes('arg') || nk.includes('flag') || nk.includes('cli');
      if (envText && envKey) {
        return true;
      }
    }
  }
  return false;
}

function paidCallIsRequested(input: Record<string, unknown>): boolean {
  function scan(record: Record<string, unknown>, depth: number): boolean {
    if (depth > 3) {
      return false;
    }
    for (const key of Object.keys(record)) {
      const nk = normalizedKey(key);
      const value = record[key];
      if (!nk.startsWith('unpaid') && !nk.startsWith('nonpaid')) {
        const amountKey = nk.includes('amount') || nk.includes('usd') || nk.includes('cost') || nk.includes('price') || nk.includes('total');
        const providerKey = nk.includes('providercall') || nk.includes('modelcall') || nk.includes('callprovider') || nk.includes('callmodel') || nk.includes('externalcall') || nk.includes('invokeprovider') || nk.includes('invokemodel');
        if ((nk.includes('paid') || nk.includes('payment')) && !amountKey) {
          if (flagIsOn(value)) {
            return true;
          }
        } else if (providerKey) {
          if (flagIsOn(value)) {
            return true;
          }
        }
      }
      if (['action', 'operation', 'intent', 'calltype', 'requesttype', 'mode', 'kind', 'target', 'command'].includes(nk)) {
        if (typeof value === 'string') {
          const lv = value.toLowerCase();
          if (lv.includes('paid') || lv.includes('provider-call') || lv.includes('model-call')) {
            return true;
          }
        }
      }
      if (isRecord(value) && scan(value, depth + 1)) {
        return true;
      }
      if (Array.isArray(value)) {
        for (const item of value) {
          if (isRecord(item) && scan(item, depth + 1)) {
            return true;
          }
        }
      }
    }
    return false;
  }
  return scan(input, 0);
}

function parseName(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 255) {
    return null;
  }
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if (code < 32 || code === 127) {
      return null;
    }
  }
  return trimmed;
}

function parseBudget(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string') {
    let t = value.trim();
    if (t.length === 0) {
      return null;
    }
    if (t.startsWith('$')) {
      t = t.slice(1).trim();
    }
    const lower = t.toLowerCase();
    if (lower.endsWith('usd')) {
      t = t.slice(0, -3).trim();
    }
    t = t.replace(/,/g, '');
    if (t.length === 0) {
      return null;
    }
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

export async function executeValidateRequest(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    return failWith('INVALID_REQUEST', 'input must be an object');
  }
  const pageName = parseName(lookupByNormalized(input, ['pagename', 'page']));
  if (pageName === null) {
    return failWith('INVALID_REQUEST', 'page-name is missing or invalid');
  }
  const canvasName = parseName(lookupByNormalized(input, ['canvasname', 'canvas']));
  if (canvasName === null) {
    return failWith('INVALID_REQUEST', 'canvas-name is missing or invalid');
  }
  const budget = parseBudget(lookupByNormalized(input, ['budgetusd', 'budget']));
  if (budget === null) {
    return failWith('INVALID_REQUEST', 'budget-usd is missing or invalid');
  }
  const mock = mockIsActive(input);
  if (budget < 0) {
    return failWith('INVALID_REQUEST', 'budget-usd must not be negative');
  }
  if (budget === 0 && !mock) {
    return failWith('INVALID_REQUEST', 'budget-usd must be greater than zero');
  }
  if (budget > BUDGET_CAP_USD) {
    return failWith('BUDGET_CAP_HIT', 'budget-usd exceeds the permitted cap');
  }
  if (mock && paidCallIsRequested(input)) {
    return failWith('PAID_CALL_REFUSED_IN_MOCK', 'paid call refused while mock is active');
  }
  return {
    'validated-request': {
      'page-name': pageName,
      'canvas-name': canvasName,
      'budget-usd': budget,
      'mock': mock,
    },
  };
}
