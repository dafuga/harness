function num(v: unknown): number {
  if (typeof v === "number" && Number.isFinite(v) && v >= 0) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return 0;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function firstDefined(obj: Record<string, unknown>, keys: string[]): unknown {
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null) return obj[k];
  }
  return undefined;
}

type Step = { step: string; status?: string; cost: number; modelCalls: number; fixRounds: number };

function normalizeReceipts(raw: unknown, problems: string[]): Step[] {
  let value: unknown = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch (e) {
      problems.push("step-receipts is not valid JSON");
      return [];
    }
  }
  let entries: { step: string; r: unknown }[] = [];
  if (Array.isArray(value)) {
    entries = value.map((r, i) => ({ step: String(i), r }));
  } else if (isObj(value)) {
    if (Array.isArray(value.receipts)) {
      entries = (value.receipts as unknown[]).map((r, i) => ({ step: String(i), r }));
    } else {
      entries = Object.keys(value).map((k) => ({ step: k, r: value[k] }));
    }
  } else {
    problems.push("step-receipts is malformed");
    return [];
  }
  const out: Step[] = [];
  for (const e of entries) {
    if (!isObj(e.r)) {
      problems.push("step receipt '" + e.step + "' is malformed and was skipped");
      continue;
    }
    const r = e.r;
    const step = typeof r.step === "string" ? r.step : typeof r.id === "string" ? r.id : e.step;
    const costRaw = firstDefined(r, ["cost", "costUsd", "cost_usd", "usd"]);
    const cost = isObj(costRaw) ? num(firstDefined(costRaw, ["usd", "total", "amount"])) : num(costRaw);
    const callsRaw = firstDefined(r, ["modelCalls", "model_calls", "calls"]);
    const calls = Array.isArray(callsRaw) ? callsRaw.length : num(callsRaw);
    const fixes = num(firstDefined(r, ["fixRounds", "fix_rounds", "rounds"]));
    out.push({
      step,
      status: typeof r.status === "string" ? r.status : undefined,
      cost,
      modelCalls: calls,
      fixRounds: fixes,
    });
  }
  return out;
}

export async function executeWriteReceipt(
  input: Record<string, unknown>,
  deps: { fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> },
): Promise<Record<string, unknown>> {
  const raw = input ? input["step-receipts"] : undefined;
  if (raw === undefined || raw === null) {
    const err = new Error("step-receipts is required") as Error & { code: string };
    err.code = "MISSING_INPUT";
    throw err;
  }
  const problems: string[] = [];
  const steps = normalizeReceipts(raw, problems);

  let cost = 0;
  let modelCalls = 0;
  let fixRounds = 0;
  for (const s of steps) {
    cost += s.cost;
    modelCalls += s.modelCalls;
    fixRounds += s.fixRounds;
  }

  const receipt: Record<string, unknown> = {
    cost: Math.round(cost * 1e6) / 1e6,
    modelCalls,
    fixRounds,
    stepCount: steps.length,
    steps: steps.map((s) => {
      const o: Record<string, unknown> = {
        step: s.step,
        cost: s.cost,
        modelCalls: s.modelCalls,
        fixRounds: s.fixRounds,
      };
      if (s.status !== undefined) o.status = s.status;
      return o;
    }),
    partial: problems.length > 0,
    problems,
  };

  // Write failures from the outside action propagate with their error code.
  await deps.fs("write-design-dir", {
    path: "receipt.json",
    content: JSON.stringify(receipt, null, 2),
  });

  return { "receipt.json": receipt };
}