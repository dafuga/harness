type Obj = Record<string, unknown>;

const MAX_ATTEMPTS = 2;
const RUN_CAP_USD = 0.8;
const MINUTE_CAP_USD = 0.5;
const DEFAULT_TIMEOUT_MS = 120000;
const MODEL_ID = "claude-sonnet-5-5";

function fail(code: string, message: string): Error {
  const e = new Error(code + ": " + message) as Error & { code: string };
  e.code = code;
  return e;
}

function isObj(v: unknown): v is Obj {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function pick(input: Obj, names: string[]): unknown {
  for (const n of names) {
    if (input[n] !== undefined && input[n] !== null) return input[n];
  }
  return undefined;
}

function num(v: unknown): number {
  return typeof v === "number" && isFinite(v) ? v : 0;
}

function codeOf(e: unknown): string | undefined {
  if (e && typeof e === "object" && typeof (e as Obj).code === "string") return (e as Obj).code as string;
  return undefined;
}

const SYSTEM_PROMPT =
  "You are the DrawFactory step. From the checked brief, draw factory.json following factory.json v1 " +
  "exactly as described by the supplied factory spec schema. You have no tools. " +
  "Reply with a single JSON object and nothing else: no prose, no markdown, no arrays at the top level.";

function buildPrompt(brief: unknown, schema: unknown): string {
  const b = typeof brief === "string" ? brief : JSON.stringify(brief, null, 2);
  const s = typeof schema === "string" ? schema : JSON.stringify(schema, null, 2);
  return "CHECKED BRIEF:\n" + b + "\n\nFACTORY SPEC SCHEMA (factory.json v1):\n" + s +
    "\n\nReturn the factory.json JSON object now.";
}

interface Normalized {
  value: unknown;
  hasValue: boolean;
  refused: boolean;
  error?: unknown;
  cost: number;
  minuteCost: number;
}

const ENVELOPE_KEYS = ["output", "text", "json", "content", "toolCalls", "tool_calls", "tool_use",
  "error", "spendUsd", "costUsd", "minuteSpendUsd", "spendPerMinuteUsd", "spendLastMinuteUsd", "usage",
  "refused", "refusal", "stop_reason", "stopReason"];

function isToolBlock(b: unknown): boolean {
  return isObj(b) && (b.type === "tool_use" || b.type === "tool_call" || b.type === "function_call");
}

function normalize(resp: unknown): Normalized {
  const out: Normalized = { value: undefined, hasValue: false, refused: false, cost: 0, minuteCost: 0 };
  if (Array.isArray(resp) && resp.length > 0 && resp.every(isToolBlock)) {
    out.refused = true;
    return out;
  }
  if (isToolBlock(resp)) {
    out.refused = true;
    return out;
  }
  if (!isObj(resp) || !ENVELOPE_KEYS.some((k) => k in resp)) {
    out.value = resp;
    out.hasValue = true;
    return out;
  }
  const r = resp;
  const usage = isObj(r.usage) ? r.usage : {};
  out.cost = num(r.costUsd) || num(r.spendUsd) || num(usage.costUsd);
  out.minuteCost = num(r.minuteSpendUsd) || num(r.spendPerMinuteUsd) || num(r.spendLastMinuteUsd);
  if (r.error !== undefined && r.error !== null && r.error !== false) out.error = r.error;
  const tc = r.toolCalls ?? r.tool_calls ?? r.tool_use;
  if (Array.isArray(tc) ? tc.length > 0 : !!tc) out.refused = true;
  if (r.refused === true || (r.refusal !== undefined && r.refusal !== null && r.refusal !== false)) out.refused = true;
  if (r.stop_reason === "refusal" || r.stopReason === "refusal" || r.stop_reason === "tool_use" || r.stopReason === "tool_use") {
    out.refused = true;
  }
  if (Array.isArray(r.content)) {
    const blocks = r.content as unknown[];
    if (blocks.some(isToolBlock)) out.refused = true;
    const texts = blocks.filter((b) => isObj(b) && b.type === "text").map((b) => String((b as Obj).text ?? ""));
    if (texts.length) {
      out.value = texts.join("");
      out.hasValue = true;
    }
  }
  if (!out.hasValue) {
    for (const k of ["output", "json", "text", "content"]) {
      if (r[k] !== undefined) {
        out.value = r[k];
        out.hasValue = true;
        break;
      }
    }
  }
  return out;
}

function toJsonObject(value: unknown): Obj {
  let v = value;
  if (typeof v === "string") {
    let t = v.trim();
    const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(t);
    if (fence) t = fence[1].trim();
    try {
      v = JSON.parse(t);
    } catch {
      throw fail("E_OUTPUT_NOT_JSON_OBJECT", "model output is not valid JSON");
    }
  }
  if (!isObj(v)) throw fail("E_OUTPUT_NOT_JSON_OBJECT", "model output is not a JSON object");
  return v;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const t = new Promise<never>((_, rej) => {
    timer = setTimeout(() => rej(fail("E_MODEL_TIMEOUT", "model call exceeded " + ms + "ms")), ms);
  });
  return Promise.race([p, t]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

async function realCall(system: string, prompt: string): Promise<unknown> {
  const g = globalThis as unknown as { fetch?: (u: string, i: Obj) => Promise<any>; process?: { env?: Obj } };
  const key = g.process?.env?.ANTHROPIC_API_KEY;
  if (typeof g.fetch !== "function" || typeof key !== "string" || !key) {
    throw fail("E_MODEL_FAILED", "no model available");
  }
  const res = await g.fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: MODEL_ID, max_tokens: 8000, system, messages: [{ role: "user", content: prompt }] }),
  });
  if (!res.ok) throw fail("E_MODEL_FAILED", "model HTTP " + res.status);
  const data = (await res.json()) as Obj;
  const usage = isObj(data.usage) ? data.usage : {};
  const cost = (num(usage.input_tokens) * 3 + num(usage.output_tokens) * 15) / 1e6;
  return { content: data.content, costUsd: cost };
}

export async function executeDrawFactory(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isObj(input)) throw fail("E_MODEL_FAILED", "input must be an object");
  const brief = pick(input, ["checked-brief", "checked_brief", "checkedBrief"]);
  const schema = pick(input, ["factory-spec-schema", "factory_spec_schema", "factorySpecSchema"]);
  if (brief === undefined || brief === "") throw fail("E_MODEL_FAILED", "missing input: checked-brief");
  if (schema === undefined || schema === "") throw fail("E_MODEL_FAILED", "missing input: factory-spec-schema");

  const mode = String(pick(input, ["mode", "runMode"]) ?? (input.mock === true ? "mock" : "live")).toLowerCase();
  const isMock = mode === "mock" || input.mock === true;
  const fake = pick(input, ["fakeModel", "fake_model", "fake", "model", "callModel"]);
  const fakeFn = typeof fake === "function" ? (fake as (a: Obj) => unknown) : undefined;
  const fakeScript: unknown[] | undefined = isObj(fake)
    ? (Array.isArray(fake.responses) ? (fake.responses as unknown[]) : Array.isArray(fake.script) ? (fake.script as unknown[]) : undefined)
    : Array.isArray(fake) ? (fake as unknown[]) : undefined;
  const hasFake = !!fakeFn || !!fakeScript;

  const wantsPaid = input.paid === true || input.paidCall === true || input.realModel === true || input.allowPaid === true;
  if (isMock && (wantsPaid || !hasFake)) {
    throw fail("E_PAID_CALL_IN_MOCK", "a paid Sonnet call is not allowed in mock mode");
  }

  const timeoutMs = num(input.timeoutMs) > 0 ? num(input.timeoutMs) : DEFAULT_TIMEOUT_MS;
  const runCap = num(input.runCapUsd) > 0 ? num(input.runCapUsd) : RUN_CAP_USD;
  const minuteCap = num(input.minuteCapUsd) > 0 ? num(input.minuteCapUsd) : MINUTE_CAP_USD;

  let runSpend = num(input.spentUsd);
  let minuteSpend = num(input.spentLastMinuteUsd);
  const checkBudget = () => {
    if (runSpend > runCap) throw fail("E_BUDGET_CAP", "per-run cap exceeded: $" + runSpend.toFixed(4));
    if (minuteSpend > minuteCap) throw fail("E_BUDGET_CAP", "per-minute cap exceeded: $" + minuteSpend.toFixed(4));
  };
  checkBudget();

  const prompt = buildPrompt(brief, schema);
  let lastErr: Error | undefined;
  let result: Obj | undefined;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const args: Obj = {
        model: MODEL_ID,
        system: SYSTEM_PROMPT,
        prompt,
        messages: [{ role: "user", content: prompt }],
        tools: [],
        inputs: { "checked-brief": brief, "factory-spec-schema": schema },
        attempt,
      };
      let call: Promise<unknown>;
      if (fakeFn) {
        call = Promise.resolve().then(() => fakeFn(args));
      } else if (fakeScript) {
        const idx = Math.min(attempt - 1, fakeScript.length - 1);
        if (idx < 0) throw fail("E_MODEL_FAILED", "empty fake model script");
        call = Promise.resolve(fakeScript[idx]);
      } else {
        call = realCall(SYSTEM_PROMPT, prompt);
      }
      const raw = await withTimeout(call, timeoutMs);
      const n = normalize(raw);

      runSpend += n.cost;
      minuteSpend = Math.max(minuteSpend + n.cost, n.minuteCost);
      checkBudget();

      // Guard: no tools are allowed. A refused / tool-attempting reply is
      // rejected and nothing is written; the step returns no outputs.
      if (n.refused) return {};

      if (n.error !== undefined) {
        const ec = isObj(n.error) ? n.error.code : n.error;
        const msg = isObj(n.error) ? String(n.error.message ?? ec) : String(n.error);
        if (ec === "E_MODEL_TIMEOUT" || /timeout|timed out/i.test(String(ec))) throw fail("E_MODEL_TIMEOUT", msg);
        throw fail("E_MODEL_FAILED", msg);
      }
      if (!n.hasValue) throw fail("E_MODEL_FAILED", "model returned nothing");
      result = toJsonObject(n.value);
      break;
    } catch (e) {
      const c = codeOf(e);
      if (c === "E_BUDGET_CAP" || c === "E_OUTPUT_NOT_JSON_OBJECT" || c === "E_PAID_CALL_IN_MOCK") throw e;
      lastErr = c === "E_MODEL_TIMEOUT" ? (e as Error) : fail("E_MODEL_FAILED", (e as Error)?.message ?? String(e));
    }
  }

  if (!result) {
    throw lastErr && codeOf(lastErr) === "E_MODEL_TIMEOUT" ? lastErr : fail("E_MODEL_FAILED", "model failed after " + MAX_ATTEMPTS + " attempts");
  }

  if (input.designDirWritable === false) {
    throw fail("E_DESIGN_DIR_WRITE_FAILED", "design directory is not writable");
  }
  const writer = pick(input, ["writeFile", "write_file"]);
  if (typeof writer === "function") {
    const dir = String(pick(input, ["designDir", "design_dir"]) ?? ".");
    try {
      await (writer as (p: string, c: string) => unknown)(dir.replace(/\/+$/, "") + "/factory.json", JSON.stringify(result, null, 2));
    } catch (e) {
      throw fail("E_DESIGN_DIR_WRITE_FAILED", (e as Error)?.message ?? "write failed");
    }
  }

  return { "factory.json": result };
}