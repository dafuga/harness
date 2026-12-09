const TYPES = ["string", "number", "integer", "boolean", "object", "array", "null"];

function fail(code: string, message: string): never {
  const e = new Error(message) as Error & { code: string };
  e.code = code;
  throw e;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function parseMaybe(v: unknown): { ok: boolean; value?: unknown } {
  if (typeof v === "string") {
    if (v.trim() === "") return { ok: false };
    try {
      return { ok: true, value: JSON.parse(v) };
    } catch (_e) {
      return { ok: false };
    }
  }
  if (v === undefined || v === null) return { ok: false };
  return { ok: true, value: v };
}

function checkSchema(s: unknown, path: string, errs: string[], depth: number): void {
  if (depth > 40) return;
  if (typeof s === "boolean") return;
  if (!isObj(s)) {
    errs.push(path + ": schema must be an object or boolean");
    return;
  }
  if ("type" in s) {
    const t = s.type;
    const list = Array.isArray(t) ? t : [t];
    if (list.length === 0 || list.some((x) => typeof x !== "string" || !TYPES.includes(x))) {
      errs.push(path + ".type: invalid type");
    }
  }
  if ("required" in s && (!Array.isArray(s.required) || s.required.some((x) => typeof x !== "string"))) {
    errs.push(path + ".required: must be an array of strings");
  }
  if ("properties" in s) {
    if (!isObj(s.properties)) errs.push(path + ".properties: must be an object");
    else for (const k of Object.keys(s.properties)) checkSchema(s.properties[k], path + ".properties." + k, errs, depth + 1);
  }
  if ("items" in s) {
    if (Array.isArray(s.items)) s.items.forEach((x, i) => checkSchema(x, path + ".items[" + i + "]", errs, depth + 1));
    else checkSchema(s.items, path + ".items", errs, depth + 1);
  }
  if ("additionalProperties" in s && typeof s.additionalProperties !== "boolean") {
    checkSchema(s.additionalProperties, path + ".additionalProperties", errs, depth + 1);
  }
  if ("enum" in s && !Array.isArray(s.enum)) errs.push(path + ".enum: must be an array");
  for (const k of ["allOf", "anyOf", "oneOf"]) {
    if (k in s) {
      const a = s[k];
      if (!Array.isArray(a) || a.length === 0) errs.push(path + "." + k + ": must be a non-empty array");
      else a.forEach((x, i) => checkSchema(x, path + "." + k + "[" + i + "]", errs, depth + 1));
    }
  }
  if ("not" in s) checkSchema(s.not, path + ".not", errs, depth + 1);
  for (const k of ["minimum", "maximum", "minLength", "maxLength", "minItems", "maxItems"]) {
    if (k in s && (typeof s[k] !== "number" || !isFinite(s[k] as number))) errs.push(path + "." + k + ": must be a number");
  }
  if ("pattern" in s) {
    if (typeof s.pattern !== "string") errs.push(path + ".pattern: must be a string");
    else {
      try {
        new RegExp(s.pattern);
      } catch (_e) {
        errs.push(path + ".pattern: invalid regular expression");
      }
    }
  }
  if ("$ref" in s && typeof s.$ref !== "string") errs.push(path + ".$ref: must be a string");
}

function typeOf(v: unknown): string {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  if (typeof v === "number") return Number.isInteger(v) ? "integer" : "number";
  return typeof v;
}

function typeMatches(v: unknown, t: string): boolean {
  const a = typeOf(v);
  if (t === "number") return a === "number" || a === "integer";
  return a === t;
}

function deepEq(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function resolveRef(root: unknown, ref: string): unknown {
  if (ref === "#") return root;
  if (!ref.startsWith("#/")) return undefined;
  let cur: any = root;
  for (const part of ref.slice(2).split("/")) {
    const key = part.replace(/~1/g, "/").replace(/~0/g, "~");
    if (cur === null || typeof cur !== "object") return undefined;
    cur = cur[key];
  }
  return cur;
}

function validate(value: unknown, schema: unknown, root: unknown, path: string, out: string[], depth: number): void {
  if (depth > 40) return;
  if (schema === true || schema === undefined) return;
  if (schema === false) {
    out.push(path + ": not allowed by schema");
    return;
  }
  if (!isObj(schema)) return;
  if (typeof schema.$ref === "string") {
    const target = resolveRef(root, schema.$ref);
    if (target === undefined) out.push(path + ": unresolved $ref " + schema.$ref);
    else validate(value, target, root, path, out, depth + 1);
  }
  if ("type" in schema) {
    const list = (Array.isArray(schema.type) ? schema.type : [schema.type]) as string[];
    if (!list.some((t) => typeMatches(value, t))) {
      out.push(path + ": expected type " + list.join("|") + " but got " + typeOf(value));
      return;
    }
  }
  if (Array.isArray(schema.enum) && !schema.enum.some((e) => deepEq(e, value))) {
    out.push(path + ": value not in enum");
  }
  if ("const" in schema && !deepEq(schema.const, value)) out.push(path + ": value does not match const");
  if (typeof value === "string") {
    if (typeof schema.minLength === "number" && value.length < schema.minLength) out.push(path + ": shorter than minLength " + schema.minLength);
    if (typeof schema.maxLength === "number" && value.length > schema.maxLength) out.push(path + ": longer than maxLength " + schema.maxLength);
    if (typeof schema.pattern === "string") {
      try {
        if (!new RegExp(schema.pattern).test(value)) out.push(path + ": does not match pattern " + schema.pattern);
      } catch (_e) {
        /* ignored; schema validity checked earlier */
      }
    }
  }
  if (typeof value === "number") {
    if (typeof schema.minimum === "number" && value < schema.minimum) out.push(path + ": below minimum " + schema.minimum);
    if (typeof schema.maximum === "number" && value > schema.maximum) out.push(path + ": above maximum " + schema.maximum);
  }
  if (Array.isArray(value)) {
    if (typeof schema.minItems === "number" && value.length < schema.minItems) out.push(path + ": fewer than minItems " + schema.minItems);
    if (typeof schema.maxItems === "number" && value.length > schema.maxItems) out.push(path + ": more than maxItems " + schema.maxItems);
    if (Array.isArray(schema.items)) {
      value.forEach((v, i) => {
        if (i < (schema.items as unknown[]).length) validate(v, (schema.items as unknown[])[i], root, path + "[" + i + "]", out, depth + 1);
      });
    } else if (schema.items !== undefined) {
      value.forEach((v, i) => validate(v, schema.items, root, path + "[" + i + "]", out, depth + 1));
    }
  }
  if (isObj(value)) {
    if (Array.isArray(schema.required)) {
      for (const r of schema.required) {
        if (typeof r === "string" && !(r in value)) out.push(path + ": missing required property '" + r + "'");
      }
    }
    const props = isObj(schema.properties) ? schema.properties : {};
    for (const k of Object.keys(props)) {
      if (k in value) validate(value[k], props[k], root, path + "." + k, out, depth + 1);
    }
    if (schema.additionalProperties !== undefined) {
      for (const k of Object.keys(value)) {
        if (k in props) continue;
        if (schema.additionalProperties === false) out.push(path + ": unexpected property '" + k + "'");
        else if (isObj(schema.additionalProperties)) validate(value[k], schema.additionalProperties, root, path + "." + k, out, depth + 1);
      }
    }
  }
  if (Array.isArray(schema.allOf)) {
    for (const s of schema.allOf) validate(value, s, root, path, out, depth + 1);
  }
  if (Array.isArray(schema.anyOf)) {
    const ok = schema.anyOf.some((s) => {
      const tmp: string[] = [];
      validate(value, s, root, path, tmp, depth + 1);
      return tmp.length === 0;
    });
    if (!ok) out.push(path + ": does not match any of anyOf");
  }
  if (Array.isArray(schema.oneOf)) {
    let n = 0;
    for (const s of schema.oneOf) {
      const tmp: string[] = [];
      validate(value, s, root, path, tmp, depth + 1);
      if (tmp.length === 0) n++;
    }
    if (n !== 1) out.push(path + ": must match exactly one of oneOf (matched " + n + ")");
  }
  if ("not" in schema) {
    const tmp: string[] = [];
    validate(value, schema.not, root, path, tmp, depth + 1);
    if (tmp.length === 0) out.push(path + ": must not match 'not' schema");
  }
}

function stateId(s: unknown): string | undefined {
  if (typeof s === "string") return s;
  if (isObj(s)) {
    const v = s.id ?? s.name ?? s.key;
    if (typeof v === "string") return v;
  }
  return undefined;
}

function toList(v: unknown): string[] {
  if (typeof v === "string") return [v];
  if (Array.isArray(v)) {
    const r: string[] = [];
    for (const x of v) {
      if (typeof x === "string") r.push(x);
      else if (isObj(x)) {
        const t = x.to ?? x.target ?? x.state ?? x.id;
        if (typeof t === "string") r.push(t);
      }
    }
    return r;
  }
  if (isObj(v)) {
    const r: string[] = [];
    for (const k of Object.keys(v)) {
      const x = v[k];
      if (typeof x === "string") r.push(x);
      else if (isObj(x) && typeof x.target === "string") r.push(x.target);
      else if (isObj(x) && typeof x.to === "string") r.push(x.to);
    }
    return r;
  }
  return [];
}

function checkStateMachine(node: Record<string, unknown>, path: string, problems: string[]): void {
  const raw = node.states;
  const ids: string[] = [];
  const entries: Record<string, unknown> = {};
  if (Array.isArray(raw)) {
    for (const s of raw) {
      const id = stateId(s);
      if (id === undefined) continue;
      ids.push(id);
      entries[id] = s;
    }
  } else if (isObj(raw)) {
    for (const k of Object.keys(raw)) {
      ids.push(k);
      entries[k] = raw[k];
    }
  } else return;
  if (ids.length === 0) return;
  const idSet = new Set(ids);
  const edges: Record<string, string[]> = {};
  for (const id of ids) edges[id] = [];
  const addEdge = (from: string, to: string) => {
    if (!idSet.has(to)) {
      problems.push(path + ": transition from '" + from + "' targets unknown state '" + to + "'");
      return;
    }
    if (from === "*") {
      for (const id of ids) edges[id].push(to);
    } else if (idSet.has(from)) edges[from].push(to);
    else problems.push(path + ": transition from unknown state '" + from + "'");
  };
  if (Array.isArray(node.transitions)) {
    for (const t of node.transitions) {
      if (!isObj(t)) continue;
      const froms = toList(t.from);
      const tos = toList(t.to);
      for (const f of froms) for (const to of tos) addEdge(f, to);
    }
  }
  for (const id of ids) {
    const e = entries[id];
    if (isObj(e)) {
      for (const k of ["next", "transitions", "on", "to"]) {
        if (k in e) for (const to of toList(e[k])) addEdge(id, to);
      }
    }
  }
  let initial: string | undefined;
  for (const k of ["initial", "initialState", "start", "startState"]) {
    if (typeof node[k] === "string") {
      initial = node[k] as string;
      break;
    }
  }
  if (initial === undefined) {
    for (const id of ids) {
      const e = entries[id];
      if (isObj(e) && (e.initial === true || e.start === true)) {
        initial = id;
        break;
      }
    }
  }
  if (initial === undefined) initial = ids[0];
  if (!idSet.has(initial)) {
    problems.push(path + ": initial state '" + initial + "' is not a declared state");
    return;
  }
  const seen = new Set<string>([initial]);
  const queue = [initial];
  while (queue.length) {
    const cur = queue.shift() as string;
    for (const n of edges[cur] || []) {
      if (!seen.has(n)) {
        seen.add(n);
        queue.push(n);
      }
    }
  }
  for (const id of ids) {
    if (!seen.has(id)) problems.push(path + ": state '" + id + "' is unreachable from '" + initial + "'");
  }
}

function walk(node: unknown, path: string, fn: (o: Record<string, unknown>, p: string) => void, depth: number): void {
  if (depth > 30) return;
  if (Array.isArray(node)) {
    node.forEach((x, i) => walk(x, path + "[" + i + "]", fn, depth + 1));
  } else if (isObj(node)) {
    fn(node, path);
    for (const k of Object.keys(node)) walk(node[k], path + "." + k, fn, depth + 1);
  }
}

function nonEmpty(v: unknown): boolean {
  if (v === undefined || v === null || v === false) return false;
  if (typeof v === "string") return v.trim() !== "";
  if (Array.isArray(v)) return v.length > 0;
  if (isObj(v)) return Object.keys(v).length > 0;
  return true;
}

function refsOf(rows: unknown): Set<string> {
  const s = new Set<string>();
  const add = (r: unknown, key?: string) => {
    if (isObj(r)) {
      for (const k of ["action", "actionId", "outsideAction", "for", "target", "id", "name"]) {
        if (typeof r[k] === "string") s.add(r[k] as string);
      }
      if (key) s.add(key);
    } else if (typeof r === "string") s.add(r);
  };
  if (Array.isArray(rows)) rows.forEach((r) => add(r));
  else if (isObj(rows)) for (const k of Object.keys(rows)) add(rows[k], k);
  return s;
}

function checkOutsideActions(factory: Record<string, unknown>, problems: string[]): void {
  const permRefs = new Set<string>();
  const failRefs = new Set<string>();
  for (const k of ["permissions", "permissionRows", "permission_rows"]) refsOf(factory[k]).forEach((x) => permRefs.add(x));
  for (const k of ["failures", "failureRows", "failure_rows"]) refsOf(factory[k]).forEach((x) => failRefs.add(x));
  const seenActions = new Set<unknown>();
  const check = (a: unknown, p: string) => {
    if (!isObj(a) || seenActions.has(a)) return;
    seenActions.add(a);
    const id = stateId(a) ?? p;
    const hasPerm = nonEmpty(a.permission) || nonEmpty(a.permissions) || permRefs.has(id);
    const hasFail = nonEmpty(a.failure) || nonEmpty(a.failures) || nonEmpty(a.failurePolicy) || nonEmpty(a.onFailure) || failRefs.has(id);
    if (!hasPerm) problems.push(p + ": outside action '" + id + "' has no permission row");
    if (!hasFail) problems.push(p + ": outside action '" + id + "' has no failure row");
  };
  for (const k of ["outsideActions", "outside_actions", "externalActions", "external_actions"]) {
    const v = factory[k];
    if (Array.isArray(v)) v.forEach((a, i) => check(a, k + "[" + i + "]"));
    else if (isObj(v)) for (const key of Object.keys(v)) check(isObj(v[key]) && !stateId(v[key]) ? { ...(v[key] as object), id: key } : v[key], k + "." + key);
  }
  walk(factory, "factory", (o, p) => {
    if (o.outside === true || o.external === true || o.outsideAction === true || o.kind === "outside" || o.kind === "outside-action" || o.type === "outside-action") {
      check(o, p);
    }
  }, 0);
}

function hasPaidCall(factory: unknown): string | undefined {
  let found: string | undefined;
  walk(factory, "factory", (o, p) => {
    if (found) return;
    if ((o.paid === true || o.paidCall === true) && o.mocked !== true) found = p;
  }, 0);
  return found;
}

export async function executeSelfCheck(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const inp = isObj(input) ? input : {};
  const f = parseMaybe(inp["factory.json"] ?? inp["factory_json"] ?? inp.factoryJson);
  if (!f.ok || !isObj(f.value)) {
    fail("E_FACTORY_JSON_INVALID", "factory.json is missing or not parseable as a JSON object");
  }
  const factory = f.value as Record<string, unknown>;

  const s = parseMaybe(inp["factory-spec-schema"] ?? inp["factory_spec_schema"] ?? inp.factorySpecSchema);
  if (!s.ok) fail("E_SPEC_SCHEMA_INVALID", "factory-spec-schema is missing or not parseable");
  const schema = s.value;
  if (!isObj(schema) && typeof schema !== "boolean") {
    fail("E_SPEC_SCHEMA_INVALID", "factory-spec-schema is not a valid schema");
  }
  const schemaErrs: string[] = [];
  checkSchema(schema, "schema", schemaErrs, 0);
  if (schemaErrs.length > 0) {
    fail("E_SPEC_SCHEMA_INVALID", "factory-spec-schema is not a valid schema: " + schemaErrs.join("; "));
  }

  const mock = inp.mock === true || inp.mode === "mock" || inp.mockMode === true;
  if (mock) {
    const paid = hasPaidCall(factory);
    if (paid) fail("E_PAID_CALL_IN_MOCK", "paid call at " + paid + " is not allowed in mock mode");
  }

  const problems: string[] = [];
  validate(factory, schema, schema, "factory", problems, 0);

  walk(factory, "factory", (o, p) => {
    if ("states" in o) checkStateMachine(o, p, problems);
  }, 0);

  checkOutsideActions(factory, problems);

  return { "self-check-problems": problems };
}
