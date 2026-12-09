type Obj = Record<string, unknown>;

function fail(code: string, message: string): Error {
  const e = new Error(message) as Error & { code?: string };
  e.code = code;
  return e;
}

function toNumber(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return undefined;
}

function pickNumber(obj: Obj, keys: string[]): number | undefined {
  for (const k of keys) {
    const n = toNumber(obj[k]);
    if (n !== undefined) return n;
  }
  return undefined;
}

function readCost(r: Obj): number | undefined {
  const direct = pickNumber(r, ["cost_usd", "costUsd", "cost", "usd", "total_cost", "totalCost"]);
  if (direct !== undefined) return direct;
  const c = r.cost;
  if (c && typeof c === "object" && !Array.isArray(c)) {
    return pickNumber(c as Obj, ["usd", "total", "amount", "cost_usd", "costUsd"]);
  }
  return undefined;
}

function readCalls(r: Obj): number | undefined {
  const n = pickNumber(r, ["model_calls", "modelCalls", "calls", "call_count", "callCount"]);
  if (n !== undefined) return n;
  for (const k of ["model_calls", "modelCalls", "calls"]) {
    const v = r[k];
    if (Array.isArray(v)) return v.length;
  }
  return undefined;
}

function readFixRounds(r: Obj): number | undefined {
  return pickNumber(r, ["fix_rounds", "fixRounds", "fixes", "rounds"]);
}

function normalize(raw: unknown): Array<[string, unknown]> {
  let value: unknown = raw;
  if (value === undefined || value === null) {
    throw fail("INVALID_INPUT", "step-receipts is missing");
  }
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch (_e) {
      throw fail("INVALID_INPUT", "step-receipts is not valid JSON");
    }
  }
  if (Array.isArray(value)) return value.map((v, i) => ["step-" + (i + 1), v] as [string, unknown]);
  if (value && typeof value === "object") {
    const o = value as Obj;
    if (Array.isArray(o.steps)) return (o.steps as unknown[]).map((v, i) => ["step-" + (i + 1), v] as [string, unknown]);
    if (Array.isArray(o.receipts)) return (o.receipts as unknown[]).map((v, i) => ["step-" + (i + 1), v] as [string, unknown]);
    return Object.keys(o).map((k) => [k, o[k]] as [string, unknown]);
  }
  throw fail("INVALID_INPUT", "step-receipts is malformed");
}

export async function executeWriteReceipt(
  input: Record<string, unknown>,
  deps: { fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }
): Promise<Record<string, unknown>> {
  const entries = normalize(input ? input["step-receipts"] : undefined);

  let totalCost = 0;
  let totalCalls = 0;
  let totalFixRounds = 0;
  const steps: Obj[] = [];

  for (const [key, rv] of entries) {
    if (!rv || typeof rv !== "object" || Array.isArray(rv)) {
      throw fail("INVALID_INPUT", "step receipt '" + key + "' is malformed");
    }
    const r = rv as Obj;
    const cost = readCost(r);
    const calls = readCalls(r);
    const fixRounds = readFixRounds(r);
    const name =
      typeof r.step === "string" ? r.step : typeof r.id === "string" ? r.id : typeof r.name === "string" ? r.name : key;
    totalCost += cost || 0;
    totalCalls += calls || 0;
    totalFixRounds += fixRounds || 0;
    steps.push({
      step: name,
      status: typeof r.status === "string" ? r.status : null,
      cost_usd: cost === undefined ? 0 : cost,
      model_calls: calls === undefined ? 0 : calls,
      fix_rounds: fixRounds === undefined ? 0 : fixRounds,
    });
  }

  const receipt: Obj = {
    cost_usd: Math.round(totalCost * 1e6) / 1e6,
    model_calls: totalCalls,
    fix_rounds: totalFixRounds,
    steps_counted: steps.length,
    steps,
  };

  await deps.fs("write-design-dir", {
    path: "receipt.json",
    content: JSON.stringify(receipt, null, 2) + "\n",
  });

  return { "receipt.json": receipt };
}