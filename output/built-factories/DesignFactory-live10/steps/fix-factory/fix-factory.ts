const MAX_ROUNDS = 2;

function fail(code: string, message: string, extra?: Record<string, unknown>): Error {
  const e: any = new Error(code + ": " + message);
  e.code = code;
  if (extra) {
    for (const k of Object.keys(extra)) e[k] = extra[k];
  }
  return e;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function hasProblems(p: unknown): boolean {
  if (p === undefined || p === null) return false;
  if (typeof p === "string") return p.trim().length > 0;
  if (Array.isArray(p)) return p.length > 0;
  if (isPlainObject(p)) {
    if (Array.isArray((p as any).problems)) return (p as any).problems.length > 0;
    return Object.keys(p).length > 0;
  }
  return true;
}

function parseFactory(v: unknown): { ok: boolean; value?: Record<string, unknown>; problems: string[] } {
  let value: unknown = v;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return { ok: false, problems: ["factory.json is not valid JSON"] };
    }
  }
  if (!isPlainObject(value)) {
    return { ok: false, problems: ["factory.json must be a JSON object"] };
  }
  if (Object.keys(value).length === 0) {
    return { ok: false, problems: ["factory.json is an empty object"] };
  }
  return { ok: true, value, problems: [] };
}

export async function executeFixFactory(
  input: Record<string, unknown>,
  deps: {
    fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
    tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>;
    model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>>;
  }
): Promise<Record<string, unknown>> {
  const src = isPlainObject(input) ? input : {};
  const factory = src["factory.json"];
  const problems = src["self-check-problems"];

  // Skipped when self-check passes: no model call, factory.json unchanged.
  if (!hasProblems(problems)) {
    return { "factory.json": factory };
  }

  const prompt = [
    "You fix factory.json so that it passes the factory.json v1 schema self-check.",
    "You receive the current factory.json and the list of self-check problems.",
    "Use no tools. Change only factory.json. Reply with an object holding the corrected factory.json under the key \"factory.json\".",
    "At most " + MAX_ROUNDS + " fix rounds are allowed; the self-check runs again after each round."
  ].join("\n");

  const facts: Record<string, unknown> = {
    "factory.json": factory,
    "self-check-problems": problems,
    maxRounds: MAX_ROUNDS
  };

  let reply: Record<string, unknown>;
  try {
    reply = await deps.model({ prompt, facts });
  } catch (err) {
    const e: any = err;
    if (e && typeof e === "object" && typeof e.code === "string") throw e;
    throw fail("E_MODEL_FAILED", e && e.message ? String(e.message) : "model call failed");
  }

  if (!isPlainObject(reply)) {
    throw fail("E_MODEL_FAILED", "model reply is not an object");
  }

  const parsed = parseFactory(reply["factory.json"]);
  if (!parsed.ok || !parsed.value) {
    throw fail("E_SCHEMA_PROBLEMS", "model returned an invalid factory.json: " + parsed.problems.join("; "), {
      problems: Array.isArray(problems) ? problems : [problems],
      rounds: 1
    });
  }

  return { "factory.json": parsed.value };
}
