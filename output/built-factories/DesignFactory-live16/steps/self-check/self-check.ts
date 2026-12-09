type Json = unknown;
type Obj = Record<string, unknown>;

function fail(code: string, message: string): never {
  const e = new Error(message) as Error & { code: string };
  e.code = code;
  throw e;
}

function isObj(v: Json): v is Obj {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function pick(input: Obj, names: string[]): unknown {
  for (const n of names) {
    if (input[n] !== undefined && input[n] !== null) return input[n];
  }
  return undefined;
}

const TYPE_NAMES = ["string", "number", "integer", "boolean", "object", "array", "null"];

function checkSchemaShape(s: Json, path: string, depth: number): string | null {
  if (depth > 60) return path + ": schema nested too deeply";
  if (typeof s === "boolean") return null;
  if (!isObj(s)) return path + ": schema must be an object";
  const t = s.type;
  if (t !== undefined) {
    const list = Array.isArray(t) ? t : [t];
    if (list.length === 0) return path + ": type must not be empty";
    for (const x of list) {
      if (typeof x !== "string" || TYPE_NAMES.indexOf(x) < 0) return path + ": unknown type " + JSON.stringify(x);
    }
  }
  if (s.required !== undefined) {
    if (!Array.isArray(s.required) || s.required.some((r) => typeof r !== "string")) {
      return path + ": required must be an array of strings";
    }
  }
  if (s.enum !== undefined && !Array.isArray(s.enum)) return path + ": enum must be an array";
  if (s.properties !== undefined) {
    if (!isObj(s.properties)) return path + ": properties must be an object";
    for (const k of Object.keys(s.properties)) {
      const r = checkSchemaShape(s.properties[k], path + "/properties/" + k, depth + 1);
      if (r) return r;
    }
  }
  if (s.items !== undefined) {
    if (Array.isArray(s.items)) {
      for (let i = 0; i < s.items.length; i++) {
        const r = checkSchemaShape(s.items[i], path + "/items/" + i, depth + 1);
        if (r) return r;
      }
    } else {
      const r = checkSchemaShape(s.items, path + "/items", depth + 1);
      if (r) return r;
    }
  }
  if (isObj(s.additionalProperties)) {
    const r = checkSchemaShape(s.additionalProperties, path + "/additionalProperties", depth + 1);
    if (r) return r;
  }
  for (const k of ["allOf", "anyOf", "oneOf"]) {
    const v = s[k];
    if (v !== undefined) {
      if (!Array.isArray(v) || v.length === 0) return path + ": " + k + " must be a non-empty array";
      for (let i = 0; i < v.length; i++) {
        const r = checkSchemaShape(v[i], path + "/" + k + "/" + i, depth + 1);
        if (r) return r;
      }
    }
  }
  for (const k of ["minLength", "maxLength", "minItems", "maxItems", "minimum", "maximum"]) {
    if (s[k] !== undefined && typeof s[k] !== "number") return path + ": " + k + " must be a number";
  }
  if (s.pattern !== undefined) {
    if (typeof s.pattern !== "string") return path + ": pattern must be a string";
    try {
      new RegExp(s.pattern);
    } catch (_e) {
      return path + ": pattern is not a valid regular expression";
    }
  }
  if (s.$ref !== undefined && typeof s.$ref !== "string") return path + ": $ref must be a string";
  const known = [
    "type", "properties", "required", "items", "enum", "const", "$ref", "allOf", "anyOf", "oneOf",
    "minLength", "maxLength", "minItems", "maxItems", "minimum", "maximum", "pattern",
    "additionalProperties", "uniqueItems",
  ];
  const hasKnown = Object.keys(s).some((k) => known.indexOf(k) >= 0);
  const empty = Object.keys(s).length === 0;
  if (!hasKnown && !empty) return path + ": schema has no recognised keywords";
  return null;
}

function typeOf(v: Json): string {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  return typeof v;
}

function matchesType(v: Json, t: string): boolean {
  const actual = typeOf(v);
  if (t === "integer") return typeof v === "number" && Number.isInteger(v);
  if (t === "number") return typeof v === "number" && isFinite(v);
  return actual === t;
}

function deepEqual(a: Json, b: Json): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function resolveRef(root: Json, ref: string): Json {
  if (ref === "#") return root;
  if (ref.indexOf("#/") !== 0) return undefined;
  let cur: Json = root;
  for (const raw of ref.slice(2).split("/")) {
    const key = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    if (Array.isArray(cur)) cur = cur[Number(key)];
    else if (isObj(cur)) cur = cur[key];
    else return undefined;
  }
  return cur;
}

function validate(schema: Json, value: Json, path: string, root: Json, out: string[], depth: number): void {
  if (depth > 60) return;
  if (schema === true || schema === undefined) return;
  if (schema === false) {
    out.push(path + ": value is not allowed");
    return;
  }
  if (!isObj(schema)) return;
  if (typeof schema.$ref === "string") {
    const target = resolveRef(root, schema.$ref);
    if (target === undefined) out.push(path + ": unresolved schema reference " + schema.$ref);
    else validate(target, value, path, root, out, depth + 1);
  }
  if (schema.type !== undefined) {
    const list = (Array.isArray(schema.type) ? schema.type : [schema.type]) as string[];
    if (!list.some((t) => matchesType(value, t))) {
      out.push(path + ": expected " + list.join(" or ") + " but found " + typeOf(value));
      return;
    }
  }
  if (Array.isArray(schema.enum)) {
    if (!schema.enum.some((e) => deepEqual(e, value))) {
      out.push(path + ": value must be one of " + JSON.stringify(schema.enum));
    }
  }
  if ("const" in schema && !deepEqual(schema.const, value)) {
    out.push(path + ": value must equal " + JSON.stringify(schema.const));
  }
  if (Array.isArray(schema.allOf)) {
    for (const s of schema.allOf) validate(s, value, path, root, out, depth + 1);
  }
  if (Array.isArray(schema.anyOf)) {
    const ok = schema.anyOf.some((s) => {
      const tmp: string[] = [];
      validate(s, value, path, root, tmp, depth + 1);
      return tmp.length === 0;
    });
    if (!ok) out.push(path + ": value matches none of the anyOf options");
  }
  if (Array.isArray(schema.oneOf)) {
    let n = 0;
    for (const s of schema.oneOf) {
      const tmp: string[] = [];
      validate(s, value, path, root, tmp, depth + 1);
      if (tmp.length === 0) n++;
    }
    if (n !== 1) out.push(path + ": value must match exactly one oneOf option (matched " + n + ")");
  }
  if (typeof value === "string") {
    if (typeof schema.minLength === "number" && value.length < schema.minLength) {
      out.push(path + ": string shorter than " + schema.minLength);
    }
    if (typeof schema.maxLength === "number" && value.length > schema.maxLength) {
      out.push(path + ": string longer than " + schema.maxLength);
    }
    if (typeof schema.pattern === "string") {
      try {
        if (!new RegExp(schema.pattern).test(value)) out.push(path + ": string does not match pattern " + schema.pattern);
      } catch (_e) {
        // ignore
      }
    }
  }
  if (typeof value === "number") {
    if (typeof schema.minimum === "number" && value < schema.minimum) out.push(path + ": number below minimum " + schema.minimum);
    if (typeof schema.maximum === "number" && value > schema.maximum) out.push(path + ": number above maximum " + schema.maximum);
  }
  if (Array.isArray(value)) {
    if (typeof schema.minItems === "number" && value.length < schema.minItems) {
      out.push(path + ": fewer than " + schema.minItems + " items");
    }
    if (typeof schema.maxItems === "number" && value.length > schema.maxItems) {
      out.push(path + ": more than " + schema.maxItems + " items");
    }
    if (schema.uniqueItems === true) {
      const seen = new Set<string>();
      for (const v of value) {
        const k = JSON.stringify(v);
        if (seen.has(k)) {
          out.push(path + ": items must be unique");
          break;
        }
        seen.add(k);
      }
    }
    if (Array.isArray(schema.items)) {
      for (let i = 0; i < value.length && i < schema.items.length; i++) {
        validate(schema.items[i], value[i], path + "/" + i, root, out, depth + 1);
      }
    } else if (schema.items !== undefined) {
      for (let i = 0; i < value.length; i++) validate(schema.items, value[i], path + "/" + i, root, out, depth + 1);
    }
  }
  if (isObj(value)) {
    if (Array.isArray(schema.required)) {
      for (const r of schema.required) {
        if (typeof r === "string" && value[r] === undefined) out.push(path + ": missing required property \"" + r + "\"");
      }
    }
    const props = isObj(schema.properties) ? schema.properties : {};
    for (const k of Object.keys(props)) {
      if (value[k] !== undefined) validate(props[k], value[k], path + "/" + k, root, out, depth + 1);
    }
    if (schema.additionalProperties !== undefined) {
      for (const k of Object.keys(value)) {
        if (k in props) continue;
        if (schema.additionalProperties === false) out.push(path + ": unexpected property \"" + k + "\"");
        else if (isObj(schema.additionalProperties)) {
          validate(schema.additionalProperties, value[k], path + "/" + k, root, out, depth + 1);
        }
      }
    }
  }
}

function parseMaybe(v: Json): { ok: boolean; value: Json } {
  if (typeof v === "string") {
    try {
      return { ok: true, value: JSON.parse(v) };
    } catch (_e) {
      return { ok: false, value: undefined };
    }
  }
  return { ok: true, value: v };
}

function checkStates(f: Obj, out: string[]): void {
  const states = f.states;
  if (!isObj(states)) return;
  const nodes = Array.isArray(states.nodes) ? states.nodes : [];
  const ids: string[] = [];
  for (const n of nodes) {
    if (isObj(n) && typeof n.id === "string") ids.push(n.id);
  }
  const idSet = new Set(ids);
  const initial = states.initial;
  if (typeof initial !== "string" || !idSet.has(initial)) {
    out.push("states/initial: initial state " + JSON.stringify(initial) + " is not a declared state");
    return;
  }
  if (Array.isArray(states.terminal)) {
    for (const t of states.terminal) {
      if (typeof t !== "string" || !idSet.has(t)) out.push("states/terminal: terminal state " + JSON.stringify(t) + " is not a declared state");
    }
  }
  const adj = new Map<string, string[]>();
  const transitions = Array.isArray(states.transitions) ? states.transitions : [];
  for (let i = 0; i < transitions.length; i++) {
    const t = transitions[i];
    if (!isObj(t)) continue;
    const from = t.from;
    const to = t.to;
    if (typeof from !== "string" || !idSet.has(from)) {
      out.push("states/transitions/" + i + ": from state " + JSON.stringify(from) + " is not declared");
      continue;
    }
    if (typeof to !== "string" || !idSet.has(to)) {
      out.push("states/transitions/" + i + ": to state " + JSON.stringify(to) + " is not declared");
      continue;
    }
    const list = adj.get(from) || [];
    list.push(to);
    adj.set(from, list);
  }
  const seen = new Set<string>([initial]);
  const queue = [initial];
  while (queue.length > 0) {
    const cur = queue.shift() as string;
    for (const nx of adj.get(cur) || []) {
      if (!seen.has(nx)) {
        seen.add(nx);
        queue.push(nx);
      }
    }
  }
  for (const id of ids) {
    if (!seen.has(id)) out.push("states: state \"" + id + "\" is not reachable from initial state \"" + initial + "\"");
  }
}

function checkOutsideActions(f: Obj, out: string[]): void {
  const permActions = new Set<string>();
  if (Array.isArray(f.permissions)) {
    for (const p of f.permissions) if (isObj(p) && typeof p.action === "string") permActions.add(p.action);
  }
  const failActions = new Set<string>();
  if (Array.isArray(f.failures)) {
    for (const p of f.failures) if (isObj(p) && typeof p.action === "string") failActions.add(p.action);
  }
  if (!Array.isArray(f.steps)) return;
  const reported = new Set<string>();
  for (let i = 0; i < f.steps.length; i++) {
    const s = f.steps[i];
    if (!isObj(s) || !Array.isArray(s.outsideActions)) continue;
    const sid = typeof s.id === "string" ? s.id : String(i);
    for (const a of s.outsideActions) {
      if (typeof a !== "string") continue;
      if (!permActions.has(a)) {
        const key = "p:" + sid + ":" + a;
        if (!reported.has(key)) {
          reported.add(key);
          out.push("steps/" + sid + ": outside action \"" + a + "\" has no permissions row");
        }
      }
      if (!failActions.has(a)) {
        const key = "f:" + sid + ":" + a;
        if (!reported.has(key)) {
          reported.add(key);
          out.push("steps/" + sid + ": outside action \"" + a + "\" has no failures row");
        }
      }
    }
  }
}

export async function executeSelfCheck(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const inp: Obj = isObj(input) ? input : {};
  const rawFactory = pick(inp, ["factory.json", "factoryJson", "factory_json", "factory"]);
  const rawSchema = pick(inp, ["factory-spec-schema", "factorySpecSchema", "factory_spec_schema", "schema"]);

  if (rawFactory === undefined || (typeof rawFactory === "string" && rawFactory.trim() === "")) {
    fail("E_FACTORY_JSON_INVALID", "factory.json is missing");
  }
  const pf = parseMaybe(rawFactory);
  if (!pf.ok) fail("E_FACTORY_JSON_INVALID", "factory.json is not parseable JSON");
  if (!isObj(pf.value)) fail("E_FACTORY_JSON_INVALID", "factory.json must be a JSON object");
  const factory = pf.value as Obj;

  if (rawSchema === undefined || (typeof rawSchema === "string" && rawSchema.trim() === "")) {
    fail("E_SPEC_SCHEMA_INVALID", "factory-spec-schema is missing");
  }
  const ps = parseMaybe(rawSchema);
  if (!ps.ok) fail("E_SPEC_SCHEMA_INVALID", "factory-spec-schema is not parseable JSON");
  const schemaProblem = isObj(ps.value) ? checkSchemaShape(ps.value, "#", 0) : "#: schema must be an object";
  if (schemaProblem) fail("E_SPEC_SCHEMA_INVALID", "factory-spec-schema is not a valid schema: " + schemaProblem);

  const problems: string[] = [];
  validate(ps.value, factory, "factory.json", ps.value, problems, 0);
  checkStates(factory, problems);
  checkOutsideActions(factory, problems);

  return { "self-check-problems": problems };
}
