function isRec(v: unknown): v is Record<string, unknown> { return typeof v === 'object' && v !== null && !Array.isArray(v); }
function fail(code: string, message: string): never { const e = new Error(message) as Error & { code: string }; e.code = code; throw e; }
const ALLOWED: ReadonlySet<string> = new Set(['PLAN_NOT_APPROVED', 'RECEIPT_EXISTS', 'BUDGET_CAP_REACHED', 'REGISTRY_SETTLE_FAILED', 'HOST_UNAVAILABLE', 'PAGE_TEST_FAILED', 'PUSH_REJECTED']);
function codeOf(err: unknown): string | undefined { if (typeof err === 'object' && err !== null && 'code' in err) { const c = (err as { code: unknown }).code; return typeof c === 'string' ? c : undefined; } return undefined; }
function msgOf(err: unknown): string { return err instanceof Error && err.message ? err.message : ''; }
function rethrow(err: unknown, fallback: string, message: string): never { const c = codeOf(err); if (c && ALLOWED.has(c)) fail(c, msgOf(err) || message); return fail(fallback, message); }
function txt(v: unknown): string | undefined { return typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined; }
function pick(rec: Record<string, unknown>, keys: string[]): unknown { for (const k of keys) { const v = rec[k]; if (v !== undefined && v !== null) return v; } return undefined; }
function firstTxt(rec: Record<string, unknown>, keys: string[]): string | undefined { for (const k of keys) { const t = txt(rec[k]); if (t) return t; } return undefined; }
function stateOf(v: string): boolean | undefined { const s = v.trim().toLowerCase(); if (!s) return undefined; if (s.includes('not-approved') || s.includes('unapproved') || s.includes('pending') || s.includes('fail') || s.includes('reject') || s.includes('denied') || s.includes('draft') || s === 'error') return false; if (s === 'ok' || s.includes('pass') || s.includes('approved') || s.includes('succeed') || s.includes('success') || s === 'complete' || s === 'completed' || s === 'ready' || s === 'issued' || s === 'accepted') return true; return undefined; }
function passedOf(entry: unknown): boolean | undefined { if (!isRec(entry)) return undefined; const bk = ['passed', 'ok', 'success', 'succeeded']; for (const k of bk) if (entry[k] === false) return false; for (const k of bk) if (entry[k] === true) return true; for (const k of ['status', 'verdict', 'result', 'outcome', 'state']) { const t = txt(entry[k]); if (t) { const p = stateOf(t); if (p !== undefined) return p; } } return undefined; }
function pathsOf(entry: unknown): string[] { if (typeof entry === 'string') { const t = txt(entry); return t ? [t] : []; } if (!isRec(entry)) return []; const out: string[] = []; for (const k of ['path', 'filePath', 'filepath', 'file', 'artifactPath', 'artifact', 'location']) { const t = txt(entry[k]); if (t && !out.includes(t)) out.push(t); } if (out.length) return out; for (const k of ['part', 'generatedPart', 'generated-part', 'item']) { const nv = entry[k]; if (nv !== undefined) { for (const p of pathsOf(nv)) if (!out.includes(p)) out.push(p); } } return out; }
function idsOf(entry: unknown): string[] { const out: string[] = pathsOf(entry); if (isRec(entry)) { for (const k of ['id', 'partId', 'name', 'partName']) { const t = txt(entry[k]); if (t && !out.includes(t)) out.push(t); } } return out; }
function entriesOf(raw: unknown): unknown[] { if (Array.isArray(raw)) return raw.slice(); if (isRec(raw)) { for (const k of ['parts', 'generatedParts', 'generated-parts', 'results', 'partResults', 'testResults', 'passedParts', 'landedParts', 'items', 'entries', 'files', 'paths', 'artifacts', 'generated']) { const v = raw[k]; if (Array.isArray(v)) return v.slice(); } for (const k of ['part', 'generatedPart', 'generated-part', 'item']) { const v = raw[k]; if (v !== undefined) { const inner = entriesOf(v); if (inner.length) return inner; } } return [raw]; } return []; }
function textsOf(v: unknown): string[] { if (typeof v === 'string') { const t = txt(v); return t ? [t] : []; } if (Array.isArray(v)) { const out: string[] = []; for (const e of v) for (const t of textsOf(e)) if (!out.includes(t)) out.push(t); return out; } if (isRec(v)) return pathsOf(v); return []; }
function norm(p: string): string { let s = p.trim(); while (s.startsWith('./')) s = s.slice(2); return s; }
function baseName(p: string): string { const parts = norm(p).split('/'); return parts[parts.length - 1] || norm(p); }
function recOf(v: unknown): Record<string, unknown> | undefined { return isRec(v) ? v : undefined; }
function budgetHit(rec: Record<string, unknown> | undefined): boolean { if (!rec) return false; for (const k of ['budgetCapReached', 'budgetExceeded', 'capReached', 'overBudget', 'budgetCapExceeded']) if (rec[k] === true) return true; let used: number | undefined = undefined; let cap: number | undefined = undefined; for (const k of ['budgetUsed', 'usedBudget', 'spend', 'cost', 'totalCost', 'amountSpent']) { const v = rec[k]; if (typeof v === 'number' && Number.isFinite(v)) { used = v; break; } } for (const k of ['budgetCap', 'cap', 'budgetLimit', 'limit', 'maxBudget', 'budgetCeiling']) { const v = rec[k]; if (typeof v === 'number' && Number.isFinite(v)) { cap = v; break; } } return used !== undefined && cap !== undefined && cap > 0 && used >= cap; }
export async function executeLandWaveParts(input: Record<string, unknown>, deps: { 'git-commit': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'git-push-build-branch': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'registry-git-push': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
if (!isRec(input)) fail('PAGE_TEST_FAILED', 'input is missing');
const testRaw = pick(input, ['part-test-result', 'partTestResult', 'part-test-results']);
const genRaw = pick(input, ['generated-part', 'generatedPart', 'generated-parts', 'generatedParts']);
const receiptRaw = pick(input, ['build-receipt', 'buildReceipt']);
if (testRaw === undefined) fail('PAGE_TEST_FAILED', 'part test result is missing');
if (genRaw === undefined) fail('PAGE_TEST_FAILED', 'generated part is missing');
if (receiptRaw === undefined) fail('PLAN_NOT_APPROVED', 'build receipt is missing');
let branch: string | undefined = undefined;
let remote: string | undefined = undefined;
let registryPaths: string[] = [];
const receipt = recOf(receiptRaw);
if (!receipt) { if (!txt(receiptRaw)) fail('PLAN_NOT_APPROVED', 'build receipt is invalid'); } else {
if (budgetHit(receipt) || budgetHit(recOf(receipt['budget']))) fail('BUDGET_CAP_REACHED', 'budget cap reached');
const statusKeys = ['status', 'planStatus', 'approvalStatus', 'verdict', 'state'];
for (const k of statusKeys) { const t = txt(receipt[k]); if (t) { const low = t.toLowerCase(); if (low.includes('budget') && (low.includes('cap') || low.includes('exceed') || low.includes('reach') || low.includes('over'))) fail('BUDGET_CAP_REACHED', 'budget cap reached'); } }
if (receipt['duplicate'] === true || receipt['alreadyLanded'] === true || receipt['alreadyExists'] === true || receipt['receiptExists'] === true) fail('RECEIPT_EXISTS', 'build receipt already exists');
for (const k of statusKeys) { const t = txt(receipt[k]); if (t) { const low = t.toLowerCase(); if (low === 'exists' || low === 'already-exists' || low === 'already_exists' || low === 'duplicate' || low === 'already-landed' || low === 'already_landed' || low === 'landed') fail('RECEIPT_EXISTS', 'build receipt already exists'); } }
let blocked = false;
for (const k of ['planApproved', 'approved', 'isApproved', 'plan_approved']) if (receipt[k] === false) blocked = true;
const plan = recOf(receipt['plan']);
if (plan) { for (const k of ['approved', 'planApproved', 'isApproved']) if (plan[k] === false) blocked = true; for (const k of statusKeys) { const t = txt(plan[k]); if (t && stateOf(t) === false) blocked = true; } }
for (const k of statusKeys) { const t = txt(receipt[k]); if (t && stateOf(t) === false) blocked = true; }
if (blocked) fail('PLAN_NOT_APPROVED', 'plan is not approved');
branch = firstTxt(receipt, ['branch', 'buildBranch', 'targetBranch', 'landingBranch', 'build_branch']);
if (!branch) { const b = recOf(receipt['build']); if (b) branch = firstTxt(b, ['branch', 'name', 'targetBranch']); }
remote = firstTxt(receipt, ['remote', 'remoteName', 'buildRemote']);
for (const k of ['registryPaths', 'registryPath', 'registryFile', 'registryFiles']) { for (const p of textsOf(receipt[k])) if (!registryPaths.includes(p)) registryPaths.push(p); }
if (!registryPaths.length && receipt['registry'] !== undefined) { for (const p of textsOf(receipt['registry'])) if (!registryPaths.includes(p)) registryPaths.push(p); }
}
if (typeof testRaw === 'string') { const p = stateOf(testRaw); if (p === false) fail('PAGE_TEST_FAILED', 'part test failed'); if (p !== true) fail('PAGE_TEST_FAILED', 'part test result does not indicate passed parts'); }
const testRec = recOf(testRaw);
if (testRec) { for (const k of ['passed', 'ok', 'success', 'succeeded']) if (testRec[k] === false) fail('PAGE_TEST_FAILED', 'part test failed'); for (const k of ['status', 'verdict', 'result', 'outcome', 'state']) { const t = txt(testRec[k]); if (t && stateOf(t) === false) fail('PAGE_TEST_FAILED', 'part test failed'); } }
const testEntries = entriesOf(testRaw);
for (const e of testEntries) if (passedOf(e) === false) fail('PAGE_TEST_FAILED', 'part test failed');
let indicates = false;
if (testRec) { for (const k of ['passed', 'ok', 'success', 'succeeded']) if (testRec[k] === true) indicates = true; for (const k of ['status', 'verdict', 'result', 'outcome', 'state']) { const t = txt(testRec[k]); if (t && stateOf(t) === true) indicates = true; } }
if (typeof testRaw === 'string' && stateOf(testRaw) === true) indicates = true;
if (testEntries.some((e) => passedOf(e) === true)) indicates = true;
if (!indicates) { const ps: string[] = []; for (const e of testEntries) for (const p of pathsOf(e)) ps.push(p); if (ps.length) indicates = true; }
if (!indicates) fail('PAGE_TEST_FAILED', 'part test result does not indicate passed parts');
const genEntries = entriesOf(genRaw);
const usablePaths: string[] = [];
const usableIds: string[][] = [];
for (const e of genEntries) { if (passedOf(e) === false) continue; const ps = pathsOf(e); const ids = idsOf(e); let eff: string | undefined = ps[0]; if (!eff) { eff = ids.find((v) => v.includes('/') || v.includes('.')); } if (!eff) continue; if (!usablePaths.includes(eff)) { usablePaths.push(eff); usableIds.push(ids.includes(eff) ? ids : [eff, ...ids]); } }
if (!usablePaths.length) fail('PAGE_TEST_FAILED', 'no generated parts to land');
const testIds: string[] = [];
for (const e of testEntries) for (const id of idsOf(e)) if (!testIds.includes(id)) testIds.push(id);
let landedPaths: string[] = [];
if (testIds.length) { const normSet = new Set<string>(); const baseSet = new Set<string>(); for (const id of testIds) { normSet.add(norm(id)); baseSet.add(baseName(id)); } for (let i = 0; i < usablePaths.length; i++) { const cur = usablePaths[i]; if (!cur) continue; const ids = usableIds[i] || []; const hit = ids.some((id) => normSet.has(norm(id)) || baseSet.has(baseName(id))); if (hit && !landedPaths.includes(cur)) landedPaths.push(cur); } if (!landedPaths.length) fail('PAGE_TEST_FAILED', 'no passed generated parts to land'); } else { for (const p of usablePaths) if (!landedPaths.includes(p)) landedPaths.push(p); }
if (!branch) { if (testRec) branch = firstTxt(testRec, ['branch', 'buildBranch', 'targetBranch']); if (!branch) { const gr = recOf(genRaw); if (gr) branch = firstTxt(gr, ['branch', 'buildBranch', 'targetBranch']); } }
const branchName: string = branch ? branch : 'build';
if (!registryPaths.length) registryPaths = landedPaths.slice();
if (typeof deps['git-commit'] !== 'function' || typeof deps['git-push-build-branch'] !== 'function' || typeof deps['registry-git-push'] !== 'function') fail('HOST_UNAVAILABLE', 'host tools are unavailable');
let commitReply: Record<string, unknown> = {};
try { commitReply = await deps['git-commit']('commit', { paths: landedPaths.slice(), message: 'Land wave parts: ' + landedPaths.join(', ') }); } catch (err) { rethrow(err, 'HOST_UNAVAILABLE', 'git commit failed'); }
if (!isRec(commitReply)) fail('HOST_UNAVAILABLE', 'git commit failed');
const commit = txt(commitReply['commit']);
if (!commit) fail('HOST_UNAVAILABLE', 'git commit failed');
const pushRequest: Record<string, unknown> = { branch: branchName };
if (remote) pushRequest['remote'] = remote;
let pushReply: Record<string, unknown> = {};
try { pushReply = await deps['git-push-build-branch']('push', pushRequest); } catch (err) { rethrow(err, 'PUSH_REJECTED', 'build branch push rejected'); }
if (!isRec(pushReply) || pushReply['ok'] !== true) fail('PUSH_REJECTED', 'build branch push rejected');
const pushedBranch: string = txt(pushReply['branch']) || branchName;
let registryReply: Record<string, unknown> = {};
try { registryReply = await deps['registry-git-push']('push', { paths: registryPaths.slice(), message: 'Mark landed wave parts EXISTING: ' + landedPaths.join(', ') }); } catch (err) { rethrow(err, 'REGISTRY_SETTLE_FAILED', 'registry settle failed'); }
if (!isRec(registryReply) || registryReply['ok'] !== true) fail('REGISTRY_SETTLE_FAILED', 'registry settle failed');
const registryCommit = txt(registryReply['commit']);
if (!registryCommit) fail('REGISTRY_SETTLE_FAILED', 'registry settle failed');
return { 'landed-parts': { branch: pushedBranch, commit: commit, registryCommit: registryCommit, status: 'EXISTING', parts: landedPaths.map((path) => ({ path: path, status: 'EXISTING', branch: pushedBranch, commit: commit })) } };
}