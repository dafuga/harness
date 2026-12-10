const ALLOWED_CODES = new Set(['PLAN_NOT_APPROVED', 'RECEIPT_EXISTS', 'BUDGET_CAP_REACHED', 'REGISTRY_SETTLE_FAILED', 'HOST_UNAVAILABLE', 'PAGE_TEST_FAILED', 'PUSH_REJECTED']);
function fail(code: string, message: string): never { const err = new Error(message) as Error & { code: string }; err.code = code; throw err; }
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); }
function pickString(obj: Record<string, unknown>, keys: string[]): string { for (const key of keys) { const value = obj[key]; if (typeof value === 'string' && value.trim() !== '') return value.trim(); if (typeof value === 'number' && Number.isFinite(value)) return String(value); } return ''; }
function pickNumber(obj: Record<string, unknown>, keys: string[]): number | undefined { for (const key of keys) { const value = obj[key]; if (typeof value === 'number' && Number.isFinite(value)) return value; } return undefined; }
function idFromEntry(entry: unknown): string { if (typeof entry === 'string') return entry.trim(); if (typeof entry === 'number' && Number.isFinite(entry)) return String(entry); if (isRecord(entry)) return pickString(entry, ['id', 'partId', 'unitId', 'key', 'code', 'name']); return ''; }
function idsFromValue(value: unknown): string[] { if (!Array.isArray(value)) { const single = idFromEntry(value); return single ? [single] : []; } const out: string[] = []; for (const entry of value) { const id = idFromEntry(entry); if (id) out.push(id); } return out; }
function errorCode(err: unknown): string { if (typeof err === 'object' && err !== null) { const code = (err as Record<string, unknown>).code; if (typeof code === 'string') return code; } return ''; }
function safeToken(value: string): string { return value.replace(/[^A-Za-z0-9._-]/g, '-'); }
function dedupe(values: string[]): string[] { const seen = new Set<string>(); const out: string[] = []; for (const value of values) { if (value && !seen.has(value)) { seen.add(value); out.push(value); } } return out; }
export async function executePrepareJudge(input: Record<string, unknown>, deps: { 'git-commit': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'ssh-dcnuc3': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
const settledRaw = input['settled-parts'] ?? input['settledParts'] ?? input['settled_parts'];
let taskRaw: unknown = input['task-build'] ?? input['taskBuild'] ?? input['task_build'];
if (typeof taskRaw === 'string') { try { taskRaw = JSON.parse(taskRaw) as unknown; } catch { fail('PLAN_NOT_APPROVED', 'task-build is not a valid object'); } }
if (settledRaw === undefined || settledRaw === null) fail('REGISTRY_SETTLE_FAILED', 'settled-parts is required');
if (!isRecord(taskRaw)) fail('PLAN_NOT_APPROVED', 'task-build is required');
const taskBuild = taskRaw;
const settledIds = dedupe(idsFromValue(settledRaw));
if (settledIds.length === 0) fail('REGISTRY_SETTLE_FAILED', 'settled-parts is empty');
const planId = pickString(taskBuild, ['planId', 'plan_id', 'plan']);
if (!planId) fail('PLAN_NOT_APPROVED', 'task-build planId is required');
const buildId = pickString(taskBuild, ['buildId', 'build_id', 'id']) || planId;
const approved = new Set(['prepared', 'approved', 'ready', 'accepted', 'settled', 'complete', 'completed', 'judge-ready']);
const status = pickString(taskBuild, ['status', 'state', 'approvalStatus', 'approvalState']).toLowerCase();
if (status && !approved.has(status)) fail('PLAN_NOT_APPROVED', 'plan is not approved');
if (taskBuild['approved'] === false) fail('PLAN_NOT_APPROVED', 'plan is not approved');
if (taskBuild['receiptExists'] === true || taskBuild['receipt_exists'] === true) fail('RECEIPT_EXISTS', 'receipt already exists');
const budgetCap = pickNumber(taskBuild, ['budgetCap', 'budget_cap', 'maxBudget', 'costCap', 'maxCost']);
const estimated = pickNumber(taskBuild, ['estimatedCost', 'estimateCost', 'totalCost', 'estimatedBudget', 'cost']);
if (budgetCap !== undefined && estimated !== undefined && estimated > budgetCap) fail('BUDGET_CAP_REACHED', 'budget cap reached');
const paths = dedupe(settledIds.map((id) => 'targets/' + safeToken(id) + '.json').concat(['builds/' + safeToken(buildId) + '.json']));
const message = 'Register target units for ' + planId + ' (' + buildId + '): ' + settledIds.join(', ');
let commit = '';
try { const gitResult = await deps['git-commit']('commit', { paths: paths, message: message }); commit = typeof gitResult.commit === 'string' ? gitResult.commit.trim() : ''; } catch (err) { const code = errorCode(err); if (ALLOWED_CODES.has(code)) throw err; fail('PUSH_REJECTED', 'git-commit commit was rejected'); }
if (!commit) fail('PUSH_REJECTED', 'git-commit returned no commit');
const command = 'git pull --ff-only && npx svelte-kit sync && node scripts/fix-judge.mjs --plan ' + safeToken(planId) + ' --commit ' + safeToken(commit) + ' && npm run test:page';
let stdout = '';
try { const sshResult = await deps['ssh-dcnuc3']('exec', { command: command, cwd: '/home/dcnuc3/buildfactory' }); if (!sshResult || sshResult.ok !== true) fail('HOST_UNAVAILABLE', 'dcnuc3 host is unavailable'); stdout = typeof sshResult.stdout === 'string' ? sshResult.stdout : ''; } catch (err) { const code = errorCode(err); if (ALLOWED_CODES.has(code)) throw err; fail('HOST_UNAVAILABLE', 'dcnuc3 host is unavailable'); }
const lowered = stdout.toLowerCase();
if (lowered.indexOf('page test failed') >= 0 || lowered.indexOf('page_test_failed') >= 0) fail('PAGE_TEST_FAILED', 'page test failed on dcnuc3');
if (lowered.indexOf('host unavailable') >= 0 || lowered.indexOf('unreachable') >= 0) fail('HOST_UNAVAILABLE', 'dcnuc3 host is unavailable');
const taskIds = new Set<string>();
for (const field of ['parts', 'selectedParts', 'partsSelection', 'inventory', 'items', 'settledParts', 'targetUnits', 'units']) { for (const id of idsFromValue(taskBuild[field])) taskIds.add(id); }
const reusable: string[] = [];
for (const id of settledIds) { if (taskIds.size === 0 || taskIds.has(id)) reusable.push(id); }
if (Array.isArray(taskBuild['parts'])) { for (const entry of taskBuild['parts'] as unknown[]) { if (isRecord(entry)) { const kind = pickString(entry, ['kind', 'type']).toLowerCase(); if (entry['reusable'] === true || kind === 'reusable' || kind === 'existing' || kind === 'shared') { const id = idFromEntry(entry); if (id && reusable.indexOf(id) < 0) reusable.push(id); } } } }
const reusableParts = reusable.length ? reusable : settledIds;
return { 'judge-ready': { ready: true, host: 'dcnuc3', planId: planId, buildId: buildId, commit: commit, parts: settledIds }, 'reusable-parts': reusableParts };
}