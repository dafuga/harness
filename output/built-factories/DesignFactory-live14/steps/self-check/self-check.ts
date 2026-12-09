const TYPES = ["string", "number", "integer", "boolean", "object", "array", "null"];

function fail(code: string, message: string): never {
  const e: any = new Error(message);
  e.code = code;
  throw e;
}

function isObj(v: unknown): v is Record<string, any> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function pick(input: Record<string, unknown>, names: string[]): unknown {
  if (!isObj(input)) return undefined;
  for (const n of names) {
    if (input[n] !== undefined && input[n] !== null) return input[n];
  }
  return undefined;
}

function parseMaybe(v: unknown): { ok: boolean; value?: any } {
  if (typeof v === "string") {
    if (v.trim() === "") return { ok: false };
    try {
      return { ok: true, value: JSON.parse(v) };
    } catch {
      return { ok: false };
    }
  }
  if (v === undefined || v === null) return { ok: false };
  return { ok: true, value: v };
}

function schemaIsValid(s: any, depth: number): boolean {
  if (typeof s === "boolean") return true;
  if (!isObj(s)) return false;
  if (depth > 40) return true;
  if (s.type !== undefined) {
    const ts = Array.isArray(s.type) ? s.type : [s.type];
    if (ts.length === 0) return false;
    for (const t of ts) if (typeof t !== "string" || !TYPES.includes(t)) return false;
  }
  if (s.properties !== undefined) {
    if (!isObj(s.properties)) return false;
    for (const k of Object.keys(s.properties)) if (!schemaIsValid(s.properties[k], depth + 1)) return false;
  }
  if (s.required !== undefined) {
    if (!Array.isArray(s.required) || s.required.some((r: unknown) => typeof r !== "string")) return false;
  }
  if (s.enum !== undefined && !Array.isArray(s.enum)) return false;
  if (s.items !== undefined) {
    if (Array.isArray(s.items)) {
      for (const it of s.items) if (!schemaIsValid(it, depth + 1)) return false;
    } else if (!schemaIsValid(s.items, depth + 1)) return false;
  }
  for (const k of ["allOf", "anyOf", "oneOf"]) {
    if (s[k] !== undefined) {
      if (!Array.isArray(s[k])) return false;
      for (const sub of s[k]) if (!schemaIsValid(sub, depth + 1)) return false;
    }
  }
  for (const k of ["not", "if", "then", "else", "additionalProperties"]) {
    if (s[k] !== undefined && !schemaIsValid(s[k], depth + 1)) return false;
  }
  for (const k of ["$defs", "definitions"]) {
    if (s[k] !== undefined) {
      if (!isObj(s[k])) return false;
      for (const d of Object.keys(s[k])) if (!schemaIsValid(s[k][d], depth + 1)) return false;
    }
  }
  for (const k of ["minLength", "maxLength", "minItems", "maxItems", "minProperties", "maxProperties"]) {
    if (s[k] !== undefined && (typeof s[k] !== "number" || s[k] < 0)) return false;
  }
  for (const k of ["minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum"]) {
    if (s[k] !== undefined && typeof s[k] !== "number") return false;
  }
  if (s.pattern !== undefined) {
    if (typeof s.pattern !== "string") return false;
    try {
      new RegExp(s.pattern);
    } catch {
      return false;
    }
  }
  if (s.$ref !== undefined && typeof s.$ref !== "string") return false;
  return true;
}

function typeOk(t: string, v: any): boolean {
  switch (t) {
    case "string": return typeof v === "string";
    case "number": return typeof v === "number" && isFinite(v);
    case "integer": return typeof v === "number" && Number.isInteger(v);
    case "boolean": return typeof v === "boolean";
    case "object": return isObj(v);
    case "array": return Array.isArray(v);
    case "null": return v === null;
  }
  return false;
}

function deepEqual(a: any, b: any): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    return a.every((x, i) => deepEqual(x, b[i]));
  }
  if (isObj(a) && isObj(b)) {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    return ka.every((k) => k in b && deepEqual(a[k], b[k]));
  }
  return false;
}

function resolveRef(root: any, ref: string): any {
  if (ref === "#") return root;
  if (!ref.startsWith("#/")) return undefined;
  let cur = root;
  for (const raw of ref.slice(2).split("/")) {
    const k = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    if (cur === null || typeof cur !== "object" || !(k in cur)) return undefined;
    cur = cur[k];
  }
  return cur;
}

// Returns list of error messages for value against schema.
function validate(schema: any, value: any, path: string, root: any, depth: number): string[] {
  if (schema === true || schema === undefined) return [];
  if (schema === false) return [`${path}: no value is allowed here`];
  if (!isObj(schema) || depth > 60) return [];
  const errs: string[] = [];

  if (typeof schema.$ref === "string") {
    const target = resolveRef(root, schema.$ref);
    if (target === undefined) errs.push(`${path}: unresolved reference ${schema.$ref}`);
    else errs.push(...validate(target, value, path, root, depth + 1));
  }

  if (schema.type !== undefined) {
    const ts: string[] = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!ts.some((t) => typeOk(t, value))) {
      errs.push(`${path}: expected ${ts.join(" or ")}`);
      return errs;
    }
  }
  if (schema.const !== undefined && !deepEqual(schema.const, value)) {
    errs.push(`${path}: must equal ${JSON.stringify(schema.const)}`);
  }
  if (Array.isArray(schema.enum) && !schema.enum.some((e: unknown) => deepEqual(e, value))) {
    errs.push(`${path}: must be one of ${JSON.stringify(schema.enum)}`);
  }

  if (typeof value === "string") {
    if (typeof schema.minLength === "number" && value.length < schema.minLength) errs.push(`${path}: shorter than ${schema.minLength} characters`);
    if (typeof schema.maxLength === "number" && value.length > schema.maxLength) errs.push(`${path}: longer than ${schema.maxLength} characters`);
    if (typeof schema.pattern === "string") {
      try {
        if (!new RegExp(schema.pattern).test(value)) errs.push(`${path}: does not match pattern ${schema.pattern}`);
      } catch {
        /* ignore */
      }
    }
  }
  if (typeof value === "number") {
    if (typeof schema.minimum === "number" && value < schema.minimum) errs.push(`${path}: below minimum ${schema.minimum}`);
    if (typeof schema.maximum === "number" && value > schema.maximum) errs.push(`${path}: above maximum ${schema.maximum}`);
    if (typeof schema.exclusiveMinimum === "number" && value <= schema.exclusiveMinimum) errs.push(`${path}: must be above ${schema.exclusiveMinimum}`);
    if (typeof schema.exclusiveMaximum === "number" && value >= schema.exclusiveMaximum) errs.push(`${path}: must be below ${schema.exclusiveMaximum}`);
  }
  if (Array.isArray(value)) {
    if (typeof schema.minItems === "number" && value.length < schema.minItems) errs.push(`${path}: needs at least ${schema.minItems} items`);
    if (typeof schema.maxItems === "number" && value.length > schema.maxItems) errs.push(`${path}: allows at most ${schema.maxItems} items`);
    if (schema.uniqueItems === true) {
      for (let i = 0; i < value.length; i++)
        for (let j = i + 1; j < value.length; j++)
          if (deepEqual(value[i], value[j])) errs.push(`${path}: items ${i} and ${j} are duplicates`);
    }
    if (Array.isArray(schema.items)) {
      value.forEach((v, i) => {
        if (i < schema.items.length) errs.push(...validate(schema.items[i], v, `${path}[${i}]`, root, depth + 1));
      });
    } else if (schema.items !== undefined) {
      value.forEach((v, i) => errs.push(...validate(schema.items, v, `${path}[${i}]`, root, depth + 1)));
    }
  }
  if (isObj(value)) {
    if (Array.isArray(schema.required)) {
      for (const r of schema.required) if (!(r in value) || value[r] === undefined) errs.push(`${path}.${r}: required field is missing`);
    }
    const props = isObj(schema.properties) ? schema.properties : {};
    for (const k of Object.keys(props)) {
      if (k in value && value[k] !== undefined) errs.push(...validate(props[k], value[k], `${path}.${k}`, root, depth + 1));
    }
    if (schema.additionalProperties !== undefined) {
      for (const k of Object.keys(value)) {
        if (k in props) continue;
        if (schema.additionalProperties === false) errs.push(`${path}.${k}: unexpected field`);
        else if (isObj(schema.additionalProperties)) errs.push(...validate(schema.additionalProperties, value[k], `${path}.${k}`, root, depth + 1));
      }
    }
    if (typeof schema.minProperties === "number" && Object.keys(value).length < schema.minProperties) errs.push(`${path}: too few fields`);
    if (typeof schema.maxProperties === "number" && Object.keys(value).length > schema.maxProperties) errs.push(`${path}: too many fields`);
  }

  if (Array.isArray(schema.allOf)) {
    for (const sub of schema.allOf) errs.push(...validate(sub, value, path, root, depth + 1));
  }
  if (Array.isArray(schema.anyOf)) {
    if (!schema.anyOf.some((sub: any) => validate(sub, value, path, root, depth + 1).length === 0)) errs.push(`${path}: does not match any allowed shape`);
  }
  if (Array.isArray(schema.oneOf)) {
    const n = schema.oneOf.filter((sub: any) => validate(sub, value, path, root, depth + 1).length === 0).length;
    if (n !== 1) errs.push(`${path}: must match exactly one allowed shape (matched ${n})`);
  }
  if (schema.not !== undefined && validate(schema.not, value, path, root, depth + 1).length === 0) {
    errs.push(`${path}: matches a disallowed shape`);
  }
  if (schema.if !== undefined) {
    const ifOk = validate(schema.if, value, path, root, depth + 1).length === 0;
    if (ifOk && schema.then !== undefined) errs.push(...validate(schema.then, value, path, root, depth + 1));
    if (!ifOk && schema.else !== undefined) errs.push(...validate(schema.else, value, path, root, depth + 1));
  }
  return errs;
}

function asArr(v: unknown): any[] {
  return Array.isArray(v) ? v : [];
}

function semanticChecks(f: Record<string, any>, problems: string[]): void {
  const steps = asArr(f.steps).filter(isObj);
  const stepIds = new Set<string>();
  for (const s of steps) {
    if (typeof s.id === "string") {
      if (stepIds.has(s.id)) problems.push(`steps: duplicate step id "${s.id}"`);
      stepIds.add(s.id);
    }
  }
  for (const s of steps) {
    const id = String(s.id);
    for (const a of asArr(s.after)) {
      if (!stepIds.has(a)) problems.push(`step "${id}": after refers to unknown step "${a}"`);
      if (a === s.id) problems.push(`step "${id}": cannot come after itself`);
    }
    if (s.kind === "ai" && !(isObj(s.ai) && typeof s.ai.model === "string" && s.ai.model)) {
      problems.push(`step "${id}": ai step has no ai.model`);
    }
  }
  for (const fl of asArr(f.flows)) {
    if (!isObj(fl)) continue;
    for (const sid of asArr(fl.steps)) {
      if (!stepIds.has(sid)) problems.push(`flow "${fl.name}": refers to unknown step "${sid}"`);
    }
  }

  // outside actions need permission and failure rows
  const permActions = new Set<string>(asArr(f.permissions).filter(isObj).map((p) => p.action));
  const failActions = new Set<string>(asArr(f.failures).filter(isObj).map((p) => p.action));
  const seen = new Set<string>();
  for (const s of steps) {
    for (const a of asArr(s.outsideActions)) {
      if (typeof a !== "string") continue;
      if (!permActions.has(a)) problems.push(`step "${s.id}": outside action "${a}" has no permission row`);
      if (!failActions.has(a)) problems.push(`step "${s.id}": outside action "${a}" has no failure row`);
      seen.add(a);
    }
  }

  // state reachability
  const st = f.states;
  if (isObj(st)) {
    const nodes = asArr(st.nodes).filter(isObj);
    const ids = new Set<string>(nodes.map((n) => n.id));
    if (typeof st.initial === "string" && !ids.has(st.initial)) problems.push(`states: initial state "${st.initial}" is not a declared node`);
    for (const t of asArr(st.terminal)) {
      if (!ids.has(t)) problems.push(`states: terminal state "${t}" is not a declared node`);
    }
    const adj = new Map<string, string[]>();
    for (const t of asArr(st.transitions).filter(isObj)) {
      if (!ids.has(t.from)) problems.push(`states: transition from unknown state "${t.from}"`);
      if (!ids.has(t.to)) problems.push(`states: transition to unknown state "${t.to}"`);
      if (typeof t.on === "string" && stepIds.size > 0 && !stepIds.has(t.on) && !asArr(f.interface && f.interface.errors).some((e: any) => isObj(e) && e.code === t.on)) {
        // trigger is not a step id; accept free-form events but do not flag
      }
      if (!adj.has(t.from)) adj.set(t.from, []);
      adj.get(t.from)!.push(t.to);
    }
    if (typeof st.initial === "string" && ids.has(st.initial)) {
      const reach = new Set<string>([st.initial]);
      const queue = [st.initial];
      while (queue.length) {
        const cur = queue.shift()!;
        for (const nx of adj.get(cur) || []) {
          if (!reach.has(nx)) {
            reach.add(nx);
            queue.push(nx);
          }
        }
      }
      for (const id of ids) if (!reach.has(id)) problems.push(`states: state "${id}" is not reachable from initial state "${st.initial}"`);
    }
  }
}

function checkPaidInMock(f: Record<string, any>): void {
  const env = isObj(f.context) ? f.context.environment : undefined;
  if (env !== "mock") return;
  for (const s of asArr(f.steps)) {
    if (!isObj(s) || s.kind !== "ai") continue;
    const mode = isObj(s.mock) ? s.mock.mode : undefined;
    if (typeof mode === "string" && ["live", "real", "paid", "provider"].includes(mode.toLowerCase())) {
      fail("E_PAID_CALL_IN_MOCK", `step "${s.id}" would make a paid model call in a mock environment`);
    }
  }
}

export async function executeSelfCheck(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const rawFactory = pick(input, ["factory.json", "factoryJson", "factory_json", "factory"]);
  const rawSchema = pick(input, ["factory-spec-schema", "factorySpecSchema", "factory_spec_schema", "specSchema", "schema"]);

  const pf = parseMaybe(rawFactory);
  if (!pf.ok || !isObj(pf.value)) {
    fail("E_FACTORY_JSON_INVALID", "factory.json is missing or not parseable as a JSON object");
  }
  const factory = pf.value as Record<string, any>;

  const ps = parseMaybe(rawSchema);
  if (!ps.ok || !isObj(ps.value) || !schemaIsValid(ps.value, 0)) {
    fail("E_SPEC_SCHEMA_INVALID", "factory-spec-schema is missing or not a valid schema");
  }
  const schema = ps.value;

  checkPaidInMock(factory);

  const problems: string[] = [];
  const errs = validate(schema, factory, "$", schema, 0);
  for (const e of errs) if (!problems.includes(e)) problems.push(`schema: ${e}`);
  semanticChecks(factory, problems);

  return { "self-check-problems": problems };
}
