function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function fail(code: string, message: string): Error {
  return Object.assign(new Error(message), { code });
}

function num(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v) && v >= 0) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) && Number(v) >= 0) return Number(v);
  return undefined;
}

function pick(r: Record<string, unknown>, keys: string[]): unknown {
  for (const k of keys) {
    if (r[k] !== undefined && r[k] !== null) return r[k];
  }
  return undefined;
}

export async function executeWriteReceipt(
  input: Record<string, unknown>,
  deps: { fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }
): Promise<Record<string, unknown>> {
  let raw: unknown = isObj(input) ? input["step-receipts"] : undefined;

  if (raw === undefined || raw === null) {
    throw fail("MISSING_INPUT", "step-receipts is required");
  }
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      throw fail("UNREADABLE_STEP_RECEIPTS", "step-receipts is unreadable: not valid JSON");
    }
  }

  let entries: Array<[string, unknown]>;
  if (Array.isArray(raw)) {
    entries = raw.map((v, i): [string, unknown] => [
      String(isObj(v) && typeof v.step === "string" ? v.step : i),
      v,
    ]);
  } else if (isObj(raw)) {
    const o = raw;
    entries = Object.keys(o).map((k): [string, unknown] => [k, o[k]]);
  } else {
    throw fail("MALFORMED_STEP_RECEIPTS", "step-receipts must be an array or object of receipts");
  }

  let totalCost = 0;
  let totalCalls = 0;
  let totalFixRounds = 0;
  let totalTokensIn = 0;
  let totalTokensOut = 0;
  const steps: Array<Record<string, unknown>> = [];

  for (const [name, rec] of entries) {
    if (!isObj(rec)) {
      throw fail("MALFORMED_STEP_RECEIPTS", "step " + name + ": receipt is malformed");
    }
    const cost = num(pick(rec, ["cost", "cost_usd", "costUsd", "usd"]));
    const callsRaw = pick(rec, ["model_calls", "modelCalls", "calls"]);
    const calls = Array.isArray(callsRaw) ? callsRaw.length : num(callsRaw);
    const fix = num(pick(rec, ["fix_rounds", "fixRounds", "rounds"]));
    const tin = num(pick(rec, ["tokens_in", "tokensIn", "input_tokens"]));
    const tout = num(pick(rec, ["tokens_out", "tokensOut", "output_tokens"]));
    totalCost += cost ?? 0;
    totalCalls += calls ?? 0;
    totalFixRounds += fix ?? 0;
    totalTokensIn += tin ?? 0;
    totalTokensOut += tout ?? 0;
    steps.push({
      step: name,
      status: typeof rec.status === "string" ? rec.status : undefined,
      cost: cost ?? 0,
      model_calls: calls ?? 0,
      fix_rounds: fix ?? 0,
    });
  }

  const receipt: Record<string, unknown> = {
    cost: Math.round(totalCost * 1e6) / 1e6,
    model_calls: totalCalls,
    fix_rounds: totalFixRounds,
    tokens_in: totalTokensIn,
    tokens_out: totalTokensOut,
    steps_count: steps.length,
    steps,
  };

  await deps.fs("write-design-dir", {
    path: "receipt.json",
    content: JSON.stringify(receipt, null, 2),
  });

  return { "receipt.json": receipt };
}