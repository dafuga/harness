const MAX_ROUNDS = 2;

function isObj(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}
function str(v: unknown): boolean {
  return typeof v === 'string' && v.length > 0;
}
function strArr(v: unknown): boolean {
  return Array.isArray(v) && v.every((x) => typeof x === 'string');
}

function checkFactory(f: unknown): string[] {
  const p: string[] = [];
  if (!isObj(f)) return ['factory.json must be a JSON object'];
  if (f.schemaVersion !== 1) p.push('schemaVersion must be 1');
  if (!str(f.name)) p.push('name must be a non-empty string');
  if (!str(f.summary)) p.push('summary must be a non-empty string');

  if (!isObj(f.context)) p.push('context must be an object');
  else {
    for (const k of ['app', 'environment', 'actsFor']) {
      if (!str(f.context[k])) p.push('context.' + k + ' must be a non-empty string');
    }
    if (!strArr(f.context.readableData)) p.push('context.readableData must be an array of strings');
  }

  if (!isObj(f.budget)) p.push('budget must be an object');
  else {
    for (const k of ['maxRunUsd', 'reserveBeforeCallUsd']) {
      const v = f.budget[k];
      if (typeof v !== 'number' || !isFinite(v) || v < 0) p.push('budget.' + k + ' must be a non-negative number');
    }
  }

  if (!Array.isArray(f.permissions)) p.push('permissions must be an array');
  else {
    f.permissions.forEach((x, i) => {
      if (!isObj(x)) { p.push('permissions[' + i + '] must be an object'); return; }
      if (!str(x.action)) p.push('permissions[' + i + '].action must be a non-empty string');
      if (!str(x.scope)) p.push('permissions[' + i + '].scope must be a non-empty string');
      if (x.limits !== undefined && !isObj(x.limits)) p.push('permissions[' + i + '].limits must be an object');
    });
  }

  const stepIds: string[] = [];
  if (!Array.isArray(f.steps) || f.steps.length === 0) p.push('steps must be a non-empty array');
  else {
    f.steps.forEach((x, i) => {
      if (!isObj(x)) { p.push('steps[' + i + '] must be an object'); return; }
      if (!str(x.id)) p.push('steps[' + i + '].id must be a non-empty string');
      else stepIds.push(x.id as string);
      if (!str(x.summary)) p.push('steps[' + i + '].summary must be a non-empty string');
      if (!str(x.kind)) p.push('steps[' + i + '].kind must be a non-empty string');
      if (!strArr(x.inputs)) p.push('steps[' + i + '].inputs must be an array of strings');
      if (!strArr(x.outputs)) p.push('steps[' + i + '].outputs must be an array of strings');
      if (!str(x.placement)) p.push('steps[' + i + '].placement must be a non-empty string');
      if (x.mock !== undefined && !isObj(x.mock)) p.push('steps[' + i + '].mock must be an object');
    });
  }

  if (!isObj(f.interface)) p.push('interface must be an object');
  else {
    for (const k of ['inputs', 'outputs']) {
      const arr = f.interface[k];
      if (!Array.isArray(arr)) { p.push('interface.' + k + ' must be an array'); continue; }
      arr.forEach((x, i) => {
        if (!isObj(x) || !str(x.name) || !str(x.type) || typeof x.description !== 'string') {
          p.push('interface.' + k + '[' + i + '] needs name, type, description');
        }
      });
    }
    const errs = f.interface.errors;
    if (!Array.isArray(errs)) p.push('interface.errors must be an array');
    else {
      errs.forEach((x, i) => {
        if (!isObj(x) || !str(x.code) || typeof x.when !== 'string') {
          p.push('interface.errors[' + i + '] needs code and when');
        }
      });
    }
  }

  if (!isObj(f.states)) p.push('states must be an object');
  else {
    const s = f.states;
    const nodeIds: string[] = [];
    if (!Array.isArray(s.nodes) || s.nodes.length === 0) p.push('states.nodes must be a non-empty array');
    else {
      s.nodes.forEach((x, i) => {
        if (!isObj(x) || !str(x.id) || typeof x.description !== 'string') {
          p.push('states.nodes[' + i + '] needs id and description');
        } else nodeIds.push(x.id as string);
      });
    }
    if (!str(s.initial)) p.push('states.initial must be a non-empty string');
    else if (nodeIds.length && nodeIds.indexOf(s.initial as string) < 0) p.push('states.initial "' + String(s.initial) + '" is not a node');
    if (!strArr(s.terminal)) p.push('states.terminal must be an array of strings');
    else {
      for (const t of s.terminal as string[]) {
        if (nodeIds.length && nodeIds.indexOf(t) < 0) p.push('states.terminal "' + t + '" is not a node');
      }
    }
    if (!Array.isArray(s.transitions)) p.push('states.transitions must be an array');
    else {
      s.transitions.forEach((x, i) => {
        if (!isObj(x) || !str(x.from) || !str(x.to) || !str(x.on)) {
          p.push('states.transitions[' + i + '] needs from, to, on');
          return;
        }
        if (nodeIds.length && nodeIds.indexOf(x.from as string) < 0) p.push('states.transitions[' + i + '].from is not a node');
        if (nodeIds.length && nodeIds.indexOf(x.to as string) < 0) p.push('states.transitions[' + i + '].to is not a node');
      });
    }
  }

  if (!Array.isArray(f.flows) || f.flows.length === 0) p.push('flows must be a non-empty array');
  else {
    f.flows.forEach((x, i) => {
      if (!isObj(x) || !str(x.name) || !strArr(x.steps) || typeof x.description !== 'string') {
        p.push('flows[' + i + '] needs name, steps, description');
        return;
      }
      for (const sid of x.steps as string[]) {
        if (stepIds.length && stepIds.indexOf(sid) < 0) p.push('flows[' + i + '] references unknown step "' + sid + '"');
      }
    });
  }

  if (!Array.isArray(f.failures)) p.push('failures must be an array');
  else {
    f.failures.forEach((x, i) => {
      if (!isObj(x) || !str(x.action) || !str(x.failure) || !str(x.handling)) {
        p.push('failures[' + i + '] needs action, failure, handling');
      }
    });
  }

  if (!Array.isArray(f.data)) p.push('data must be an array');
  else {
    f.data.forEach((x, i) => {
      if (!isObj(x) || !str(x.name) || !str(x.owner) || !strArr(x.fields) || !str(x.persistence)) {
        p.push('data[' + i + '] needs name, owner, fields, persistence');
      }
    });
  }

  return p;
}

function normalizeProblems(v: unknown): string[] {
  if (v === undefined || v === null) return [];
  if (Array.isArray(v)) {
    return v
      .map((x) => (typeof x === 'string' ? x : JSON.stringify(x)))
      .filter((x) => typeof x === 'string' && x.trim().length > 0);
  }
  if (typeof v === 'string') return v.trim().length > 0 ? [v] : [];
  if (isObj(v)) return Object.keys(v).length > 0 ? [JSON.stringify(v)] : [];
  return [String(v)];
}

function parseFactory(v: unknown): { value: unknown; problem?: string } {
  if (typeof v === 'string') {
    try {
      return { value: JSON.parse(v) };
    } catch (_e) {
      return { value: undefined, problem: 'factory.json is not valid JSON' };
    }
  }
  return { value: v };
}

function fail(code: string, message: string, problems: string[]): Error {
  const err = new Error(message) as Error & { code?: string; problems?: string[] };
  err.code = code;
  err.problems = problems;
  return err;
}

export async function executeFixFactory(
  input: Record<string, unknown>,
  deps: {
    fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
    tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>;
    model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>>;
  },
): Promise<Record<string, unknown>> {
  const original = input['factory.json'];
  let problems = normalizeProblems(input['self-check-problems']);

  // Skipped when self-check passes.
  if (problems.length === 0) {
    return { 'factory.json': original };
  }

  let current: unknown = parseFactory(original).value;
  if (current === undefined) current = original;

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    // Model errors (E_BUDGET_CAP, E_PAID_CALL_IN_MOCK, E_MODEL_FAILED) propagate as is.
    const reply = await deps.model({
      prompt:
        'Fix factory.json so that it passes the factory.json v1 schema and resolves every self-check problem. ' +
        'Change only factory.json. Use no tools. Return the full corrected file as "factory.json". Round ' +
        round + ' of ' + MAX_ROUNDS + '.',
      facts: { 'factory.json': current, 'self-check-problems': problems },
    });

    if (!isObj(reply) || reply['factory.json'] === undefined || reply['factory.json'] === null) {
      problems = ['model reply has no factory.json output'];
      continue;
    }
    const parsed = parseFactory(reply['factory.json']);
    if (parsed.problem) {
      problems = [parsed.problem];
      continue;
    }
    const found = checkFactory(parsed.value);
    if (found.length > 0) {
      // Invalid output is not accepted; it counts as a round. Keep the last accepted file as base.
      problems = found;
      continue;
    }

    // Self-check passes: write the fixed file and return it.
    await deps.fs('write-design-dir', {
      path: 'factory.json',
      content: JSON.stringify(parsed.value, null, 2),
    });
    return { 'factory.json': parsed.value };
  }

  throw fail(
    'E_SCHEMA_PROBLEMS',
    'E_SCHEMA_PROBLEMS: problems remain after ' + MAX_ROUNDS + ' rounds: ' + problems.join('; '),
    problems,
  );
}
