type PartInfo = { id: string; deps: string[] };
const HOLDER_KEYS: string[] = ['parts','buildParts','targetParts','items','nodes','elements','entries','list','members','toBuild','ids','partIds'];
const DEP_KEYS: string[] = ['dependencies','dependsOn','depends_on','dependencyIds','dependency_ids','needs','needsParts','upstream','prerequisites','deps','after','blockedBy','blocked_by'];
function failWith(code: string, message: string): never { const err = new Error(message) as Error & { code: string }; err.code = code; throw err; }
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); }
function textValue(value: unknown): string | null { if (typeof value === 'string') { const trimmed = value.trim(); return trimmed.length > 0 ? trimmed : null; } if (typeof value === 'number' && Number.isFinite(value)) return String(value); return null; }
function dedupe(values: string[]): string[] { const seen = new Set<string>(); const out: string[] = []; for (const value of values) { if (!seen.has(value)) { seen.add(value); out.push(value); } } return out; }
function idFromRecord(record: Record<string, unknown>): string | null { const keys = ['id','partId','part_id','name','partName','part_name','key','identifier','title','label']; for (const key of keys) { const found = textValue(record[key]); if (found) return found; } return null; }
function collectDepValues(value: unknown, out: string[]): void { const direct = textValue(value); if (direct) { out.push(direct); return; } if (Array.isArray(value)) { for (const item of value) collectDepValues(item, out); return; } if (isRecord(value)) { const found = idFromRecord(value); if (found) out.push(found); } }
function depsFromRecord(record: Record<string, unknown>): string[] { const out: string[] = []; for (const key of DEP_KEYS) { if (key in record) collectDepValues(record[key], out); } return dedupe(out); }
function hasDepField(record: Record<string, unknown>): boolean { for (const key of DEP_KEYS) { if (key in record) return true; } return false; }
function mergeParts(parts: PartInfo[]): PartInfo[] {
const byId = new Map<string, PartInfo>();
const order: string[] = [];
for (const part of parts) { const existing = byId.get(part.id); if (!existing) { byId.set(part.id, { id: part.id, deps: dedupe(part.deps.filter((dep) => dep !== part.id)) }); order.push(part.id); } else { existing.deps = dedupe(existing.deps.concat(part.deps.filter((dep) => dep !== part.id))); } }
const out: PartInfo[] = [];
for (const id of order) { const part = byId.get(id); if (part) out.push(part); }
return out;
}
function normalizeParts(raw: unknown): PartInfo[] {
if (raw === undefined || raw === null) return [];
if (typeof raw === 'string' || typeof raw === 'number') { const id = textValue(raw); return id ? [{ id: id, deps: [] }] : []; }
if (Array.isArray(raw)) {
const out: PartInfo[] = [];
for (const item of raw) {
if (typeof item === 'string' || typeof item === 'number') { const id = textValue(item); if (id) out.push({ id: id, deps: [] }); }
else if (isRecord(item)) { const id = idFromRecord(item); if (id) out.push({ id: id, deps: depsFromRecord(item) }); else { const nested = normalizeParts(item); for (const part of nested) out.push(part); } }
else if (Array.isArray(item)) { const nested = normalizeParts(item); for (const part of nested) out.push(part); }
}
return mergeParts(out);
}
if (isRecord(raw)) {
for (const key of HOLDER_KEYS) { if (key in raw) { const held = raw[key]; if (Array.isArray(held) || typeof held === 'string' || isRecord(held)) return normalizeParts(held); } }
const singleId = idFromRecord(raw);
if (singleId && hasDepField(raw)) return [{ id: singleId, deps: depsFromRecord(raw) }];
const meta = new Set<string>(['id','name','status','approved','planApproved','title','type','kind','description','taskId','task_id','budget','metadata','meta','label','state']);
const out: PartInfo[] = [];
for (const entry of Object.entries(raw)) {
const key = entry[0]; const value = entry[1];
if (meta.has(key)) continue;
if (HOLDER_KEYS.indexOf(key) >= 0) continue;
if (Array.isArray(value) || typeof value === 'string') { const deps: string[] = []; collectDepValues(value, deps); out.push({ id: key, deps: dedupe(deps) }); }
else if (isRecord(value)) { out.push({ id: key, deps: depsFromRecord(value) }); }
else if (typeof value === 'boolean' || typeof value === 'number') { out.push({ id: key, deps: [] }); }
}
if (out.length > 0) return mergeParts(out);
if (singleId) return [{ id: singleId, deps: depsFromRecord(raw) }];
return [];
}
return failWith('PLAN_NOT_APPROVED', 'Part collection has an unsupported shape.');
}
function addDeps(map: Map<string, Set<string>>, id: string, deps: string[]): void { let set = map.get(id); if (!set) { set = new Set<string>(); map.set(id, set); } for (const dep of deps) { if (dep !== id) set.add(dep); } }
function edgeSource(record: Record<string, unknown>): string | null { const keys = ['from','source','part','partId','node','dependent']; for (const key of keys) { const found = textValue(record[key]); if (found) return found; } return idFromRecord(record); }
function ingestDepField(field: unknown, ownerId: string | null, map: Map<string, Set<string>>): void {
if (isRecord(field)) { for (const entry of Object.entries(field)) { const deps: string[] = []; if (Array.isArray(entry[1]) || typeof entry[1] === 'string') collectDepValues(entry[1], deps); else if (isRecord(entry[1])) { const inner = depsFromRecord(entry[1]); for (const dep of inner) deps.push(dep); } addDeps(map, entry[0], deps); } return; }
if (Array.isArray(field)) {
for (const item of field) {
if (isRecord(item)) { const source = edgeSource(item); const deps = depsFromRecord(item); const extra: string[] = []; const extraKeys = ['to','target','targets']; for (const extraKey of extraKeys) { if (extraKey in item) collectDepValues(item[extraKey], extra); } const all = dedupe(deps.concat(extra)); if (source) addDeps(map, source, all); else if (ownerId) addDeps(map, ownerId, all); }
else { const dep = textValue(item); if (dep && ownerId) addDeps(map, ownerId, [dep]); }
}
return;
}
const direct = textValue(field);
if (direct && ownerId) addDeps(map, ownerId, [direct]);
}
function collectGlobalDeps(raw: unknown, map: Map<string, Set<string>>): void { if (!isRecord(raw)) return; const owner = idFromRecord(raw); const keys = ['dependencies','dependencyMap','dependency_map','depMap']; for (const key of keys) { if (key in raw) ingestDepField(raw[key], owner, map); } }
function extractBuildParts(taskBuild: unknown): PartInfo[] {
if (typeof taskBuild === 'string' || typeof taskBuild === 'number') { const id = textValue(taskBuild); return id ? [{ id: id, deps: [] }] : []; }
if (Array.isArray(taskBuild)) return normalizeParts(taskBuild);
if (!isRecord(taskBuild)) return [];
for (const key of HOLDER_KEYS) { if (key in taskBuild) { const held = taskBuild[key]; if (Array.isArray(held) || typeof held === 'string' || isRecord(held)) return normalizeParts(held); } }
const depHolderKeys = ['dependencies','dependencyMap','dependency_map','depMap'];
for (const key of depHolderKeys) {
if (key in taskBuild) {
const field = taskBuild[key];
if (isRecord(field)) return normalizeParts(field);
if (Array.isArray(field)) {
let hasRecord = false; for (const item of field) { if (isRecord(item)) hasRecord = true; }
if (hasRecord) {
const out: PartInfo[] = [];
for (const item of field) {
if (isRecord(item)) { const source = edgeSource(item); const deps = depsFromRecord(item); const extra: string[] = []; const extraKeys = ['to','target','targets']; for (const extraKey of extraKeys) { if (extraKey in item) collectDepValues(item[extraKey], extra); } if (source) out.push({ id: source, deps: dedupe(deps.concat(extra)) }); }
else { const id = textValue(item); if (id) out.push({ id: id, deps: [] }); }
}
return mergeParts(out);
}
return normalizeParts(field);
}
if (typeof field === 'string') return normalizeParts(field);
}
}
if (hasDepField(taskBuild)) { const id = idFromRecord(taskBuild); if (id) return [{ id: id, deps: depsFromRecord(taskBuild) }]; }
const meta = new Set<string>(['id','name','status','approved','planApproved','title','type','kind','description','taskId','task_id','budget','metadata','meta','label','state']);
let mapLike = false;
for (const entry of Object.entries(taskBuild)) { if (!meta.has(entry[0]) && (Array.isArray(entry[1]) || isRecord(entry[1]))) mapLike = true; }
if (!mapLike) return [];
return normalizeParts(taskBuild);
}
function assertPlanApproved(taskBuild: unknown): void {
if (!isRecord(taskBuild)) return;
const boolKeys = ['planApproved','approved','isApproved','plan_approved','approvedPlan'];
for (const key of boolKeys) { if (taskBuild[key] === false) failWith('PLAN_NOT_APPROVED', 'Plan is not approved.'); }
const nestedKeys = ['approval','planApproval'];
for (const key of nestedKeys) { const nested = taskBuild[key]; if (isRecord(nested) && nested['approved'] === false) failWith('PLAN_NOT_APPROVED', 'Plan is not approved.'); }
const statusKeys = ['status','planStatus','approvalStatus','state'];
for (const key of statusKeys) {
const value = textValue(taskBuild[key]); if (!value) continue; const norm = value.toLowerCase();
if (norm.indexOf('not-approved') >= 0 || norm.indexOf('not approved') >= 0 || norm.indexOf('not_approved') >= 0 || norm.indexOf('unapproved') >= 0 || norm.indexOf('rejected') >= 0 || norm.indexOf('denied') >= 0) failWith('PLAN_NOT_APPROVED', 'Plan is not approved.');
}
}
function pickField(input: Record<string, unknown>, keys: string[]): unknown { for (const key of keys) { if (key in input) return input[key]; } return undefined; }
export async function executePlanDependencyWaves(input: Record<string, unknown>): Promise<Record<string, unknown>> {
if (!isRecord(input)) return failWith('PLAN_NOT_APPROVED', 'Missing input.');
const settledRaw = pickField(input, ['settled-parts','settledParts','settled_parts','settled']);
const reusableRaw = pickField(input, ['reusable-parts','reusableParts','reusable_parts','reusable']);
const taskBuildRaw = pickField(input, ['task-build','taskBuild','task_build','taskbuild']);
if (settledRaw === undefined || settledRaw === null) failWith('PLAN_NOT_APPROVED', 'Missing settled-parts.');
if (reusableRaw === undefined || reusableRaw === null) failWith('PLAN_NOT_APPROVED', 'Missing reusable-parts.');
if (taskBuildRaw === undefined || taskBuildRaw === null) failWith('PLAN_NOT_APPROVED', 'Missing task-build.');
assertPlanApproved(taskBuildRaw);
const settledParts = normalizeParts(settledRaw);
const reusableParts = normalizeParts(reusableRaw);
const globalDeps = new Map<string, Set<string>>();
for (const part of settledParts) addDeps(globalDeps, part.id, part.deps);
for (const part of reusableParts) addDeps(globalDeps, part.id, part.deps);
collectGlobalDeps(settledRaw, globalDeps);
collectGlobalDeps(reusableRaw, globalDeps);
collectGlobalDeps(taskBuildRaw, globalDeps);
const buildParts = extractBuildParts(taskBuildRaw);
for (const part of buildParts) addDeps(globalDeps, part.id, part.deps);
const settledIds = settledParts.map((part) => part.id);
const reusableIds = reusableParts.map((part) => part.id);
const buildIds = buildParts.map((part) => part.id);
const explicitBuild = buildIds.length > 0;
const targetOrder: string[] = [];
const targetSet = new Set<string>();
const addTarget = (id: string): void => { if (!targetSet.has(id)) { targetSet.add(id); targetOrder.push(id); } };
if (explicitBuild) { for (const id of buildIds) addTarget(id); } else { for (const id of settledIds) addTarget(id); for (const id of reusableIds) addTarget(id); }
if (targetOrder.length === 0) { for (const id of globalDeps.keys()) addTarget(id); }
const satisfied = new Set<string>();
if (explicitBuild) { for (const id of settledIds) { if (!targetSet.has(id)) satisfied.add(id); } for (const id of reusableIds) { if (!targetSet.has(id)) satisfied.add(id); } }
for (let i = 0; i < targetOrder.length; i++) {
const current = targetOrder[i]; if (!current) continue; const depsSet = globalDeps.get(current); if (!depsSet) continue;
for (const dep of depsSet) { if (dep === current) continue; if (targetSet.has(dep)) continue; if (satisfied.has(dep)) continue; addTarget(dep); }
}
const internalDeps = new Map<string, string[]>();
for (const id of targetOrder) { const set = globalDeps.get(id); const deps: string[] = set ? Array.from(set) : []; internalDeps.set(id, deps.filter((dep) => targetSet.has(dep) && dep !== id)); }
const placed = new Set<string>();
const remaining = new Set<string>(targetOrder);
const waves: string[][] = [];
while (remaining.size > 0) {
const ready: string[] = [];
for (const id of targetOrder) { if (!remaining.has(id)) continue; const deps = internalDeps.get(id) || []; let ok = true; for (const dep of deps) { if (!placed.has(dep)) ok = false; } if (ok) ready.push(id); }
if (ready.length === 0) failWith('PLAN_NOT_APPROVED', 'Dependency cycle prevents wave planning.');
waves.push(ready);
for (const id of ready) { placed.add(id); remaining.delete(id); }
}
const orderedParts: string[] = [];
for (const wave of waves) { for (const id of wave) orderedParts.push(id); }
const wavePlan = { waves: waves, waveCount: waves.length, partCount: orderedParts.length, orderedParts: orderedParts, buildParts: buildIds, settledParts: settledIds, reusableParts: reusableIds };
const result: Record<string, unknown> = { 'wave-plan': wavePlan };
return result;
}