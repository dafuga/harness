type Deps = { 'read-target-files': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'run-baseline-command': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> };
type DiffItem = { path: string; baseline: unknown; target: unknown };
const ALLOWED: string[] = ['TARGET_LOAD_FAILED', 'CONTRACT_VALIDATION_FAILED', 'SEAM_CHECK_FAILED', 'BASELINE_COMPARE_FAILED', 'BUDGET_CAP_EXCEEDED', 'MOCK_GUARD_VIOLATION', 'DIAGNOSIS_FAILED', 'TEST_FAILED'];
function makeError(code: string, message: string): Error & { code: string } {
const err = new Error(message) as Error & { code: string };
err.code = code;
return err;
}
function isRecord(value: unknown): value is Record<string, unknown> {
return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function wrapError(err: unknown, fallback: string, message: string): Error & { code: string } {
if (err instanceof Error) {
const code = (err as Error & { code?: unknown }).code;
if (typeof code === 'string' && ALLOWED.indexOf(code) >= 0) { return err as Error & { code: string }; }
const detail = err.message ? ': ' + err.message : '';
return makeError(fallback, message + detail);
}
return makeError(fallback, message);
}
function hasValue(value: unknown): boolean {
if (value === undefined || value === null) { return false; }
if (typeof value === 'string') { return value.trim().length > 0; }
if (Array.isArray(value)) { return value.length > 0; }
return true;
}
function parseText(text: string): unknown {
const trimmed = text.trim();
if (trimmed.length === 0) { return text; }
const first = trimmed.charAt(0);
if (first === '{' || first === '[') { try { return JSON.parse(trimmed); } catch { return text; } }
return text;
}
function looksLikePath(text: string): boolean {
const trimmed = text.trim();
if (trimmed.length === 0 || trimmed.length > 400) { return false; }
if (trimmed.indexOf(' ') >= 0) { return false; }
if (trimmed.charAt(0) === '{' || trimmed.charAt(0) === '[') { return false; }
const lower = trimmed.toLowerCase();
if (lower.endsWith('.json') || lower.endsWith('.txt') || lower.endsWith('.md') || lower.endsWith('.yaml') || lower.endsWith('.yml') || lower.endsWith('.xml') || lower.endsWith('.csv')) { return true; }
return trimmed.indexOf('/') >= 0;
}
async function readPath(deps: Deps, path: string, fallback: string): Promise<unknown> {
let result: Record<string, unknown>;
try {
const reader = deps['read-target-files'];
result = await reader('read', { path: path });
} catch (err) {
throw wrapError(err, fallback, 'Failed to read file: ' + path);
}
if (!isRecord(result) || !('content' in result)) { throw makeError(fallback, 'Missing content for file: ' + path); }
const content = result.content;
if (typeof content === 'string') { return parseText(content); }
return content;
}
function refuseOutsidePaths(value: unknown): void {
const paths: string[] = [];
if (typeof value === 'string') { if (looksLikePath(value)) { paths.push(value); } }
else if (Array.isArray(value)) { if (value.every((item) => typeof item === 'string' && looksLikePath(item))) { paths.push(...(value as string[])); } }
else if (isRecord(value) && Object.keys(value).length === 1 && typeof value.path === 'string') { paths.push(value.path); }
for (const item of paths) {
const path = item.trim();
if (/^([\\/]|[A-Za-z]:)/.test(path) || path.split(/[\\/]/).includes('..')) { throw makeError('CONTRACT_VALIDATION_FAILED', 'Path must stay inside the run folder: ' + path); }
}
}
async function loadValue(value: unknown, deps: Deps, fallback: string): Promise<unknown> {
if (typeof value === 'string') {
const trimmed = value.trim();
if (trimmed.length === 0) { throw makeError('CONTRACT_VALIDATION_FAILED', 'Empty string value is not valid'); }
const first = trimmed.charAt(0);
if (first === '{' || first === '[') { try { return JSON.parse(trimmed); } catch { return value; } }
if (looksLikePath(trimmed)) { return readPath(deps, trimmed, fallback); }
return value;
}
if (Array.isArray(value)) {
if (value.length === 0) { throw makeError('CONTRACT_VALIDATION_FAILED', 'Empty array value is not valid'); }
let allPaths = true;
for (const item of value) { if (typeof item !== 'string' || !looksLikePath(item)) { allPaths = false; break; } }
if (allPaths) {
const loaded: unknown[] = [];
for (const item of value) { loaded.push(await readPath(deps, (item as string).trim(), fallback)); }
return loaded;
}
return value;
}
if (isRecord(value)) {
const keys = Object.keys(value);
if (keys.length === 1 && keys[0] === 'path' && typeof value.path === 'string') {
const p = (value.path as string).trim();
if (p.length === 0) { throw makeError('CONTRACT_VALIDATION_FAILED', 'Path value must not be empty'); }
return readPath(deps, p, fallback);
}
return value;
}
if (typeof value === 'number' || typeof value === 'boolean') { return value; }
throw makeError('CONTRACT_VALIDATION_FAILED', 'Unsupported value shape');
}
async function runCommand(value: unknown, deps: Deps): Promise<unknown> {
let command = '';
let cwd: string | undefined = undefined;
if (typeof value === 'string') {
if (value.trim().length === 0) { throw makeError('CONTRACT_VALIDATION_FAILED', 'compareCommand must not be empty'); }
command = value;
} else if (isRecord(value)) {
if (typeof value.command !== 'string' || value.command.trim().length === 0) { throw makeError('CONTRACT_VALIDATION_FAILED', 'compareCommand must include a non-empty command'); }
command = value.command;
if (value.cwd !== undefined) {
if (typeof value.cwd !== 'string' || value.cwd.trim().length === 0) { throw makeError('CONTRACT_VALIDATION_FAILED', 'compareCommand cwd must be a non-empty string'); }
cwd = value.cwd;
}
} else {
throw makeError('CONTRACT_VALIDATION_FAILED', 'compareCommand must be a string or an object with a command');
}
let result: Record<string, unknown>;
try {
const runner = deps['run-baseline-command'];
if (cwd === undefined) { result = await runner('run', { command: command }); } else { result = await runner('run', { command: command, cwd: cwd }); }
} catch (err) {
throw wrapError(err, 'BASELINE_COMPARE_FAILED', 'Baseline command failed');
}
if (!isRecord(result)) { throw makeError('BASELINE_COMPARE_FAILED', 'Baseline command returned an invalid result'); }
if (result.ok === false) { throw makeError('BASELINE_COMPARE_FAILED', 'Baseline command reported failure'); }
if (!('stdout' in result) || result.stdout === undefined) { throw makeError('BASELINE_COMPARE_FAILED', 'Baseline command result is missing stdout'); }
const stdout = result.stdout;
if (typeof stdout === 'string') { return parseText(stdout); }
return stdout;
}
function computeDiff(baseline: unknown, target: unknown, path: string, out: DiffItem[]): void {
if (Array.isArray(baseline) && Array.isArray(target)) {
const length = baseline.length > target.length ? baseline.length : target.length;
for (let i = 0; i < length; i++) {
const childPath = path + '[' + i + ']';
if (i >= baseline.length) { out.push({ path: childPath, baseline: null, target: target[i] }); }
else if (i >= target.length) { out.push({ path: childPath, baseline: baseline[i], target: null }); }
else { computeDiff(baseline[i], target[i], childPath, out); }
}
return;
}
if (isRecord(baseline) && isRecord(target)) {
const keys: string[] = [];
for (const key of Object.keys(baseline)) { if (keys.indexOf(key) < 0) { keys.push(key); } }
for (const key of Object.keys(target)) { if (keys.indexOf(key) < 0) { keys.push(key); } }
for (const key of keys) {
const childPath = path + '.' + key;
const inBaseline = Object.prototype.hasOwnProperty.call(baseline, key);
const inTarget = Object.prototype.hasOwnProperty.call(target, key);
if (!inBaseline) { out.push({ path: childPath, baseline: null, target: target[key] }); }
else if (!inTarget) { out.push({ path: childPath, baseline: baseline[key], target: null }); }
else { computeDiff(baseline[key], target[key], childPath, out); }
}
return;
}
if (baseline !== target) {
if (typeof baseline === 'number' && typeof target === 'number' && isNaN(baseline) && isNaN(target)) { return; }
out.push({ path: path, baseline: baseline, target: target });
}
}
export async function executeRunBaselineCompare(input: Record<string, unknown>, deps: { 'read-target-files': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'run-baseline-command': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
if (!isRecord(input)) { throw makeError('CONTRACT_VALIDATION_FAILED', 'Input must be an object'); }
if (!hasValue(input.targetOutputs)) { throw makeError('CONTRACT_VALIDATION_FAILED', 'targetOutputs is required'); }
const hasBaseline = hasValue(input.baselineOutput);
const hasCompare = hasValue(input.compareCommand);
if (hasCompare) {
const cmp = input.compareCommand;
if (typeof cmp === 'string') {
if (cmp.trim().length === 0) { throw makeError('CONTRACT_VALIDATION_FAILED', 'compareCommand must not be empty'); }
} else if (isRecord(cmp)) {
if (typeof cmp.command !== 'string' || cmp.command.trim().length === 0) { throw makeError('CONTRACT_VALIDATION_FAILED', 'compareCommand must include a non-empty command'); }
if (cmp.cwd !== undefined && (typeof cmp.cwd !== 'string' || cmp.cwd.trim().length === 0)) { throw makeError('CONTRACT_VALIDATION_FAILED', 'compareCommand cwd must be a non-empty string'); }
} else {
throw makeError('CONTRACT_VALIDATION_FAILED', 'compareCommand must be a string or an object with a command');
}
}
if (!hasBaseline && !hasCompare) { return { baselineDiff: { skipped: true, differences: [] }, baselinePassed: true }; }
refuseOutsidePaths(input.targetOutputs);
refuseOutsidePaths(input.baselineOutput);
const targetResult = await loadValue(input.targetOutputs, deps, 'TARGET_LOAD_FAILED');
if (hasBaseline) {
const baselineResult = await loadValue(input.baselineOutput, deps, 'BASELINE_COMPARE_FAILED');
const differences: DiffItem[] = [];
computeDiff(baselineResult, targetResult, '$', differences);
return { baselineDiff: { skipped: false, differences: differences }, baselinePassed: differences.length === 0 };
}
const commandResult = await runCommand(input.compareCommand, deps);
const differences: DiffItem[] = [];
computeDiff(commandResult, targetResult, '$', differences);
return { baselineDiff: { skipped: false, differences: differences }, baselinePassed: differences.length === 0 };
}