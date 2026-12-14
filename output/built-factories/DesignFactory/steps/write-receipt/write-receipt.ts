type Rec = Record<string, unknown>;

function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}

function toNum(v: unknown): number {
  if (typeof v === "number" && isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && isFinite(Number(v))) return Number(v);
  return 0;
}

function pick(obj: Rec, keys: string[]): unknown {
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null) return obj[k];
  }
  return undefined;
}

function isObj(v: unknown): v is Rec {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function costOf(r: Rec): number {
  let c = pick(r, ["cost_usd", "costUsd", "cost", "usd"]);
  if (isObj(c)) {
    c = pick(c, ["usd", "total", "total_usd", "totalUsd", "amount"]);
  }
  return toNum(c);
}

function normalize(raw: unknown): unknown[] {
  let value: unknown = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch (e) {
      fail("MALFORMED_STEP_RECEIPTS", "step-receipts is not valid JSON");
    }
  }
  if (Array.isArray(value)) return value;
  if (isObj(value)) {
    if (Array.isArray(value.steps)) return value.steps as unknown[];
    if (Array.isArray(value.receipts)) return value.receipts as unknown[];
    const steps: unknown[] = [];
    for (const k of Object.keys(value)) {
      const v = value[k];
      if (!isObj(v)) fail("MALFORMED_STEP_RECEIPTS", "step receipt '" + k + "' is malformed");
      steps.push(Object.assign({ step: k }, v));
    }
    return steps;
  }
  return fail("MALFORMED_STEP_RECEIPTS", "step-receipts is malformed");
}

export async function executeWriteReceipt(
  input: Record<string, unknown>,
  deps: { fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }
): Promise<Record<string, unknown>> {
  if (!input || typeof input !== "object" || input["step-receipts"] === undefined || input["step-receipts"] === null) {
    fail("MISSING_INPUT", "step-receipts is required");
  }
  const list = normalize(input["step-receipts"]);
  const steps: Rec[] = [];
  let totalCost = 0;
  let modelCalls = 0;
  let fixRounds = 0;
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (!isObj(r)) {
      fail("MALFORMED_STEP_RECEIPTS", "step receipt " + i + " is malformed");
    }
    const rec = r as Rec;
    const cost = costOf(rec);
    const calls = toNum(pick(rec, ["model_calls", "modelCalls", "calls"]));
    const fixes = toNum(pick(rec, ["fix_rounds", "fixRounds", "fixes"]));
    totalCost += cost;
    modelCalls += calls;
    fixRounds += fixes;
    const id = pick(rec, ["step", "id", "unit", "name"]);
    steps.push({
      step: id === undefined ? "step-" + i : String(id),
      cost_usd: cost,
      model_calls: calls,
      fix_rounds: fixes,
    });
  }
  const receipt = {
    cost_usd: Math.round(totalCost * 1e6) / 1e6,
    model_calls: modelCalls,
    fix_rounds: fixRounds,
    steps_counted: steps.length,
    steps: steps,
  };
  await deps.fs("write-design-dir", {
    path: "receipt.json",
    content: JSON.stringify(receipt, null, 2),
  });
  return { "receipt.json": receipt };
}