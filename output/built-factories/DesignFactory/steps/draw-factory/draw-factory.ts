function fail(code, message, extra) {
  const err = new Error(message || code);
  err.code = code;
  if (extra) {
    for (const k of Object.keys(extra)) err[k] = extra[k];
  }
  return err;
}

function kindOf(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  return typeof v;
}

function describeType(t) {
  switch (t) {
    case 'object': return 'an object';
    case 'array': return 'an array';
    case 'string': return 'a string';
    case 'number': return 'a number';
    case 'integer': return 'an integer';
    case 'boolean': return 'a boolean';
    case 'null': return 'null';
    default: return String(t);
  }
}

function matchesType(t, v) {
  switch (t) {
    case 'object': return v !== null && typeof v === 'object' && !Array.isArray(v);
    case 'array': return Array.isArray(v);
    case 'string': return typeof v === 'string';
    case 'number': return typeof v === 'number' && Number.isFinite(v);
    case 'integer': return typeof v === 'number' && Number.isInteger(v);
    case 'boolean': return typeof v === 'boolean';
    case 'null': return v === null;
    default: return true;
  }
}

function resolveRef(root, ref) {
  if (typeof ref !== 'string' || ref.charAt(0) !== '#') return undefined;
  if (ref === '#') return root;
  const parts = ref.slice(1).split('/').slice(1);
  let cur = root;
  for (const raw of parts) {
    const key = raw.replace(/~1/g, '/').replace(/~0/g, '~');
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = cur[key];
  }
  return cur;
}

function sameJson(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function show(v) {
  const s = JSON.stringify(v);
  return s === undefined ? String(v) : s;
}

function check(schema, value, path, root, problems) {
  if (schema === null || typeof schema !== 'object' || Array.isArray(schema)) return;

  if (typeof schema.$ref === 'string') {
    const target = resolveRef(root, schema.$ref);
    if (target !== undefined) check(target, value, path, root, problems);
  }

  if (Array.isArray(schema.allOf)) {
    for (const sub of schema.allOf) check(sub, value, path, root, problems);
  }

  const alts = Array.isArray(schema.anyOf) ? schema.anyOf : Array.isArray(schema.oneOf) ? schema.oneOf : null;
  if (alts) {
    let ok = false;
    let best = null;
    for (const sub of alts) {
      const local = [];
      check(sub, value, path, root, local);
      if (local.length === 0) { ok = true; break; }
      if (best === null || local.length < best.length) best = local;
    }
    if (!ok) {
      if (best && best.length > 0 && alts.length > 0) {
        const typed = alts.filter((s) => s && typeof s === 'object' && typeof s.type === 'string');
        const typeOk = typed.some((s) => matchesType(s.type, value));
        if (typed.length === alts.length && !typeOk) {
          problems.push(path + ': expected ' + typed.map((s) => describeType(s.type)).join(' or ') + ', got ' + kindOf(value));
        } else {
          for (const p of best) problems.push(p);
        }
      } else {
        problems.push(path + ': does not match any allowed shape');
      }
    }
  }

  if ('const' in schema && !sameJson(schema.const, value)) {
    problems.push(path + ': expected the value ' + show(schema.const) + ', got ' + show(value));
  }
  if (Array.isArray(schema.enum) && !schema.enum.some((e) => sameJson(e, value))) {
    problems.push(path + ': expected one of ' + schema.enum.map(show).join(', ') + ', got ' + show(value));
  }

  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => matchesType(t, value))) {
      problems.push(path + ': expected ' + types.map(describeType).join(' or ') + ', got ' + kindOf(value));
      return;
    }
  }

  if (matchesType('object', value)) {
    const props = schema.properties && typeof schema.properties === 'object' ? schema.properties : {};
    if (Array.isArray(schema.required)) {
      for (const key of schema.required) {
        if (!Object.prototype.hasOwnProperty.call(value, key) || value[key] === undefined) {
          let want = '';
          const ps = props[key];
          if (ps && typeof ps === 'object') {
            const r = typeof ps.$ref === 'string' ? resolveRef(root, ps.$ref) : ps;
            if (r && typeof r.type === 'string') want = ' (expected ' + describeType(r.type) + ')';
            else if (r && Array.isArray(r.enum)) want = ' (expected one of ' + r.enum.map(show).join(', ') + ')';
          }
          problems.push(path + '.' + key + ': missing required field' + want);
        }
      }
    }
    for (const key of Object.keys(value)) {
      if (Object.prototype.hasOwnProperty.call(props, key)) {
        check(props[key], value[key], path + '.' + key, root, problems);
      } else if (schema.additionalProperties === false) {
        problems.push(path + '.' + key + ': unexpected field; the schema allows only ' + (Object.keys(props).join(', ') || 'no fields'));
      } else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
        check(schema.additionalProperties, value[key], path + '.' + key, root, problems);
      }
    }
  }

  if (Array.isArray(value)) {
    if (typeof schema.minItems === 'number' && value.length < schema.minItems) {
      problems.push(path + ': expected an array with at least ' + schema.minItems + ' items, got ' + value.length);
    }
    if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) {
      problems.push(path + ': expected an array with at most ' + schema.maxItems + ' items, got ' + value.length);
    }
    const prefix = Array.isArray(schema.prefixItems) ? schema.prefixItems : [];
    for (let i = 0; i < value.length; i++) {
      if (i < prefix.length) check(prefix[i], value[i], path + '[' + i + ']', root, problems);
      else if (schema.items && typeof schema.items === 'object') check(schema.items, value[i], path + '[' + i + ']', root, problems);
    }
  }

  if (typeof value === 'string') {
    if (typeof schema.minLength === 'number' && value.length < schema.minLength) {
      problems.push(path + ': expected a string of at least ' + schema.minLength + ' characters, got ' + value.length);
    }
    if (typeof schema.maxLength === 'number' && value.length > schema.maxLength) {
      problems.push(path + ': expected a string of at most ' + schema.maxLength + ' characters, got ' + value.length);
    }
    if (typeof schema.pattern === 'string') {
      let re = null;
      try { re = new RegExp(schema.pattern); } catch (e) { re = null; }
      if (re && !re.test(value)) problems.push(path + ': expected a string matching ' + schema.pattern + ', got ' + show(value));
    }
  }

  if (typeof value === 'number') {
    if (typeof schema.minimum === 'number' && value < schema.minimum) problems.push(path + ': expected a number >= ' + schema.minimum + ', got ' + value);
    if (typeof schema.maximum === 'number' && value > schema.maximum) problems.push(path + ': expected a number <= ' + schema.maximum + ', got ' + value);
    if (typeof schema.exclusiveMinimum === 'number' && value <= schema.exclusiveMinimum) problems.push(path + ': expected a number > ' + schema.exclusiveMinimum + ', got ' + value);
    if (typeof schema.exclusiveMaximum === 'number' && value >= schema.exclusiveMaximum) problems.push(path + ': expected a number < ' + schema.exclusiveMaximum + ', got ' + value);
  }
}

function toSchema(raw) {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const p = JSON.parse(raw);
      if (p && typeof p === 'object' && !Array.isArray(p)) return p;
    } catch (e) {
      return null;
    }
  }
  return null;
}

function parseFactory(raw) {
  let v = raw;
  if (typeof v === 'string') {
    let text = v.trim();
    const fence = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    if (fence) text = fence[1];
    try {
      v = JSON.parse(text);
    } catch (e) {
      throw fail('E_OUTPUT_NOT_JSON_OBJECT', 'The model reply for factory.json is not valid JSON.');
    }
  }
  if (v === null || typeof v !== 'object' || Array.isArray(v)) {
    throw fail('E_OUTPUT_NOT_JSON_OBJECT', 'factory.json must be a JSON object, got ' + kindOf(v) + '.');
  }
  return v;
}

export async function executeDrawFactory(input, deps) {
  const brief = input['checked-brief'];
  const schemaRaw = input['factory-spec-schema'];

  const prompt = [
    'Draw factory.json for the checked brief, following factory.json v1.',
    'Reply with exactly one top-level "factory.json" field. Its value is the spec itself, starting with schemaVersion and name.',
    'It must match the JSON Schema given in the fact "factory-spec-schema" exactly: use the exact field names, allowed values and types it lists, and add no fields it does not list.',
    'For data persistence use only one of the values the schema allows (for example memory, database, git or external).',
    'Derive the name, summary, steps, permissions, interface, states, flows, failures and data only from the "checked-brief" fact.',
    'Do not use tools. Do not include prose, comments or code fences outside the JSON.'
  ].join('\n');

  let reply;
  try {
    reply = await deps.model({
      prompt,
      facts: { 'checked-brief': brief, 'factory-spec-schema': schemaRaw }
    });
  } catch (err) {
    if (err && typeof err === 'object' && typeof err.code === 'string') throw err;
    throw fail('E_MODEL_FAILED', 'The model call failed: ' + (err && err.message ? err.message : String(err)));
  }

  if (reply === null || typeof reply !== 'object' || Array.isArray(reply)) {
    throw fail('E_OUTPUT_NOT_JSON_OBJECT', 'The model reply is not an object.');
  }

  let raw;
  if (Object.prototype.hasOwnProperty.call(reply, 'factory.json')) raw = reply['factory.json'];
  else if (Object.prototype.hasOwnProperty.call(reply, 'schemaVersion')) raw = reply;
  else raw = undefined;

  const draft = parseFactory(raw);
  const factory = Object.keys(draft).length === 1 && Object.hasOwn(draft, 'factory.json')
    ? parseFactory(draft['factory.json'])
    : draft;

  const schema = toSchema(schemaRaw);
  if (schema) {
    const problems = [];
    check(schema, factory, '$', schema, problems);
    if (problems.length > 0) {
      throw fail('E_SCHEMA_PROBLEMS', 'factory.json does not match the schema: ' + problems.join('; '), { problems });
    }
  }

  const content = JSON.stringify(factory, null, 2) + '\n';
  try {
    await deps.fs('write-design-dir', { path: 'factory.json', content });
  } catch (err) {
    throw fail('E_DESIGN_DIR_WRITE_FAILED', 'Could not write factory.json: ' + (err && err.message ? err.message : String(err)));
  }

  return { 'factory.json': factory };
}
