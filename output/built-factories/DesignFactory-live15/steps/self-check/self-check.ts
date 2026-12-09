type Json = unknown;
type Obj = Record<string, unknown>;

const TYPES = ["string", "number", "integer", "boolean", "object", "array", "null"];
const SCHEMA_KEYWORDS = [
  "type", "properties", "required", "items", "enum", "const", "$ref", "allOf", "anyOf", "oneOf", "not",
  "additionalProperties", "patternProperties", "minimum", "maximum", "minLength", "maxLength", "pattern",
  "minItems", "maxItems", "definitions", "$defs", "if", "format", "uniqueItems", "exclusiveMinimum", "exclusiveMaximum",
];

function fail(code: string, message: string): never {
  const e = new Error(message) as Error & { code: string };
  e.code = code;
  throw e;
}

function isObj(v: unknown): v is Obj {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function has(o: Obj, k: string): boolean {
  return Object.prototype.hasOwnProperty.call(o, k);
}

function parseMaybe(v: unknown): { ok: boolean; value: unknown } {
  if (typeof v === "string") {
    try {
      return { ok: true, value: JSON.parse(v) };
    } catch {
      return { ok: false, value: null };
    }
  }
  return { ok: true, value: v };
}

function resolveRef(root: Obj, ref: string): unknown {
  if (ref === "#") return root;
  if (!ref.startsWith("#/")) return undefined;
  const parts = ref.slice(2).split("/").map((p) => {
    let d = p;
    try { d = decodeURIComponent(p); } catch { /* keep raw */ }
    return d.replace(/~1/g, "/").replace(/~0/g, "~");
  });
  let cur: unknown = root;
  for (const p of parts) {
    if (Array.isArray(cur)) {
      cur = cur[Number(p)];
    } else if (isObj(cur) && has(cur, p)) {
      cur = cur[p];
    } else {
      return undefined;
    }
  }
  return cur;
}

function checkSchema(s: unknown, root: Obj, depth: number): boolean {
  if (depth > 60) return true;
  if (typeof s === "boolean") return true;
  if (!isObj(s)) return false;
  const sub = (x: unknown) => checkSchema(x, root, depth + 1);
  if (has(s, "type")) {
    const t = s.type;
    const list = Array.isArray(t) ? t : [t];
    if (list.length === 0) return false;
    for (const x of list) if (typeof x !== "string" || !TYPES.includes(x)) return false;
  }
  for (const k of ["properties", "patternProperties", "definitions", "$defs"]) {
    if (has(s, k)) {
      const m = s[k];
      if (!isObj(m)) return false;
      for (const key of Object.keys(m)) {
        if (k === "patternProperties") {
          try { new RegExp(key); } catch { return false; }
        }
        if (!sub(m[key])) return false;
      }
    }
  }
  if (has(s, "required")) {
    if (!Array.isArray(s.required) || s.required.some((r) => typeof r !== "string")) return false;
  }
  if (has(s, "enum") && (!Array.isArray(s.enum) || s.enum.length === 0)) return false;
  for (const k of ["allOf", "anyOf", "oneOf"]) {
    if (has(s, k)) {
      const a = s[k];
      if (!Array.isArray(a) || a.length === 0) return false;
      for (const x of a) if (!sub(x)) return false;
    }
  }
  for (const k of ["not", "if", "then", "else"]) {
    if (has(s, k) && !sub(s[k])) return false;
  }
  if (has(s, "items")) {
    const it = s.items;
    if (Array.isArray(it)) {
      for (const x of it) if (!sub(x)) return false;
    } else if (!sub(it)) return false;
  }
  if (has(s, "additionalProperties") && !sub(s.additionalProperties)) return false;
  if (has(s, "pattern")) {
    if (typeof s.pattern !== "string") return false;
    try { new RegExp(s.pattern); } catch { return false; }
  }
  for (const k of ["minimum", "maximum", "minLength", "maxLength", "minItems", "maxItems", "exclusiveMinimum", "exclusiveMaximum"]) {
    if (has(s, k) && typeof s[k] !== "number") return false;
  }
  if (has(s, "$ref")) {
    if (typeof s.$ref !== "string") return false;
    if (resolveRef(root, s.$ref) === undefined) return false;
  }
  return true;
}

function typeMatches(t: string, v: unknown): boolean {
  switch (t) {
    case "string": return typeof v === "string";
    case "number": return typeof v === "number" && Number.isFinite(v);
    case "integer": return typeof v === "number" && Number.isInteger(v);
    case "boolean": return typeof v === "boolean";
    case "object": return isObj(v);
    case "array": return Array.isArray(v);
    case "null": return v === null;
    default: return false;
  }
}

function deepEq(a: unknown, b: unknown): boolean {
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

function describe(v: unknown): string {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  return typeof v;
}

function validate(schema: unknown, value: unknown, path: string, root: Obj, out: string[], depth: number): void {
  if (depth > 60) return;
  if (schema === true) return;
  if (schema === false) {
    out.push(`${path}: value is not allowed by the schema`);
    return;
  }
  if (!isObj(schema)) return;
  const here = path || "$";
  const next = (s: unknown, v: unknown, p: string, o: string[]) => validate(s, v, p, root, o, depth + 1);

  if (typeof schema.$ref === "string") {
    const target = resolveRef(root, schema.$ref);
    if (target !== undefined) next(target, value, path, out);
  }
  if (has(schema, "type")) {
    const list = (Array.isArray(schema.type) ? schema.type : [schema.type]) as string[];
    if (!list.some((t) => typeMatches(t, value))) {
      out.push(`${here}: expected ${list.join(" or ")} but found ${describe(value)}`);
      return;
    }
  }
  if (Array.isArray(schema.enum) && !schema.enum.some((e) => deepEq(e, value))) {
    out.push(`${here}: value must be one of ${JSON.stringify(schema.enum)}`);
  }
  if (has(schema, "const") && !deepEq(schema.const, value)) {
    out.push(`${here}: value must equal ${JSON.stringify(schema.const)}`);
  }
  if (Array.isArray(schema.allOf)) for (const s of schema.allOf) next(s, value, path, out);
  if (Array.isArray(schema.anyOf)) {
    const ok = schema.anyOf.some((s) => {
      const tmp: string[] = [];
      next(s, value, path, tmp);
      return tmp.length === 0;
    });
    if (!ok) out.push(`${here}: value does not match any allowed alternative`);
  }
  if (Array.isArray(schema.oneOf)) {
    let n = 0;
    for (const s of schema.oneOf) {
      const tmp: string[] = [];
      next(s, value, path, tmp);
      if (tmp.length === 0) n++;
    }
    if (n !== 1) out.push(`${here}: value must match exactly one alternative (matched ${n})`);
  }
  if (has(schema, "not")) {
    const tmp: string[] = [];
    next(schema.not, value, path, tmp);
    if (tmp.length === 0) out.push(`${here}: value matches a disallowed schema`);
  }
  if (has(schema, "if")) {
    const tmp: string[] = [];
    next(schema.if, value, path, tmp);
    if (tmp.length === 0) {
      if (has(schema, "then")) next(schema.then, value, path, out);
    } else if (has(schema, "else")) {
      next(schema.else, value, path, out);
    }
  }

  if (typeof value === "string") {
    if (typeof schema.minLength === "number" && value.length < schema.minLength) {
      out.push(`${here}: string is shorter than ${schema.minLength}`);
    }
    if (typeof schema.maxLength === "number" && value.length > schema.maxLength) {
      out.push(`${here}: string is longer than ${schema.maxLength}`);
    }
    if (typeof schema.pattern === "string") {
      try {
        if (!new RegExp(schema.pattern).test(value)) out.push(`${here}: string does not match pattern ${schema.pattern}`);
      } catch { /* invalid patterns are caught by checkSchema */ }
    }
  }
  if (typeof value === "number") {
    if (typeof schema.minimum === "number" && value < schema.minimum) out.push(`${here}: must be >= ${schema.minimum}`);
    if (typeof schema.maximum === "number" && value > schema.maximum) out.push(`${here}: must be <= ${schema.maximum}`);
    if (typeof schema.exclusiveMinimum === "number" && value <= schema.exclusiveMinimum) out.push(`${here}: must be > ${schema.exclusiveMinimum}`);
    if (typeof schema.exclusiveMaximum === "number" && value >= schema.exclusiveMaximum) out.push(`${here}: must be < ${schema.exclusiveMaximum}`);
  }
  if (Array.isArray(value)) {
    if (typeof schema.minItems === "number" && value.length < schema.minItems) out.push(`${here}: needs at least ${schema.minItems} items`);
    if (typeof schema.maxItems === "number" && value.length > schema.maxItems) out.push(`${here}: allows at most ${schema.maxItems} items`);
    if (schema.uniqueItems === true) {
      for (let i = 0; i < value.length; i++) {
        for (let j = i + 1; j < value.length; j++) {
          if (deepEq(value[i], value[j])) out.push(`${here}: items ${i} and ${j} are duplicates`);
        }
      }
    }
    if (Array.isArray(schema.items)) {
      schema.items.forEach((s, i) => {
        if (i < value.length) next(s, value[i], `${path}[${i}]`, out);
      });
    } else if (schema.items !== undefined) {
      value.forEach((v, i) => next(schema.items, v, `${path}[${i}]`, out));
    }
  }
  if (isObj(value)) {
    if (Array.isArray(schema.required)) {
      for (const r of schema.required) {
        if (typeof r === "string" && !has(value, r)) out.push(`${path ? path + "." : ""}${r}: required field is missing`);
      }
    }
    const props = isObj(schema.properties) ? schema.properties : {};
    const patterns = isObj(schema.patternProperties) ? schema.patternProperties : {};
    for (const k of Object.keys(value)) {
      const p = path ? `${path}.${k}` : k;
      let matched = false;
      if (has(props, k)) {
        matched = true;
        next(props[k], value[k], p, out);
      }
      for (const pat of Object.keys(patterns)) {
        let re: RegExp | null = null;
        try { re = new RegExp(pat); } catch { re = null; }
        if (re && re.test(k)) {
          matched = true;
          next(patterns[pat], value[k], p, out);
        }
      }
      if (!matched && has(schema, "additionalProperties")) {
        const ap = schema.additionalProperties;
        if (ap === false) out.push(`${p}: unexpected field`);
        else if (isObj(ap)) next(ap, value[k], p, out);
      }
    }
  }
}

function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

function semanticChecks(f: Obj, out: string[]): void {
  // steps
  const steps = arr(f.steps).filter(isObj);
  const stepIds = new Set<string>();
  for (const s of steps) {
    const id = str(s.id);
    if (!id) continue;
    if (stepIds.has(id)) out.push(`steps: duplicate step id "${id}"`);
    stepIds.add(id);
  }
  for (const s of steps) {
    const id = str(s.id) ?? "?";
    for (const a of arr(s.after)) {
      if (typeof a === "string" && !stepIds.has(a)) out.push(`steps.${id}.after: unknown step "${a}"`);
    }
  }
  // detect cycles in after
  const afterMap = new Map<string, string[]>();
  for (const s of steps) {
    const id = str(s.id);
    if (id) afterMap.set(id, arr(s.after).filter((x): x is string => typeof x === "string"));
  }
  const state = new Map<string, number>();
  let cyc = false;
  const visit = (n: string): void => {
    if (cyc) return;
    state.set(n, 1);
    for (const m of afterMap.get(n) ?? []) {
      if (!afterMap.has(m)) continue;
      const st = state.get(m);
      if (st === 1) { cyc = true; return; }
      if (!st) visit(m);
    }
    state.set(n, 2);
  };
  for (const n of afterMap.keys()) if (!state.get(n)) visit(n);
  if (cyc) out.push("steps: 'after' dependencies contain a cycle");

  for (const fl of arr(f.flows).filter(isObj)) {
    const name = str(fl.name) ?? "?";
    for (const s of arr(fl.steps)) {
      if (typeof s === "string" && !stepIds.has(s)) out.push(`flows.${name}.steps: unknown step "${s}"`);
    }
  }

  // states reachability
  const st = f.states;
  if (isObj(st)) {
    const nodes = arr(st.nodes).filter(isObj);
    const nodeIds = new Set<string>();
    for (const n of nodes) {
      const id = str(n.id);
      if (id) {
        if (nodeIds.has(id)) out.push(`states.nodes: duplicate state "${id}"`);
        nodeIds.add(id);
      }
    }
    const initial = str(st.initial);
    if (initial && !nodeIds.has(initial)) out.push(`states.initial: "${initial}" is not a declared state`);
    for (const t of arr(st.terminal)) {
      if (typeof t === "string" && !nodeIds.has(t)) out.push(`states.terminal: "${t}" is not a declared state`);
    }
    const edges = new Map<string, string[]>();
    for (const tr of arr(st.transitions).filter(isObj)) {
      const froms = (Array.isArray(tr.from) ? tr.from : [tr.from]).filter((x): x is string => typeof x === "string");
      const to = str(tr.to);
      for (const fr of froms) {
        if (!nodeIds.has(fr)) out.push(`states.transitions: "from" state "${fr}" is not declared`);
        if (to) {
          const l = edges.get(fr) ?? [];
          l.push(to);
          edges.set(fr, l);
        }
      }
      if (to && !nodeIds.has(to)) out.push(`states.transitions: "to" state "${to}" is not declared`);
      const on = str(tr.on);
      if (on && !stepIds.has(on)) out.push(`states.transitions: trigger "${on}" is not a known step`);
    }
    if (initial && nodeIds.has(initial)) {
      const seen = new Set<string>([initial]);
      const queue = [initial];
      while (queue.length) {
        const cur = queue.shift() as string;
        for (const nx of edges.get(cur) ?? []) {
          if (!seen.has(nx)) {
            seen.add(nx);
            queue.push(nx);
          }
        }
      }
      for (const id of nodeIds) {
        if (!seen.has(id)) out.push(`states: state "${id}" is unreachable from initial state "${initial}"`);
      }
    }
  }

  // outside actions need permission + failure rows
  const permActions = new Set<string>();
  for (const p of arr(f.permissions).filter(isObj)) {
    const a = str(p.action);
    if (a) permActions.add(a);
  }
  const failActions = new Set<string>();
  for (const p of arr(f.failures).filter(isObj)) {
    const a = str(p.action);
    if (a) failActions.add(a);
  }
  const reported = new Set<string>();
  for (const s of steps) {
    const id = str(s.id) ?? "?";
    for (const a of arr(s.outsideActions)) {
      if (typeof a !== "string") continue;
      if (!permActions.has(a)) {
        const k = `p:${id}:${a}`;
        if (!reported.has(k)) {
          reported.add(k);
          out.push(`steps.${id}: outside action "${a}" has no permission row`);
        }
      }
      if (!failActions.has(a)) {
        const k = `f:${id}:${a}`;
        if (!reported.has(k)) {
          reported.add(k);
          out.push(`steps.${id}: outside action "${a}" has no failure row`);
        }
      }
    }
  }
}

export async function executeSelfCheck(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const src: Obj = isObj(input) ? input : {};
  const rawFactory = has(src, "factory.json") ? src["factory.json"] : src["factoryJson"];
  const rawSchema = has(src, "factory-spec-schema") ? src["factory-spec-schema"] : src["factorySpecSchema"];

  if (rawFactory === undefined || rawFactory === null) {
    fail("E_FACTORY_JSON_INVALID", "factory.json is missing");
  }
  const pf = parseMaybe(rawFactory);
  if (!pf.ok || !isObj(pf.value)) {
    fail("E_FACTORY_JSON_INVALID", "factory.json is not parseable as a JSON object");
  }
  const factory = pf.value as Obj;

  if (rawSchema === undefined || rawSchema === null) {
    fail("E_SPEC_SCHEMA_INVALID", "factory-spec-schema is missing");
  }
  const ps = parseMaybe(rawSchema);
  if (!ps.ok || !isObj(ps.value)) {
    fail("E_SPEC_SCHEMA_INVALID", "factory-spec-schema is not a valid schema object");
  }
  const schema = ps.value as Obj;
  if (!SCHEMA_KEYWORDS.some((k) => has(schema, k)) || !checkSchema(schema, schema, 0)) {
    fail("E_SPEC_SCHEMA_INVALID", "factory-spec-schema is not a valid schema");
  }

  const problems: string[] = [];
  validate(schema, factory, "", schema, problems, 0);
  semanticChecks(factory, problems);

  const unique: string[] = [];
  for (const p of problems) if (!unique.includes(p)) unique.push(p);
  return { "self-check-problems": unique };
}
