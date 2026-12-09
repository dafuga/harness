function toNum(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return null;
}

function isPlain(v: unknown): v is Record<string, any> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function pickCost(r: Record<string, any>): number {
  const keys = ['costUsd', 'cost_usd', 'usd', 'cost', 'totalCost', 'total_cost'];
  for (const k of keys) {
    const v = r[k];
    const n = toNum(v);
    if (n !== null) return n;
    if (isPlain(v)) {
      for (const kk of ['usd', 'total', 'totalUsd', 'total_usd', 'costUsd', 'cost_usd', 'amount']) {
        const nn = toNum(v[kk]);
        if (nn !== null) return nn;
      }
    }
  }
  return 0;
}

function pickCount(r: Record<string, any>, keys: string[]): number {
  for (const k of keys) {
    const v = r[k];
    const n = toNum(v);
    if (n !== null) return n;
    if (Array.isArray(v)) return v.length;
  }
  return 0;
}

function fail(code: string, message: string): never {
  const e: any = new Error(message);
  e.code = code;
  throw e;
}

function normalize(raw: unknown): Array<{ id: string | null; index: number; r: unknown }> {
  let value: unknown = raw;
  if (value === undefined || value === null) fail('INVALID_INPUT', 'step-receipts not provided');
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch (e) {
      fail('INVALID_INPUT', 'step-receipts is unreadable: not valid JSON');
    }
  }
  if (Array.isArray(value)) return value.map((r, i) => ({ id: null, index: i, r }));
  if (isPlain(value)) {
    for (const k of ['receipts', 'steps', 'stepReceipts']) {
      const inner = (value as any)[k];
      if (Array.isArray(inner)) return inner.map((r: unknown, i: number) => ({ id: null, index: i, r }));
      if (isPlain(inner)) {
        return Object.keys(inner).map((id, i) => ({ id, index: i, r: inner[id] }));
      }
    }
    const obj = value as Record<string, unknown>;
    return Object.keys(obj).map((id, i) => ({ id, index: i, r: obj[id] }));
  }
  return fail('INVALID_INPUT', 'step-receipts must be an array or object');
}

export async function executeWriteReceipt(
  input: Record<string, unknown>,
  deps: { fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> },
): Promise<Record<string, unknown>> {
  const src: Record<string, unknown> = isPlain(input) ? input : {};
  const entries = normalize(src['step-receipts']);

  const failures: Array<{ code: string; message: string }> = [];
  let cost = 0;
  let modelCalls = 0;
  let fixRounds = 0;
  const steps: Array<Record<string, unknown>> = [];

  for (const e of entries) {
    if (!isPlain(e.r)) {
      failures.push({
        code: 'STEP_RECEIPT_MALFORMED',
        message: 'step receipt ' + (e.id !== null ? e.id : '#' + e.index) + ' is not an object',
      });
      continue;
    }
    const r = e.r as Record<string, any>;
    const c = pickCost(r);
    const m = pickCount(r, ['modelCalls', 'model_calls', 'calls', 'llmCalls']);
    const f = pickCount(r, ['fixRounds', 'fix_rounds', 'fixes', 'rounds']);
    cost += c;
    modelCalls += m;
    fixRounds += f;
    const id =
      e.id !== null ? e.id : typeof r.id === 'string' ? r.id : typeof r.step === 'string' ? r.step : 'step-' + e.index;
    const step: Record<string, unknown> = { id, cost_usd: c, model_calls: m, fix_rounds: f };
    if (typeof r.status === 'string') step.status = r.status;
    steps.push(step);
  }

  const receipt = {
    cost_usd: Math.round(cost * 1e6) / 1e6,
    model_calls: modelCalls,
    fix_rounds: fixRounds,
    step_count: steps.length,
    steps,
    partial: failures.length > 0,
    failures,
  };

  try {
    await deps.fs('write-design-dir', {
      path: 'receipt.json',
      content: JSON.stringify(receipt, null, 2),
    });
  } catch (err: any) {
    if (err && typeof err === 'object' && typeof err.code === 'string') throw err;
    fail('WRITE_FAILED', 'receipt.json write failed: ' + (err && err.message ? err.message : String(err)));
  }

  return { 'receipt.json': receipt };
}