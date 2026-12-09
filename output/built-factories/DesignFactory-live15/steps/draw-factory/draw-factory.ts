const PROMPT = [
  'You are drawing factory.json (factory.json v1) for a design from a checked brief.',
  'Facts provided: "checked-brief" (the approved brief) and "factory-spec-schema" (the schema that factory.json must follow).',
  'Reply with one JSON object with a single field "factory.json" whose value is the complete factory.json object. No prose, no markdown, no tools.',
  'factory.json v1 fields: schemaVersion (1), name, summary, context {app, environment, actsFor, readableData[]}, budget {maxRunUsd, reserveBeforeCallUsd},',
  'permissions[] {action, scope, limits}, steps[] {id, summary, kind ("ai" or "code"), inputs[], outputs[], after[], placement, outsideActions[], mock {mode}},',
  'an ai step also has ai {model, effort, fallbackOrder[], promptFile, tools[], spendCap {perRunUsd, perMinuteUsd}, timeoutMs, validationCheck {name, mode}},',
  'interface {inputs[], outputs[], errors[]}, states {initial, terminal[], nodes[], transitions[]}, flows[] {name, steps[], description},',
  'failures[] {action, failure, handling}, data[] {name, owner, fields[], persistence}.',
  'Draw every name, step, permission, and failure from the brief itself. Follow the schema exactly. Every outside action a step uses must appear in permissions and in failures.'
].join('\n');

function isPlainObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function withCode(e, fallbackCode) {
  if (e && typeof e === 'object' && typeof e.code === 'string' && e.code) return e;
  const err = new Error(e && e.message ? String(e.message) : String(fallbackCode));
  err.code = fallbackCode;
  return err;
}

function codedError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function parseCandidate(value) {
  if (typeof value === 'string') {
    let text = value.trim();
    if (text.startsWith('```')) {
      text = text.replace(/^```[a-zA-Z]*\s*/, '').replace(/```\s*$/, '').trim();
    }
    try {
      return JSON.parse(text);
    } catch (e) {
      return undefined;
    }
  }
  return value;
}

export async function executeDrawFactory(input, deps) {
  const facts = {
    'checked-brief': input ? input['checked-brief'] : undefined,
    'factory-spec-schema': input ? input['factory-spec-schema'] : undefined
  };

  let reply;
  try {
    reply = await deps.model({ prompt: PROMPT, facts });
  } catch (e) {
    throw withCode(e, 'E_MODEL_FAILED');
  }

  let candidate;
  if (isPlainObject(reply)) {
    if (Object.prototype.hasOwnProperty.call(reply, 'factory.json')) {
      candidate = parseCandidate(reply['factory.json']);
    } else if (Object.prototype.hasOwnProperty.call(reply, 'schemaVersion')) {
      candidate = reply;
    }
  }
  if (!isPlainObject(candidate)) {
    throw codedError('E_OUTPUT_NOT_JSON_OBJECT', 'The model reply did not contain factory.json as a JSON object.');
  }

  const content = JSON.stringify(candidate, null, 2);
  try {
    await deps.fs('write-design-dir', { path: 'factory.json', content });
  } catch (e) {
    const err = new Error('Could not write factory.json to the design directory: ' + (e && e.message ? e.message : 'write failed'));
    err.code = 'E_DESIGN_DIR_WRITE_FAILED';
    throw err;
  }

  return { 'factory.json': candidate };
}
