type PartInfo = { id: string; title?: string; kind?: string; dependsOn: string[]; explicitLevel?: number; order: number };
function fail(code: string, message: string): never { const error = new Error(message) as Error & { code: string }; error.code = code; throw error; }
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); }
function pick(input: Record<string, unknown>, keys: string[]): unknown { for (const key of keys) { if (Object.prototype.hasOwnProperty.call(input, key)) { const value = input[key]; if (value !== undefined) return value; } } return undefined; }
function textValue(value: unknown): string | undefined { if (typeof value !== 'string') return undefined; const trimmed = value.trim(); return trimmed.length > 0 ? trimmed : undefined; }
function stringField(record: Record<string, unknown>, keys: string[]): string | undefined { for (const key of keys) { const found = textValue(record[key]); if (found !== undefined) return found; } return undefined; }
function idFromValue(value: unknown): string | undefined { const direct = textValue(value); if (direct !== undefined) return direct; if (isRecord(value)) return stringField(value, ['id', 'partId', 'itemId', 'key', 'code', 'ref']); return undefined; }
function uniqueIds(values: string[]): string[] { const seen = new Set<string>(); const result: string[] = []; for (const value of values) { const trimmed = value.trim(); if (trimmed.length === 0 || seen.has(trimmed)) continue; seen.add(trimmed); result.push(trimmed); } return result; }
function idsFromValue(value: unknown): string[] { if (typeof value === 'string') { const trimmed = value.trim(); if (trimmed.length === 0) return []; if (trimmed.includes(',')) return uniqueIds(trimmed.split(',').map((part) => part.trim())); return [trimmed]; } if (Array.isArray(value)) { const result: string[] = []; for (const entry of value) { const id = idFromValue(entry); if (id !== undefined) result.push(id); } return uniqueIds(result); } if (isRecord(value)) { const single = idFromValue(value); if (single !== undefined) return [single]; return uniqueIds(Object.keys(value)); } return []; }
function numberFromValue(value: unknown): number | undefined { if (typeof value === 'number' && Number.isFinite(value)) return value; if (typeof value === 'string') { const trimmed = value.trim(); if (trimmed.length === 0) return undefined; const parsed = Number(trimmed); if (Number.isFinite(parsed)) return parsed; } return undefined; }
function explicitLevelOf(record: Record<string, unknown>): number | undefined { const wave = numberFromValue(record['wave']); if (wave !== undefined) return wave >= 1 ? wave - 1 : 0; const level = numberFromValue(record['level']); if (level !== undefined) return level >= 0 ? level : 0; const phase = numberFromValue(record['phase']); if (phase !== undefined) return phase >= 1 ? phase - 1 : 0; const waveLevel = numberFromValue(record['waveLevel']); if (waveLevel !== undefined) return waveLevel >= 1 ? waveLevel - 1 : 0; return undefined; }
function depsFromRecord(record: Record<string, unknown>): string[] { const keys = ['dependsOn', 'dependencies', 'depends_on', 'needs', 'after', 'blockedBy', 'blocked_by', 'prerequisites', 'predecessors']; const combined: string[] = []; for (const key of keys) { if (Object.prototype.hasOwnProperty.call(record, key)) combined.push(...idsFromValue(record[key])); } return uniqueIds(combined); }
export async function executePlanDependencyWaves(input: Record<string, unknown>): Promise<Record<string, unknown>> {
if (!isRecord(input)) return fail('PLAN_NOT_APPROVED', 'input is missing');
const taskBuildValue = pick(input, ['task-build', 'taskBuild', 'task_build', 'task', 'build']);
if (!isRecord(taskBuildValue)) return fail('PLAN_NOT_APPROVED', 'task-build is missing');
const taskBuild = taskBuildValue;
const statusText = stringField(taskBuild, ['status', 'state']);
if (taskBuild['approved'] === false || taskBuild['planApproved'] === false) return fail('PLAN_NOT_APPROVED', 'plan is not approved');
if (statusText !== undefined) { const lowered = statusText.toLowerCase(); const blocked = ['reject', 'not-approved', 'not approved', 'unapproved', 'denied', 'cancel', 'invalid', 'failed']; for (const token of blocked) { if (lowered.includes(token)) return fail('PLAN_NOT_APPROVED', 'plan is not approved'); } }
const settledValue = pick(input, ['settled-parts', 'settledParts', 'settled_parts', 'settled']);
if (!Array.isArray(settledValue)) return fail('REGISTRY_SETTLE_FAILED', 'settled-parts is missing');
const reusableValue = pick(input, ['reusable-parts', 'reusableParts', 'reusable_parts', 'reusable']);
if (!Array.isArray(reusableValue)) return fail('REGISTRY_SETTLE_FAILED', 'reusable-parts is missing');
let partsValue: unknown[] | undefined;
const directParts = taskBuild['parts'];
if (Array.isArray(directParts) && directParts.length > 0) { partsValue = directParts; } else { const fallbackKeys = ['selectedParts', 'partsSelection', 'inventory', 'items', 'partIds', 'ids']; for (const key of fallbackKeys) { const candidate = taskBuild[key]; if (Array.isArray(candidate) && candidate.length > 0) { partsValue = candidate; break; } } }
if (!partsValue || partsValue.length === 0) return fail('PLAN_NOT_APPROVED', 'task-build parts are missing');
const partMap = new Map<string, PartInfo>();
const partOrder: string[] = [];
let orderIndex = 0;
for (const entry of partsValue) { const id = idFromValue(entry); if (id === undefined) { orderIndex += 1; continue; } const record: Record<string, unknown> = isRecord(entry) ? entry : {}; const title = stringField(record, ['title', 'name', 'label']); const kind = stringField(record, ['kind', 'type', 'category']); const deps = isRecord(entry) ? depsFromRecord(record).filter((dep) => dep !== id) : []; const explicitLevel = isRecord(entry) ? explicitLevelOf(record) : undefined; const existing = partMap.get(id); if (existing) { if (existing.title === undefined && title !== undefined) existing.title = title; if (existing.kind === undefined && kind !== undefined) existing.kind = kind; existing.dependsOn = uniqueIds([...existing.dependsOn, ...deps]); if (existing.explicitLevel === undefined && explicitLevel !== undefined) existing.explicitLevel = explicitLevel; } else { const info: PartInfo = { id, dependsOn: deps, order: orderIndex }; if (title !== undefined) info.title = title; if (kind !== undefined) info.kind = kind; if (explicitLevel !== undefined) info.explicitLevel = explicitLevel; partMap.set(id, info); partOrder.push(id); } orderIndex += 1; }
if (partOrder.length === 0) return fail('PLAN_NOT_APPROVED', 'task-build parts are missing');
const depSourceKeys = ['dependencies', 'partDependencies', 'dependenciesByPart'];
for (const sourceKey of depSourceKeys) { const source = taskBuild[sourceKey]; if (isRecord(source)) { for (const partId of Object.keys(source)) { const target = partMap.get(partId); if (target) target.dependsOn = uniqueIds([...target.dependsOn, ...idsFromValue(source[partId]).filter((dep) => dep !== partId)]); } } else if (Array.isArray(source)) { for (const entry of source) { if (!isRecord(entry)) continue; const partId = idFromValue(entry); if (partId === undefined) continue; const target = partMap.get(partId); if (target) target.dependsOn = uniqueIds([...target.dependsOn, ...depsFromRecord(entry).filter((dep) => dep !== partId)]); } } }
const settledInput = idsFromValue(settledValue);
const reusableInput = idsFromValue(reusableValue);
const settledSet = new Set<string>(settledInput);
const reusableSet = new Set<string>(reusableInput);
const partSet = new Set<string>(partOrder);
const placed = new Set<string>();
const remaining = new Set<string>(partOrder);
const depWaves: string[][] = [];
while (remaining.size > 0) { const ready: string[] = []; for (const id of partOrder) { if (!remaining.has(id)) continue; const info = partMap.get(id); const deps = info ? info.dependsOn.filter((dep) => partSet.has(dep)) : []; let satisfied = true; for (const dep of deps) { if (!placed.has(dep)) { satisfied = false; break; } } if (satisfied) ready.push(id); } if (ready.length === 0) { depWaves.push(partOrder.filter((id) => remaining.has(id))); break; } depWaves.push(ready); for (const id of ready) { placed.add(id); remaining.delete(id); } }
const levelById = new Map<string, number>();
depWaves.forEach((waveIds, waveIndex) => { for (const id of waveIds) { const info = partMap.get(id); let level = waveIndex; if (info && info.explicitLevel !== undefined && info.explicitLevel > level) level = info.explicitLevel; levelById.set(id, level); } });
const groups = new Map<number, string[]>();
for (const id of partOrder) { const level = levelById.get(id) ?? 0; const group = groups.get(level); if (group) group.push(id); else groups.set(level, [id]); }
const sortedLevels = Array.from(groups.keys()).sort((a, b) => a - b);
const waveGroups = sortedLevels.map((level) => groups.get(level) ?? []);
const orderedPartIds: string[] = [];
for (const group of waveGroups) { for (const id of group) orderedPartIds.push(id); }
const positionById = new Map<string, { wave: number; index: number }>();
waveGroups.forEach((ids, idx) => { for (const id of ids) positionById.set(id, { wave: idx + 1, index: idx }); });
const makeDetail = (id: string, waveNumber: number, waveIndex: number): Record<string, unknown> => { const info = partMap.get(id); const detail: Record<string, unknown> = { id, partId: id }; if (info && info.title !== undefined) detail['title'] = info.title; if (info && info.kind !== undefined) detail['kind'] = info.kind; const deps = info ? [...info.dependsOn] : []; detail['dependsOn'] = deps; detail['dependencies'] = [...deps]; const settledFlag = settledSet.has(id); const reusableFlag = reusableSet.has(id); detail['settled'] = settledFlag; detail['reusable'] = reusableFlag; detail['status'] = settledFlag ? 'settled' : reusableFlag ? 'reusable' : 'pending'; detail['wave'] = waveNumber; detail['level'] = waveIndex; return detail; };
const makeWave = (ids: string[], waveNumber: number, waveIndex: number) => { const details = ids.map((id) => makeDetail(id, waveNumber, waveIndex)); const settledWave = ids.filter((id) => settledSet.has(id)); const reusableWave = ids.filter((id) => reusableSet.has(id)); const pendingWave = ids.filter((id) => !settledSet.has(id) && !reusableSet.has(id)); const predecessorSet = new Set<string>(); for (const id of ids) { const info = partMap.get(id); if (!info) continue; for (const dep of info.dependsOn) { if (partSet.has(dep) && !ids.includes(dep)) predecessorSet.add(dep); } } const predecessorDeps = orderedPartIds.filter((id) => predecessorSet.has(id)); return { id: 'wave-' + waveNumber, wave: waveNumber, index: waveIndex, level: waveIndex, name: 'Wave ' + waveNumber, parts: [...ids], partIds: [...ids], items: [...ids], partDetails: details, details, settledParts: settledWave, reusableParts: reusableWave, pendingParts: pendingWave, actionableParts: [...pendingWave], remainingParts: [...pendingWave], dependencies: predecessorDeps, dependsOn: [...predecessorDeps], count: ids.length, partCount: ids.length }; };
const waves = waveGroups.map((ids, idx) => makeWave(ids, idx + 1, idx));
const actionableWaves: unknown[] = [];
waveGroups.forEach((ids, idx) => { const pendingIds = ids.filter((id) => !settledSet.has(id) && !reusableSet.has(id)); if (pendingIds.length > 0) actionableWaves.push(makeWave(pendingIds, idx + 1, idx)); });
const pendingParts = partOrder.filter((id) => !settledSet.has(id) && !reusableSet.has(id));
const settledInBuild = partOrder.filter((id) => settledSet.has(id));
const reusableInBuild = partOrder.filter((id) => reusableSet.has(id));
const dependenciesObject: Record<string, string[]> = {};
for (const id of partOrder) { const info = partMap.get(id); dependenciesObject[id] = info ? [...info.dependsOn] : []; }
const partDetailsAll = partOrder.map((id) => { const pos = positionById.get(id) ?? { wave: 1, index: 0 }; return makeDetail(id, pos.wave, pos.index); });
const buildId = stringField(taskBuild, ['buildId', 'build_id', 'id']);
let planId = stringField(taskBuild, ['planId', 'plan_id', 'planRef']);
if (planId === undefined) { const planValue = taskBuild['plan']; if (isRecord(planValue)) planId = stringField(planValue, ['id', 'planId']); }
const trackerItemId = stringField(taskBuild, ['trackerItemId', 'tracker_item_id', 'trackerId', 'tracker_id']);
const trackerId = stringField(taskBuild, ['trackerId', 'tracker_id', 'trackerItemId', 'tracker_item_id']);
const titleText = stringField(taskBuild, ['title', 'name']);
const wavePlan: Record<string, unknown> = { id: buildId !== undefined ? buildId + '-wave-plan' : planId !== undefined ? planId + '-wave-plan' : 'wave-plan', adapter: 'adapter.buildfactory-plan-dependency-waves', waves, actionableWaves, totalParts: partOrder.length, partCount: partOrder.length, waveCount: waves.length, parts: [...partOrder], partIds: [...partOrder], selectedParts: [...partOrder], orderedPartIds, executionOrder: [...orderedPartIds], settledParts: settledInBuild, reusableParts: reusableInBuild, allSettledParts: settledInput, allReusableParts: reusableInput, pendingParts, remainingParts: [...pendingParts], actionableParts: [...pendingParts], dependencies: dependenciesObject, partDetails: partDetailsAll };
if (buildId !== undefined) wavePlan['buildId'] = buildId;
if (planId !== undefined) wavePlan['planId'] = planId;
if (trackerItemId !== undefined) wavePlan['trackerItemId'] = trackerItemId;
if (trackerId !== undefined) wavePlan['trackerId'] = trackerId;
if (titleText !== undefined) wavePlan['title'] = titleText;
if (statusText !== undefined) wavePlan['status'] = statusText;
return { 'wave-plan': wavePlan };
}