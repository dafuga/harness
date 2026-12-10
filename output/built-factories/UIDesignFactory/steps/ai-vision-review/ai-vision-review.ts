function makeError(code: string, message: string): Error & { code: string } {
const err = new Error(message) as Error & { code: string };
err.code = code;
return err;
}
function normalized(value: unknown): string {
if (typeof value !== 'string') {
return '';
}
return value.trim().toLowerCase().split('_').join('-').split(' ').join('-');
}
function reportIsNotClean(report: unknown): boolean {
if (typeof report === 'string') {
const text = normalized(report);
return text === 'failed' || text === 'fail' || text === 'failure' || text === 'not-clean' || text === 'dirty' || text === 'self-check-not-clean' || text.includes('self-check-not-clean') || text.includes('status:failed') || text.includes('status:not-clean');
}
if (!report || typeof report !== 'object' || Array.isArray(report)) {
return false;
}
const item = report as Record<string, unknown>;
const statusKeys = ['status', 'overallStatus', 'verdict', 'result', 'outcome', 'state'];
for (const key of statusKeys) {
const value = normalized(item[key]);
if (value === 'failed' || value === 'fail' || value === 'failure' || value === 'not-clean' || value === 'dirty' || value === 'error' || value === 'rejected' || value === 'refused') {
return true;
}
}
if (item['passed'] === false || item['clean'] === false || item['isClean'] === false) {
return true;
}
const countKeys = ['criticalIssues', 'criticalCount', 'blockingIssues', 'criticalIssueCount'];
for (const key of countKeys) {
const value = item[key];
if (typeof value === 'number' && value > 0) {
return true;
}
}
const listKeys = ['issues', 'problems', 'findings', 'errors'];
for (const key of listKeys) {
const list = item[key];
if (!Array.isArray(list)) {
continue;
}
for (const entry of list) {
if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
const severity = normalized((entry as Record<string, unknown>)['severity']);
if (severity === 'critical' || severity === 'blocking' || severity === 'error') {
return true;
}
}
}
}
return false;
}
export async function executeAiVisionReview(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
if (!input || typeof input !== 'object' || Array.isArray(input)) {
throw makeError('INVALID_REQUEST', 'INVALID_REQUEST: input must be an object containing rendered-artboards and structural-problems');
}
const renderedArtboards = input['rendered-artboards'];
const structuralProblems = input['structural-problems'];
if (renderedArtboards === undefined || renderedArtboards === null) {
throw makeError('INVALID_REQUEST', 'INVALID_REQUEST: rendered-artboards must be present');
}
if (Array.isArray(renderedArtboards)) {
if (renderedArtboards.length === 0) {
throw makeError('INVALID_REQUEST', 'INVALID_REQUEST: rendered-artboards must contain at least one rendered artboard PNG');
}
for (const entry of renderedArtboards) {
if (entry === undefined || entry === null || (typeof entry === 'string' && entry.trim().length === 0) || typeof entry === 'number' || typeof entry === 'boolean') {
throw makeError('INVALID_REQUEST', 'INVALID_REQUEST: rendered-artboards entries must be artboard descriptors');
}
}
} else if (typeof renderedArtboards === 'string') {
if (renderedArtboards.trim().length === 0) {
throw makeError('INVALID_REQUEST', 'INVALID_REQUEST: rendered-artboards must not be empty');
}
} else if (typeof renderedArtboards === 'object') {
if (Object.keys(renderedArtboards).length === 0) {
throw makeError('INVALID_REQUEST', 'INVALID_REQUEST: rendered-artboards must not be empty');
}
} else {
throw makeError('INVALID_REQUEST', 'INVALID_REQUEST: rendered-artboards has an invalid type');
}
if (structuralProblems === undefined || structuralProblems === null) {
throw makeError('INVALID_REQUEST', 'INVALID_REQUEST: structural-problems must be present');
}
if (Array.isArray(structuralProblems)) {
for (const entry of structuralProblems) {
if (entry === undefined || entry === null || typeof entry === 'number' || typeof entry === 'boolean') {
throw makeError('INVALID_REQUEST', 'INVALID_REQUEST: structural-problems entries have an invalid type');
}
}
} else if (typeof structuralProblems === 'string') {
if (structuralProblems.trim().length === 0) {
throw makeError('INVALID_REQUEST', 'INVALID_REQUEST: structural-problems must not be an empty string');
}
} else if (typeof structuralProblems !== 'object') {
throw makeError('INVALID_REQUEST', 'INVALID_REQUEST: structural-problems has an invalid type');
}
const reply = await deps.model({
prompt: 'AI vision review of all rendered artboard PNGs as part of self-check. Review each rendered artboard for visual defects such as overlap, clipping, unreadable text, contrast problems, and misalignment, taking the known structural problems into account. Return a self-check-report stating whether the artboards are clean and listing any issues found per artboard.',
facts: {
'rendered-artboards': renderedArtboards,
'structural-problems': structuralProblems
}
});
if (!reply || typeof reply !== 'object' || Array.isArray(reply)) {
throw makeError('INVALID_REQUEST', 'INVALID_REQUEST: model reply must be an object containing self-check-report');
}
const topError = reply['error'];
if (typeof topError === 'string' && topError.trim().length > 0) {
const known = ['INVALID_REQUEST', 'PAID_CALL_REFUSED_IN_MOCK', 'PREFLIGHT_FAILED', 'BUDGET_CAP_HIT', 'SELF_CHECK_NOT_CLEAN'];
const code = known.includes(topError) ? topError : 'INVALID_REQUEST';
throw makeError(code, code + ': model reply reported an error: ' + topError);
}
if (reply['refused'] === true) {
throw makeError('PAID_CALL_REFUSED_IN_MOCK', 'PAID_CALL_REFUSED_IN_MOCK: model refused the vision review action');
}
if (!('self-check-report' in reply)) {
throw makeError('INVALID_REQUEST', 'INVALID_REQUEST: model reply must contain self-check-report');
}
const report = reply['self-check-report'];
if (report === undefined || report === null) {
throw makeError('INVALID_REQUEST', 'INVALID_REQUEST: self-check-report must be present');
}
if (typeof report === 'string' && report.trim().length === 0) {
throw makeError('INVALID_REQUEST', 'INVALID_REQUEST: self-check-report must not be empty');
}
if (Array.isArray(report) && report.length === 0) {
throw makeError('INVALID_REQUEST', 'INVALID_REQUEST: self-check-report must not be empty');
}
if (typeof report === 'object' && !Array.isArray(report) && Object.keys(report).length === 0) {
throw makeError('INVALID_REQUEST', 'INVALID_REQUEST: self-check-report must not be empty');
}
if (typeof report === 'number' || typeof report === 'boolean') {
throw makeError('INVALID_REQUEST', 'INVALID_REQUEST: self-check-report has an invalid type');
}
if (reportIsNotClean(report)) {
throw makeError('SELF_CHECK_NOT_CLEAN', 'SELF_CHECK_NOT_CLEAN: AI vision review found blocking visual issues');
}
return {
'self-check-report': report
};
}