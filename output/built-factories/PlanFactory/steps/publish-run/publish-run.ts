export async function executePublishRun(input: Record<string, unknown>, deps: { 'git-commit-local': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
function fail(code: string, message: string): never { const e = new Error(message) as Error & { code: string }; e.code = code; throw e; }
if (!input || typeof input !== 'object' || Array.isArray(input)) fail('INVALID_INPUTS', 'input must be an object');
const needed = ['plan.txt', 'plan.md', 'final-check-report', 'mock-flag'];
for (const key of needed) { if (input[key] === undefined || input[key] === null) fail('INVALID_INPUTS', 'missing input: ' + key); }
function boolVal(v: unknown): boolean | undefined { if (typeof v === 'boolean') return v; if (typeof v === 'string') { const s = v.trim().toLowerCase(); if (s === 'true' || s === '1' || s === 'yes') return true; if (s === 'false' || s === '0' || s === 'no') return false; } if (typeof v === 'number') { if (v === 1) return true; if (v === 0) return false; } return undefined; }
function pickBool(o: Record<string, unknown>, keys: string[]): boolean | undefined { for (const k of keys) { if (k in o) { const b = boolVal(o[k]); if (b !== undefined) return b; } } return undefined; }
function resolvePath(value: unknown, fallback: string): string { if (typeof value === 'string') { const t = value.trim(); if (!t) fail('INVALID_INPUTS', 'empty input: ' + fallback); if (!t.includes(' ') && t.length <= 200) return t; return fallback; } if (value && typeof value === 'object') { const o = value as Record<string, unknown>; const p = o['path'] ?? o['file'] ?? o['name'] ?? o['filename']; if (typeof p === 'string' && p.trim()) return p.trim(); const c = o['content'] ?? o['text'] ?? o['body']; if (typeof c === 'string' && c.trim()) return fallback; } return fail('INVALID_INPUTS', 'invalid input: ' + fallback); }
const planTxtPath = resolvePath(input['plan.txt'], 'plan.txt');
const planMdPath = resolvePath(input['plan.md'], 'plan.md');
const mockFlag = boolVal(input['mock-flag']);
if (mockFlag === undefined) fail('INVALID_INPUTS', 'invalid mock-flag');
if (mockFlag) return { 'plan-commit': '0000000000000000000000000000000000000000' };
const rawReport = input['final-check-report'];
let reportObj: Record<string, unknown> | null = null;
let reportText = '';
if (typeof rawReport === 'string') { const t = rawReport.trim(); if (!t) fail('INVALID_INPUTS', 'empty final-check-report'); reportText = t.toLowerCase(); if (t.startsWith('{')) { try { const parsed: unknown = JSON.parse(t); if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) reportObj = parsed as Record<string, unknown>; } catch (err) { reportObj = null; } } } else if (rawReport && typeof rawReport === 'object' && !Array.isArray(rawReport)) { reportObj = rawReport as Record<string, unknown>; if (Object.keys(reportObj).length === 0) fail('INVALID_INPUTS', 'empty final-check-report'); } else { fail('INVALID_INPUTS', 'invalid final-check-report'); }
let budgetExceeded = false;
let designApproved: boolean | undefined = undefined;
let validationPassed: boolean | undefined = undefined;
if (reportObj) { const b = pickBool(reportObj, ['budgetCapReached', 'budgetExceeded', 'budgetCapExceeded', 'overBudget']); if (b !== undefined) budgetExceeded = b; designApproved = pickBool(reportObj, ['designApproved', 'approved', 'isApproved', 'approvalGranted']); validationPassed = pickBool(reportObj, ['validationPassed', 'validated', 'validationOk', 'isValid', 'valid', 'checkPassed', 'finalCheckPassed', 'passed']); const statusRaw = reportObj['status'] ?? reportObj['verdict'] ?? reportObj['result'] ?? reportObj['outcome'] ?? reportObj['decision']; if (typeof statusRaw === 'string') { const s = statusRaw.trim().toLowerCase(); if (s.includes('budget') && (s.includes('cap') || s.includes('exceed') || s.includes('reach'))) budgetExceeded = true; if (s.includes('not-approved') || s.includes('not approved') || s === 'rejected' || s === 'pending' || s.includes('awaiting approval')) { if (designApproved === undefined) designApproved = false; } else if (s === 'approved') { if (designApproved === undefined) designApproved = true; } if (s.includes('failed') || s === 'invalid') { if (validationPassed === undefined) validationPassed = false; } else if (s === 'passed' || s === 'pass' || s === 'ok' || s === 'valid' || s === 'success') { if (validationPassed === undefined) validationPassed = true; } } const issues = reportObj['issues'] ?? reportObj['errors']; if ((Array.isArray(issues) && issues.length > 0) || (typeof issues === 'number' && issues > 0)) validationPassed = false; } else if (reportText) { if (reportText.includes('budget') && (reportText.includes('cap') || reportText.includes('exceed') || reportText.includes('reach'))) budgetExceeded = true; if (reportText.includes('not approved') || reportText.includes('approval pending') || reportText.includes('awaiting approval') || reportText.includes('design rejected')) designApproved = false; if (reportText.includes('validation failed') || reportText.includes('check failed') || reportText.includes('failed')) validationPassed = false; }
if (budgetExceeded) fail('BUDGET_CAP_REACHED', 'budget cap reached for plan run');
if (designApproved === false) fail('DESIGN_NOT_APPROVED', 'design is not approved in final-check-report');
if (validationPassed === false) fail('VALIDATION_FAILED', 'final check validation failed');
const depsRecord = deps as unknown as Record<string, unknown>;
const candidate = depsRecord['git-commit-local'] ?? depsRecord['git'];
if (typeof candidate !== 'function') fail('LOCAL_WRITE_FAILED', 'git-commit-local adapter is unavailable');
const gitCommit = candidate as (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
let result: Record<string, unknown>;
try { result = await gitCommit('commit', { paths: [planTxtPath, planMdPath], message: 'planfactory: publish plan run' }); } catch (err) { const msg = err instanceof Error ? err.message : 'local git commit failed'; fail('LOCAL_WRITE_FAILED', 'local git commit failed: ' + msg); }
if (!result || typeof result !== 'object') fail('LOCAL_WRITE_FAILED', 'local git commit returned no result');
const commitRaw = result['commit'] ?? result['plan-commit'] ?? result['hash'];
if (typeof commitRaw === 'number') return { 'plan-commit': String(commitRaw) };
if (typeof commitRaw !== 'string' || !commitRaw.trim()) fail('LOCAL_WRITE_FAILED', 'local git commit returned no commit');
return { 'plan-commit': commitRaw.trim() };
}