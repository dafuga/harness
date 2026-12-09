const MAX_ROUNDS = 2;

const PROMPT = [
  "You repair a factory.json (schemaVersion 1) so it passes the factory.json v1 schema check.",
  "You are given the current factory.json and the list of self-check problems.",
  "Fix only what the problems name and keep every other field, name and step as it is.",
  "Do not call tools and do not write anything except factory.json.",
  "Reply with an object whose only field is \"factory.json\": the complete corrected factory.json object."
].join("\n");

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function coded(code: string, message: string, problems?: string[]): Error {
  const e = new Error(message) as Error & { code?: string; problems?: string[] };
  e.code = code;
  if (problems) e.problems = problems;
  return e;
}

function normalizeProblems(raw: unknown): string[] {
  if (raw === undefined || raw === null) return [];
  if (typeof raw === "string") {
    const t = raw.trim();
    if (t === "" || t === "[]") return [];
    return [t];
  }
  if (Array.isArray(raw)) {
    return raw
      .filter((p) => p !== undefined && p !== null && !(typeof p === "string" && p.trim() === ""))
      .map((p) => (typeof p === "string" ? p : JSON.stringify(p)));
  }
  if (isObj(raw)) {
    if (Array.isArray(raw.problems)) return normalizeProblems(raw.problems);
    return Object.keys(raw).length === 0 ? [] : [JSON.stringify(raw)];
  }
  return [String(raw)];
}

function validateFactory(f: Record<string, unknown>): string[] {
  const p: string[] = [];
  if (f.schemaVersion !== 1) p.push("schemaVersion: must be 1");
  for (const k of ["name", "summary"]) {
    if (typeof f[k] !== "string" || (f[k] as string).trim() === "") p.push(k + ": required non-empty string");
  }
  for (const k of ["context", "budget", "interface", "states"]) {
    if (!isObj(f[k])) p.push(k + ": required object");
  }
  for (const k of ["permissions", "steps", "flows", "failures", "data"]) {
    if (!Array.isArray(f[k])) p.push(k + ": required array");
  }
  const ids = new Set<string>();
  if (Array.isArray(f.steps)) {
    if (f.steps.length === 0) p.push("steps: must not be empty");
    f.steps.forEach((s, i) => {
      if (!isObj(s)) {
        p.push("steps[" + i + "]: must be an object");
        return;
      }
      if (typeof s.id !== "string" || s.id === "") p.push("steps[" + i + "].id: required string");
      else if (ids.has(s.id)) p.push("steps[" + i + "].id: duplicate '" + s.id + "'");
      else ids.add(s.id);
      if (typeof s.summary !== "string") p.push("steps[" + i + "].summary: required string");
      if (typeof s.kind !== "string") p.push("steps[" + i + "].kind: required string");
      if (!Array.isArray(s.inputs)) p.push("steps[" + i + "].inputs: required array");
      if (!Array.isArray(s.outputs)) p.push("steps[" + i + "].outputs: required array");
      if (s.kind === "ai") {
        if (!isObj(s.ai)) p.push("steps[" + i + "].ai: required object for ai step");
        else {
          if (typeof s.ai.model !== "string" || s.ai.model === "") p.push("steps[" + i + "].ai.model: required string");
          if (typeof s.ai.promptFile !== "string" || s.ai.promptFile === "") p.push("steps[" + i + "].ai.promptFile: required string");
        }
      }
    });
  }
  if (Array.isArray(f.flows)) {
    f.flows.forEach((fl, i) => {
      if (!isObj(fl)) {
        p.push("flows[" + i + "]: must be an object");
        return;
      }
      if (typeof fl.name !== "string") p.push("flows[" + i + "].name: required string");
      if (!Array.isArray(fl.steps)) p.push("flows[" + i + "].steps: required array");
      else {
        for (const sid of fl.steps) {
          if (!ids.has(String(sid))) p.push("flows[" + i + "].steps: unknown step '" + String(sid) + "'");
        }
      }
    });
  }
  if (isObj(f.interface)) {
    for (const k of ["inputs", "outputs", "errors"]) {
      if (!Array.isArray(f.interface[k])) p.push("interface." + k + ": required array");
    }
  }
  if (isObj(f.states)) {
    if (typeof f.states.initial !== "string") p.push("states.initial: required string");
    for (const k of ["terminal", "nodes", "transitions"]) {
      if (!Array.isArray(f.states[k])) p.push("states." + k + ": required array");
    }
  }
  return p;
}

export async function executeFixFactory(
  input: Record<string, unknown>,
  deps: {
    fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
    tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>;
    model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>>;
  }
): Promise<Record<string, unknown>> {
  const original = input["factory.json"];
  let problems = normalizeProblems(input["self-check-problems"]);

  // Skipped when the self-check passes: no model call, factory.json unchanged.
  if (problems.length === 0) {
    return { "factory.json": original };
  }

  let current: unknown = original;
  if (typeof current === "string") {
    try {
      current = JSON.parse(current);
    } catch {
      // keep the raw text; the model is asked to repair it
    }
  }

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    // A model failure (budget cap, mock refusal, model error) is rethrown as is.
    const reply = await deps.model({
      prompt: PROMPT,
      facts: { "factory.json": current, "self-check-problems": problems },
    });

    if (!isObj(reply)) {
      throw coded("E_MODEL_FAILED", "The model reply was not an object");
    }

    let candidate: unknown = reply["factory.json"];
    let found: string[];
    if (typeof candidate === "string") {
      try {
        candidate = JSON.parse(candidate);
      } catch {
        candidate = undefined;
      }
    }
    if (isObj(candidate)) {
      found = validateFactory(candidate);
    } else {
      found = ["factory.json: the reply must contain a factory.json object"];
    }

    if (found.length === 0) {
      const fixed = candidate as Record<string, unknown>;
      await deps.fs("write-design-dir", {
        path: "factory.json",
        content: JSON.stringify(fixed, null, 2),
      });
      return { "factory.json": fixed };
    }

    // The invalid file is not accepted; the round counts and its problems feed the next one.
    problems = found;
    if (isObj(candidate)) current = candidate;
  }

  throw coded(
    "E_SCHEMA_PROBLEMS",
    "factory.json still has problems after " + MAX_ROUNDS + " rounds: " + problems.join("; "),
    problems
  );
}
