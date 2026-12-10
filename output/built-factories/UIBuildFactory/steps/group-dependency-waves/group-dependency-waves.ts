type Entry = Record<string, unknown>;
type MergedPart = { id: string; order: number; settled: Entry | null; prepared: Entry | null; indexed: Entry | null; dependencies: string[]; levelHint: number | undefined };
function isRecord(value: unknown): value is Entry { return typeof value === 'object' && value !== null && !Array.isArray(value); }
function fieldString(entry: Entry, keys: string[]): string | undefined { for (const key of keys) { const value = entry[key]; if (typeof value === 'string' && value.trim().length > 0) return value.trim(); if (typeof value === 'number' && Number.isFinite(value)) return String(value); } return undefined; }
function fieldBool(entry: Entry, keys: string[]): boolean | undefined { for (const key of keys) { const value = entry[key]; if (typeof value === 'boolean') return value; } return undefined; }
function statusStrings(entry: Entry | null): string[] { if (entry === null) return []; const out: string[] = []; for (const key of ['status', 'settledStatus', 'action', 'settledAction', 'state']) { const value = entry[key]; if (typeof value === 'string') out.push(value.trim().toLowerCase()); } return out; }
function partIdOf(entry: Entry): string | undefined { return fieldString(entry, ['part', 'item', 'name', 'id', 'key', 'component', 'componentId']); }
function levelHintOf(entry: Entry): number | undefined { for (const key of ['dependencyLevel', 'depth', 'level', 'layer', 'wave', 'waveIndex']) { const value = entry[key]; const num = typeof value === 'number' ? value : typeof value === 'string' && value.trim().length > 0 ? Number(value.trim()) : NaN; if (Number.isFinite(num)) { const rounded = Math.trunc(num); if (rounded >= 0) return rounded; } } return undefined; }
function dependencyTokens(entry: Entry): string[] {
const out: string[] = [];
const add = (token: string): void => { const trimmed = token.trim(); if (trimmed.length > 0 && out.indexOf(trimmed) < 0) out.push(trimmed); };
const visit = (value: unknown): void => { if (typeof value === 'string') { for (const piece of value.split(',')) add(piece); } else if (typeof value === 'number' && Number.isFinite(value)) add(String(value)); else if (Array.isArray(value)) { for (const item of value) visit(item); } else if (isRecord(value)) { const found = partIdOf(value) || fieldString(value, ['ref', 'receipt', 'target', 'path']); if (found) add(found); else { for (const key of Object.keys(value)) add(key); } } };
for (const key of ['dependencies', 'dependsOn', 'depends_on', 'deps', 'prerequisites', 'parents', 'upstream', 'blockedBy', 'needs', 'dependency', 'dependsOnPart', 'parent']) { if (Object.prototype.hasOwnProperty.call(entry, key)) visit(entry[key]); }
return out;
}
// Group prepared parts that still need building. Reused available parts and parts waiting on another page are satisfied inputs, not active build work.
export async function executeGroupDependencyWaves(input: Record<string, unknown>): Promise<Record<string, unknown>> {
function fail(code: string, message: string): never { const err = new Error(message) as Error & { code: string }; err.code = code; throw err; }
if (!isRecord(input)) fail('INVALID_BUILD_REQUEST', 'Input must be an object containing settled-parts, prepared-targets, and indexed-components');
const readArray = (canonical: string, aliases: string[]): unknown[] => { let found: string | undefined; for (const key of [canonical].concat(aliases)) { if (Object.prototype.hasOwnProperty.call(input, key)) { found = key; break; } } if (found === undefined) fail('INVALID_BUILD_REQUEST', 'Missing input: ' + canonical); const raw = (input as Entry)[found as string]; if (!Array.isArray(raw)) fail('INVALID_BUILD_REQUEST', 'Input ' + canonical + ' must be an array'); if (raw.length === 0) fail('INVALID_BUILD_REQUEST', 'Input ' + canonical + ' must not be empty'); return raw as unknown[]; };
const settledRaw = readArray('settled-parts', ['settledParts', 'settled_parts', 'settled']);
const preparedRaw = readArray('prepared-targets', ['preparedTargets', 'prepared_targets', 'prepared']);
const indexedRaw = readArray('indexed-components', ['indexedComponents', 'indexed_components', 'indexed']);
const merged = new Map<string, MergedPart>();
let nextOrder = 0;
const ensurePart = (id: string): MergedPart => { const existing = merged.get(id); if (existing) return existing; const created: MergedPart = { id: id, order: nextOrder, settled: null, prepared: null, indexed: null, dependencies: [], levelHint: undefined }; nextOrder += 1; merged.set(id, created); return created; };
const mergeFrom = (raw: unknown[], source: 'settled' | 'prepared' | 'indexed'): void => { for (const item of raw) { if (!isRecord(item)) { if (source === 'prepared') fail('INVALID_BUILD_REQUEST', 'prepared-targets entries must be objects'); continue; } const id = partIdOf(item); if (id === undefined) { if (source === 'prepared') fail('INVALID_BUILD_REQUEST', 'prepared-targets entry is missing a part identifier'); continue; } const part = ensurePart(id); if (part[source] === null) part[source] = item; for (const token of dependencyTokens(item)) { if (part.dependencies.indexOf(token) < 0) part.dependencies.push(token); } const hint = levelHintOf(item); if (hint !== undefined) part.levelHint = part.levelHint === undefined ? hint : Math.max(part.levelHint, hint); } };
mergeFrom(preparedRaw, 'prepared');
mergeFrom(settledRaw, 'settled');
mergeFrom(indexedRaw, 'indexed');
const tokenToPart = new Map<string, string>();
for (const part of merged.values()) { if (!tokenToPart.has(part.id)) tokenToPart.set(part.id, part.id); for (const src of [part.prepared, part.settled, part.indexed]) { if (src === null) continue; for (const key of ['part', 'item', 'name', 'id', 'key', 'component', 'componentId', 'ref', 'receipt', 'target', 'path']) { const value = src[key]; const token = typeof value === 'string' ? value.trim() : typeof value === 'number' && Number.isFinite(value) ? String(value) : ''; if (token.length > 0 && !tokenToPart.has(token)) tokenToPart.set(token, part.id); } } }
const isWaiting = (part: MergedPart): boolean => { const values = statusStrings(part.settled).concat(statusStrings(part.prepared)); for (const value of values) { if (value === 'waiting' || value === 'wait') return true; } return false; };
const isAvailable = (part: MergedPart): boolean => { for (const src of [part.settled, part.prepared]) { if (src !== null && fieldBool(src, ['reuse', 'reused', 'isReuse', 'isReused']) === true) return true; } for (const value of statusStrings(part.settled).concat(statusStrings(part.prepared))) { if (value === 'reused') return true; } if (part.indexed !== null && fieldBool(part.indexed, ['reusable', 'isReusable']) === true && fieldBool(part.indexed, ['indexed', 'isIndexed']) === true) return true; return false; };
const preparedOff = (part: MergedPart): boolean => part.prepared !== null && fieldBool(part.prepared, ['prepared', 'isPrepared']) === false;
const orderedParts = Array.from(merged.values()).sort((a, b) => a.order - b.order);
let activeParts = orderedParts.filter((part) => part.prepared !== null && !preparedOff(part) && !isWaiting(part) && !isAvailable(part));
if (activeParts.length === 0) activeParts = orderedParts.filter((part) => part.prepared !== null && !preparedOff(part) && !isWaiting(part));
if (activeParts.length === 0) activeParts = orderedParts.filter((part) => part.prepared !== null);
if (activeParts.length === 0) fail('ITEM_NOT_FOUND', 'No active parts were found in prepared-targets');
const activeIds = new Set<string>();
for (const part of activeParts) activeIds.add(part.id);
const activeDeps = new Map<string, string[]>();
for (const part of activeParts) { const deps: string[] = []; for (const token of part.dependencies) { const resolved = tokenToPart.get(token) || token; if (activeIds.has(resolved) && deps.indexOf(resolved) < 0) deps.push(resolved); } activeDeps.set(part.id, deps); }
// Depth is zero with no active dependency, otherwise one plus the deepest active dependency depth.
const depths = new Map<string, number>();
const visiting = new Set<string>();
const depthOf = (id: string): number => { const memo = depths.get(id); if (memo !== undefined) return memo; if (visiting.has(id)) fail('INVALID_BUILD_REQUEST', 'Dependency cycle detected involving part ' + id); visiting.add(id); let depth = 0; const deps = activeDeps.get(id) || []; for (const dep of deps) { const candidate = depthOf(dep) + 1; if (candidate > depth) depth = candidate; } visiting.delete(id); const part = merged.get(id); if (part && part.levelHint !== undefined && part.levelHint > depth) depth = part.levelHint; depths.set(id, depth); return depth; };
for (const part of activeParts) depthOf(part.id);
const byDepth = new Map<number, string[]>();
for (const part of activeParts) { const depth = depths.get(part.id); const key = depth === undefined ? 0 : depth; let bucket = byDepth.get(key); if (bucket === undefined) { bucket = []; byDepth.set(key, bucket); } bucket.push(part.id); }
const waves = Array.from(byDepth.keys()).sort((a, b) => a - b).map((depth) => byDepth.get(depth) || []);
return { 'dependency-waves': waves };
}