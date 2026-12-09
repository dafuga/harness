const TYPES = ["string", "number", "integer", "boolean", "object", "array", "null"];

function fail(code: string, message: string): never {
  const e = new Error(message) as Error & { code: string };
  e.code = code;
  throw e;
}

function isObj(v: unknown): v is Record<string, any> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function pick(input: Record<string, unknown>, names: string[]): unknown {
  for (const n of names) {
    if (input && Object.prototype.hasOwnProperty.call(input, n)) {
      const v = input[n];
      if (v !== undefined && v !== null && v !== "") return v;
    }
  }
  return undefined;
}

function checkSchemaShape(s: any, path: string, errs: string[], depth = 0): void {
  if (depth > 50) { errs.push(path + ": schema too deep"); return; }
  if (typeof s === "boolean") return;
  if (!isObj(s)) { errs.push(path + ": schema must be an object or boolean"); return; }
  if ("type" in s) {
    const ts = Array.isArray(s.type) ? s.type : [s.type];
    if (ts.length === 0 || ts.some((t: any) => !TYPES.includes(t))) errs.push(path + ": invalid type");
  }
  if ("required" in s && (!Array.isArray(s.required) || s.required.some((r: any) => typeof r !== "string"))) errs.push(path + ": required must be array of strings");
  if ("enum" in s && !Array.isArray(s.enum)) errs.push(path + ": enum must be array");
  if ("properties" in s) {
    if (!isObj(s.properties)) errs.push(path + ": properties must be object");
    else for (const k of Object.keys(s.properties)) checkSchemaShape(s.properties[k], path + ".properties." + k, errs, depth + 1);
  }
  if ("items" in s) {
    if (Array.isArray(s.items)) s.items.forEach((it: any, i: number) => checkSchemaShape(it, path + ".items[" + i + "]", errs, depth + 1));
    else checkSchemaShape(s.items, path + ".items", errs, depth + 1);
  }
  if ("additionalProperties" in s && typeof s.additionalProperties !== "boolean") checkSchemaShape(s.additionalProperties, path + ".additionalProperties", errs, depth + 1);
  for (const k of ["minimum", "maximum", "minLength", "maxLength", "minItems", "maxItems"]) {
    if (k in s && typeof s[k] !== "number") errs.push(path + ": " + k + " must be a number");
  }
  if ("pattern" in s) {
    if (typeof s.pattern !== "string") errs.push(path + ": pattern must be a string");
    else { try { new RegExp(s.pattern); } catch { errs.push(path + ": pattern is not a valid regex"); } }
  }
  for (const k of ["allOf", "anyOf", "oneOf"]) {
    if (k in s) {
      if (!Array.isArray(s[k]) || s[k].length === 0) errs.push(path + ": " + k + " must be a non-empty array");
      else s[k].forEach((x: any, i: number) => checkSchemaShape(x, path + "." + k + "[" + i + "]", errs, depth + 1));
    }
  }
}

function typeOk(v: any, t: string): boolean {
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

function deepEq(a: any, b: any): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function validate(v: any, s: any, path: string, out: string[]): void {
  if (s === true || s === undefined) return;
  if (s === false) { out.push(path + ": value not allowed by schema"); return; }
  if (s.type !== undefined) {
    const ts = Array.isArray(s.type) ? s.type : [s.type];
    if (!ts.some((t: string) => typeOk(v, t))) {
      out.push(path + ": expected type " + ts.join("|"));
      return;
    }
  }
  if (Array.isArray(s.enum) && !s.enum.some((e: any) => deepEq(e, v))) out.push(path + ": value not in enum");
  if ("const" in s && !deepEq(s.const, v)) out.push(path + ": value does not match const");
  if (typeof v === "string") {
    if (typeof s.minLength === "number" && v.length < s.minLength) out.push(path + ": string shorter than minLength");
    if (typeof s.maxLength === "number" && v.length > s.maxLength) out.push(path + ": string longer than maxLength");
    if (typeof s.pattern === "string" && !new RegExp(s.pattern).test(v)) out.push(path + ": string does not match pattern");
  }
  if (typeof v === "number") {
    if (typeof s.minimum === "number" && v < s.minimum) out.push(path + ": below minimum");
    if (typeof s.maximum === "number" && v > s.maximum) out.push(path + ": above maximum");
  }
  if (Array.isArray(v)) {
    if (typeof s.minItems === "number" && v.length < s.minItems) out.push(path + ": fewer than minItems");
    if (typeof s.maxItems === "number" && v.length > s.maxItems) out.push(path + ": more than maxItems");
    if (s.items !== undefined) {
      v.forEach((it, i) => validate(it, Array.isArray(s.items) ? s.items[i] : s.items, path + "[" + i + "]", out));
    }
  }
  if (isObj(v)) {
    if (Array.isArray(s.required)) {
      for (const r of s.required) if (!(r in v)) out.push(path + "." + r + ": required property missing");
    }
    const props = isObj(s.properties) ? s.properties : {};
    for (const k of Object.keys(v)) {
      if (k in props) validate(v[k], props[k], path + "." + k, out);
      else if (s.additionalProperties === false) out.push(path + "." + k + ": additional property not allowed");
      else if (isObj(s.additionalProperties) ) validate(v[k], s.additionalProperties, path + "." + k, out);
    }
  }
  if (Array.isArray(s.allOf)) s.allOf.forEach((x: any) => validate(v, x, path, out));
  if (Array.isArray(s.anyOf)) {
    if (!s.anyOf.some((x: any) => { const o: string[] = []; validate(v, x, path, o); return o.length === 0; })) out.push(path + ": does not match any of anyOf");
  }
  if (Array.isArray(s.oneOf)) {
    const n = s.oneOf.filter((x: any) => { const o: string[] = []; validate(v, x, path, o); return o.length === 0; }).length;
    if (n !== 1) out.push(path + ": must match exactly one of oneOf (matched " + n + ")");
  }
}

function idOf(x: any): string | undefined {
  if (typeof x === "string") return x;
  if (isObj(x)) {
    for (const k of ["id", "name", "state", "key"]) if (typeof x[k] === "string") return x[k];
  }
  return undefined;
}

function toList(v: any): any[] {
  if (Array.isArray(v)) return v;
  if (isObj(v)) return Object.keys(v).map((k) => (isObj(v[k]) ? { id: k, ...v[k] } : { id: k, value: v[k] }));
  return [];
}

function targetsOf(x: any): string[] {
  if (typeof x === "string") return [x];
  if (Array.isArray(x)) return x.flatMap(targetsOf);
  if (isObj(x)) {
    for (const k of ["to", "target", "next", "goto"]) if (k in x) return targetsOf(x[k]);
    return [];
  }
  return [];
}

function checkReachability(f: Record<string, any>, problems: string[]): void {
  const stateSrc = f.states ?? f.stateMachine?.states;
  if (stateSrc === undefined) return;
  const states = toList(stateSrc);
  const ids: string[] = [];
  const edges = new Map<string, Set<string>>();
  const addEdge = (a: string, b: string) => {
    if (!edges.has(a)) edges.set(a, new Set());
    edges.get(a)!.add(b);
  };
  for (const st of states) {
    const id = idOf(st);
    if (!id) { problems.push("state without an id/name: " + JSON.stringify(st)); continue; }
    ids.push(id);
    if (isObj(st)) {
      for (const k of ["next", "transitions", "on", "goto", "to"]) {
        if (!(k in st)) continue;
        const tv = st[k];
        if (isObj(tv) && !("to" in tv) && !("target" in tv) && !("next" in tv)) {
          for (const kk of Object.keys(tv)) targetsOf(tv[kk]).forEach((t) => addEdge(id, t));
        } else if (Array.isArray(tv)) {
          tv.forEach((t) => targetsOf(t).forEach((x) => addEdge(id, x)));
        } else targetsOf(tv).forEach((t) => addEdge(id, t));
      }
    }
  }
  const trans = f.transitions ?? f.stateMachine?.transitions;
  if (Array.isArray(trans)) {
    for (const t of trans) {
      if (isObj(t) && typeof t.from === "string") {
        const froms = [t.from];
        targetsOf(t).forEach((to) => froms.forEach((fr) => addEdge(fr, to)));
      }
    }
  }
  const idSet = new Set(ids);
  for (const [a, set] of edges) {
    if (!idSet.has(a)) problems.push("transition from unknown state '" + a + "'");
    for (const b of set) if (!idSet.has(b)) problems.push("transition from '" + a + "' targets unknown state '" + b + "'");
  }
  if (ids.length === 0) return;
  let initial: string | undefined;
  for (const k of ["initialState", "initial", "start", "entry", "startState"]) {
    const v = f[k] ?? f.stateMachine?.[k];
    if (typeof v === "string") { initial = v; break; }
  }
  if (!initial) {
    const flagged = states.find((s) => isObj(s) && (s.initial === true || s.start === true));
    initial = flagged ? idOf(flagged) : ids[0];
  }
  if (!initial || !idSet.has(initial)) {
    problems.push("initial state '" + String(initial) + "' is not a declared state");
    initial = ids[0];
  }
  const seen = new Set<string>([initial!]);
  const queue = [initial!];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const n of edges.get(cur) ?? []) {
      if (idSet.has(n) && !seen.has(n)) { seen.add(n); queue.push(n); }
    }
  }
  for (const id of ids) if (!seen.has(id)) problems.push("state '" + id + "' is unreachable from initial state '" + initial + "'");
}

function rowRefs(rows: any): Set<string> {
  const refs = new Set<string>();
  if (Array.isArray(rows)) {
    for (const r of rows) {
      if (typeof r === "string") refs.add(r);
      else if (isObj(r)) {
        for (const k of ["action", "actionId", "id", "name", "for", "target", "step"]) {
          if (typeof r[k] === "string") refs.add(r[k]);
        }
      }
    }
  } else if (isObj(rows)) {
    for (const k of Object.keys(rows)) refs.add(k);
  }
  return refs;
}

function checkOutsideActions(f: Record<string, any>, problems: string[]): void {
  const actions: { id: string; raw: any }[] = [];
  const seenIds = new Set<string>();
  const add = (id: string | undefined, raw: any) => {
    if (!id || seenIds.has(id)) return;
    seenIds.add(id);
    actions.push({ id, raw });
  };
  for (const k of ["outsideActions", "outside_actions", "externalActions"]) {
    toList(f[k]).forEach((a, i) => add(idOf(a) ?? k + "[" + i + "]", a));
  }
  for (const k of ["actions", "steps"]) {
    for (const a of toList(f[k])) {
      if (!isObj(a)) continue;
      const kind = String(a.kind ?? a.type ?? a.scope ?? "").toLowerCase();
      if (a.outside === true || a.external === true || a.outsideAction === true || kind === "outside" || kind === "external") add(idOf(a), a);
    }
  }
  if (actions.length === 0) return;
  const permRefs = rowRefs(f.permissions ?? f.permissionRows ?? f.permissionTable);
  const failRefs = rowRefs(f.failures ?? f.failureRows ?? f.failureTable);
  for (const a of actions) {
    const raw = isObj(a.raw) ? a.raw : {};
    const hasPerm = permRefs.has(a.id) || !!raw.permission || !!raw.permissions;
    const hasFail = failRefs.has(a.id) || !!raw.failure || !!raw.failures || !!raw.onFailure;
    if (!hasPerm) problems.push("outside action '" + a.id + "' has no permission row");
    if (!hasFail) problems.push("outside action '" + a.id + "' has no failure row");
  }
}

function parseInput(v: unknown, code: string, label: string): unknown {
  if (typeof v === "string") {
    try { return JSON.parse(v); } catch { fail(code, label + " is not parseable JSON"); }
  }
  return v;
}

export async function executeSelfCheck(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isObj(input)) fail("E_FACTORY_JSON_INVALID", "input must be an object");

  const rawFactory = pick(input, ["factory.json", "factoryJson", "factory_json", "factory"]);
  if (rawFactory === undefined) fail("E_FACTORY_JSON_INVALID", "factory.json is missing");
  const factory = parseInput(rawFactory, "E_FACTORY_JSON_INVALID", "factory.json");
  if (!isObj(factory)) fail("E_FACTORY_JSON_INVALID", "factory.json must be a JSON object");

  const rawSchema = pick(input, ["factory-spec-schema", "factorySpecSchema", "factory_spec_schema", "schema"]);
  if (rawSchema === undefined) fail("E_SPEC_SCHEMA_INVALID", "factory-spec-schema is missing");
  const schema = parseInput(rawSchema, "E_SPEC_SCHEMA_INVALID", "factory-spec-schema");
  if (!isObj(schema)) fail("E_SPEC_SCHEMA_INVALID", "factory-spec-schema must be a JSON schema object");
  const shapeErrs: string[] = [];
  checkSchemaShape(schema, "$schema", shapeErrs);
  if (shapeErrs.length) fail("E_SPEC_SCHEMA_INVALID", "factory-spec-schema is not a valid schema: " + shapeErrs.join("; "));

  const mock = input.mock === true || input.mode === "mock" || input.mockMode === true;
  if (mock) {
    const calls = Array.isArray(input.calls) ? input.calls : [];
    if (input.paidCall === true || input.paid === true || calls.some((c) => isObj(c) && (c.paid === true || c.cost > 0))) {
      fail("E_PAID_CALL_IN_MOCK", "a paid call was requested while in mock mode");
    }
  }

  const problems: string[] = [];
  const violations: string[] = [];
  validate(factory, schema, "$", violations);
  for (const v of violations) problems.push("schema: " + v);
  checkReachability(factory, problems);
  checkOutsideActions(factory, problems);

  return { "self-check-problems": problems };
}
