export async function executePublishDesign(input: Record<string, unknown>, deps: { git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
function makeError(code: string, message: string): Error {
const err = new Error(message) as Error & { code: string };
err.code = code;
return err;
}
function codeOf(err: unknown): string {
if (err && typeof err === 'object' && 'code' in err) {
const value = (err as { code?: unknown }).code;
return typeof value === 'string' ? value : '';
}
return '';
}
function isRecord(value: unknown): value is Record<string, unknown> {
return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function asString(value: unknown): string {
return typeof value === 'string' ? value : '';
}
function norm(value: unknown): string {
return asString(value).toLowerCase().trim();
}
if (!isRecord(input)) {
throw makeError('INVALID_REQUEST', 'input is required');
}
const runJson = input['run-json'];
const artboards = input['revised-artboards'];
const html = input['revised-html'];
if (!isRecord(runJson)) {
throw makeError('INVALID_REQUEST', 'run-json is required');
}
if (!Array.isArray(artboards) || artboards.length === 0) {
throw makeError('INVALID_REQUEST', 'revised-artboards is required');
}
if (html === undefined || html === null) {
throw makeError('INVALID_REQUEST', 'revised-html is required');
}
const canvas = asString(runJson['canvas']) || asString(runJson['canvasId']) || asString(runJson['id']);
if (!canvas) {
throw makeError('INVALID_REQUEST', 'run-json canvas is required');
}
const runId = asString(runJson['id']) || canvas;
const trackerItem = asString(runJson['trackerItem']) || asString(runJson['tracker-item']) || asString(runJson['item']) || runId;
const artboardPaths: string[] = [];
for (const entry of artboards) {
if (typeof entry === 'string' && entry.trim()) {
artboardPaths.push(entry);
} else if (isRecord(entry)) {
const path = asString(entry['path']) || asString(entry['file']);
if (path) artboardPaths.push(path);
}
}
if (artboardPaths.length === 0) {
throw makeError('INVALID_REQUEST', 'revised-artboards paths are required');
}
let htmlPath = '';
let htmlContent = '';
if (typeof html === 'string') {
if (html.trim().startsWith('<')) {
htmlContent = html;
} else {
htmlPath = html;
}
} else if (isRecord(html)) {
htmlPath = asString(html['path']);
htmlContent = asString(html['content']);
}
if (!htmlPath && !htmlContent) {
throw makeError('INVALID_REQUEST', 'revised-html path or content is required');
}
if (!htmlPath) {
htmlPath = 'design/' + canvas + '/index.html';
}
const paths: string[] = [];
for (const path of [...artboardPaths, htmlPath]) {
if (!paths.includes(path)) paths.push(path);
}
const runPath = asString(runJson['runPath']) || asString(runJson['path']);
if (runPath && !paths.includes(runPath)) paths.push(runPath);
const status = norm(runJson['status']);
const selfCheck = norm(runJson['selfCheck']);
const preflight = norm(runJson['preflight']);
const budgetStatus = norm(runJson['budgetStatus']);
let budgetRecordHit = false;
if (isRecord(runJson['budget'])) {
const budget = runJson['budget'];
const budgetInnerStatus = norm(budget['status']);
budgetRecordHit = budget['capHit'] === true || budget['budgetCapHit'] === true || budgetInnerStatus === 'cap-hit' || budgetInnerStatus === 'budget_cap_hit';
}
const budgetCapHit = runJson['budgetCapHit'] === true || budgetRecordHit || budgetStatus === 'cap-hit' || budgetStatus === 'budget_cap_hit' || budgetStatus === 'hit' || status === 'budget_cap_hit' || status === 'budget-cap-hit';
const preflightFailed = preflight === 'failed' || preflight === 'fail' || status === 'preflight_failed' || status === 'preflight-failed';
const selfCheckNotClean = selfCheck === 'not-clean' || selfCheck === 'not_clean' || selfCheck === 'failed' || selfCheck === 'dirty' || status === 'self_check_not_clean' || status === 'self-check-not-clean';
const genericFailed = status === 'fail' || status === 'failed' || status === 'error';
async function writeTracker(body: string): Promise<void> {
await deps.tracker('write', { item: trackerItem, body });
}
async function failBeforePublish(code: string, body: string): Promise<never> {
try {
await writeTracker(body);
} catch {
// secondary tracker failure does not replace the primary refusal
}
throw makeError(code, body);
}
if (budgetCapHit) {
await failBeforePublish('BUDGET_CAP_HIT', 'Budget cap hit for run ' + runId + ' canvas ' + canvas + '. Flagging budget choices for human review before publishing. No design was committed or pushed.');
}
if (preflightFailed) {
await failBeforePublish('PREFLIGHT_FAILED', 'Preflight failed for run ' + runId + ' canvas ' + canvas + '. failurePolicy: stop. No design was published. Failure item opened for review.');
}
if (selfCheckNotClean) {
await failBeforePublish('SELF_CHECK_NOT_CLEAN', 'Publish failed for run ' + runId + ' canvas ' + canvas + ': self-check not clean. failurePolicy: stop. No design was published. Failure item opened for review.');
}
if (genericFailed) {
await failBeforePublish('PUBLISH_FAILED', 'Publish failed for run ' + runId + ' canvas ' + canvas + ': run status is ' + status + '. failurePolicy: stop. No design was published. Failure item opened for review.');
}
let commit = '';
let ref = '';
let trackerAttempted = false;
try {
const commitResult = await deps.git('commit', { paths, message: 'Publish design ' + canvas + ' for ' + runId });
commit = asString(commitResult['commit']);
if (!commit) {
throw makeError('PUBLISH_FAILED', 'git commit did not return a commit');
}
ref = 'design/' + canvas + '-' + commit;
const pushResult = await deps.git('push', { ref, remote: 'origin' });
if (pushResult['ok'] === false) {
throw makeError('PUBLISH_FAILED', 'git push failed for ' + ref);
}
trackerAttempted = true;
const body = 'Published design ' + ref + ' commit ' + commit + ' for canvas ' + canvas + ' run ' + runId + '. Attached design: ' + htmlPath + '. Artboards: ' + artboardPaths.join(', ') + '. Pushed ' + ref + ' to origin. Human review requested: please review the attached published design and flag human review.';
const trackerResult = await deps.tracker('write', { item: trackerItem, body });
if (trackerResult['ok'] === false) {
throw makeError('PUBLISH_FAILED', 'tracker write failed for ' + trackerItem);
}
} catch (err) {
const code = codeOf(err);
if (code === 'PAID_CALL_REFUSED_IN_MOCK') {
throw err;
}
if (!trackerAttempted) {
const isBudget = code === 'BUDGET_CAP_HIT';
const failureBody = isBudget ? 'Budget cap hit for run ' + runId + ' canvas ' + canvas + '. Flagging budget choices for human review before publishing. No design was committed or pushed.' : 'Publish failed for run ' + runId + ' canvas ' + canvas + '. failurePolicy: stop. No design was published. Failure item opened for review. Error: ' + (err instanceof Error ? err.message : (code || 'PUBLISH_FAILED'));
try {
await deps.tracker('write', { item: trackerItem, body: failureBody });
} catch {
// secondary tracker failure does not replace the primary failure
}
}
const allowed = ['INVALID_REQUEST', 'PREFLIGHT_FAILED', 'BUDGET_CAP_HIT', 'SELF_CHECK_NOT_CLEAN', 'PUBLISH_FAILED'];
if (allowed.includes(code)) {
throw err;
}
throw makeError('PUBLISH_FAILED', err instanceof Error ? err.message : 'publish failed');
}
return { 'published-design': ref, 'published-commit': commit };
}