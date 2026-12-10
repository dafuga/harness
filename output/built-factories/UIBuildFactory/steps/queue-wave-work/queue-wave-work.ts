export async function executeQueueWaveWork(input: Record<string, unknown>, deps: { budget: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; task: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tester: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
type Ref = { id: string; name: string; raw: Record<string, unknown> };
type Prepared = { id: string; name: string; raw: Record<string, unknown> };
type Resolved = { ref: Ref; existing: boolean; target: string; command: string; cost: number };
type Wave = { index: number; value: string | number; items: Resolved[]; amountUsd: number };
const fail = (code: string, message: string): Error => { const e = new Error(message) as Error & { code: string }; e.code = code; return e; };
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const textOf = (r: Record<string, unknown>, keys: string[]): string | undefined => { for (const k of keys) { const v = r[k]; if (typeof v === 'string' && v.trim().length > 0) return v; if (typeof v === 'number' && Number.isFinite(v)) return String(v); } return undefined; };
const numOf = (r: Record<string, unknown>, keys: string[]): number | undefined => { for (const k of keys) { const v = r[k]; if (typeof v === 'number' && Number.isFinite(v)) return v; if (typeof v === 'string' && v.trim().length > 0) { const n = Number(v); if (Number.isFinite(n)) return n; } } return undefined; };
const msgOf = (e: unknown): string => e instanceof Error && e.message ? e.message : typeof e === 'string' && e ? e : 'outside action failed';
const listFrom = (v: unknown, keys: string[]): unknown[] | null => { if (Array.isArray(v)) return v; if (isRecord(v)) { for (const k of keys) { const c = v[k]; if (Array.isArray(c)) return c as unknown[]; } } return null; };
const normRef = (raw: unknown): Ref => {
if (typeof raw === 'string' && raw.trim().length > 0) return { id: raw, name: raw, raw: { id: raw } };
if (isRecord(raw)) { const id = textOf(raw, ['id','itemId','partId','targetId','key','name','part','title']); if (!id) throw fail('INVALID_BUILD_REQUEST','item is missing an id'); const name = textOf(raw, ['name','part','title','label']) || id; return { id, name, raw }; }
throw fail('INVALID_BUILD_REQUEST','item is malformed');
};
const classify = (r: Record<string, unknown>): string => {
for (const entry of Object.entries(r)) { const lk = entry[0].toLowerCase(); const v = entry[1]; if (typeof v === 'boolean' && lk.includes('exist')) return v ? 'existing' : 'build'; if (typeof v === 'boolean' && lk.includes('settle') && v) return 'existing'; if (typeof v === 'boolean' && lk.includes('build')) return v ? 'build' : 'existing'; }
const s = textOf(r, ['status','state','kind','disposition','action','mode','treatment','decision']) || '';
const t = s.toLowerCase();
if (t.includes('exist') || t.includes('as-is') || t.includes('asis') || t.includes('settle') || t.includes('keep')) return 'existing';
if (t.includes('build') || t.includes('create') || t.includes('missing') || t.includes('needs')) return 'build';
return '';
};
if (!isRecord(input)) throw fail('INVALID_BUILD_REQUEST','input must be an object');
const wavesInput = input['dependency-waves'];
const judgeInput = input['judge-config'];
const preparedInput = input['prepared-targets'];
if (wavesInput === undefined || wavesInput === null) throw fail('INVALID_BUILD_REQUEST','dependency-waves is missing');
if (judgeInput === undefined || judgeInput === null) throw fail('INVALID_BUILD_REQUEST','judge-config is missing');
if (preparedInput === undefined || preparedInput === null) throw fail('INVALID_BUILD_REQUEST','prepared-targets is missing');
if (!isRecord(judgeInput)) throw fail('INVALID_BUILD_REQUEST','judge-config must be an object');
if (!deps || typeof deps.budget !== 'function' || typeof deps.task !== 'function' || typeof deps.tester !== 'function') throw fail('INVALID_BUILD_REQUEST','budget, task and tester deps are missing');
let budgetUsd = numOf(judgeInput, ['budgetUsd','perPageBudgetUsd','budgetPerPageUsd','pageBudgetUsd','maxBudgetUsd']);
if (budgetUsd === undefined && isRecord(judgeInput['budget'])) budgetUsd = numOf(judgeInput['budget'], ['budgetUsd','amountUsd','limitUsd','usd']);
if (budgetUsd === undefined) budgetUsd = 5;
if (!(budgetUsd > 0)) throw fail('INVALID_BUILD_REQUEST','page budget must be positive');
let settleExisting = true;
if (typeof judgeInput['settleExisting'] === 'boolean') settleExisting = judgeInput['settleExisting'] as boolean;
else if (typeof judgeInput['judgeExistingAsIs'] === 'boolean') settleExisting = judgeInput['judgeExistingAsIs'] as boolean;
const judgeCommand = textOf(judgeInput, ['command','testCommand','testerCommand','pageTestCommand']) || '';
const costKeys = ['estimatedCostUsd','costUsd','amountUsd','estimateUsd','priceUsd'];
const targetKeys = ['target','path','route','url','page','testTarget','targetPath'];
const commandKeys = ['command','testCommand','testerCommand'];
const preparedList = listFrom(preparedInput, ['preparedTargets','targets','items','parts','entries','prepared']);
if (!preparedList) throw fail('INVALID_BUILD_REQUEST','prepared-targets must be a list');
const preparedByKey = new Map<string, Prepared>();
for (const raw of preparedList) { const ref = normRef(raw); const p: Prepared = { id: ref.id, name: ref.name, raw: ref.raw }; for (const key of [ref.id, ref.id.toLowerCase(), ref.name, ref.name.toLowerCase()]) { if (!preparedByKey.has(key)) preparedByKey.set(key, p); } }
const waveList = listFrom(wavesInput, ['waves','dependencyWaves','groups','phases','items']);
if (!waveList || waveList.length === 0) throw fail('INVALID_BUILD_REQUEST','dependency-waves must be a non-empty list');
const resolvedWaves: Wave[] = [];
for (let wi = 0; wi < waveList.length; wi++) {
const waveRaw = waveList[wi];
let itemsRaw: unknown[] | null = null;
let waveValue: string | number = wi + 1;
if (Array.isArray(waveRaw)) itemsRaw = waveRaw;
else if (isRecord(waveRaw)) { const wn = numOf(waveRaw, ['wave','waveNumber','phase','index','order']); if (wn !== undefined) waveValue = wn; else { const wl = textOf(waveRaw, ['id','name','label']); if (wl) waveValue = wl; } itemsRaw = listFrom(waveRaw, ['items','parts','targets','entries','modules','itemIds','partIds']); if (!itemsRaw && textOf(waveRaw, ['id','itemId','partId','targetId','name','part'])) itemsRaw = [waveRaw]; }
if (!itemsRaw || itemsRaw.length === 0) throw fail('INVALID_BUILD_REQUEST','wave ' + String(waveValue) + ' has no items');
const items: Resolved[] = [];
let amountUsd = 0;
for (const itemRaw of itemsRaw) {
const ref = normRef(itemRaw);
let prepared = preparedByKey.get(ref.id) || preparedByKey.get(ref.id.toLowerCase()) || preparedByKey.get(ref.name) || preparedByKey.get(ref.name.toLowerCase());
let preparedRaw: Record<string, unknown>;
if (prepared) preparedRaw = prepared.raw;
else { const detailKeys = ['status','state','kind','disposition','existing','isExisting','needsBuild','estimatedCostUsd','costUsd','amountUsd','target','path','route','command','testCommand']; const hasDetail = Object.keys(ref.raw).some((k) => detailKeys.includes(k)); if (!hasDetail) throw fail('ITEM_NOT_FOUND','prepared target not found for item ' + ref.id); preparedRaw = ref.raw; }
let cls = classify(preparedRaw);
if (!cls) cls = classify(ref.raw);
const existing = cls === 'existing';
const costValue = numOf(preparedRaw, costKeys) ?? numOf(ref.raw, costKeys);
const cost = costValue === undefined ? (existing ? 0 : 1) : costValue;
if (cost < 0) throw fail('INVALID_BUILD_REQUEST','item cost must not be negative for ' + ref.id);
if (!existing) amountUsd += cost;
const target = textOf(preparedRaw, targetKeys) || textOf(ref.raw, targetKeys) || ref.id;
const command = textOf(preparedRaw, commandKeys) || textOf(ref.raw, commandKeys) || judgeCommand;
items.push({ ref, existing, target, command, cost });
}
resolvedWaves.push({ index: wi, value: waveValue, items, amountUsd });
}
const waveContracts: Record<string, unknown>[] = [];
const existingLayoutVerdicts: Record<string, unknown>[] = [];
for (const wave of resolvedWaves) {
let budgetReply: Record<string, unknown>;
try { budgetReply = await deps.budget('check', { amountUsd: wave.amountUsd, budgetUsd }); } catch (e) { throw fail('BUDGET_EXHAUSTED','budget check failed for wave ' + String(wave.value) + ': ' + msgOf(e)); }
if (!isRecord(budgetReply)) throw fail('BUDGET_EXHAUSTED','budget check returned a malformed reply for wave ' + String(wave.value));
if (budgetReply['affordable'] === false || (budgetReply['ok'] === false && budgetReply['affordable'] !== true)) throw fail('BUDGET_EXHAUSTED','wave ' + String(wave.value) + ' is unaffordable within the ' + String(budgetUsd) + ' USD per page budget');
const contracts: Record<string, unknown>[] = [];
const summaries: Record<string, unknown>[] = [];
for (const item of wave.items) {
const itemId = item.ref.id;
const itemName = item.ref.name;
if (item.existing) {
let passed = true;
let ok = true;
if (settleExisting) {
const req: Record<string, unknown> = { target: item.target };
if (item.command) req['command'] = item.command;
let testerReply: Record<string, unknown>;
try { testerReply = await deps.tester('run', req); } catch (e) { throw fail('PAGE_TEST_FAILED','page test failed for existing layout part ' + itemId + ': ' + msgOf(e)); }
if (!isRecord(testerReply)) throw fail('PAGE_TEST_FAILED','page test returned a malformed reply for ' + itemId);
if (testerReply['passed'] === false || (testerReply['ok'] === false && testerReply['passed'] !== true)) throw fail('PAGE_TEST_FAILED','existing layout part ' + itemId + ' failed its page test as-is');
if (typeof testerReply['passed'] === 'boolean') passed = testerReply['passed'] as boolean;
if (typeof testerReply['ok'] === 'boolean') ok = testerReply['ok'] as boolean;
}
const verdict: Record<string, unknown> = { itemId, id: itemId, name: itemName, part: itemName, target: item.target, wave: wave.value, waveIndex: wave.index, verdict: settleExisting ? 'pass' : 'existing', status: 'existing', passed, ok };
existingLayoutVerdicts.push(verdict);
summaries.push({ itemId, id: itemId, name: itemName, status: 'existing', disposition: 'existing', target: item.target });
} else {
const title = 'Build ' + itemName + ' (' + itemId + ')';
const body = 'Wave ' + String(wave.value) + ' module-task contract for ' + itemName + ' (' + itemId + '): build this layout part as a queued module task. Prepared target: ' + item.target + '. Wave amount: ' + String(wave.amountUsd) + ' USD within ' + String(budgetUsd) + ' USD per page budget.';
let taskReply: Record<string, unknown>;
try { taskReply = await deps.task('add', { title, body }); } catch (e) { throw fail('INVALID_BUILD_REQUEST','could not queue module task for ' + itemId + ': ' + msgOf(e)); }
if (!isRecord(taskReply)) throw fail('INVALID_BUILD_REQUEST','task add returned a malformed reply for ' + itemId);
if (taskReply['ok'] === false) throw fail('INVALID_BUILD_REQUEST','task add failed for ' + itemId);
const rawId = taskReply['id'];
const taskId = typeof rawId === 'string' && rawId.length > 0 ? rawId : typeof rawId === 'number' ? String(rawId) : '';
if (!taskId) throw fail('INVALID_BUILD_REQUEST','task add did not return a task id for ' + itemId);
contracts.push({ taskId, id: taskId, itemId, name: itemName, part: itemName, title, status: 'queued', wave: wave.value, waveIndex: wave.index, target: item.target });
summaries.push({ itemId, id: itemId, name: itemName, status: 'needs-build', disposition: 'needs-build', taskId, title });
}
}
waveContracts.push({ wave: wave.value, waveIndex: wave.index, budgetUsd, amountUsd: wave.amountUsd, affordable: true, contracts, items: summaries });
}
return { 'wave-contracts': waveContracts, 'existing-layout-verdicts': existingLayoutVerdicts };
}