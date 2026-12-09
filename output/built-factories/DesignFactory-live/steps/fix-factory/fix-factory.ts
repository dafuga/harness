type Obj = Record<string, unknown>;

const MAX_ROUNDS = 2;
const MAX_ATTEMPTS = 2;
const RUN_CAP_USD = 0.6;
const MINUTE_CAP_USD = 0.5;
const DEFAULT_PAID_ESTIMATE_USD = 0.05;

function fail(code: string, message: string, extra?: Obj): never {
  const e = new Error(code + ": " + message) as Error & Obj;
  e.code = code;
  if (extra) for (const k of Object.keys(extra)) e[k] = extra[k];
  throw e;
}

function isObj(v: unknown): v is Obj {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function num(v: unknown): number | undefined {
  return typeof v === "number" && isFinite(v) ? v : undefined;
}

function clone<T>(v: T): T {
  return v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T);
}

function tryParseJson(text: string): { ok: boolean; value?: unknown } {
  let t = text.trim();
  const fence = t.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fence) t = fence[1];
  try {
    return { ok: true, value: JSON.parse(t) };
  } catch {
    return { ok: false };
  }
}

function normalizeProblems(raw: unknown): unknown[] {
  if (raw === undefined || raw === null) {
    fail("E_SCHEMA_PROBLEMS", "missing required input self-check-problems");
  }
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "string") {
    const t = raw.trim();
    if (t === "") return [];
    const p = tryParseJson(t);
    if (p.ok) {
      if (Array.isArray(p.value)) return p.value;
      if (isObj(p.value) && Array.isArray(p.value.problems)) return p.value.problems as unknown[];
      if (p.value === null) return [];
    }
    return [t];
  }
  if (isObj(raw)) {
    if (Array.isArray(raw.problems)) return raw.problems as unknown[];
    return Object.keys(raw).length === 0 ? [] : [raw];
  }
  return [String(raw)];
}

function builtinValidate(f: unknown): string[] {
  const problems: string[] = [];
  if (!isObj(f)) {
    problems.push("factory.json must be a JSON object");
    return problems;
  }
  if (Object.keys(f).length === 0) problems.push("factory.json must not be empty");
  const ver = f.schemaVersion !== undefined ? f.schemaVersion : f.version;
  if (ver !== undefined && !/^v?1(\.|$)/.test(String(ver))) {
    problems.push("factory.json version must be 1 (got " + String(ver) + ")");
  }
  return problems;
}

function runValidator(input: Obj, f: unknown): string[] {
  const fn = [input.validate, input.schemaValidator, input.validateSchema].find(
    (x) => typeof x === "function"
  ) as ((f: unknown) => unknown) | undefined;
  if (!fn) return builtinValidate(f);
  let r: unknown;
  try {
    r = fn(f);
  } catch (e) {
    return ["schema validator threw: " + String((e as Error).message)];
  }
  if (r === true || r === undefined || r === null) return [];
  if (r === false) return ["factory.json fails the factory.json v1 schema"];
  if (Array.isArray(r)) return r.map(String);
  if (isObj(r)) {
    if (r.valid === true || r.ok === true) return [];
    const errs = (r.errors ?? r.problems) as unknown;
    if (Array.isArray(errs) && errs.length) return errs.map(String);
    return ["factory.json fails the factory.json v1 schema"];
  }
  return [];
}

function problemsFrom(r: unknown): unknown[] {
  if (Array.isArray(r)) return r;
  if (isObj(r) && Array.isArray(r.problems)) return r.problems as unknown[];
  if (r === undefined || r === null) return [];
  return [r];
}

const WRAPPER_KEYS = [
  "factory.json", "factory", "output", "toolCalls", "tool_calls", "tools",
  "writes", "text", "content", "costUsd", "cost", "usage", "refused",
];

function describe(p: unknown): string {
  return typeof p === "string" ? p : JSON.stringify(p);
}

export async function executeFixFactory(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isObj(input)) fail("E_SCHEMA_PROBLEMS", "input must be an object");

  // ---- inputs
  let factory: unknown = input["factory.json"];
  if (factory === undefined || factory === null) {
    fail("E_SCHEMA_PROBLEMS", "missing required input factory.json");
  }
  if (typeof factory === "string") {
    const p = tryParseJson(factory);
    if (!p.ok) fail("E_SCHEMA_PROBLEMS", "factory.json is not valid JSON");
    factory = p.value;
  }
  if (!isObj(factory)) fail("E_SCHEMA_PROBLEMS", "factory.json must be a JSON object");
  let problems: unknown[] = normalizeProblems(input["self-check-problems"]);

  // ---- skip when self-check passes
  if (problems.length === 0) return { "factory.json": factory };

  // ---- mode / budget setup
  const modeStr = String(input.mode ?? "").toLowerCase();
  const mock =
    input.mock === true ||
    modeStr === "mock" || modeStr === "local-fake" || modeStr === "fake";
  const refusePaid = input.refusePaidCalls !== false;
  const paidFlagged =
    input.paidCall === true || input.realCall === true || input.useRealModel === true ||
    input.paid === true ||
    (isObj(input.model) && (input.model as Obj).paid === true) ||
    (typeof input.model === "function" && (input.model as unknown as Obj).paid === true);

  const budget = isObj(input.budget) ? (input.budget as Obj) : {};
  const runCap = num(budget.perRunCapUsd) ?? num(input.perRunCapUsd) ?? RUN_CAP_USD;
  const minCap = num(budget.perMinuteCapUsd) ?? num(input.perMinuteCapUsd) ?? MINUTE_CAP_USD;
  let spentRun = num(budget.spentUsd) ?? num(input.spentUsd) ?? num(input.runSpentUsd) ?? 0;
  let spentMinute =
    num(budget.spentLastMinuteUsd) ?? num(input.spentLastMinuteUsd) ?? num(input.minuteSpentUsd) ?? spentRun;
  const estimate =
    num(input.estimatedCostUsd) ?? num(input.costPerCallUsd) ?? (mock ? 0 : DEFAULT_PAID_ESTIMATE_USD);

  // ---- model resolution
  const fnCandidates = [input.callModel, input.modelFn, input.fakeModel, input.scriptedModel, input.model];
  let modelFn: ((req: Obj) => unknown) | undefined = fnCandidates.find(
    (x) => typeof x === "function"
  ) as ((req: Obj) => unknown) | undefined;
  if (!modelFn) {
    const objModel = [input.model, input.fakeModel, input.scriptedModel].find(isObj) as Obj | undefined;
    if (objModel) {
      for (const k of ["complete", "generate", "run", "call", "invoke"]) {
        if (typeof objModel[k] === "function") {
          modelFn = (req: Obj) => (objModel[k] as (r: Obj) => unknown).call(objModel, req);
          break;
        }
      }
    }
  }
  const script = Array.isArray(input.modelResponses) ? (input.modelResponses as unknown[]) : undefined;
  let scriptIdx = 0;
  if (!modelFn && script) {
    modelFn = () => {
      if (scriptIdx >= script.length) throw new Error("scripted model exhausted");
      const entry = script[scriptIdx++];
      if (isObj(entry) && entry.error !== undefined) {
        throw new Error(String(isObj(entry.error) ? JSON.stringify(entry.error) : entry.error));
      }
      return entry;
    };
  }
  if (!modelFn && mock) {
    // built-in local fake: makes no change, spends nothing
    modelFn = (req: Obj) => ({ "factory.json": clone(req.factory), costUsd: 0 });
  }

  const selfCheckFn = [input.selfCheck, input.runSelfCheck, input.selfCheckFn].find(
    (x) => typeof x === "function"
  ) as ((f: unknown, round: number) => unknown) | undefined;
  const selfCheckScript = Array.isArray(input.selfCheckResults) ? (input.selfCheckResults as unknown[]) : undefined;

  async function selfCheck(f: unknown, round: number): Promise<unknown[]> {
    if (selfCheckFn) return problemsFrom(await selfCheckFn(f, round));
    if (selfCheckScript) {
      const r = selfCheckScript[round - 1];
      return r === undefined ? [] : problemsFrom(r);
    }
    return [];
  }

  let current: unknown = factory;

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    // mock guard: a real paid call is refused
    if (mock && refusePaid && paidFlagged) {
      fail("E_PAID_CALL_IN_MOCK", "paid sonnet call refused in mock mode (local-fake, refusePaidCalls)");
    }
    // budget guard before any model call
    if (spentRun + estimate > runCap + 1e-9 || spentMinute + estimate > minCap + 1e-9) {
      fail("E_BUDGET_CAP", "spend would exceed per-run cap " + runCap + " USD or per-minute cap " + minCap + " USD", {
        problems,
      });
    }
    if (!modelFn) fail("E_MODEL_FAILED", "no model available");

    const request: Obj = {
      model: "sonnet",
      round,
      tools: [],
      allowedWrites: ["factory.json"],
      system:
        "You fix factory.json so that it passes the factory.json v1 schema and the self-check. " +
        "Use no tools. Write nothing except factory.json. Return only the full corrected factory.json.",
      factory: clone(current),
      "self-check-problems": clone(problems),
      user:
        "factory.json:\n" + JSON.stringify(current, null, 2) +
        "\n\nself-check problems:\n" + problems.map((p, i) => (i + 1) + ". " + describe(p)).join("\n"),
    };

    // call with retry policy (2 attempts)
    let resp: unknown;
    let lastErr: unknown;
    let got = false;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        resp = await modelFn(request);
        got = true;
        break;
      } catch (e) {
        const code = (e as Obj)?.code;
        if (code === "E_BUDGET_CAP" || code === "E_PAID_CALL_IN_MOCK") throw e;
        lastErr = e;
      }
    }
    if (!got) {
      fail("E_MODEL_FAILED", "model failed after " + MAX_ATTEMPTS + " attempts: " + String((lastErr as Error)?.message ?? lastErr));
    }

    // parse response
    let body: unknown = resp;
    if (typeof body === "string") {
      const p = tryParseJson(body);
      body = p.ok ? p.value : body;
    }
    let cost = estimate;
    let candidate: unknown = undefined;
    let hasCandidate = false;
    if (isObj(body)) {
      const c = num(body.costUsd) ?? num(body.cost) ?? (isObj(body.usage) ? num((body.usage as Obj).costUsd) : undefined);
      if (c !== undefined) cost = c;
      else if (mock) cost = 0;
      const wrapped = WRAPPER_KEYS.some((k) => k in body);
      if (wrapped) {
        const o = body as Obj;
        const inner = isObj(o.output) ? (o.output as Obj) : undefined;
        for (const v of [o["factory.json"], o.factory, inner?.["factory.json"], inner?.factory, o.text, o.content]) {
          if (v !== undefined && v !== null) {
            candidate = v;
            hasCandidate = true;
            break;
          }
        }
        // any tool call or write outside factory.json is refused by the guard and never executed
      } else {
        candidate = body;
        hasCandidate = true;
      }
    } else if (body !== undefined && body !== null) {
      candidate = body;
      hasCandidate = true;
    }
    spentRun += cost;
    spentMinute += cost;

    if (hasCandidate && typeof candidate === "string") {
      const p = tryParseJson(candidate);
      candidate = p.ok ? p.value : candidate;
    }

    if (!hasCandidate) {
      // nothing usable (e.g. only refused actions); keep the current file
      problems = problems.concat(["round " + round + ": model returned no factory.json"]);
      continue;
    }

    const schemaProblems = runValidator(input, candidate);
    if (schemaProblems.length > 0) {
      // invalid output is not accepted; counts as a used round
      problems = schemaProblems.map((s) => "factory.json schema: " + s);
      continue;
    }

    current = candidate;
    problems = await selfCheck(current, round);
    if (problems.length === 0) return { "factory.json": current };
  }

  fail(
    "E_SCHEMA_PROBLEMS",
    "problems remain after " + MAX_ROUNDS + " rounds: " + problems.map(describe).join("; "),
    { problems }
  );
}
