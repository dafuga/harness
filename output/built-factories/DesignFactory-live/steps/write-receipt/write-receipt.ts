function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function fail(message: string, code: string): never {
  const e = new Error(message) as Error & { code: string };
  e.code = code;
  throw e;
}

function pick(r: Record<string, unknown>, keys: string[]): unknown {
  for (const k of keys) {
    if (r[k] !== undefined && r[k] !== null) return r[k];
  }
  return undefined;
}

function toNum(v: unknown): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "string") {
    const n = Number(v.replace(/^\$/, ""));
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function costOf(r: Record<string, unknown>): number {
  const v = pick(r, ["cost_usd", "costUsd", "cost", "usd", "total_cost", "totalCost"]);
  if (isObj(v)) {
    return toNum(pick(v, ["total", "usd", "cost_usd", "costUsd", "amount"]));
  }
  return toNum(v);
}

function countOf(v: unknown): number {
  if (Array.isArray(v)) return v.length;
  return Math.max(0, Math.trunc(toNum(v)));
}

function callsOf(r: Record<string, unknown>): number {
  return countOf(pick(r, ["model_calls", "modelCalls", "llm_calls", "llmCalls", "calls"]));
}

function fixesOf(r: Record<string, unknown>): number {
  return countOf(pick(r, ["fix_rounds", "fixRounds", "fix_round", "fixes", "rounds"]));
}

export async function executeWriteReceipt(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const CODE = "INVALID_STEP_RECEIPTS";
  if (!isObj(input)) fail("input must be an object", CODE);
  let raw: unknown = input["step-receipts"];

  if (raw === undefined || raw === null) {
    fail("step-receipts is required but missing", CODE);
  }

  if (typeof raw === "string") {
    if (raw.trim() === "") fail("step-receipts is empty", CODE);
    try {
      raw = JSON.parse(raw);
    } catch {
      fail("step-receipts unreadable: not valid JSON", CODE);
    }
  }

  const entries: Array<[string, unknown]> = [];
  if (Array.isArray(raw)) {
    raw.forEach((item, i) => entries.push([String(i), item]));
  } else if (isObj(raw)) {
    const inner = pick(raw, ["receipts", "steps", "stepReceipts", "step_receipts"]);
    if (Array.isArray(inner)) {
      inner.forEach((item, i) => entries.push([String(i), item]));
    } else if (isObj(inner)) {
      for (const k of Object.keys(inner)) entries.push([k, inner[k]]);
    } else {
      for (const k of Object.keys(raw)) entries.push([k, (raw as Record<string, unknown>)[k]]);
    }
  } else {
    fail("step-receipts malformed: expected array or object", CODE);
  }

  const steps: Array<Record<string, unknown>> = [];
  let totalCost = 0;
  let totalCalls = 0;
  let totalFixes = 0;

  for (const [key, item] of entries) {
    if (!isObj(item)) {
      fail("step receipt " + key + " malformed: not an object", CODE);
    }
    const cost = costOf(item);
    const calls = callsOf(item);
    const fixes = fixesOf(item);
    totalCost += cost;
    totalCalls += calls;
    totalFixes += fixes;
    const idRaw = pick(item, ["step", "stepId", "step_id", "id", "name"]);
    steps.push({
      step: idRaw !== undefined ? String(idRaw) : key,
      cost_usd: cost,
      model_calls: calls,
      fix_rounds: fixes,
    });
  }

  const receipt: Record<string, unknown> = {
    status: "complete",
    total_cost_usd: Math.round(totalCost * 1e8) / 1e8,
    total_model_calls: totalCalls,
    total_fix_rounds: totalFixes,
    step_count: steps.length,
    steps,
  };

  return { "receipt.json": receipt };
}