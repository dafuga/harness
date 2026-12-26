const cap = 10_000;

export async function executePlanDependencyWaves(
  input: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const { judgeReady, settledInput, partsInput } = validateRequest(input);
  let settledList = normalizeList(settledInput);
  if (settledList === null) throw fail('INVALID_REQUEST', 'settled-parts must be an array');
  if (settledList.length === 0 && Array.isArray(judgeReady['settledParts']))
    settledList = judgeReady['settledParts'] as unknown[];
  const partsList = normalizeList(partsInput);
  if (partsList === null) throw fail('INVALID_REQUEST', 'parts must be an array');
  if (settledList.length > cap || partsList.length > cap) throw fail('CAP_EXCEEDED', 'Too many parts to plan');
  const { settledIds, settledSet } = collectSettledIds(settledList);
  const depsById = collectDependencies(partsList, settledList, judgeReady);
  const remainingDeps = settledDependencies(settledIds, settledSet, depsById);
  return { 'dependency-waves': planWaves(settledIds, remainingDeps) };
}

function fail(code: string, message: string): Error {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function extractId(entry: unknown): string | null {
  if (typeof entry === 'string') {
    const t = entry.trim();
    return t.length > 0 ? t : null;
  }
  if (isRecord(entry)) {
    const candidates: unknown[] = [entry['id'], entry['partId'], entry['part-id'], entry['key']];
    for (const c of candidates) {
      if (typeof c === 'string' && c.trim().length > 0) return c.trim();
      if (typeof c === 'number') return String(c);
    }
    const n = entry['name'];
    if (typeof n === 'string' && n.trim().length > 0) return n.trim();
  }
  return null;
}

function extractDependencies(entry: unknown): string[] {
  if (!isRecord(entry)) return [];
  const fields = ['dependencies', 'dependsOn', 'depends_on', 'requires', 'deps', 'depends'];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const field of fields) {
    const raw = entry[field];
    if (Array.isArray(raw)) {
      for (const item of raw) {
        const dep = extractId(item);
        if (dep && !seen.has(dep)) {
          seen.add(dep);
          result.push(dep);
        }
      }
    } else if (typeof raw === 'string' && raw.trim().length > 0) {
      const dep = raw.trim();
      if (!seen.has(dep)) {
        seen.add(dep);
        result.push(dep);
      }
    }
  }
  return result;
}

function normalizeList(raw: unknown): unknown[] | null {
  if (Array.isArray(raw)) return raw;
  if (isRecord(raw)) {
    if (Array.isArray(raw['parts'])) return raw['parts'] as unknown[];
    if (Array.isArray(raw['settledParts'])) return raw['settledParts'] as unknown[];
    if (Array.isArray(raw['settled-parts'])) return raw['settled-parts'] as unknown[];
    const entries = Object.entries(raw);
    const list: unknown[] = [];
    for (const pair of entries) {
      const key = pair[0];
      const value = pair[1];
      if (isRecord(value)) list.push({ ...value, id: typeof value['id'] === 'string' ? value['id'] : key });
      else list.push(value);
    }
    return list;
  }
  return null;
}

function validateRequest(input: Record<string, unknown>) {
  if (!isRecord(input)) throw fail('INVALID_REQUEST', 'Input must be an object');
  const judgeReady = input['judge-ready'];
  const settledInput = input['settled-parts'];
  const partsInput = input['parts'];
  if (judgeReady === undefined || judgeReady === null) throw fail('INVALID_REQUEST', 'Missing input: judge-ready');
  if (settledInput === undefined || settledInput === null)
    throw fail('INVALID_REQUEST', 'Missing input: settled-parts');
  if (partsInput === undefined || partsInput === null) throw fail('INVALID_REQUEST', 'Missing input: parts');
  if (!isRecord(judgeReady)) throw fail('INVALID_REQUEST', 'judge-ready must be an object');
  if (judgeReady['ready'] === false) throw fail('INVALID_REQUEST', 'judge-ready is not ready');
  return { judgeReady, settledInput, partsInput };
}

function collectSettledIds(settledList: unknown[]) {
  const settledIds: string[] = [];
  const settledSet = new Set<string>();
  for (const entry of settledList) {
    const id = extractId(entry);
    if (!id) throw fail('INVALID_REQUEST', 'Settled part is missing an id');
    if (!settledSet.has(id)) {
      settledSet.add(id);
      settledIds.push(id);
    }
  }
  return { settledIds, settledSet };
}

function collectDependencies(partsList: unknown[], settledList: unknown[], judgeReady: Record<string, unknown>) {
  const depsById = new Map<string, string[]>();
  function addDeps(entry: unknown): void {
    const id = extractId(entry);
    if (!id) return;
    const deps = extractDependencies(entry);
    const merged = new Set<string>(depsById.get(id) ?? []);
    for (const d of deps) merged.add(d);
    depsById.set(id, Array.from(merged));
  }
  for (const entry of partsList) addDeps(entry);
  for (const entry of settledList) addDeps(entry);
  if (Array.isArray(judgeReady['settledParts'])) {
    for (const entry of judgeReady['settledParts'] as unknown[]) addDeps(entry);
  }
  return depsById;
}

function settledDependencies(settledIds: string[], settledSet: Set<string>, depsById: Map<string, string[]>) {
  const remainingDeps = new Map<string, Set<string>>();
  for (const id of settledIds) {
    const filtered = new Set<string>();
    for (const d of depsById.get(id) ?? []) if (settledSet.has(d)) filtered.add(d);
    remainingDeps.set(id, filtered);
  }
  return remainingDeps;
}

function readyParts(
  settledIds: string[],
  pending: Set<string>,
  placed: Set<string>,
  remainingDeps: Map<string, Set<string>>,
) {
  const wave: string[] = [];
  for (const id of settledIds) {
    if (!pending.has(id)) continue;
    const deps = remainingDeps.get(id) ?? new Set<string>();
    let satisfied = true;
    for (const dep of deps) {
      if (!placed.has(dep)) {
        satisfied = false;
        break;
      }
    }
    if (satisfied) wave.push(id);
  }
  return wave;
}

function planWaves(settledIds: string[], remainingDeps: Map<string, Set<string>>) {
  const placed = new Set<string>();
  const pending = new Set<string>(settledIds);
  const waves: string[][] = [];
  while (pending.size > 0) {
    if (waves.length >= cap) throw fail('CAP_EXCEEDED', 'Dependency waves exceed cap');
    const wave = readyParts(settledIds, pending, placed, remainingDeps);
    if (wave.length === 0) throw fail('INVALID_REQUEST', 'Cyclic dependency detected among settled parts');
    waves.push(wave);
    for (const id of wave) {
      pending.delete(id);
      placed.add(id);
    }
  }
  return waves;
}
