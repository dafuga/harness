function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function toNum(v: unknown): number | undefined {
  if (typeof v === 'number' && isFinite(v) && v >= 0) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (isFinite(n) && n >= 0) return n;
  }
  return undefined;
}

function pickCost(r: Record<string, unknown>): number | undefined {
  const keys = ['cost_usd', 'costUsd', 'total_cost', 'totalCost', 'cost', 'usd'];
  for (const k of keys) {
    if (!(k in r)) continue;
    const v = r[k];
    const n = toNum(v);
    if (n !== undefined) return n;
    if (isObj(v)) {
      for (const kk of ['total_usd', 'total', 'usd', 'cost_usd', 'amount']) {
        const m = toNum(v[kk]);
        if (m !== undefined) return m;
      }
    }
  }
  return undefined;
}

function pickCount(r: Record<string, unknown>, keys: string[]): number | undefined {
  for (const k of keys) {
    if (!(k in r)) continue;
    const v = r[k];
    if (Array.isArray(v)) return v.length;
    const n = toNum(v);
    if (n !== undefined) return Math.floor(n);
  }
  return undefined;
}

const RECEIPT_KEYS = [
  'cost_usd', 'costUsd', 'total_cost', 'totalCost', 'cost',
  'model_calls', 'modelCalls', 'calls', 'fix_rounds', 'fixRounds',
];

function fail(code: string, message: string): Error {
  const e = new Error(message) as Error & { code: string };
  e.code = code;
  return e;
}

export async function executeWriteReceipt(
  input: Record<string, unknown>,
  deps: { fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> },
): Promise<Record<string, unknown>> {
  let raw: unknown = input ? input['step-receipts'] : undefined;

  if (raw === undefined || raw === null) {
    throw fail('STEP_RECEIPTS_MISSING', 'step-receipts is missing');
  }
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      throw fail('STEP_RECEIPTS_MALFORMED', 'step-receipts is not valid JSON');
    }
  }
  if (!Array.isArray(raw) && !isObj(raw)) {
    throw fail('STEP_RECEIPTS_MALFORMED', 'step-receipts must be an array or object');
  }

  const failures: string[] = [];
  let entries: Array<[string, unknown]> = [];
  if (Array.isArray(raw)) {
    entries = raw.map((e, i) => [String(i), e] as [string, unknown]);
  } else {
    const obj = raw as Record<string, unknown>;
    const container = obj['steps'] ?? obj['receipts'];
    if (Array.isArray(container)) {
      entries = container.map((e, i) => [String(i), e] as [string, unknown]);
    } else if (isObj(container)) {
      entries = Object.keys(container).map((k) => [k, container[k]] as [string, unknown]);
    } else if (RECEIPT_KEYS.some((k) => k in obj)) {
      entries = [['0', obj]];
    } else {
      entries = Object.keys(obj).map((k) => [k, obj[k]] as [string, unknown]);
    }
  }

  let cost = 0;
  let modelCalls = 0;
  let fixRounds = 0;
  const steps: Array<Record<string, unknown>> = [];

  for (const [name, entry] of entries) {
    if (!isObj(entry)) {
      failures.push('step receipt ' + name + ' is malformed');
      continue;
    }
    const c = pickCost(entry) ?? 0;
    const m = pickCount(entry, ['model_calls', 'modelCalls', 'calls']) ?? 0;
    const f = pickCount(entry, ['fix_rounds', 'fixRounds', 'fix_round', 'fixes']) ?? 0;
    cost += c;
    modelCalls += m;
    fixRounds += f;
    const stepName =
      typeof entry['step'] === 'string' ? (entry['step'] as string) :
      typeof entry['id'] === 'string' ? (entry['id'] as string) :
      typeof entry['name'] === 'string' ? (entry['name'] as string) : name;
    steps.push({ step: stepName, cost_usd: c, model_calls: m, fix_rounds: f });
  }

  cost = Math.round(cost * 1e8) / 1e8;

  const receipt: Record<string, unknown> = {
    cost_usd: cost,
    model_calls: modelCalls,
    fix_rounds: fixRounds,
    steps_counted: steps.length,
    steps,
    partial: failures.length > 0,
    failures,
  };

  await deps.fs('write-design-dir', {
    path: 'receipt.json',
    content: JSON.stringify(receipt, null, 2),
  });

  return { 'receipt.json': receipt };
}
