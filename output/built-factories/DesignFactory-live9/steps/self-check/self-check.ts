function fail(code, message) {
  const e = new Error(message);
  e.code = code;
  return e;
}

function pick(input, names) {
  if (!input || typeof input !== 'object') return undefined;
  for (const n of names) {
    if (Object.prototype.hasOwnProperty.call(input, n) && input[n] !== undefined && input[n] !== null) return input[n];
  }
  return undefined;
}

function isObj(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

const TYPES = ['string', 'number', 'integer', 'boolean', 'object', 'array', 'null'];

function resolveRef(ref, root) {
  if (ref === '#') return root;
  if (typeof ref !== 'string' || ref.indexOf('#/') !== 0) return undefined;
  const parts = ref.slice(2).split('/').map((p) => decodeURIComponent(p).replace(/~1/g, '/').replace(/~0/g, '~'));
  let cur = root;
  for (const p of parts) {
    if (cur === null || typeof cur !== 'object' || !(p in cur)) return undefined;
    cur = cur[p];
  }
  return cur;
}

function checkSchema(s, path, root, depth) {
  if (depth > 60) throw fail('E_SPEC_SCHEMA_INVALID', 'schema too deep at ' + path);
  if (typeof s === 'boolean') return;
  if (!isObj(s)) throw fail('E_SPEC_SCHEMA_INVALID', 'schema at ' + path + ' must be an object');
  if (s.type !== undefined) {
    const ts = Array.isArray(s.type) ? s.type : [s.type];
    if (ts.length === 0 || ts.some((t) => TYPES.indexOf(t) < 0)) throw fail('E_SPEC_SCHEMA_INVALID', 'bad type at ' + path);
  }
  if (s.required !== undefined && (!Array.isArray(s.required) || s.required.some((r) => typeof r !== 'string'))) {
    throw fail('E_SPEC_SCHEMA_INVALID', 'bad required at ' + path);
  }
  if (s.enum !== undefined && !Array.isArray(s.enum)) throw fail('E_SPEC_SCHEMA_INVALID', 'bad enum at ' + path);
  for (const k of ['minItems', 'maxItems', 'minLength', 'maxLength', 'minimum', 'maximum']) {
    if (s[k] !== undefined && typeof s[k] !== 'number') throw fail('E_SPEC_SCHEMA_INVALID', 'bad ' + k + ' at ' + path);
  }
  if (s.pattern !== undefined) {
    if (typeof s.pattern !== 'string') throw fail('E_SPEC_SCHEMA_INVALID', 'bad pattern at ' + path);
    try { new RegExp(s.pattern); } catch (e) { throw fail('E_SPEC_SCHEMA_INVALID', 'bad pattern at ' + path); }
  }
  for (const k of ['properties', 'definitions', '$defs', 'patternProperties']) {
    if (s[k] !== undefined) {
      if (!isObj(s[k])) throw fail('E_SPEC_SCHEMA_INVALID', 'bad ' + k + ' at ' + path);
      for (const key of Object.keys(s[k])) checkSchema(s[k][key], path + '/' + k + '/' + key, root, depth + 1);
    }
  }
  if (s.items !== undefined) {
    if (Array.isArray(s.items)) s.items.forEach((x, i) => checkSchema(x, path + '/items/' + i, root, depth + 1));
    else checkSchema(s.items, path + '/items', root, depth + 1);
  }
  if (s.additionalProperties !== undefined && typeof s.additionalProperties !== 'boolean') {
    checkSchema(s.additionalProperties, path + '/additionalProperties', root, depth + 1);
  }
  for (const k of ['allOf', 'anyOf', 'oneOf']) {
    if (s[k] !== undefined) {
      if (!Array.isArray(s[k]) || s[k].length === 0) throw fail('E_SPEC_SCHEMA_INVALID', 'bad ' + k + ' at ' + path);
      s[k].forEach((x, i) => checkSchema(x, path + '/' + k + '/' + i, root, depth + 1));
    }
  }
  if (s.not !== undefined) checkSchema(s.not, path + '/not', root, depth + 1);
  if (s.$ref !== undefined) {
    if (typeof s.$ref !== 'string' || resolveRef(s.$ref, root) === undefined) {
      throw fail('E_SPEC_SCHEMA_INVALID', 'unresolvable $ref at ' + path);
    }
  }
}

function typeOk(v, t) {
  switch (t) {
    case 'string': return typeof v === 'string';
    case 'number': return typeof v === 'number' && isFinite(v);
    case 'integer': return typeof v === 'number' && Number.isInteger(v);
    case 'boolean': return typeof v === 'boolean';
    case 'object': return isObj(v);
    case 'array': return Array.isArray(v);
    case 'null': return v === null;
    default: return false;
  }
}

function deepEq(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function validate(v, s, path, root, out, depth) {
  if (depth > 60) return;
  if (s === true) return;
  if (s === false) { out.push(path + ': no value is allowed here'); return; }
  if (!isObj(s)) return;
  if (s.$ref !== undefined) {
    const target = resolveRef(s.$ref, root);
    validate(v, target, path, root, out, depth + 1);
  }
  if (s.type !== undefined) {
    const ts = Array.isArray(s.type) ? s.type : [s.type];
    if (!ts.some((t) => typeOk(v, t))) {
      out.push(path + ': expected type ' + ts.join('|'));
      return;
    }
  }
  if (s.enum !== undefined && !s.enum.some((e) => deepEq(e, v))) out.push(path + ': value not in enum');
  if (s.const !== undefined && !deepEq(s.const, v)) out.push(path + ': value does not equal const');
  if (typeof v === 'string') {
    if (typeof s.minLength === 'number' && v.length < s.minLength) out.push(path + ': string shorter than ' + s.minLength);
    if (typeof s.maxLength === 'number' && v.length > s.maxLength) out.push(path + ': string longer than ' + s.maxLength);
    if (typeof s.pattern === 'string' && !new RegExp(s.pattern).test(v)) out.push(path + ': string does not match pattern');
  }
  if (typeof v === 'number') {
    if (typeof s.minimum === 'number' && v < s.minimum) out.push(path + ': below minimum ' + s.minimum);
    if (typeof s.maximum === 'number' && v > s.maximum) out.push(path + ': above maximum ' + s.maximum);
  }
  if (Array.isArray(v)) {
    if (typeof s.minItems === 'number' && v.length < s.minItems) out.push(path + ': fewer than ' + s.minItems + ' items');
    if (typeof s.maxItems === 'number' && v.length > s.maxItems) out.push(path + ': more than ' + s.maxItems + ' items');
    if (s.items !== undefined) {
      v.forEach((x, i) => {
        const sub = Array.isArray(s.items) ? s.items[i] : s.items;
        if (sub !== undefined) validate(x, sub, path + '/' + i, root, out, depth + 1);
      });
    }
  }
  if (isObj(v)) {
    if (Array.isArray(s.required)) {
      for (const r of s.required) {
        if (!Object.prototype.hasOwnProperty.call(v, r)) out.push(path + ': missing required property "' + r + '"');
      }
    }
    const props = isObj(s.properties) ? s.properties : {};
    const pats = isObj(s.patternProperties) ? s.patternProperties : {};
    for (const k of Object.keys(v)) {
      let matched = false;
      if (Object.prototype.hasOwnProperty.call(props, k)) {
        matched = true;
        validate(v[k], props[k], path + '/' + k, root, out, depth + 1);
      }
      for (const p of Object.keys(pats)) {
        if (new RegExp(p).test(k)) {
          matched = true;
          validate(v[k], pats[p], path + '/' + k, root, out, depth + 1);
        }
      }
      if (!matched && s.additionalProperties !== undefined) {
        if (s.additionalProperties === false) out.push(path + ': unexpected property "' + k + '"');
        else if (isObj(s.additionalProperties)) validate(v[k], s.additionalProperties, path + '/' + k, root, out, depth + 1);
      }
    }
  }
  if (Array.isArray(s.allOf)) s.allOf.forEach((x) => validate(v, x, path, root, out, depth + 1));
  if (Array.isArray(s.anyOf)) {
    const ok = s.anyOf.some((x) => { const t = []; validate(v, x, path, root, t, depth + 1); return t.length === 0; });
    if (!ok) out.push(path + ': does not match any allowed shape (anyOf)');
  }
  if (Array.isArray(s.oneOf)) {
    const n = s.oneOf.filter((x) => { const t = []; validate(v, x, path, root, t, depth + 1); return t.length === 0; }).length;
    if (n !== 1) out.push(path + ': must match exactly one shape (oneOf), matched ' + n);
  }
  if (s.not !== undefined) {
    const t = [];
    validate(v, s.not, path, root, t, depth + 1);
    if (t.length === 0) out.push(path + ': matches a forbidden shape (not)');
  }
}

function idOf(x) {
  if (typeof x === 'string') return x;
  if (isObj(x)) {
    for (const k of ['id', 'name', 'key', 'action', 'actionId', 'state']) {
      if (typeof x[k] === 'string') return x[k];
    }
  }
  return undefined;
}

// Returns list of {id, body} from an array or id-keyed map.
function entries(v) {
  const out = [];
  if (Array.isArray(v)) {
    for (const x of v) {
      const id = idOf(x);
      if (id !== undefined) out.push({ id, body: x });
    }
  } else if (isObj(v)) {
    for (const k of Object.keys(v)) out.push({ id: k, body: v[k] });
  }
  return out;
}

function targetsOf(v) {
  const out = [];
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => out.push(...targetsOf(x)));
  else if (isObj(v)) {
    let found = false;
    for (const k of ['to', 'target', 'next', 'goto']) {
      if (v[k] !== undefined) { out.push(...targetsOf(v[k])); found = true; }
    }
    if (!found) {
      for (const k of Object.keys(v)) out.push(...targetsOf(v[k]));
    }
  }
  return out;
}

function checkReachability(f, problems) {
  const stateEntries = entries(f.states);
  if (stateEntries.length === 0) return;
  const names = new Set(stateEntries.map((s) => s.id));
  const edges = new Map();
  names.forEach((n) => edges.set(n, new Set()));
  const addEdge = (from, to) => {
    if (from === '*') { names.forEach((n) => edges.get(n).add(to)); return; }
    if (!edges.has(from)) edges.set(from, new Set());
    edges.get(from).add(to);
  };
  const refs = [];
  for (const s of stateEntries) {
    if (isObj(s.body)) {
      for (const k of ['transitions', 'next', 'on', 'to']) {
        if (s.body[k] !== undefined) {
          for (const t of targetsOf(s.body[k])) { addEdge(s.id, t); refs.push([s.id, t]); }
        }
      }
    }
  }
  if (Array.isArray(f.transitions)) {
    for (const t of f.transitions) {
      if (isObj(t)) {
        const froms = targetsOf(t.from !== undefined ? t.from : t.source);
        const tos = targetsOf(t.to !== undefined ? t.to : t.target);
        for (const a of froms) for (const b of tos) { addEdge(a, b); refs.push([a, b]); }
      }
    }
  }
  for (const [a, b] of refs) {
    if (a !== '*' && !names.has(a)) problems.push('transition references unknown state "' + a + '"');
    if (!names.has(b)) problems.push('transition references unknown state "' + b + '"');
  }
  let initial = [];
  for (const k of ['initialState', 'initial', 'start', 'startState']) {
    if (typeof f[k] === 'string') { initial = [f[k]]; break; }
  }
  if (initial.length === 0) {
    initial = stateEntries.filter((s) => isObj(s.body) && (s.body.initial === true || s.body.start === true)).map((s) => s.id);
  }
  if (initial.length === 0) initial = [stateEntries[0].id];
  for (const i of initial) {
    if (!names.has(i)) problems.push('initial state "' + i + '" is not a declared state');
  }
  const seen = new Set();
  const stack = initial.filter((i) => names.has(i));
  while (stack.length) {
    const cur = stack.pop();
    if (seen.has(cur)) continue;
    seen.add(cur);
    const nx = edges.get(cur);
    if (nx) nx.forEach((n) => { if (names.has(n) && !seen.has(n)) stack.push(n); });
  }
  for (const n of names) {
    if (!seen.has(n)) problems.push('state "' + n + '" is unreachable from the initial state');
  }
}

function nonEmpty(v) {
  if (v === undefined || v === null || v === false) return false;
  if (typeof v === 'string') return v.trim().length > 0;
  if (Array.isArray(v)) return v.length > 0;
  if (isObj(v)) return Object.keys(v).length > 0;
  return true;
}

function rowIds(f, keys) {
  const ids = new Set();
  for (const k of keys) {
    const v = f[k];
    if (Array.isArray(v)) {
      for (const row of v) {
        if (isObj(row)) {
          for (const kk of ['action', 'actionId', 'outsideAction', 'for', 'id', 'name', 'target']) {
            if (typeof row[kk] === 'string') ids.add(row[kk]);
          }
        } else if (typeof row === 'string') ids.add(row);
      }
    } else if (isObj(v)) {
      for (const kk of Object.keys(v)) ids.add(kk);
    }
  }
  return ids;
}

function collectOutside(f) {
  const found = new Map();
  const add = (id, body) => { if (!found.has(id)) found.set(id, body); };
  for (const k of ['outsideActions', 'externalActions', 'outside', 'external']) {
    for (const e of entries(f[k])) add(e.id, e.body);
  }
  for (const k of ['actions', 'units', 'services', 'steps']) {
    for (const e of entries(f[k])) {
      const b = e.body;
      if (isObj(b) && (b.outside === true || b.external === true || b.kind === 'outside' || b.type === 'outside' || b.scope === 'outside' || b.reachesOutside === true)) {
        add(e.id, b);
      }
    }
  }
  return found;
}

function checkOutside(f, problems) {
  const outside = collectOutside(f);
  if (outside.size === 0) return;
  const permIds = rowIds(f, ['permissions', 'permissionRows', 'permissionTable']);
  const failIds = rowIds(f, ['failures', 'failureRows', 'failureModes', 'failureTable']);
  for (const [id, body] of outside) {
    const b = isObj(body) ? body : {};
    const hasPerm = permIds.has(id) || ['permission', 'permissions', 'requiresPermission', 'permissionRow'].some((k) => nonEmpty(b[k]));
    const hasFail = failIds.has(id) || ['failure', 'failures', 'failurePolicy', 'onFailure', 'failureRow'].some((k) => nonEmpty(b[k]));
    if (!hasPerm) problems.push('outside action "' + id + '" has no permission row');
    if (!hasFail) problems.push('outside action "' + id + '" has no failure row');
  }
}

export async function executeSelfCheck(input) {
  const rawFactory = pick(input, ['factory.json', 'factoryJson', 'factory_json', 'factory']);
  const rawSchema = pick(input, ['factory-spec-schema', 'factorySpecSchema', 'factory_spec_schema', 'schema']);

  let factory;
  if (rawFactory === undefined) throw fail('E_FACTORY_JSON_INVALID', 'factory.json is missing');
  if (typeof rawFactory === 'string') {
    try { factory = JSON.parse(rawFactory); } catch (e) { throw fail('E_FACTORY_JSON_INVALID', 'factory.json is not parseable JSON'); }
  } else {
    factory = rawFactory;
  }
  if (!isObj(factory)) throw fail('E_FACTORY_JSON_INVALID', 'factory.json must be a JSON object');

  let schema;
  if (rawSchema === undefined) throw fail('E_SPEC_SCHEMA_INVALID', 'factory-spec-schema is missing');
  if (typeof rawSchema === 'string') {
    try { schema = JSON.parse(rawSchema); } catch (e) { throw fail('E_SPEC_SCHEMA_INVALID', 'factory-spec-schema is not parseable JSON'); }
  } else {
    schema = rawSchema;
  }
  if (!isObj(schema)) throw fail('E_SPEC_SCHEMA_INVALID', 'factory-spec-schema must be a schema object');
  checkSchema(schema, '#', schema, 0);

  const mode = pick(input, ['mode', 'runMode']);
  const mock = input && (input.mock === true || mode === 'mock');
  if (mock && (input.paidCall === true || input.paidCalls === true || input.callPaid === true)) {
    throw fail('E_PAID_CALL_IN_MOCK', 'a paid call was requested while running in mock mode');
  }

  const problems = [];
  const schemaProblems = [];
  validate(factory, schema, '#', schema, schemaProblems, 0);
  for (const p of schemaProblems) problems.push('schema: ' + p);
  checkReachability(factory, problems);
  checkOutside(factory, problems);

  return { 'self-check-problems': problems };
}
