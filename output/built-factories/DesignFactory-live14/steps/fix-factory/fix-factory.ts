function fail(code, message, extra) {
  const err = new Error(message);
  err.code = code;
  if (extra) {
    for (const k of Object.keys(extra)) err[k] = extra[k];
  }
  return err;
}

function isObj(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function isStr(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function parseMaybeJson(v) {
  if (typeof v === 'string') {
    try {
      return JSON.parse(v);
    } catch (e) {
      return undefined;
    }
  }
  return v;
}

function normalizeProblems(raw) {
  if (raw === undefined || raw === null) return [];
  if (typeof raw === 'string') {
    const t = raw.trim();
    return t ? [t] : [];
  }
  if (Array.isArray(raw)) {
    return raw
      .map((p) => (typeof p === 'string' ? p.trim() : p === undefined || p === null ? '' : JSON.stringify(p)))
      .filter((p) => p.length > 0);
  }
  if (isObj(raw) && Array.isArray(raw.problems)) return normalizeProblems(raw.problems);
  return [JSON.stringify(raw)];
}

function selfCheck(f) {
  const p = [];
  if (!isObj(f)) return ['factory.json: must be a JSON object'];
  if (f.schemaVersion !== 1) p.push('schemaVersion: must be 1');
  if (!isStr(f.name)) p.push('name: required non-empty string');
  if (!isStr(f.summary)) p.push('summary: required non-empty string');

  if (!isObj(f.context)) p.push('context: required object');
  else {
    for (const k of ['app', 'environment', 'actsFor']) {
      if (!isStr(f.context[k])) p.push('context.' + k + ': required non-empty string');
    }
    if (!Array.isArray(f.context.readableData)) p.push('context.readableData: required array');
  }

  if (!isObj(f.budget)) p.push('budget: required object');
  else {
    if (typeof f.budget.maxRunUsd !== 'number' || !(f.budget.maxRunUsd >= 0)) p.push('budget.maxRunUsd: required non-negative number');
    if (typeof f.budget.reserveBeforeCallUsd !== 'number' || !(f.budget.reserveBeforeCallUsd >= 0)) p.push('budget.reserveBeforeCallUsd: required non-negative number');
  }

  if (!Array.isArray(f.permissions)) p.push('permissions: required array');
  else {
    f.permissions.forEach((perm, i) => {
      if (!isObj(perm) || !isStr(perm.action)) p.push('permissions[' + i + '].action: required string');
    });
  }

  const stepIds = [];
  if (!Array.isArray(f.steps) || f.steps.length === 0) p.push('steps: required non-empty array');
  else {
    f.steps.forEach((s, i) => {
      const at = 'steps[' + i + ']';
      if (!isObj(s)) {
        p.push(at + ': must be an object');
        return;
      }
      if (!isStr(s.id)) p.push(at + '.id: required string');
      else if (stepIds.indexOf(s.id) >= 0) p.push(at + '.id: duplicate id ' + s.id);
      else stepIds.push(s.id);
      if (!isStr(s.summary)) p.push(at + '.summary: required string');
      if (s.kind !== 'ai' && s.kind !== 'code') p.push(at + '.kind: must be "ai" or "code"');
      if (!Array.isArray(s.inputs)) p.push(at + '.inputs: required array');
      if (!Array.isArray(s.outputs)) p.push(at + '.outputs: required array');
      if (!isStr(s.placement)) p.push(at + '.placement: required string');
      if (!isObj(s.mock)) p.push(at + '.mock: required object');
      if (s.kind === 'ai') {
        if (!isObj(s.ai)) p.push(at + '.ai: required object for ai step');
        else if (!isStr(s.ai.model)) p.push(at + '.ai.model: required string');
      }
    });
    f.steps.forEach((s, i) => {
      if (isObj(s) && Array.isArray(s.after)) {
        s.after.forEach((a) => {
          if (stepIds.indexOf(a) < 0) p.push('steps[' + i + '].after: unknown step ' + String(a));
        });
      }
    });
  }

  if (!isObj(f.interface)) p.push('interface: required object');
  else {
    for (const k of ['inputs', 'outputs', 'errors']) {
      if (!Array.isArray(f.interface[k])) p.push('interface.' + k + ': required array');
    }
  }

  if (!isObj(f.states)) p.push('states: required object');
  else {
    if (!isStr(f.states.initial)) p.push('states.initial: required string');
    if (!Array.isArray(f.states.terminal)) p.push('states.terminal: required array');
    if (!Array.isArray(f.states.nodes)) p.push('states.nodes: required array');
    if (!Array.isArray(f.states.transitions)) p.push('states.transitions: required array');
    if (Array.isArray(f.states.nodes) && isStr(f.states.initial)) {
      const ids = f.states.nodes.map((n) => (isObj(n) ? n.id : undefined));
      if (ids.indexOf(f.states.initial) < 0) p.push('states.initial: not among states.nodes');
    }
  }

  if (!Array.isArray(f.flows)) p.push('flows: required array');
  else {
    f.flows.forEach((fl, i) => {
      if (!isObj(fl) || !isStr(fl.name) || !Array.isArray(fl.steps)) p.push('flows[' + i + ']: needs name and steps array');
      else {
        fl.steps.forEach((sid) => {
          if (stepIds.length && stepIds.indexOf(sid) < 0) p.push('flows[' + i + '].steps: unknown step ' + String(sid));
        });
      }
    });
  }
  if (!Array.isArray(f.failures)) p.push('failures: required array');
  if (!Array.isArray(f.data)) p.push('data: required array');
  return p;
}

export async function executeFixFactory(input, deps) {
  const rawFactory = input['factory.json'];
  let problems = normalizeProblems(input['self-check-problems']);

  // Skipped when self-check passes.
  if (problems.length === 0) {
    return { 'factory.json': rawFactory };
  }

  let current = parseMaybeJson(rawFactory);
  const maxRounds = 2;

  for (let round = 1; round <= maxRounds; round++) {
    const facts = {
      'factory.json': current === undefined ? rawFactory : current,
      'self-check-problems': problems,
      round,
    };
    const prompt =
      'Fix factory.json so it passes the factory.json v1 schema self-check. ' +
      'Change only factory.json; use no tools. Resolve every listed self-check problem and keep everything else unchanged. ' +
      'Reply with the complete corrected factory.json as the field "factory.json".';

    let reply;
    try {
      reply = await deps.model({ prompt, facts });
    } catch (e) {
      if (e && typeof e === 'object' && typeof e.code === 'string') throw e;
      throw fail('E_MODEL_FAILED', 'model call failed: ' + (e && e.message ? e.message : String(e)));
    }

    let candidate;
    let found;
    if (!isObj(reply)) {
      found = ['model reply: not an object'];
    } else if (reply['factory.json'] === undefined || reply['factory.json'] === null) {
      found = ['model reply: missing field "factory.json"'];
    } else {
      candidate = parseMaybeJson(reply['factory.json']);
      if (candidate === undefined) found = ['model reply: factory.json is not valid JSON'];
      else found = selfCheck(candidate);
    }

    if (found.length === 0) {
      await deps.fs('write-design-dir', {
        path: 'factory.json',
        content: JSON.stringify(candidate, null, 2) + '\n',
      });
      return { 'factory.json': candidate };
    }

    problems = found;
    if (isObj(candidate)) current = candidate;
  }

  throw fail(
    'E_SCHEMA_PROBLEMS',
    'factory.json still has ' + problems.length + ' self-check problem(s) after ' + maxRounds + ' rounds: ' + problems.join('; '),
    { problems }
  );
}
