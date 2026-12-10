type PartInfo = { id: string; dependsOn: string[] };
function makeError(code: string, message: string): Error & { code: string } {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}
function asRecord(input: unknown): Record<string, unknown> | null {
  if (typeof input === 'object' && input !== null && !Array.isArray(input)) return input as Record<string, unknown>;
  return null;
}
function textOf(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  return trimmed.length > 0 ? trimmed : null;
}
function idFromRecord(record: Record<string, unknown>): string | null {
  return textOf(record['id']) ?? textOf(record['name']) ?? textOf(record['part']) ?? textOf(record['key']) ?? textOf(record['item']);
}
function stringsFrom(input: unknown): string[] {
  const one = textOf(input);
  if (one) return [one];
  if (!Array.isArray(input)) {
    const rec = asRecord(input);
    const rid = rec ? idFromRecord(rec) : null;
    return rid ? [rid] : [];
  }
  const out: string[] = [];
  for (const item of input) {
    const t = textOf(item);
    if (t) { out.push(t); continue; }
    const rec = asRecord(item);
    const rid = rec ? idFromRecord(rec) : null;
    if (rid) out.push(rid);
  }
  return out;
}
function depsFromRecord(record: Record<string, unknown>): string[] {
  const out: string[] = [];
  const fields = ['dependsOn', 'dependencies', 'deps', 'after', 'depends_on', 'depends', 'dependency'];
  for (const field of fields) {
    if (field in record) for (const dep of stringsFrom(record[field])) if (!out.includes(dep)) out.push(dep);
  }
  return out;
}
function mergeInto(map: Map<string, string[]>, key: string, deps: string[]): void {
  const lowered = key.trim().toLowerCase();
  if (!lowered) return;
  const current = map.get(lowered) ?? [];
  for (const dep of deps) if (!current.includes(dep)) current.push(dep);
  map.set(lowered, current);
}
function addPlanDeps(map: Map<string, string[]>, candidate: unknown): void {
  const rec = asRecord(candidate);
  if (rec) {
    for (const key of Object.keys(rec)) {
      const entry = rec[key];
      const deps = stringsFrom(entry);
      const entryRec = asRecord(entry);
      if (entryRec) for (const dep of depsFromRecord(entryRec)) if (!deps.includes(dep)) deps.push(dep);
      if (deps.length > 0) mergeInto(map, key, deps);
    }
    return;
  }
  if (!Array.isArray(candidate)) return;
  for (const item of candidate) {
    const itemRec = asRecord(item);
    if (!itemRec) continue;
    const pid = idFromRecord(itemRec);
    const deps = depsFromRecord(itemRec);
    if (pid && deps.length > 0) mergeInto(map, pid, deps);
    const toText = textOf(itemRec['to']);
    const fromText = textOf(itemRec['from']);
    if (toText && fromText && deps.length === 0) mergeInto(map, toText, [fromText]);
  }
}
const KNOWN_DEPS: Record<string, string[]> = {
  shell: [], layout: [], 'shell-layout': [], foundation: [], core: [], theme: [], tokens: [], 'design-tokens': [],
  dashboard: ['shell'], 'dashboard-page': ['shell'], settings: ['shell'], 'settings-page': ['shell'],
  profile: ['shell', 'settings'], header: ['shell'], sidebar: ['shell'], navigation: ['shell'], routing: ['shell'], auth: ['shell'], login: ['shell', 'auth'],
  components: ['shell'], 'ui-components': ['shell'], shared: ['shell'], widgets: ['shell', 'dashboard'], charts: ['shell', 'dashboard'],
  analytics: ['shell', 'dashboard'], reports: ['shell', 'dashboard'], billing: ['shell', 'settings'], notifications: ['shell'],
};
export async function executeGroupDependencyWaves(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw makeError('INVALID_BUILD_REQUEST', 'input must be an object with settled-plan, parts and concurrency');
  const settledPlan = asRecord(input['settled-plan'] ?? input['settledPlan'] ?? input['settled_plan']);
  if (!settledPlan) throw makeError('INVALID_BUILD_REQUEST', 'settled-plan is missing or is not an object');
  const statusText = (textOf(settledPlan['status']) ?? '').toLowerCase();
  if (statusText === 'cancelled' || statusText === 'canceled' || settledPlan['cancelled'] === true || settledPlan['canceled'] === true) throw makeError('BUILD_CANCELLED', 'build was cancelled');
  let partsInput: unknown = input['parts'];
  if (partsInput === undefined || partsInput === null) partsInput = settledPlan['settledParts'] ?? settledPlan['parts'] ?? settledPlan['toBuild'];
  if (partsInput === undefined || partsInput === null) throw makeError('INVALID_BUILD_REQUEST', 'parts is missing');
  let concurrencyInput: unknown = input['concurrency'];
  if (concurrencyInput === undefined || concurrencyInput === null) concurrencyInput = settledPlan['concurrency'];
  let limitNumber = Number.NaN;
  if (typeof concurrencyInput === 'number') limitNumber = concurrencyInput;
  else if (typeof concurrencyInput === 'string' && concurrencyInput.trim().length > 0) limitNumber = Number(concurrencyInput.trim());
  if (!Number.isFinite(limitNumber) || limitNumber < 1) throw makeError('INVALID_BUILD_REQUEST', 'concurrency must be a positive integer');
  const limit = Math.floor(limitNumber);
  const infos: PartInfo[] = [];
  const seenIds = new Set<string>();
  function pushPart(idText: string | null, deps: string[]): void {
    if (!idText) return;
    const idClean = idText.trim();
    if (!idClean || seenIds.has(idClean)) return;
    seenIds.add(idClean);
    infos.push({ id: idClean, dependsOn: deps.slice() });
  }
  if (Array.isArray(partsInput)) {
    for (const item of partsInput) {
      if (typeof item === 'string') pushPart(item, []);
      else { const itemRec = asRecord(item); if (itemRec) pushPart(idFromRecord(itemRec), depsFromRecord(itemRec)); }
    }
  } else if (typeof partsInput === 'string') pushPart(partsInput, []);
  else if (asRecord(partsInput)) {
    const partsRec = asRecord(partsInput);
    if (partsRec) for (const key of Object.keys(partsRec)) { const entryRec = asRecord(partsRec[key]); pushPart(key, entryRec ? depsFromRecord(entryRec) : stringsFrom(partsRec[key])); }
  } else throw makeError('INVALID_BUILD_REQUEST', 'parts must be a list of settled parts');
  if (infos.length === 0) throw makeError('INVALID_BUILD_REQUEST', 'parts must contain at least one settled part');
  const depMap = new Map<string, string[]>();
  for (const info of infos) {
    mergeInto(depMap, info.id, info.dependsOn);
    const known = KNOWN_DEPS[info.id.toLowerCase()];
    if (known) mergeInto(depMap, info.id, known);
  }
  const planFields = ['dependencies', 'dependencyGraph', 'dependency-graph', 'graph', 'edges', 'toBuild', 'settledParts', 'parts'];
  for (const field of planFields) if (field in settledPlan) addPlanDeps(depMap, settledPlan[field]);
  const canonicalByLower = new Map<string, string>();
  for (const info of infos) { const lowered = info.id.toLowerCase(); if (!canonicalByLower.has(lowered)) canonicalByLower.set(lowered, info.id); }
  for (const info of infos) {
    const rawDeps = depMap.get(info.id.toLowerCase()) ?? [];
    const resolved: string[] = [];
    for (const dep of rawDeps) { const canon = canonicalByLower.get(dep.toLowerCase()) ?? null; if (canon && canon !== info.id && !resolved.includes(canon)) resolved.push(canon); }
    info.dependsOn = resolved;
  }
  const remaining = infos.slice();
  const doneIds = new Set<string>();
  const waves: string[][] = [];
  while (remaining.length > 0) {
    const ready: PartInfo[] = [];
    for (const info of remaining) {
      let isReady = true;
      for (const dep of info.dependsOn) if (!doneIds.has(dep)) { isReady = false; break; }
      if (isReady) ready.push(info);
    }
    const chosen = ready.length > 0 ? ready.slice(0, limit) : remaining.slice(0, 1);
    const wave: string[] = [];
    for (const info of chosen) wave.push(info.id);
    waves.push(wave);
    for (const info of chosen) { doneIds.add(info.id); const at = remaining.indexOf(info); if (at >= 0) remaining.splice(at, 1); }
  }
  return { 'dependency-waves': waves };
}