type CodedError = Error & { code: string };
function fail(code: string, message: string): never {
  const err = new Error(message) as CodedError;
  err.code = code;
  throw err;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function asId(value: unknown): string | null {
  if (typeof value === 'string') {
    const t = value.trim();
    return t.length > 0 ? t : null;
  }
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : null;
}
const ID_FIELDS: readonly string[] = ['partId', 'componentId', 'targetId', 'targetPartId', 'id', 'part', 'component', 'target', 'name', 'key'];
const DEP_FIELDS: readonly string[] = ['dependsOn', 'dependencies', 'deps', 'requires', 'prerequisites', 'prerequisiteIds', 'depends_on', 'blockedBy', 'parents'];
const WRAPPER_FIELDS: readonly string[] = ['parts', 'items', 'entries', 'values', 'components', 'targets', 'settledParts', 'preparedTargets', 'indexedComponents', 'ids', 'members'];
function primaryId(obj: Record<string, unknown>, fields: readonly string[]): string | null {
  for (const f of fields) {
    if (!(f in obj)) continue;
    const v = obj[f];
    const d = asId(v);
    if (d !== null) return d;
    if (isRecord(v)) {
      const n = primaryId(v, ID_FIELDS);
      if (n !== null) return n;
    }
  }
  return null;
}
function collectDepIds(raw: unknown): string[] {
  const out: string[] = [];
  const add = (id: string | null) => { if (id !== null && !out.includes(id)) out.push(id); };
  const direct = asId(raw);
  if (direct !== null) { add(direct); return out; }
  if (Array.isArray(raw)) {
    for (const el of raw) {
      const d = asId(el);
      if (d !== null) add(d);
      else if (isRecord(el)) add(primaryId(el, ID_FIELDS));
    }
    return out;
  }
  if (isRecord(raw)) {
    const d = primaryId(raw, ID_FIELDS);
    if (d !== null) { add(d); return out; }
    for (const k of Object.keys(raw)) add(asId(k));
  }
  return out;
}
function collectDeps(obj: Record<string, unknown>): string[] {
  const out: string[] = [];
  for (const f of DEP_FIELDS) {
    if (!(f in obj)) continue;
    for (const d of collectDepIds(obj[f])) if (!out.includes(d)) out.push(d);
  }
  return out;
}
function unwrapList(raw: unknown): unknown {
  if (!isRecord(raw)) return raw;
  for (const f of WRAPPER_FIELDS) {
    const v = raw[f];
    if (Array.isArray(v)) return v;
  }
  return raw;
}
function parseIdList(raw: unknown, label: string): string[] {
  const src = unwrapList(raw);
  const out: string[] = [];
  const add = (id: string | null) => { if (id !== null && !out.includes(id)) out.push(id); };
  const addEl = (el: unknown) => {
    const d = asId(el);
    if (d !== null) { add(d); return; }
    if (isRecord(el)) add(primaryId(el, ID_FIELDS));
  };
  if (asId(src) !== null) { add(asId(src)); return out; }
  if (Array.isArray(src)) { for (const el of src) addEl(el); return out; }
  if (isRecord(src)) {
    let single = false;
    for (const f of ID_FIELDS) { if (f in src && asId(src[f]) !== null) { single = true; break; } }
    if (single) { addEl(src); return out; }
    for (const k of Object.keys(src)) add(asId(k));
    return out;
  }
  return fail('INVALID_BUILD_REQUEST', label + ' has an unsupported shape');
}
function isIndexKey(k: string): boolean {
  if (k.length === 0) return false;
  for (let i = 0; i < k.length; i++) {
    const c = k.charCodeAt(i);
    if (c < 48 || c > 57) return false;
  }
  return true;
}
function parseIndexed(raw: unknown): Map<string, string[]> {
  const src = unwrapList(raw);
  const map = new Map<string, string[]>();
  const put = (id: string, deps: string[]) => {
    const cur = map.get(id);
    if (cur) { for (const d of deps) if (!cur.includes(d)) cur.push(d); }
    else map.set(id, [...deps]);
  };
  if (Array.isArray(src)) {
    for (const el of src) {
      const d = asId(el);
      if (d !== null) { put(d, []); continue; }
      if (isRecord(el)) {
        const id = primaryId(el, ID_FIELDS);
        if (id === null) fail('INVALID_BUILD_REQUEST', 'indexed-components entry is missing an id');
        put(id as string, collectDeps(el));
        continue;
      }
      fail('INVALID_BUILD_REQUEST', 'indexed-components entry has an unsupported shape');
    }
    return map;
  }
  if (isRecord(src)) {
    const keys = Object.keys(src);
    const known = new Set<string>([...ID_FIELDS, ...DEP_FIELDS, 'status', 'type', 'kind', 'label', 'title', 'description']);
    let single = false;
    for (const f of ID_FIELDS) { if (f in src && asId(src[f]) !== null) { single = true; break; } }
    const allKnown = keys.every((k) => known.has(k));
    if (single && allKnown) {
      const id = primaryId(src, ID_FIELDS);
      if (id !== null) { put(id, collectDeps(src)); return map; }
    }
    for (const k of keys) {
      const v = src[k];
      let id = k;
      let deps: string[] = [];
      if (Array.isArray(v)) deps = collectDepIds(v);
      else if (isRecord(v)) {
        if (isIndexKey(k)) { const vid = primaryId(v, ID_FIELDS); if (vid !== null) id = vid; }
        deps = collectDeps(v);
      }
      put(id, deps);
    }
    return map;
  }
  return fail('INVALID_BUILD_REQUEST', 'indexed-components has an unsupported shape');
}
function mergeListDeps(raw: unknown, merged: Map<string, string[]>): void {
  const src = unwrapList(raw);
  if (!Array.isArray(src)) return;
  for (const el of src) {
    if (!isRecord(el)) continue;
    const id = primaryId(el, ID_FIELDS);
    if (id === null) continue;
    const deps = collectDeps(el);
    if (deps.length === 0) continue;
    const cur = merged.get(id);
    if (cur) { for (const d of deps) if (!cur.includes(d)) cur.push(d); }
    else merged.set(id, [...deps]);
  }
}
function pick(input: Record<string, unknown>, names: readonly string[]): unknown {
  for (const n of names) if (n in input) return input[n];
  return undefined;
}
export async function executeGroupDependencyWaves(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) fail('INVALID_BUILD_REQUEST', 'input must be an object with settled-parts, prepared-targets, and indexed-components');
  const settledRaw = pick(input, ['settled-parts', 'settledParts', 'settled_parts']);
  const preparedRaw = pick(input, ['prepared-targets', 'preparedTargets', 'prepared_targets']);
  const indexedRaw = pick(input, ['indexed-components', 'indexedComponents', 'indexed_components']);
  if (settledRaw === undefined || settledRaw === null) fail('INVALID_BUILD_REQUEST', 'missing settled-parts');
  if (preparedRaw === undefined || preparedRaw === null) fail('INVALID_BUILD_REQUEST', 'missing prepared-targets');
  if (indexedRaw === undefined || indexedRaw === null) fail('INVALID_BUILD_REQUEST', 'missing indexed-components');
  const settledIds = parseIdList(settledRaw, 'settled-parts');
  const preparedIds = parseIdList(preparedRaw, 'prepared-targets');
  const merged = parseIndexed(indexedRaw);
  if (settledIds.length === 0) fail('INVALID_BUILD_REQUEST', 'settled-parts is empty');
  if (preparedIds.length === 0) fail('INVALID_BUILD_REQUEST', 'prepared-targets is empty');
  if (merged.size === 0) fail('INVALID_BUILD_REQUEST', 'indexed-components is empty');
  mergeListDeps(settledRaw, merged);
  mergeListDeps(preparedRaw, merged);
  const settledSet = new Set<string>(settledIds);
  const preparedSet = new Set<string>(preparedIds);
  let seeds = preparedIds.filter((id) => settledSet.has(id) && merged.has(id));
  if (seeds.length === 0) seeds = preparedIds.filter((id) => merged.has(id));
  if (seeds.length === 0) seeds = preparedIds.filter((id) => settledSet.has(id));
  if (seeds.length === 0) fail('ITEM_NOT_FOUND', 'none of the prepared targets were found in settled-parts or indexed-components');
  const active = new Set<string>();
  const queue: string[] = [...seeds];
  let cursor = 0;
  while (cursor < queue.length) {
    const id = queue[cursor];
    cursor += 1;
    if (active.has(id)) continue;
    active.add(id);
    const deps = merged.get(id) ?? [];
    for (const dep of deps) {
      if (active.has(dep)) continue;
      if (!merged.has(dep) && !settledSet.has(dep) && !preparedSet.has(dep)) {
        fail('ITEM_NOT_FOUND', 'dependency ' + dep + ' of ' + id + ' was not found in indexed-components');
      }
      queue.push(dep);
    }
  }
  const order = new Map<string, number>();
  const note = (id: string) => { if (!order.has(id)) order.set(id, order.size); };
  for (const id of merged.keys()) note(id);
  for (const id of settledIds) note(id);
  for (const id of preparedIds) note(id);
  for (const id of queue) note(id);
  const placed = new Set<string>();
  const remaining = new Set<string>(active);
  const waves: string[][] = [];
  while (remaining.size > 0) {
    const wave: string[] = [];
    for (const id of remaining) {
      const deps = (merged.get(id) ?? []).filter((d) => active.has(d));
      if (deps.every((d) => placed.has(d))) wave.push(id);
    }
    if (wave.length === 0) fail('INVALID_BUILD_REQUEST', 'dependency cycle detected among active parts');
    wave.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
    waves.push(wave);
    for (const id of wave) { placed.add(id); remaining.delete(id); }
  }
  return { 'dependency-waves': waves };
}