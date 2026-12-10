type Obj = Record<string, unknown>;

type Deps = {
  fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>;
  model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>>;
};

const MAX_ROUNDS = 2;

function fail(code: string, message: string, extra?: Obj): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  if (extra) Object.assign(err, extra);
  throw err;
}

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function parseFactory(v: unknown): Obj | undefined {
  if (isObj(v)) return v;
  if (typeof v === 'string') {
    try {
      const parsed = JSON.parse(v);
      if (isObj(parsed)) return parsed;
    } catch (_e) {
      return undefined;
    }
  }
  return undefined;
}

function normalizeProblems(v: unknown): unknown[] {
  if (Array.isArray(v)) {
    return v.filter((p) => p !== null && p !== undefined && !(typeof p === 'string' && p.trim() === ''));
  }
  if (typeof v === 'string' && v.trim() !== '') return [v];
  if (isObj(v) && Array.isArray(v.problems)) return normalizeProblems(v.problems);
  return [];
}

function validateFactory(f: unknown): string[] {
  const p: string[] = [];
  if (!isObj(f)) return ['factory.json must be an object'];
  if (f.schemaVersion !== 1) p.push('schemaVersion must be 1');
  if (!isStr(f.name)) p.push('name must be a non-empty string');
  if (!isStr(f.summary)) p.push('summary must be a non-empty string');

  const ctx = f.context;
  if (!isObj(ctx)) p.push('context must be an object');
  else {
    for (const k of ['app', 'environment', 'actsFor']) {
      if (!isStr(ctx[k])) p.push('context.' + k + ' must be a non-empty string');
    }
    if (!Array.isArray(ctx.readableData)) p.push('context.readableData must be an array');
  }

  const budget = f.budget;
  if (!isObj(budget)) p.push('budget must be an object');
  else {
    if (!isNum(budget.maxRunUsd) || budget.maxRunUsd < 0) p.push('budget.maxRunUsd must be a non-negative number');
    if (!isNum(budget.reserveBeforeCallUsd) || budget.reserveBeforeCallUsd < 0) {
      p.push('budget.reserveBeforeCallUsd must be a non-negative number');
    }
  }

  if (f.permissions !== undefined) {
    if (!Array.isArray(f.permissions)) p.push('permissions must be an array');
    else {
      f.permissions.forEach((perm, i) => {
        if (!isObj(perm) || !isStr(perm.action) || !isStr(perm.scope)) {
          p.push('permissions[' + i + '] needs action and scope strings');
        }
      });
    }
  }

  const stepIds = new Set<string>();
  if (!Array.isArray(f.steps) || f.steps.length === 0) p.push('steps must be a non-empty array');
  else {
    f.steps.forEach((s, i) => {
      const at = 'steps[' + i + ']';
      if (!isObj(s)) {
        p.push(at + ' must be an object');
        return;
      }
      if (!isStr(s.id)) p.push(at + '.id must be a non-empty string');
      else if (stepIds.has(s.id)) p.push(at + '.id "' + s.id + '" is duplicated');
      else stepIds.add(s.id);
      if (!isStr(s.summary)) p.push(at + '.summary must be a non-empty string');
      if (s.kind !== 'ai' && s.kind !== 'code') p.push(at + '.kind must be "ai" or "code"');
      if (!Array.isArray(s.inputs)) p.push(at + '.inputs must be an array');
      if (!Array.isArray(s.outputs)) p.push(at + '.outputs must be an array');
      if (!isStr(s.placement)) p.push(at + '.placement must be a non-empty string');
      if (!isObj(s.mock)) p.push(at + '.mock must be an object');
      if (s.after !== undefined && !Array.isArray(s.after)) p.push(at + '.after must be an array');
      if (s.outsideActions !== undefined && !Array.isArray(s.outsideActions)) {
        p.push(at + '.outsideActions must be an array');
      }
      if (s.kind === 'ai') {
        const ai = s.ai;
        if (!isObj(ai)) p.push(at + '.ai must be an object for an ai step');
        else {
          if (!isStr(ai.model)) p.push(at + '.ai.model must be a non-empty string');
          if (!isStr(ai.promptFile)) p.push(at + '.ai.promptFile must be a non-empty string');
          if (!Array.isArray(ai.tools)) p.push(at + '.ai.tools must be an array');
          if (ai.fallbackOrder !== undefined && !Array.isArray(ai.fallbackOrder)) {
            p.push(at + '.ai.fallbackOrder must be an array');
          }
          if (ai.timeoutMs !== undefined && !isNum(ai.timeoutMs)) p.push(at + '.ai.timeoutMs must be a number');
        }
      }
    });
    f.steps.forEach((s, i) => {
      if (isObj(s) && Array.isArray(s.after)) {
        for (const a of s.after) {
          if (typeof a !== 'string' || !stepIds.has(a)) {
            p.push('steps[' + i + '].after references unknown step "' + String(a) + '"');
          }
        }
      }
    });
  }

  const iface = f.interface;
  if (!isObj(iface)) p.push('interface must be an object');
  else {
    for (const k of ['inputs', 'outputs', 'errors']) {
      if (!Array.isArray(iface[k])) p.push('interface.' + k + ' must be an array');
    }
    for (const k of ['inputs', 'outputs']) {
      const list = iface[k];
      if (Array.isArray(list)) {
        list.forEach((e, i) => {
          if (!isObj(e) || !isStr(e.name) || !isStr(e.type)) {
            p.push('interface.' + k + '[' + i + '] needs name and type strings');
          }
        });
      }
    }
  }

  const states = f.states;
  if (!isObj(states)) p.push('states must be an object');
  else {
    const nodeIds = new Set<string>();
    if (!Array.isArray(states.nodes) || states.nodes.length === 0) p.push('states.nodes must be a non-empty array');
    else {
      for (const n of states.nodes) {
        if (isObj(n) && isStr(n.id)) nodeIds.add(n.id);
        else p.push('states.nodes entries need an id string');
      }
    }
    if (!isStr(states.initial)) p.push('states.initial must be a non-empty string');
    else if (nodeIds.size > 0 && !nodeIds.has(states.initial)) p.push('states.initial "' + states.initial + '" is not a node');
    if (!Array.isArray(states.terminal)) p.push('states.terminal must be an array');
    else {
      for (const t of states.terminal) {
        if (typeof t !== 'string' || (nodeIds.size > 0 && !nodeIds.has(t))) {
          p.push('states.terminal references unknown node "' + String(t) + '"');
        }
      }
    }
    if (!Array.isArray(states.transitions)) p.push('states.transitions must be an array');
    else {
      states.transitions.forEach((t, i) => {
        if (!isObj(t) || !isStr(t.from) || !isStr(t.to) || !isStr(t.on)) {
          p.push('states.transitions[' + i + '] needs from, to and on strings');
        } else if (nodeIds.size > 0 && (!nodeIds.has(t.from) || !nodeIds.has(t.to))) {
          p.push('states.transitions[' + i + '] references an unknown node');
        }
      });
    }
  }

  if (!Array.isArray(f.flows) || f.flows.length === 0) p.push('flows must be a non-empty array');
  else {
    f.flows.forEach((fl, i) => {
      if (!isObj(fl) || !isStr(fl.name) || !Array.isArray(fl.steps)) {
        p.push('flows[' + i + '] needs a name and a steps array');
        return;
      }
      for (const sid of fl.steps) {
        if (typeof sid !== 'string' || !stepIds.has(sid)) {
          p.push('flows[' + i + '].steps references unknown step "' + String(sid) + '"');
        }
      }
    });
  }

  if (f.failures !== undefined && !Array.isArray(f.failures)) p.push('failures must be an array');
  if (f.data !== undefined && !Array.isArray(f.data)) p.push('data must be an array');
  return p;
}

function describe(problems: unknown[]): string {
  return problems.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join('; ');
}

function buildPrompt(round: number): string {
  return [
    'You are fixing a factory.json (schema version 1) so it passes the self-check.',
    'This is fix round ' + round + ' of ' + MAX_ROUNDS + '.',
    'Facts: "factory.json" is the current file; "self-check-problems" lists what is wrong.',
    'Change only what is needed to resolve every listed problem. Keep names, ids, and unrelated content as they are.',
    'Do not call tools and do not write anywhere except factory.json.',
    'Reply with an object whose "factory.json" field is the complete corrected factory.json object.',
  ].join('\n');
}

export async function executeFixFactory(input: Record<string, unknown>, deps: Deps): Promise<Record<string, unknown>> {
  const original = input['factory.json'];
  let problems = normalizeProblems(input['self-check-problems']);

  // Self-check passed: skip, leave factory.json unchanged.
  if (problems.length === 0) return { 'factory.json': original };

  let factory: unknown = parseFactory(original) ?? original;

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    let reply: unknown;
    try {
      reply = await deps.model({
        prompt: buildPrompt(round),
        facts: { 'factory.json': factory, 'self-check-problems': problems },
      });
    } catch (e) {
      const err = e as { code?: unknown; message?: unknown };
      if (err && typeof err.code === 'string' && err.code !== '') throw e;
      fail('E_MODEL_FAILED', 'model call failed: ' + String(err && err.message ? err.message : e));
    }
    if (!isObj(reply)) fail('E_MODEL_FAILED', 'model reply is not an object');

    const candidate = parseFactory(reply['factory.json']);
    const found = candidate === undefined
      ? ['model reply has no factory.json object']
      : validateFactory(candidate);

    if (found.length === 0 && candidate !== undefined) {
      await deps.fs('write-design-dir', {
        path: 'factory.json',
        content: JSON.stringify(candidate, null, 2),
      });
      return { 'factory.json': candidate };
    }

    // Invalid output is not accepted; it counts as a round. Feed the new problems back.
    problems = found;
    if (candidate !== undefined) factory = candidate;
  }

  return fail(
    'E_SCHEMA_PROBLEMS',
    'factory.json still has problems after ' + MAX_ROUNDS + ' rounds: ' + describe(problems),
    { problems },
  );
}
