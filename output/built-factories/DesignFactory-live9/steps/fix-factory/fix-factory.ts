const MAX_ROUNDS = 2;

function fail(code, message, extra) {
  const e = new Error(message || code);
  e.code = code;
  if (extra) Object.assign(e, extra);
  return e;
}

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function normalizeProblems(raw) {
  if (raw === undefined || raw === null) return [];
  if (Array.isArray(raw)) return raw.filter((p) => p !== null && p !== undefined && p !== '');
  if (typeof raw === 'string') return raw.trim() === '' ? [] : [raw];
  if (isPlainObject(raw)) {
    if (Array.isArray(raw.problems)) return normalizeProblems(raw.problems);
    return Object.keys(raw).length === 0 ? [] : [raw];
  }
  return [raw];
}

function coerceFactory(value) {
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch (e) {
      return value;
    }
  }
  return value;
}

function localSchemaProblems(factory) {
  const problems = [];
  if (!isPlainObject(factory)) {
    problems.push('factory.json must be a JSON object');
    return problems;
  }
  if (Object.keys(factory).length === 0) {
    problems.push('factory.json must not be empty');
  }
  return problems;
}

async function selfCheck(factory, deps) {
  const tool = deps && deps.tools && (deps.tools['self-check'] || deps.tools['selfCheck']);
  if (typeof tool === 'function') {
    const res = await tool({ 'factory.json': factory });
    if (isPlainObject(res)) {
      const raw = res['self-check-problems'] !== undefined ? res['self-check-problems'] : res.problems;
      return normalizeProblems(raw);
    }
    return normalizeProblems(res);
  }
  return localSchemaProblems(factory);
}

export async function executeFixFactory(input, deps) {
  const inp = isPlainObject(input) ? input : {};
  const original = coerceFactory(inp['factory.json']);
  let problems = normalizeProblems(inp['self-check-problems']);

  // Skipped when self-check passes.
  if (problems.length === 0) {
    return { 'factory.json': original };
  }

  let current = original;
  for (let round = 1; round <= MAX_ROUNDS; round++) {
    // Model failures (E_BUDGET_CAP, E_PAID_CALL_IN_MOCK, E_MODEL_FAILED, ...) are rethrown as-is.
    const reply = await deps.model({
      prompt:
        'Fix factory.json so that it passes the factory.json v1 schema self-check. ' +
        'Change only factory.json. Use no tools. Return {"factory.json": <object>}. Round ' +
        round + ' of ' + MAX_ROUNDS + '.',
      facts: {
        'factory.json': current,
        'self-check-problems': problems,
        round,
        maxRounds: MAX_ROUNDS,
      },
    });

    if (!isPlainObject(reply) || !('factory.json' in reply)) {
      throw fail('E_MODEL_FAILED', 'model reply has no factory.json output');
    }

    const candidate = coerceFactory(reply['factory.json']);
    const localProblems = localSchemaProblems(candidate);
    if (localProblems.length > 0) {
      // Invalid file is not accepted; counts toward the rounds.
      problems = localProblems;
      continue;
    }

    const remaining = await selfCheck(candidate, deps);
    if (remaining.length === 0) {
      if (deps && typeof deps.fs === 'function') {
        await deps.fs('write-design-dir', {
          path: 'factory.json',
          content: JSON.stringify(candidate, null, 2),
        });
      }
      return { 'factory.json': candidate };
    }
    current = candidate;
    problems = remaining;
  }

  throw fail(
    'E_SCHEMA_PROBLEMS',
    'factory.json still has self-check problems after ' + MAX_ROUNDS + ' rounds: ' + JSON.stringify(problems),
    { problems }
  );
}