// SaveRunJson builds the run.json payload locally, ahead of tracker or git side effects, so finished paid design work stays intact if a later step stops.
function makeError(code: string, message: string): Error & { code: string } {
const error = new Error(message) as Error & { code: string };
error.code = code;
return error;
}
function isPlainObject(value: unknown): value is Record<string, unknown> {
return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function statusVerdict(value: unknown): boolean | undefined {
if (typeof value === 'boolean') {
return value;
}
if (typeof value !== 'string') {
return undefined;
}
const normalized = value.trim().toLowerCase().replace(/_/g, '-');
if (normalized.length === 0) {
return undefined;
}
if (
normalized.includes('not-clean') ||
normalized.includes('unclean') ||
normalized.includes('fail') ||
normalized === 'dirty' ||
normalized === 'blocked' ||
normalized === 'error' ||
normalized.startsWith('error')
) {
return false;
}
if (
normalized === 'clean' ||
normalized === 'ok' ||
normalized === 'ready' ||
normalized === 'complete' ||
normalized === 'completed' ||
normalized === 'success' ||
normalized === 'successful' ||
normalized.startsWith('pass')
) {
return true;
}
return undefined;
}
function assertCleanReportObject(report: Record<string, unknown>): void {
const booleanKeys = ['clean', 'isClean', 'is-clean', 'ok', 'passed', 'pass', 'success', 'successful'];
for (const key of booleanKeys) {
if (report[key] === false) {
throw makeError('SELF_CHECK_NOT_CLEAN', 'self-check-report shows ' + key + ' is false');
}
}
const statusKeys = ['status', 'state', 'result', 'verdict', 'outcome', 'health'];
for (const key of statusKeys) {
if (statusVerdict(report[key]) === false) {
throw makeError('SELF_CHECK_NOT_CLEAN', 'self-check-report status is not clean');
}
}
for (const key of booleanKeys) {
if (report[key] === true) {
return;
}
}
for (const key of statusKeys) {
if (statusVerdict(report[key]) === true) {
return;
}
}
const blockingKeys = ['errors', 'failures', 'blockingIssues', 'blocking-issues'];
for (const key of blockingKeys) {
const value = report[key];
if (Array.isArray(value) && value.length > 0) {
throw makeError('SELF_CHECK_NOT_CLEAN', 'self-check-report lists blocking errors');
}
}
}
function assertCleanReport(report: unknown): void {
if (typeof report === 'boolean') {
if (!report) {
throw makeError('SELF_CHECK_NOT_CLEAN', 'self-check-report is false');
}
return;
}
if (typeof report === 'string') {
const trimmed = report.trim();
if (trimmed.length === 0) {
throw makeError('INVALID_REQUEST', 'self-check-report must not be empty');
}
const verdict = statusVerdict(trimmed);
if (verdict === false) {
throw makeError('SELF_CHECK_NOT_CLEAN', 'self-check-report is not clean');
}
if (verdict === true) {
return;
}
let parsed: unknown = undefined;
let parsedOk = false;
try {
parsed = JSON.parse(trimmed);
parsedOk = true;
} catch {
parsedOk = false;
}
if (parsedOk && isPlainObject(parsed)) {
assertCleanReportObject(parsed);
return;
}
if (parsedOk && Array.isArray(parsed)) {
assertCleanReport(parsed);
return;
}
const lower = trimmed.toLowerCase();
if (lower.includes('not clean') || lower.includes('fail') || lower.includes('error')) {
throw makeError('SELF_CHECK_NOT_CLEAN', 'self-check-report wording shows a failure');
}
return;
}
if (Array.isArray(report)) {
if (report.length === 0) {
throw makeError('INVALID_REQUEST', 'self-check-report must not be empty');
}
for (const entry of report) {
if (entry === null || entry === undefined) {
throw makeError('INVALID_REQUEST', 'self-check-report contains an empty entry');
}
if (isPlainObject(entry)) {
assertCleanReportObject(entry);
} else if (typeof entry === 'string' || typeof entry === 'boolean') {
assertCleanReport(entry);
}
}
return;
}
if (isPlainObject(report)) {
if (Object.keys(report).length === 0) {
throw makeError('INVALID_REQUEST', 'self-check-report must not be empty');
}
assertCleanReportObject(report);
return;
}
throw makeError('INVALID_REQUEST', 'self-check-report must be an object, string, or list');
}
function assertArtboardCollection(field: string, value: unknown): void {
if (typeof value === 'string') {
if (value.trim().length === 0) {
throw makeError('INVALID_REQUEST', field + ' must not be empty');
}
return;
}
if (Array.isArray(value)) {
if (value.length === 0) {
throw makeError('INVALID_REQUEST', field + ' must not be empty');
}
for (const entry of value) {
if (entry === null || entry === undefined) {
throw makeError('INVALID_REQUEST', field + ' contains an empty entry');
}
if (typeof entry === 'string' && entry.trim().length === 0) {
throw makeError('INVALID_REQUEST', field + ' contains an empty entry');
}
if (isPlainObject(entry) && Object.keys(entry).length === 0) {
throw makeError('INVALID_REQUEST', field + ' contains an empty entry');
}
}
return;
}
if (isPlainObject(value) && Object.keys(value).length > 0) {
return;
}
throw makeError('INVALID_REQUEST', field + ' must be a non-empty list or object');
}
function assertOptionalGuards(input: Record<string, unknown>): void {
const preflight: unknown = input['preflight-report'] ?? input['preflightReport'] ?? input['preflight'];
if (isPlainObject(preflight)) {
if (
preflight['clean'] === false ||
preflight['ok'] === false ||
preflight['passed'] === false ||
statusVerdict(preflight['status']) === false
) {
throw makeError('PREFLIGHT_FAILED', 'preflight check failed');
}
} else if (statusVerdict(preflight) === false) {
throw makeError('PREFLIGHT_FAILED', 'preflight check failed');
}
const budgetCap: unknown = input['budget-cap-usd'] ?? input['budgetCapUsd'] ?? input['budget-cap'] ?? input['budgetCap'];
const estimatedCost: unknown = input['estimated-cost-usd'] ?? input['estimatedCostUsd'] ?? input['estimated-cost'] ?? input['estimatedCost'];
if (
typeof budgetCap === 'number' &&
typeof estimatedCost === 'number' &&
Number.isFinite(budgetCap) &&
Number.isFinite(estimatedCost) &&
estimatedCost > budgetCap
) {
throw makeError('BUDGET_CAP_HIT', 'estimated cost is above the budget cap');
}
const mockFlag = input['mock'] === true || input['mock-mode'] === true || input['mockMode'] === true;
const paidFlag = input['paid-call'] === true || input['paidCall'] === true;
if (mockFlag && paidFlag) {
throw makeError('PAID_CALL_REFUSED_IN_MOCK', 'paid call refused in mock mode');
}
if (input['publish-failed'] === true || input['publishFailed'] === true) {
throw makeError('PUBLISH_FAILED', 'publish step already failed');
}
}
export async function executeSaveRunJson(input: Record<string, unknown>): Promise<Record<string, unknown>> {
if (!isPlainObject(input)) {
throw makeError('INVALID_REQUEST', 'input must be an object');
}
const mandatory = ['self-check-report', 'rendered-artboards', 'revised-artboards', 'revised-html'];
for (const field of mandatory) {
if (!(field in input) || input[field] === undefined || input[field] === null) {
throw makeError('INVALID_REQUEST', 'missing ' + field);
}
}
assertOptionalGuards(input);
const revisedHtml: unknown = input['revised-html'];
if (typeof revisedHtml !== 'string' || revisedHtml.trim().length === 0) {
throw makeError('INVALID_REQUEST', 'revised-html must be a non-empty string');
}
assertArtboardCollection('rendered-artboards', input['rendered-artboards']);
assertArtboardCollection('revised-artboards', input['revised-artboards']);
assertCleanReport(input['self-check-report']);
let snapshotText = '';
try {
snapshotText = JSON.stringify({
'self-check-report': input['self-check-report'],
'rendered-artboards': input['rendered-artboards'],
'revised-artboards': input['revised-artboards'],
'revised-html': input['revised-html']
});
} catch {
throw makeError('INVALID_REQUEST', 'inputs must be JSON serializable so run.json can be saved');
}
const snapshot = JSON.parse(snapshotText) as Record<string, unknown>;
const runJson: Record<string, unknown> = {
fileName: 'run.json',
version: 1,
savedBeforeTrackerOrGit: true,
'self-check-report': snapshot['self-check-report'],
'rendered-artboards': snapshot['rendered-artboards'],
'revised-artboards': snapshot['revised-artboards'],
'revised-html': snapshot['revised-html']
};
return { 'run-json': runJson };
}
