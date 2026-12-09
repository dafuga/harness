type Obj = Record<string, unknown>;
type Deps = {
  fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>;
  model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>>;
};

const MAX_ROUNDS = 2;
const FACTORY_KEY = "factory.json";
const PROBLEMS_KEY = "self-check-problems";

function fail(code: string, message: string, extra?: Obj): Error {
  const e = new Error(message) as Error & { code?: string; problems?: unknown; details?: unknown };
  e.code = code;
  if (extra) {
    for (const k of Object.keys(extra)) {
      (e as unknown as Obj)[k] = extra[k];
    }
  }
  return e;
}

function isObj(v: unknown): v is Obj {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function isStr(v: unknown): v is string {
  return typeof v === "string" && v.trim() !== "";
}
function isNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function listProblems(raw: unknown): unknown[] {
  if (raw === null || raw === undefined) return [];
  if (Array.isArray(raw)) return raw.filter((p) => !(typeof p === "string" && p.trim() === ""));
  if (typeof raw === "string") return raw.trim() === "" ? [] : [raw];
  if (isObj(raw)) {
    if (Array.isArray(raw.problems)) return listProblems(raw.problems);
    return Object.keys(raw).length === 0 ? [] : [raw];
  }
  return [raw];
}

function validateFactory(f: unknown): string[] {
  const p: string[] = [];
  if (!isObj(f)) return ["factory.json must be a JSON object"];

  if (f.schemaVersion !== 1) p.push("schemaVersion must be 1");
  if (!isStr(f.name)) p.push("name must be a non-empty string");
  if (!isStr(f.summary)) p.push("summary must be a non-empty string");

  if (!isObj(f.context)) {
    p.push("context must be an object");
  } else {
    for (const k of ["app", "environment", "actsFor"]) {
      if (!isStr(f.context[k])) p.push("context." + k + " must be a non-empty string");
    }
    if (!Array.isArray(f.context.readableData)) p.push("context.readableData must be an array");
  }

  if (!isObj(f.budget)) {
    p.push("budget must be an object");
  } else {
    if (!isNum(f.budget.maxRunUsd) || f.budget.maxRunUsd <= 0) p.push("budget.maxRunUsd must be a positive number");
    if (!isNum(f.budget.reserveBeforeCallUsd) || f.budget.reserveBeforeCallUsd < 0) {
      p.push("budget.reserveBeforeCallUsd must be a number >= 0");
    }
  }

  if (!Array.isArray(f.permissions)) {
    p.push("permissions must be an array");
  } else {
    f.permissions.forEach((perm, i) => {
      if (!isObj(perm)) {
        p.push("permissions[" + i + "] must be an object");
        return;
      }
      if (!isStr(perm.action)) p.push("permissions[" + i + "].action must be a non-empty string");
      if (!isStr(perm.scope)) p.push("permissions[" + i + "].scope must be a non-empty string");
    });
  }

  const stepIds = new Set<string>();
  if (!Array.isArray(f.steps) || f.steps.length === 0) {
    p.push("steps must be a non-empty array");
  } else {
    f.steps.forEach((s, i) => {
      const at = "steps[" + i + "]";
      if (!isObj(s)) {
        p.push(at + " must be an object");
        return;
      }
      if (!isStr(s.id)) p.push(at + ".id must be a non-empty string");
      else if (stepIds.has(s.id)) p.push(at + ".id \"" + s.id + "\" is duplicated");
      else stepIds.add(s.id);
      if (!isStr(s.summary)) p.push(at + ".summary must be a non-empty string");
      if (!isStr(s.kind)) p.push(at + ".kind must be a non-empty string");
      if (!Array.isArray(s.inputs)) p.push(at + ".inputs must be an array");
      if (!Array.isArray(s.outputs)) p.push(at + ".outputs must be an array");
      if (!isStr(s.placement)) p.push(at + ".placement must be a non-empty string");
      if (!isObj(s.mock)) p.push(at + ".mock must be an object");
      if (s.kind === "ai") {
        const ai = s.ai;
        if (!isObj(ai)) {
          p.push(at + ".ai must be an object for an ai step");
        } else {
          if (!isStr(ai.model)) p.push(at + ".ai.model must be a non-empty string");
          if (!isStr(ai.promptFile)) p.push(at + ".ai.promptFile must be a non-empty string");
          if (!Array.isArray(ai.fallbackOrder)) p.push(at + ".ai.fallbackOrder must be an array");
          if (!Array.isArray(ai.tools)) p.push(at + ".ai.tools must be an array");
          if (!isNum(ai.timeoutMs)) p.push(at + ".ai.timeoutMs must be a number");
          if (!isObj(ai.spendCap)) {
            p.push(at + ".ai.spendCap must be an object");
          } else {
            if (!isNum(ai.spendCap.perRunUsd)) p.push(at + ".ai.spendCap.perRunUsd must be a number");
            if (!isNum(ai.spendCap.perMinuteUsd)) p.push(at + ".ai.spendCap.perMinuteUsd must be a number");
          }
          if (!isObj(ai.validationCheck) || !isStr(ai.validationCheck.name)) {
            p.push(at + ".ai.validationCheck.name must be a non-empty string");
          }
        }
      }
    });
    f.steps.forEach((s, i) => {
      if (isObj(s) && s.after !== undefined) {
        if (!Array.isArray(s.after)) {
          p.push("steps[" + i + "].after must be an array");
        } else {
          for (const a of s.after) {
            if (typeof a !== "string" || !stepIds.has(a)) {
              p.push("steps[" + i + "].after references unknown step \"" + String(a) + "\"");
            }
          }
        }
      }
    });
  }

  if (!isObj(f.interface)) {
    p.push("interface must be an object");
  } else {
    for (const k of ["inputs", "outputs", "errors"]) {
      if (!Array.isArray(f.interface[k])) p.push("interface." + k + " must be an array");
    }
  }

  if (!isObj(f.states)) {
    p.push("states must be an object");
  } else {
    const st = f.states;
    const nodeIds = new Set<string>();
    if (!Array.isArray(st.nodes) || st.nodes.length === 0) {
      p.push("states.nodes must be a non-empty array");
    } else {
      for (const n of st.nodes) {
        if (isObj(n) && isStr(n.id)) nodeIds.add(n.id);
        else p.push("states.nodes entries need a non-empty id");
      }
    }
    if (!isStr(st.initial) || !nodeIds.has(st.initial)) p.push("states.initial must name a node");
    if (!Array.isArray(st.terminal)) {
      p.push("states.terminal must be an array");
    } else {
      for (const t of st.terminal) {
        if (typeof t !== "string" || !nodeIds.has(t)) p.push("states.terminal references unknown node \"" + String(t) + "\"");
      }
    }
    if (!Array.isArray(st.transitions)) {
      p.push("states.transitions must be an array");
    } else {
      st.transitions.forEach((t, i) => {
        if (!isObj(t)) {
          p.push("states.transitions[" + i + "] must be an object");
          return;
        }
        if (typeof t.from !== "string" || !nodeIds.has(t.from)) p.push("states.transitions[" + i + "].from references unknown node");
        if (typeof t.to !== "string" || !nodeIds.has(t.to)) p.push("states.transitions[" + i + "].to references unknown node");
        if (!isStr(t.on)) p.push("states.transitions[" + i + "].on must be a non-empty string");
      });
    }
  }

  if (!Array.isArray(f.flows) || f.flows.length === 0) {
    p.push("flows must be a non-empty array");
  } else {
    f.flows.forEach((fl, i) => {
      if (!isObj(fl)) {
        p.push("flows[" + i + "] must be an object");
        return;
      }
      if (!isStr(fl.name)) p.push("flows[" + i + "].name must be a non-empty string");
      if (!Array.isArray(fl.steps)) {
        p.push("flows[" + i + "].steps must be an array");
      } else {
        fl.steps.forEach((sid, j) => {
          if (typeof sid !== "string" || !stepIds.has(sid)) {
            p.push("flows[" + i + "].steps[" + j + "]: unknown step \"" + String(sid) + "\"");
          }
        });
      }
    });
  }

  if (!Array.isArray(f.failures)) p.push("failures must be an array");
  if (!Array.isArray(f.data)) p.push("data must be an array");

  return p;
}

function readCandidate(value: unknown): { value: unknown; problems: string[] } {
  let v = value;
  if (typeof v === "string") {
    let text = v.trim();
    if (text.startsWith("```")) {
      text = text.replace(/^```[a-zA-Z]*\s*/, "").replace(/\s*```$/, "");
    }
    try {
      v = JSON.parse(text);
    } catch {
      return { value: undefined, problems: ["factory.json reply is not valid JSON"] };
    }
  }
  if (v === undefined || v === null) {
    return { value: undefined, problems: ["model reply has no factory.json"] };
  }
  return { value: v, problems: validateFactory(v) };
}

function buildPrompt(round: number): string {
  return [
    "You repair a factory.json (schema version 1) so that it passes the factory.json v1 schema and the self-check.",
    "Fix every problem listed in self-check-problems. Change only what is needed; keep names, steps, and intent that are already valid.",
    "Do not call tools. Do not write anything except factory.json.",
    "Reply with an object whose only field is \"factory.json\": the complete corrected factory.json object.",
    "This is fix round " + round + " of " + MAX_ROUNDS + ".",
  ].join("\n");
}

export async function executeFixFactory(input: Record<string, unknown>, deps: Deps): Promise<Record<string, unknown>> {
  const original = input[FACTORY_KEY];
  let problems = listProblems(input[PROBLEMS_KEY]);

  // Self-check already passes: skip, leave factory.json unchanged.
  if (problems.length === 0) {
    return { [FACTORY_KEY]: original };
  }

  let current: unknown = original;

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    let reply: Record<string, unknown>;
    try {
      reply = await deps.model({
        prompt: buildPrompt(round),
        facts: { [FACTORY_KEY]: current, [PROBLEMS_KEY]: problems },
      });
    } catch (err) {
      const code = (err as { code?: unknown } | null)?.code;
      if (typeof code === "string" && code !== "") throw err;
      const msg = err instanceof Error ? err.message : String(err);
      throw fail("E_MODEL_FAILED", "model call failed: " + msg);
    }

    if (!isObj(reply)) {
      throw fail("E_MODEL_FAILED", "model reply was not an object");
    }

    const candidate = readCandidate(reply[FACTORY_KEY]);
    if (candidate.problems.length === 0) {
      const fixed = candidate.value as Obj;
      await deps.fs("write-design-dir", {
        path: FACTORY_KEY,
        content: JSON.stringify(fixed, null, 2) + "\n",
      });
      return { [FACTORY_KEY]: fixed };
    }

    // Invalid output is not accepted; it counts as a round and its problems are fed back.
    problems = candidate.problems;
    if (isObj(candidate.value)) current = candidate.value;
  }

  throw fail(
    "E_SCHEMA_PROBLEMS",
    "factory.json still has " + problems.length + " problem(s) after " + MAX_ROUNDS + " fix rounds: " +
      problems.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join("; "),
    { problems },
  );
}