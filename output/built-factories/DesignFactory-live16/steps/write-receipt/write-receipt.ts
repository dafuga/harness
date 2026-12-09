function fail(code, message) {
  const e = new Error(message);
  e.code = code;
  return e;
}

function isObj(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function num(v) {
  if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) && Number(v) >= 0) return Number(v);
  return null;
}

function pick(entry, keys) {
  for (const k of keys) {
    if (entry[k] !== undefined && entry[k] !== null) return entry[k];
  }
  return undefined;
}

function readCost(entry) {
  let v = pick(entry, ['cost_usd', 'costUsd', 'cost', 'usd']);
  if (isObj(v)) v = pick(v, ['usd', 'total_usd', 'total', 'amount']);
  if (v === undefined) return 0;
  const n = num(v);
  if (n === null) throw fail('STEP_RECEIPTS_MALFORMED', 'step receipt has an invalid cost');
  return n;
}

function readCalls(entry) {
  const v = pick(entry, ['model_calls', 'modelCalls', 'calls']);
  if (v === undefined) return 0;
  if (Array.isArray(v)) return v.length;
  const n = num(v);
  if (n === null) throw fail('STEP_RECEIPTS_MALFORMED', 'step receipt has an invalid model call count');
  return n;
}

function readFix(entry) {
  const v = pick(entry, ['fix_rounds', 'fixRounds', 'fixes']);
  if (v === undefined) return 0;
  const n = num(v);
  if (n === null) throw fail('STEP_RECEIPTS_MALFORMED', 'step receipt has an invalid fix round count');
  return n;
}

function normalize(raw) {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch (e) {
      throw fail('STEP_RECEIPTS_MALFORMED', 'step-receipts is not readable JSON');
    }
  }
  if (Array.isArray(value)) {
    return value.map((entry, i) => {
      if (!isObj(entry)) throw fail('STEP_RECEIPTS_MALFORMED', 'step receipt ' + i + ' is not an object');
      return { step: typeof entry.step === 'string' ? entry.step : (typeof entry.id === 'string' ? entry.id : 'step-' + i), entry };
    });
  }
  if (isObj(value)) {
    return Object.keys(value).map((k) => {
      if (!isObj(value[k])) throw fail('STEP_RECEIPTS_MALFORMED', 'step receipt ' + k + ' is not an object');
      return { step: k, entry: value[k] };
    });
  }
  throw fail('STEP_RECEIPTS_MALFORMED', 'step-receipts must be an array or object');
}

export async function executeWriteReceipt(input, deps) {
  if (!isObj(input) || input['step-receipts'] === undefined || input['step-receipts'] === null) {
    throw fail('STEP_RECEIPTS_MISSING', 'step-receipts is required');
  }
  const steps = normalize(input['step-receipts']);

  let cost = 0;
  let calls = 0;
  let fixes = 0;
  const summaries = [];
  for (const s of steps) {
    const c = readCost(s.entry);
    const m = readCalls(s.entry);
    const f = readFix(s.entry);
    cost += c;
    calls += m;
    fixes += f;
    summaries.push({ step: s.step, cost_usd: c, model_calls: m, fix_rounds: f });
  }
  cost = Math.round(cost * 1e6) / 1e6;

  const receipt = {
    cost: { total_usd: cost },
    model_calls: calls,
    fix_rounds: fixes,
    step_count: steps.length,
    steps: summaries,
  };

  const reply = await deps.fs('write-design-dir', {
    path: 'receipt.json',
    content: JSON.stringify(receipt, null, 2),
  });
  if (isObj(reply) && reply.ok === false) {
    throw fail('WRITE_FAILED', 'receipt.json could not be written');
  }

  return { 'receipt.json': receipt };
}
