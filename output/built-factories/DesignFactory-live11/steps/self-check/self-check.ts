const TYPES = ["string", "number", "integer", "boolean", "object", "array", "null"];

function fail(code: string, message: string): never {
  const e = new Error(message) as Error & { code: string };
  e.code = code;
  throw e;
}

function pick(input: Record<string, unknown>, names: string[]): unknown {
  if (!input || typeof input !== "object") return undefined;
  for (const n of names) {
    if (Object.prototype.hasOwnProperty.call(input, n) && input[n] !== undefined && input[n] !== null) return input[n];
  }
  return undefined;
}

function isObj(v: unknown): v is Record<string, any> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function typeOk(t: string, v: unknown): boolean {
  switch (t) {
    case "string": return typeof v === "string";
    case "number": return typeof v === "number" && isFinite(v);
    case "integer": return typeof v === "number" && Number.isInteger(v);
    case "boolean": return typeof v === "boolean";
    case "object": return isObj(v);
    case "array": return Array.isArray(v);
    case "null": return v === null;
    default: return false;
  }
}

function validSchema(s: unknown, depth: number): boolean {
  if (depth > 40) return false;
  if (typeof s === "boolean") return true;
  if (!isObj(s)) return false;
  if ("type" in s) {
    const t = s.type;
    if (typeof t === "string") { if (!TYPES.includes(t)) return false; }
    else if (Array.isArray(t)) { if (t.length === 0 || !t.every((x) => typeof x === "string" && TYPES.includes(x))) return false; }
    else return false;
  }
  if ("properties" in s) {
    if (!isObj(s.properties)) return false;
    for (const k of Object.keys(s.properties)) if (!validSchema(s.properties[k], depth + 1)) return false;
  }
  if ("required" in s && !(Array.isArray(s.required) && s.required.every((x: unknown) => typeof x === "string"))) return false;
  if ("enum" in s && !Array.isArray(s.enum)) return false;
  if ("items" in s) {
    if (Array.isArray(s.items)) { if (!s.items.every((x: unknown) => validSchema(x, depth + 1))) return false; }
    else if (!validSchema(s.items, depth + 1)) return false;
  }
  if ("additionalProperties" in s && !validSchema(s.additionalProperties, depth + 1)) return false;
  for (const k of ["allOf", "anyOf", "oneOf"]) {
    if (k in s) {
      if (!Array.isArray(s[k]) || !s[k].every((x: unknown) => validSchema(x, depth + 1))) return false;
    }
  }
  for (const k of ["minLength", "maxLength", "minItems", "maxItems", "minimum", "maximum"]) {
    if (k in s && typeof s[k] !== "number") return false;
  }
  if ("pattern" in s) {
    if (typeof s.pattern !== "string") return false;
    try { new RegExp(s.pattern); } catch { return false; }
  }
  if ("$ref" in s && typeof s.$ref !== "string") return false;
  return true;
}

function deepEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function resolveRef(root: any, ref: string): any {
  if (ref === "#") return root;
  if (!ref.startsWith("#/")) return undefined;
  let cur: any = root;
  for (const raw of ref.slice(2).split("/")) {
    const k = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    if (cur === null || typeof cur !== "object" || !(k in cur)) return undefined;
    cur = cur[k];
  }
  return cur;
}

function validate(schema: any, value: any, path: string, root: any, out: string[], depth: number): void {
  if (depth > 60) return;
  if (schema === true || schema === undefined) return;
  if (schema === false) { out.push(`${path}: value is not allowed`); return; }
  if (!isObj(schema)) return;
  if (typeof schema.$ref === "string") {
    const target = resolveRef(root, schema.$ref);
    if (target === undefined) out.push(`${path}: unresolved schema reference ${schema.$ref}`);
    else validate(target, value, path, root, out, depth + 1);
  }
  if (schema.type !== undefined) {
    const ts: string[] = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!ts.some((t) => typeOk(t, value))) {
      out.push(`${path}: expected ${ts.join("|")}`);
      return;
    }
  }
  if (Array.isArray(schema.enum) && !schema.enum.some((e: unknown) => deepEqual(e, value))) {
    out.push(`${path}: must be one of ${JSON.stringify(schema.enum)}`);
  }
  if ("const" in schema && !deepEqual(schema.const, value)) {
    out.push(`${path}: must equal ${JSON.stringify(schema.const)}`);
  }
  if (typeof value === "string") {
    if (typeof schema.minLength === "number" && value.length < schema.minLength) out.push(`${path}: shorter than ${schema.minLength}`);
    if (typeof schema.maxLength === "number" && value.length > schema.maxLength) out.push(`${path}: longer than ${schema.maxLength}`);
    if (typeof schema.pattern === "string") {
      try { if (!new RegExp(schema.pattern).test(value)) out.push(`${path}: does not match pattern ${schema.pattern}`); } catch { /* ignore */ }
    }
  }
  if (typeof value === "number") {
    if (typeof schema.minimum === "number" && value < schema.minimum) out.push(`${path}: below minimum ${schema.minimum}`);
    if (typeof schema.maximum === "number" && value > schema.maximum) out.push(`${path}: above maximum ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (typeof schema.minItems === "number" && value.length < schema.minItems) out.push(`${path}: fewer than ${schema.minItems} items`);
    if (typeof schema.maxItems === "number" && value.length > schema.maxItems) out.push(`${path}: more than ${schema.maxItems} items`);
    if (Array.isArray(schema.items)) {
      value.forEach((v, i) => { if (i < schema.items.length) validate(schema.items[i], v, `${path}[${i}]`, root, out, depth + 1); });
    } else if (schema.items !== undefined) {
      value.forEach((v, i) => validate(schema.items, v, `${path}[${i}]`, root, out, depth + 1));
    }
  }
  if (isObj(value)) {
    if (Array.isArray(schema.required)) {
      for (const r of schema.required) if (!(r in value)) out.push(`${path}: missing required field "${r}"`);
    }
    const props = isObj(schema.properties) ? schema.properties : {};
    for (const k of Object.keys(props)) {
      if (k in value) validate(props[k], value[k], `${path}.${k}`, root, out, depth + 1);
    }
    if (schema.additionalProperties !== undefined) {
      for (const k of Object.keys(value)) {
        if (k in props) continue;
        if (schema.additionalProperties === false) out.push(`${path}: unexpected field "${k}"`);
        else validate(schema.additionalProperties, value[k], `${path}.${k}`, root, out, depth + 1);
      }
    }
  }
  if (Array.isArray(schema.allOf)) {
    for (const s of schema.allOf) validate(s, value, path, root, out, depth + 1);
  }
  if (Array.isArray(schema.anyOf)) {
    const ok = schema.anyOf.some((s: unknown) => { const o: string[] = []; validate(s, value, path, root, o, depth + 1); return o.length === 0; });
    if (!ok) out.push(`${path}: does not match any allowed shape`);
  }
  if (Array.isArray(schema.oneOf)) {
    const n = schema.oneOf.filter((s: unknown) => { const o: string[] = []; validate(s, value, path, root, o, depth + 1); return o.length === 0; }).length;
    if (n !== 1) out.push(`${path}: must match exactly one allowed shape (matched ${n})`);
  }
}

function strList(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x) => typeof x === "string") as string[] : [];
}

function structuralChecks(f: Record<string, any>, out: string[]): void {
  // states reachability
  const states = f.states;
  if (isObj(states) && Array.isArray(states.nodes)) {
    const ids = new Set<string>();
    for (const n of states.nodes) if (isObj(n) && typeof n.id === "string") ids.add(n.id);
    const transitions: any[] = Array.isArray(states.transitions) ? states.transitions : [];
    const adj = new Map<string, string[]>();
    for (const t of transitions) {
      if (!isObj(t)) continue;
      if (typeof t.from === "string" && !ids.has(t.from)) out.push(`states.transitions: unknown state "${t.from}"`);
      if (typeof t.to === "string" && !ids.has(t.to)) out.push(`states.transitions: unknown state "${t.to}"`);
      if (typeof t.from === "string" && typeof t.to === "string") {
        if (!adj.has(t.from)) adj.set(t.from, []);
        adj.get(t.from)!.push(t.to);
      }
    }
    const initial = states.initial;
    if (typeof initial === "string") {
      if (!ids.has(initial)) out.push(`states.initial: "${initial}" is not a declared state`);
      else {
        const seen = new Set<string>([initial]);
        const queue = [initial];
        while (queue.length) {
          const c = queue.shift()!;
          for (const nx of adj.get(c) || []) if (!seen.has(nx)) { seen.add(nx); queue.push(nx); }
        }
        for (const id of ids) if (!seen.has(id)) out.push(`states: "${id}" is not reachable from initial state "${initial}"`);
      }
    }
    for (const t of strList(states.terminal)) if (!ids.has(t)) out.push(`states.terminal: "${t}" is not a declared state`);
  }
  // flows reference steps
  const stepIds = new Set<string>();
  if (Array.isArray(f.steps)) for (const s of f.steps) if (isObj(s) && typeof s.id === "string") stepIds.add(s.id);
  if (Array.isArray(f.flows)) {
    f.flows.forEach((fl: any, i: number) => {
      if (!isObj(fl)) return;
      for (const sid of strList(fl.steps)) if (!stepIds.has(sid)) out.push(`flows[${i}]: unknown step "${sid}"`);
    });
  }
  // outside actions need permission and failure rows
  const permActions = new Set<string>();
  const failActions = new Set<string>();
  if (Array.isArray(f.permissions)) for (const p of f.permissions) if (isObj(p) && typeof p.action === "string") permActions.add(p.action);
  if (Array.isArray(f.failures)) for (const p of f.failures) if (isObj(p) && typeof p.action === "string") failActions.add(p.action);
  const outside = new Set<string>();
  if (Array.isArray(f.steps)) {
    for (const s of f.steps) {
      if (!isObj(s)) continue;
      for (const k of ["action", "outsideAction", "permission"]) if (typeof s[k] === "string" && s[k]) outside.add(s[k]);
      for (const k of ["actions", "outsideActions"]) for (const a of strList(s[k])) outside.add(a);
    }
  }
  for (const a of permActions) outside.add(a);
  for (const a of failActions) outside.add(a);
  for (const a of outside) {
    if (!permActions.has(a)) out.push(`outside action "${a}" has no permission row`);
    if (!failActions.has(a)) out.push(`outside action "${a}" has no failure row`);
  }
}

export async function executeSelfCheck(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  let factory = pick(input, ["factory.json", "factoryJson", "factory_json", "factory-json", "factory"]);
  if (factory === undefined) fail("E_FACTORY_JSON_INVALID", "factory.json is missing");
  if (typeof factory === "string") {
    try { factory = JSON.parse(factory); } catch { fail("E_FACTORY_JSON_INVALID", "factory.json is not parseable JSON"); }
  }
  if (!isObj(factory)) fail("E_FACTORY_JSON_INVALID", "factory.json must be a JSON object");

  let schema = pick(input, ["factory-spec-schema", "factorySpecSchema", "factory_spec_schema", "spec-schema", "schema"]);
  if (schema === undefined) fail("E_SPEC_SCHEMA_INVALID", "factory-spec-schema is missing");
  if (typeof schema === "string") {
    try { schema = JSON.parse(schema); } catch { fail("E_SPEC_SCHEMA_INVALID", "factory-spec-schema is not parseable JSON"); }
  }
  if (!isObj(schema) || !validSchema(schema, 0)) fail("E_SPEC_SCHEMA_INVALID", "factory-spec-schema is not a valid schema");

  const f = factory as Record<string, any>;
  const env = isObj(f.context) ? f.context.environment : undefined;
  if (env === "mock" && Array.isArray(f.steps)) {
    for (const s of f.steps) {
      if (isObj(s) && isObj(s.mock) && ["live", "real", "paid"].includes(String(s.mock.mode))) {
        fail("E_PAID_CALL_IN_MOCK", `step "${String(s.id)}" makes a paid call in a mock environment`);
      }
    }
  }

  const problems: string[] = [];
  validate(schema, f, "$", schema, problems, 0);
  structuralChecks(f, problems);
  return { "self-check-problems": Array.from(new Set(problems)) };
}