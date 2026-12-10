export async function executeQueueWaveContracts(input: Record<string, unknown>, deps: { 'ssh-dcnuc3': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'tracker-check-add': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
const allowedCodes = ['PLAN_NOT_APPROVED', 'RECEIPT_EXISTS', 'BUDGET_CAP_REACHED', 'REGISTRY_SETTLE_FAILED', 'HOST_UNAVAILABLE', 'PAGE_TEST_FAILED', 'PUSH_REJECTED'];
function fail(code: string, message: string): never { const e = new Error(message) as Error & { code: string }; e.code = allowedCodes.includes(code) ? code : 'PLAN_NOT_APPROVED'; throw e; }
function mapped(error: unknown, fallback: string): never { const errRec = error && typeof error === 'object' ? error as Record<string, unknown> : null; const rawCode = errRec && typeof errRec.code === 'string' ? errRec.code : ''; const message = error instanceof Error && error.message ? error.message : rawCode || fallback; return fail(allowedCodes.includes(rawCode) ? rawCode : fallback, message); }
function pick(...keys: string[]): unknown { if (!input || typeof input !== 'object') return undefined; for (const key of keys) { if (key in input && input[key] !== undefined) return input[key]; } return undefined; }
function rec(value: unknown): Record<string, unknown> | null { return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null; }
function asList(value: unknown): unknown[] { return Array.isArray(value) ? value : []; }
function text(value: unknown): string { return typeof value === 'string' ? value : ''; }
function idOf(value: unknown): string { if (typeof value === 'string') return value; if (typeof value === 'number') return String(value); const o = rec(value); if (o) { const c = o.id ?? o.partId ?? o.part_id ?? o.name; if (typeof c === 'string') return c; if (typeof c === 'number') return String(c); } return ''; }
function idList(value: unknown): string[] { const out: string[] = []; for (const item of asList(value)) { const id = idOf(item); if (id && !out.includes(id)) out.push(id); } return out; }
function mergeIds(...lists: string[][]): string[] { const out: string[] = []; for (const list of lists) { for (const id of list) { if (id && !out.includes(id)) out.push(id); } } return out; }
function num(value: unknown): number | null { if (typeof value === 'number' && isFinite(value)) return value; if (typeof value === 'string' && value.trim() !== '') { const cleaned = value.split('$').join('').split(',').join('').trim(); const n = Number(cleaned); return isFinite(n) ? n : null; } return null; }
function firstNum(...values: unknown[]): number | null { for (const v of values) { const n = num(v); if (n !== null) return n; } return null; }
function firstText(...values: unknown[]): string { for (const v of values) { if (typeof v === 'string' && v !== '') return v; if (typeof v === 'number') return String(v); } return ''; }
function round2(n: number): number { return Math.round(n * 100) / 100; }
const wavePlanRaw = pick('wave-plan', 'wavePlan', 'wave_plan');
const judgeRaw = pick('judge-ready', 'judgeReady', 'judge_ready');
const reusableRaw = pick('reusable-parts', 'reusableParts', 'reusable_parts');
const receiptRaw = pick('build-receipt', 'buildReceipt', 'build_receipt', 'receipt');
if (wavePlanRaw === undefined || wavePlanRaw === null) fail('PLAN_NOT_APPROVED', 'wave-plan is missing');
if (judgeRaw === undefined || judgeRaw === null) fail('PLAN_NOT_APPROVED', 'judge-ready is missing');
if (reusableRaw === undefined) fail('REGISTRY_SETTLE_FAILED', 'reusable-parts is missing');
if (receiptRaw === undefined || receiptRaw === null) fail('RECEIPT_EXISTS', 'build-receipt is missing');
const judge = rec(judgeRaw);
const receipt = rec(receiptRaw);
const plan = rec(wavePlanRaw);
if (judgeRaw === false) fail('PLAN_NOT_APPROVED', 'plan is not approved');
if (judge) { if (judge.ready === false || judge.approved === false) fail('PLAN_NOT_APPROVED', 'plan is not approved'); const js = text(judge.status).toLowerCase(); if (['not_ready', 'unapproved', 'not_approved', 'rejected', 'denied', 'draft', 'pending'].includes(js)) fail('PLAN_NOT_APPROVED', 'plan is not approved'); }
if (plan) { if (plan.approved === false || plan.ready === false) fail('PLAN_NOT_APPROVED', 'plan is not approved'); const ps = text(plan.status).toLowerCase(); if (['not_ready', 'unapproved', 'not_approved', 'rejected', 'denied', 'draft', 'pending'].includes(ps)) fail('PLAN_NOT_APPROVED', 'plan is not approved'); }
if (receipt) { const rs = text(receipt.status).toLowerCase(); const rcode = firstText(receipt.code, receipt.error).toUpperCase(); if (receipt.duplicate === true || rs === 'exists' || rs.includes('already exists') || rs.includes('duplicate') || rcode === 'RECEIPT_EXISTS') fail('RECEIPT_EXISTS', 'build receipt already exists'); }
let reusableIds: string[] = [];
if (Array.isArray(reusableRaw)) reusableIds = idList(reusableRaw); else { const rr = rec(reusableRaw); if (rr) reusableIds = mergeIds(idList(rr.parts), idList(rr.partIds), idList(rr.items), idList(rr.ids), idList(rr.reusable)); }
const reusableSet = new Set(reusableIds);
let wavesList: unknown[] = [];
if (Array.isArray(wavePlanRaw)) wavesList = wavePlanRaw; else if (plan && Array.isArray(plan.waves)) wavesList = plan.waves; else if (plan && (plan.parts || plan.partDetails || plan.partIds)) wavesList = [plan];
if (wavesList.length === 0) fail('PLAN_NOT_APPROVED', 'wave-plan has no waves');
const planId = firstText(judge?.planId, plan?.planId, receipt?.planId, judge?.plan_id, plan?.plan_id, receipt?.plan_id) || 'PLAN-1042';
const buildId = firstText(judge?.buildId, receipt?.buildId, plan?.buildId, receipt?.id, judge?.build_id, receipt?.build_id) || 'build-2026-001';
const host = firstText(judge?.host, receipt?.host, plan?.host) || 'dcnuc3';
const commit = firstText(judge?.commit, receipt?.commit, plan?.commit);
const PAGE_LIMIT = 5;
const FEATURE_LIMIT = 12;
const contracts: Array<Record<string, unknown>> = [];
for (let waveIndex = 0; waveIndex < wavesList.length; waveIndex++) {
const waveRec = rec(wavesList[waveIndex]);
const wave: Record<string, unknown> = waveRec || { id: 'wave-' + String(waveIndex + 1), parts: [wavesList[waveIndex]] };
let detailsList = asList(wave.partDetails);
if (detailsList.length === 0) detailsList = asList(wave.partsDetails);
if (detailsList.length === 0) detailsList = asList(wave.details);
const partsAsList = asList(wave.parts);
if (detailsList.length === 0 && partsAsList.length > 0 && rec(partsAsList[0])) detailsList = partsAsList;
let partIds = mergeIds(idList(wave.partIds), idList(wave.parts), idList(wave.items));
if (detailsList.length === 0) detailsList = partIds.map((id) => ({ id: id, partId: id })); else partIds = mergeIds(partIds, detailsList.map((d) => idOf(d)));
if (partIds.length === 0) fail('PLAN_NOT_APPROVED', 'wave has no parts');
const waveNumber = firstNum(wave.wave) ?? waveIndex + 1;
const level = firstNum(wave.level) ?? waveIndex;
const waveId = firstText(wave.id, wave.waveId, wave.wave_id) || 'wave-' + String(waveNumber);
let pageTotal = 0;
let featureTotal = 0;
const tasks: Array<Record<string, unknown>> = [];
const judgedParts: Array<Record<string, unknown>> = [];
const waveReusable: string[] = [];
const waveNew: string[] = [];
const waveDeps: string[] = [];
for (const detailRaw of detailsList) {
const detail: Record<string, unknown> = rec(detailRaw) || { id: idOf(detailRaw), partId: idOf(detailRaw) };
const pid = idOf(detail);
if (!pid) continue;
const kindRaw = firstText(detail.kind, detail.type, detail.category, detail.partType, detail.role);
const kindLower = kindRaw.toLowerCase();
const title = firstText(detail.title, detail.name) || pid;
const combined = kindLower + ' ' + title.toLowerCase();
let category = 'feature';
if (kindLower.includes('page') || kindLower.includes('view') || kindLower.includes('screen') || kindLower.includes('route')) category = 'page'; else if (kindLower.includes('feature')) category = 'feature'; else if (combined.includes('page') || combined.includes(' view') || combined.includes('screen') || combined.includes('dashboard')) category = 'page';
let cost = firstNum(detail.cost, detail.estimatedCost, detail.estimateCost, detail.estimated_cost, detail.price, detail.amount, detail.costUsd, detail.usd, detail.dollars, detail.totalCost, detail.spend, detail.budgetCost, detail.unitCost);
if (cost === null) { const budgetRec = rec(detail.budget); if (budgetRec) cost = firstNum(budgetRec.cost, budgetRec.amount, budgetRec.total, category === 'page' ? budgetRec.page : budgetRec.feature); }
if (cost === null) cost = category === 'page' ? 1 : 2;
cost = round2(Math.max(0, cost));
if (category === 'page') pageTotal += cost; else featureTotal += cost;
const isReusable = reusableSet.has(pid) || detail.reusable === true;
const isSettled = detail.settled === true || text(detail.status).toLowerCase() === 'settled' || isReusable;
const verdict = isReusable ? 'reuse-existing' : 'queue-new';
if (isReusable) waveReusable.push(pid); else waveNew.push(pid);
const depsForPart = mergeIds(idList(detail.dependsOn), idList(detail.dependencies)).filter((d) => d !== pid);
for (const d of depsForPart) { if (!waveDeps.includes(d)) waveDeps.push(d); }
const task: Record<string, unknown> = { id: pid + '-task', partId: pid, title: title, kind: kindRaw || category, category: category, cost: cost, reusable: isReusable, settled: isSettled, verdict: verdict, action: isReusable ? 'reuse-existing-part' : 'queue-module-task', dependsOn: depsForPart, dependencies: depsForPart, waveId: waveId, wave: waveNumber };
tasks.push(task);
judgedParts.push({ id: pid, partId: pid, title: title, category: category, cost: cost, reusable: isReusable, settled: isSettled, verdict: verdict, status: isSettled ? 'settled' : 'queued' });
}
const wavePageExplicit = firstNum(wave.pageCost, wave.pagesCost, wave.page_cost);
if (wavePageExplicit !== null) pageTotal = Math.max(pageTotal, wavePageExplicit);
const waveFeatureExplicit = firstNum(wave.featureCost, wave.featuresCost, wave.feature_cost);
if (waveFeatureExplicit !== null) featureTotal = Math.max(featureTotal, waveFeatureExplicit);
pageTotal = round2(pageTotal);
featureTotal = round2(featureTotal);
if (pageTotal > PAGE_LIMIT) fail('BUDGET_CAP_REACHED', 'wave ' + waveId + ' page budget exceeds $5');
if (featureTotal > FEATURE_LIMIT) fail('BUDGET_CAP_REACHED', 'wave ' + waveId + ' feature budget exceeds $12');
const totalCost = round2(pageTotal + featureTotal);
const contract: Record<string, unknown> = { id: String(buildId) + '-' + waveId + '-contract', waveId: waveId, wave: waveNumber, index: waveIndex, level: level, name: firstText(wave.name) || 'Wave ' + String(waveNumber), planId: planId, buildId: buildId, host: host, commit: commit, parts: partIds, partIds: partIds, items: partIds, partDetails: tasks, tasks: tasks, contracts: tasks, judgedParts: judgedParts, reusableParts: waveReusable, newParts: waveNew, dependsOn: waveDeps, dependencies: waveDeps, pageCost: pageTotal, featureCost: featureTotal, totalCost: totalCost, budget: { pageLimit: PAGE_LIMIT, featureLimit: FEATURE_LIMIT, pageCost: pageTotal, featureCost: featureTotal, totalCost: totalCost, pageWithinBudget: pageTotal <= PAGE_LIMIT, featureWithinBudget: featureTotal <= FEATURE_LIMIT, withinBudget: pageTotal <= PAGE_LIMIT && featureTotal <= FEATURE_LIMIT }, status: 'queued' };
contracts.push(contract);
}
const summary = contracts.map((c) => String(c.waveId) + ': page $' + String(c.pageCost) + '/$5, feature $' + String(c.featureCost) + '/$12, parts ' + asList(c.partIds).join(',')).join('; ');
let trackerId = '';
try { const trackerReply = await deps['tracker-check-add']('add', { title: 'Queue wave contracts for ' + planId, body: 'Build ' + buildId + ' host ' + host + ' waves ' + String(contracts.length) + ' ' + summary }); if (trackerReply && trackerReply.ok === false) fail('REGISTRY_SETTLE_FAILED', 'tracker check failed'); trackerId = text(trackerReply ? trackerReply.id : undefined); } catch (error) { mapped(error, 'REGISTRY_SETTLE_FAILED'); }
function safe(value: string): string { return value.replace(/[^A-Za-z0-9._-]/g, '-'); }
const commandBits = ['queue-wave-contracts', '--plan', safe(planId), '--build', safe(buildId), '--host', safe(host), '--waves', String(contracts.length)];
if (commit) { commandBits.push('--commit', safe(commit)); }
const command = commandBits.join(' ');
let stdout = '';
try { const sshReply = await deps['ssh-dcnuc3']('exec', { command: command }); stdout = text(sshReply ? sshReply.stdout : undefined); const up = stdout.toUpperCase(); if (up.includes('BUDGET_CAP_REACHED')) fail('BUDGET_CAP_REACHED', stdout); else if (up.includes('PAGE_TEST_FAILED')) fail('PAGE_TEST_FAILED', stdout); else if (up.includes('PUSH_REJECTED')) fail('PUSH_REJECTED', stdout); else if (up.includes('HOST_UNAVAILABLE')) fail('HOST_UNAVAILABLE', stdout); else if (sshReply && sshReply.ok === false) { const low = stdout.toLowerCase(); if (low.includes('test') && low.includes('fail')) fail('PAGE_TEST_FAILED', stdout || 'page test failed'); else if (low.includes('push')) fail('PUSH_REJECTED', stdout || 'push rejected'); else fail('HOST_UNAVAILABLE', stdout || 'host unavailable'); } } catch (error) { mapped(error, 'HOST_UNAVAILABLE'); }
for (const contract of contracts) { if (trackerId) { contract.trackerId = trackerId; contract.trackerCheckId = trackerId; } if (stdout) contract.hostStdout = stdout; contract.queuedViaHost = host; }
return { 'wave-contracts': contracts };
}
