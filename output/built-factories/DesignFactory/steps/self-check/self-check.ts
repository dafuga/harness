type Json = any;
type Problem = { path: string; msg: string; kind: string };

const TYPE_WORDS: Record<string, string> = {
  object: "an object",
  array: "an array",
  string: "a string",
  number: "a number",
  integer: "an integer",
  boolean: "a boolean",
  null: "null",
};
const KNOWN_TYPES = Object.keys(TYPE_WORDS);

const isObj = (v: Json): boolean => v !== null && typeof v === "object" && !Array.isArray(v);
const has = (o: Json, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}

function actualType(v: Json): string {
  if (v === null) return "null";
  if (Array.isArray(v)) return "an array";
  if (typeof v === "number") return Number.isInteger(v) ? "an integer" : "a number";
  if (typeof v === "object") return "an object";
  if (typeof v === "string") return "a string";
  if (typeof v === "boolean") return "a boolean";
  return typeof v;
}

function matchesType(v: Json, t: string): boolean {
  switch (t) {
    case "object": return isObj(v);
    case "array": return Array.isArray(v);
    case "string": return typeof v === "string";
    case "number": return typeof v === "number" && Number.isFinite(v);
    case "integer": return typeof v === "number" && Number.isInteger(v);
    case "boolean": return typeof v === "boolean";
    case "null": return v === null;
    default: return false;
  }
}

function deepEq(a: Json, b: Json): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((x, i) => deepEq(x, b[i]));
  }
  if (isObj(a) && isObj(b)) {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => has(b, k) && deepEq(a[k], b[k]));
  }
  return false;
}

function resolveRef(root: Json, ref: string): Json {
  if (ref === "#") return root;
  if (!ref.startsWith("#/")) return undefined;
  let cur: Json = root;
  for (const raw of ref.slice(2).split("/")) {
    let part: string;
    try {
      part = decodeURIComponent(raw);
    } catch {
      return undefined;
    }
    part = part.replace(/~1/g, "/").replace(/~0/g, "~");
    if (cur === null || typeof cur !== "object" || !has(cur, part)) return undefined;
    cur = cur[part];
  }
  return cur;
}

function describe(schema: Json, root: Json, depth = 0): string {
  if (schema === true) return "any value";
  if (!isObj(schema)) return "a valid value";
  if (typeof schema.$ref === "string" && depth < 10) {
    const r = resolveRef(root, schema.$ref);
    if (r !== undefined) return describe(r, root, depth + 1);
  }
  if (has(schema, "const")) return "the value " + JSON.stringify(schema.const);
  if (Array.isArray(schema.enum)) return "one of " + schema.enum.map((x: Json) => JSON.stringify(x)).join(", ");
  if (schema.type !== undefined) {
    const ts: string[] = Array.isArray(schema.type) ? schema.type : [schema.type];
    return ts.map((t) => TYPE_WORDS[t] ?? String(t)).join(" or ");
  }
  const alts = Array.isArray(schema.anyOf) ? schema.anyOf : Array.isArray(schema.oneOf) ? schema.oneOf : null;
  if (alts && depth < 10) {
    return Array.from(new Set(alts.map((s: Json) => describe(s, root, depth + 1)))).join(" or ");
  }
  return "a valid value";
}

function childKey(path: string, key: string): string {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? path + "." + key : path + "[" + JSON.stringify(key) + "]";
}
function childIdx(path: string, i: number): string {
  return path + "[" + i + "]";
}

function makeRegex(p: string): RegExp {
  try {
    return new RegExp(p, "u");
  } catch {
    return new RegExp(p);
  }
}

function score(errs: Problem[]): number {
  let s = 0;
  for (const e of errs) s += e.kind === "const" || e.kind === "enum" ? 100 : 1;
  return s;
}

function runBranches(schemas: Json[], value: Json, path: string, root: Json, depth: number): Problem[][] {
  return schemas.map((s) => {
    const e: Problem[] = [];
    validate(s, value, path, e, root, depth + 1);
    return e;
  });
}

function reportUnion(schemas: Json[], results: Problem[][], value: Json, path: string, errs: Problem[], root: Json): void {
  const candidates: number[] = [];
  results.forEach((e, i) => {
    const rootTypeFail = e.some((p) => p.path === path && p.kind === "type");
    if (!rootTypeFail) candidates.push(i);
  });
  if (candidates.length === 0) {
    const desc = Array.from(new Set(schemas.map((s) => describe(s, root)))).join(" or ");
    errs.push({ path, kind: "type", msg: "expected " + desc + ", got " + actualType(value) });
    return;
  }
  let best = candidates[0];
  for (const c of candidates) if (score(results[c]) < score(results[best])) best = c;
  for (const e of results[best]) errs.push(e);
}

function validate(schema: Json, value: Json, path: string, errs: Problem[], root: Json, depth: number): void {
  if (depth > 100) return;
  if (schema === true || schema === undefined) return;
  if (schema === false) {
    errs.push({ path, kind: "false", msg: "no value is allowed here" });
    return;
  }
  if (!isObj(schema)) return;

  if (typeof schema.$ref === "string") {
    const r = resolveRef(root, schema.$ref);
    if (r !== undefined) validate(r, value, path, errs, root, depth + 1);
  }

  if (schema.type !== undefined) {
    const ts: string[] = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!ts.some((t) => matchesType(value, t))) {
      errs.push({
        path,
        kind: "type",
        msg: "expected " + ts.map((t) => TYPE_WORDS[t] ?? String(t)).join(" or ") + ", got " + actualType(value),
      });
      return;
    }
  }
  if (has(schema, "const") && !deepEq(schema.const, value)) {
    errs.push({ path, kind: "const", msg: "expected the value " + JSON.stringify(schema.const) + ", got " + JSON.stringify(value) });
  }
  if (Array.isArray(schema.enum) && !schema.enum.some((x: Json) => deepEq(x, value))) {
    errs.push({
      path,
      kind: "enum",
      msg: "expected one of " + schema.enum.map((x: Json) => JSON.stringify(x)).join(", ") + ", got " + JSON.stringify(value),
    });
  }

  if (typeof value === "string") {
    const len = Array.from(value).length;
    if (typeof schema.minLength === "number" && len < schema.minLength) {
      errs.push({ path, kind: "minLength", msg: "expected a string of at least " + schema.minLength + " characters, got " + len });
    }
    if (typeof schema.maxLength === "number" && len > schema.maxLength) {
      errs.push({ path, kind: "maxLength", msg: "expected a string of at most " + schema.maxLength + " characters, got " + len });
    }
    if (typeof schema.pattern === "string" && !makeRegex(schema.pattern).test(value)) {
      errs.push({ path, kind: "pattern", msg: "expected a string matching pattern " + schema.pattern });
    }
  }

  if (typeof value === "number") {
    if (typeof schema.minimum === "number" && value < schema.minimum) {
      errs.push({ path, kind: "minimum", msg: "expected a number >= " + schema.minimum + ", got " + value });
    }
    if (typeof schema.maximum === "number" && value > schema.maximum) {
      errs.push({ path, kind: "maximum", msg: "expected a number <= " + schema.maximum + ", got " + value });
    }
    if (typeof schema.exclusiveMinimum === "number" && value <= schema.exclusiveMinimum) {
      errs.push({ path, kind: "exclusiveMinimum", msg: "expected a number > " + schema.exclusiveMinimum + ", got " + value });
    }
    if (typeof schema.exclusiveMaximum === "number" && value >= schema.exclusiveMaximum) {
      errs.push({ path, kind: "exclusiveMaximum", msg: "expected a number < " + schema.exclusiveMaximum + ", got " + value });
    }
    if (typeof schema.multipleOf === "number" && schema.multipleOf > 0) {
      const q = value / schema.multipleOf;
      if (Math.abs(q - Math.round(q)) > 1e-9) {
        errs.push({ path, kind: "multipleOf", msg: "expected a number that is a multiple of " + schema.multipleOf + ", got " + value });
      }
    }
  }

  if (Array.isArray(value)) {
    if (typeof schema.minItems === "number" && value.length < schema.minItems) {
      errs.push({ path, kind: "minItems", msg: "expected an array with at least " + schema.minItems + " items, got " + value.length });
    }
    if (typeof schema.maxItems === "number" && value.length > schema.maxItems) {
      errs.push({ path, kind: "maxItems", msg: "expected an array with at most " + schema.maxItems + " items, got " + value.length });
    }
    if (schema.uniqueItems === true) {
      outer: for (let i = 0; i < value.length; i++) {
        for (let j = 0; j < i; j++) {
          if (deepEq(value[i], value[j])) {
            errs.push({ path: childIdx(path, i), kind: "unique", msg: "expected unique items; duplicates item " + j });
            break outer;
          }
        }
      }
    }
    const prefix: Json[] = Array.isArray(schema.prefixItems) ? schema.prefixItems : [];
    for (let i = 0; i < value.length; i++) {
      if (i < prefix.length) validate(prefix[i], value[i], childIdx(path, i), errs, root, depth + 1);
      else if (schema.items !== undefined) validate(schema.items, value[i], childIdx(path, i), errs, root, depth + 1);
    }
    if (schema.contains !== undefined) {
      const n = value.filter((v) => {
        const e: Problem[] = [];
        validate(schema.contains, v, path, e, root, depth + 1);
        return e.length === 0;
      }).length;
      const min = typeof schema.minContains === "number" ? schema.minContains : 1;
      if (n < min) {
        errs.push({ path, kind: "contains", msg: "expected an array containing " + describe(schema.contains, root) });
      }
    }
  }

  if (isObj(value)) {
    const keys = Object.keys(value);
    if (typeof schema.minProperties === "number" && keys.length < schema.minProperties) {
      errs.push({ path, kind: "minProperties", msg: "expected an object with at least " + schema.minProperties + " properties" });
    }
    if (typeof schema.maxProperties === "number" && keys.length > schema.maxProperties) {
      errs.push({ path, kind: "maxProperties", msg: "expected an object with at most " + schema.maxProperties + " properties" });
    }
    const props: Json = isObj(schema.properties) ? schema.properties : {};
    const pats: Json = isObj(schema.patternProperties) ? schema.patternProperties : {};
    if (Array.isArray(schema.required)) {
      for (const req of schema.required) {
        if (typeof req === "string" && !has(value, req)) {
          const sub = has(props, req) ? describe(props[req], root) : "a value";
          errs.push({ path: childKey(path, req), kind: "required", msg: "missing required property; expected " + sub });
        }
      }
    }
    for (const key of keys) {
      const cp = childKey(path, key);
      let matched = false;
      if (has(props, key)) {
        matched = true;
        validate(props[key], value[key], cp, errs, root, depth + 1);
      }
      for (const p of Object.keys(pats)) {
        if (makeRegex(p).test(key)) {
          matched = true;
          validate(pats[p], value[key], cp, errs, root, depth + 1);
        }
      }
      if (!matched && schema.additionalProperties !== undefined) {
        if (schema.additionalProperties === false) {
          const allowed = Object.keys(props);
          const shown = allowed.slice(0, 20).join(", ") + (allowed.length > 20 ? ", ..." : "");
          errs.push({
            path: cp,
            kind: "additional",
            msg: "unexpected property" + (allowed.length ? "; allowed properties: " + shown : "; no properties are allowed"),
          });
        } else if (schema.additionalProperties !== true) {
          validate(schema.additionalProperties, value[key], cp, errs, root, depth + 1);
        }
      }
      if (schema.propertyNames !== undefined) {
        const e: Problem[] = [];
        validate(schema.propertyNames, key, cp, e, root, depth + 1);
        for (const x of e) errs.push({ path: cp, kind: x.kind, msg: "property name is invalid; " + x.msg });
      }
    }
  }

  if (Array.isArray(schema.allOf)) {
    for (const s of schema.allOf) validate(s, value, path, errs, root, depth + 1);
  }
  if (Array.isArray(schema.anyOf) && schema.anyOf.length > 0) {
    const results = runBranches(schema.anyOf, value, path, root, depth);
    if (!results.some((e) => e.length === 0)) reportUnion(schema.anyOf, results, value, path, errs, root);
  }
  if (Array.isArray(schema.oneOf) && schema.oneOf.length > 0) {
    const results = runBranches(schema.oneOf, value, path, root, depth);
    const okCount = results.filter((e) => e.length === 0).length;
    if (okCount === 0) reportUnion(schema.oneOf, results, value, path, errs, root);
    else if (okCount > 1) errs.push({ path, kind: "oneOf", msg: "matches more than one allowed alternative; expected exactly one" });
  }
  if (schema.not !== undefined) {
    const e: Problem[] = [];
    validate(schema.not, value, path, e, root, depth + 1);
    if (e.length === 0) errs.push({ path, kind: "not", msg: "must not match " + describe(schema.not, root) });
  }
  if (schema.if !== undefined) {
    const e: Problem[] = [];
    validate(schema.if, value, path, e, root, depth + 1);
    if (e.length === 0) {
      if (schema.then !== undefined) validate(schema.then, value, path, errs, root, depth + 1);
    } else if (schema.else !== undefined) {
      validate(schema.else, value, path, errs, root, depth + 1);
    }
  }
}

// Returns a message when the schema itself is malformed, otherwise null.
function checkSchema(schema: Json, path: string, root: Json, depth: number): string | null {
  if (depth > 200) return path + ": schema nested too deeply";
  if (typeof schema === "boolean") return null;
  if (!isObj(schema)) return path + ": a schema must be an object or a boolean";
  const bad = (m: string) => path + ": " + m;

  if (schema.type !== undefined) {
    const ts = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (ts.length === 0 || !ts.every((t: Json) => typeof t === "string" && KNOWN_TYPES.includes(t))) {
      return bad("'type' must be one of " + KNOWN_TYPES.join(", ") + " (or an array of them)");
    }
  }
  if (schema.enum !== undefined && !Array.isArray(schema.enum)) return bad("'enum' must be an array");
  if (schema.required !== undefined) {
    if (!Array.isArray(schema.required) || !schema.required.every((r: Json) => typeof r === "string")) {
      return bad("'required' must be an array of strings");
    }
  }
  if (schema.pattern !== undefined) {
    if (typeof schema.pattern !== "string") return bad("'pattern' must be a string");
    try {
      makeRegex(schema.pattern);
    } catch {
      return bad("'pattern' is not a valid regular expression");
    }
  }
  for (const k of ["minLength", "maxLength", "minItems", "maxItems", "minProperties", "maxProperties", "minContains", "maxContains"]) {
    if (schema[k] !== undefined && !(typeof schema[k] === "number" && Number.isInteger(schema[k]) && schema[k] >= 0)) {
      return bad("'" + k + "' must be a non-negative integer");
    }
  }
  for (const k of ["minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum"]) {
    if (schema[k] !== undefined && typeof schema[k] !== "number") return bad("'" + k + "' must be a number");
  }
  if (schema.multipleOf !== undefined && !(typeof schema.multipleOf === "number" && schema.multipleOf > 0)) {
    return bad("'multipleOf' must be a number greater than 0");
  }
  if (schema.uniqueItems !== undefined && typeof schema.uniqueItems !== "boolean") return bad("'uniqueItems' must be a boolean");
  if (schema.$ref !== undefined) {
    if (typeof schema.$ref !== "string") return bad("'$ref' must be a string");
    if (resolveRef(root, schema.$ref) === undefined) return bad("'$ref' " + schema.$ref + " cannot be resolved");
  }
  for (const k of ["properties", "patternProperties", "$defs", "definitions"]) {
    if (schema[k] === undefined) continue;
    if (!isObj(schema[k])) return bad("'" + k + "' must be an object");
    for (const name of Object.keys(schema[k])) {
      if (k === "patternProperties") {
        try {
          makeRegex(name);
        } catch {
          return bad("patternProperties key " + JSON.stringify(name) + " is not a valid regular expression");
        }
      }
      const r = checkSchema(schema[k][name], childKey(path + "/" + k, name), root, depth + 1);
      if (r) return r;
    }
  }
  for (const k of ["anyOf", "allOf", "oneOf", "prefixItems"]) {
    if (schema[k] === undefined) continue;
    if (!Array.isArray(schema[k]) || (k !== "prefixItems" && schema[k].length === 0)) {
      return bad("'" + k + "' must be a non-empty array of schemas");
    }
    for (let i = 0; i < schema[k].length; i++) {
      const r = checkSchema(schema[k][i], path + "/" + k + "[" + i + "]", root, depth + 1);
      if (r) return r;
    }
  }
  for (const k of ["items", "additionalProperties", "not", "if", "then", "else", "propertyNames", "contains"]) {
    if (schema[k] === undefined) continue;
    const r = checkSchema(schema[k], path + "/" + k, root, depth + 1);
    if (r) return r;
  }
  return null;
}

function parseMaybeJson(raw: Json): { ok: boolean; value?: Json } {
  if (typeof raw === "string") {
    if (raw.trim() === "") return { ok: false };
    try {
      return { ok: true, value: JSON.parse(raw) };
    } catch {
      return { ok: false };
    }
  }
  if (raw === undefined || raw === null) return { ok: false };
  return { ok: true, value: raw };
}

function pick(input: Record<string, unknown>, names: string[]): Json {
  for (const n of names) if (input && input[n] !== undefined && input[n] !== null) return input[n];
  return undefined;
}

function stateChecks(fj: Json, out: string[]): void {
  const states = fj.states;
  if (!isObj(states) || !Array.isArray(states.nodes)) return;
  const ids: string[] = [];
  const idAt: Record<string, number> = {};
  states.nodes.forEach((n: Json, i: number) => {
    const id = typeof n === "string" ? n : isObj(n) && typeof n.id === "string" ? n.id : undefined;
    if (id !== undefined) {
      ids.push(id);
      if (!has(idAt, id)) idAt[id] = i;
    }
  });
  const idSet = new Set(ids);
  const initial = states.initial;
  if (typeof initial === "string" && !idSet.has(initial)) {
    out.push("$.states.initial: initial state " + JSON.stringify(initial) + " is not one of the declared nodes");
  }
  if (Array.isArray(states.terminal)) {
    states.terminal.forEach((t: Json, i: number) => {
      if (typeof t === "string" && !idSet.has(t)) {
        out.push("$.states.terminal[" + i + "]: terminal state " + JSON.stringify(t) + " is not one of the declared nodes");
      }
    });
  }
  const adj: Record<string, string[]> = {};
  if (Array.isArray(states.transitions)) {
    states.transitions.forEach((t: Json, i: number) => {
      if (!isObj(t)) return;
      if (typeof t.from === "string" && !idSet.has(t.from)) {
        out.push("$.states.transitions[" + i + "].from: unknown state " + JSON.stringify(t.from));
      }
      if (typeof t.to === "string" && !idSet.has(t.to)) {
        out.push("$.states.transitions[" + i + "].to: unknown state " + JSON.stringify(t.to));
      }
      if (typeof t.from === "string" && typeof t.to === "string") {
        (adj[t.from] = adj[t.from] || []).push(t.to);
      }
    });
  }
  if (typeof initial !== "string" || !idSet.has(initial)) return;
  const seen = new Set<string>([initial]);
  const queue = [initial];
  while (queue.length) {
    const cur = queue.shift() as string;
    for (const nx of adj[cur] || []) {
      if (!seen.has(nx)) {
        seen.add(nx);
        queue.push(nx);
      }
    }
  }
  for (const id of ids) {
    if (!seen.has(id)) {
      out.push("$.states.nodes[" + idAt[id] + "]: state " + JSON.stringify(id) + " is unreachable from initial state " + JSON.stringify(initial));
    }
  }
}

function outsideActionChecks(fj: Json, out: string[]): void {
  if (!Array.isArray(fj.steps)) return;
  const permActions = new Set<string>();
  if (Array.isArray(fj.permissions)) {
    for (const p of fj.permissions) if (isObj(p) && typeof p.action === "string") permActions.add(p.action);
  }
  const failActions = new Set<string>();
  if (Array.isArray(fj.failures)) {
    for (const f of fj.failures) if (isObj(f) && typeof f.action === "string") failActions.add(f.action);
  }
  fj.steps.forEach((s: Json, i: number) => {
    if (!isObj(s) || !Array.isArray(s.outsideActions)) return;
    s.outsideActions.forEach((a: Json, j: number) => {
      if (typeof a !== "string") return;
      const where = "$.steps[" + i + "].outsideActions[" + j + "]";
      if (!permActions.has(a)) {
        out.push(where + ": outside action " + JSON.stringify(a) + " has no row in permissions (expected an entry with action " + JSON.stringify(a) + ")");
      }
      if (!failActions.has(a)) {
        out.push(where + ": outside action " + JSON.stringify(a) + " has no row in failures (expected an entry with action " + JSON.stringify(a) + ")");
      }
    });
  });
}

export async function executeSelfCheck(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const src: Record<string, unknown> = isObj(input) ? input : {};

  const rawFactory = pick(src, ["factory.json", "factoryJson", "factory_json"]);
  const pf = parseMaybeJson(rawFactory);
  if (!pf.ok || !isObj(pf.value)) {
    fail("E_FACTORY_JSON_INVALID", "factory.json is missing or is not a parseable JSON object");
  }
  const factory = pf.value as Json;

  const rawSchema = pick(src, ["factory-spec-schema", "factorySpecSchema", "factory_spec_schema"]);
  const ps = parseMaybeJson(rawSchema);
  if (!ps.ok || !(typeof ps.value === "boolean" || isObj(ps.value))) {
    fail("E_SPEC_SCHEMA_INVALID", "factory-spec-schema is missing or is not a valid JSON Schema");
  }
  const schema = ps.value as Json;
  const schemaProblem = checkSchema(schema, "#", schema, 0);
  if (schemaProblem) fail("E_SPEC_SCHEMA_INVALID", "factory-spec-schema is not a valid JSON Schema: " + schemaProblem);

  const problems: string[] = [];

  const errs: Problem[] = [];
  validate(schema, factory, "$", errs, schema, 0);
  const seen = new Set<string>();
  for (const e of errs) {
    const line = e.path + ": " + e.msg;
    if (!seen.has(line)) {
      seen.add(line);
      problems.push(line);
    }
  }

  stateChecks(factory, problems);
  outsideActionChecks(factory, problems);

  return { "self-check-problems": problems };
}
