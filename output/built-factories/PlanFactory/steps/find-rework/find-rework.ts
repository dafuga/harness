export async function executeFindRework(input: Record<string, unknown>, deps: { 'tracker-read': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
const NL = String.fromCharCode(10);
function fail(code: string, message: string): never {
const error = new Error(message) as Error & { code: string };
error.code = code;
throw error;
}
function isRecord(value: unknown): value is Record<string, unknown> {
return typeof value === 'object' && value !== null && Array.isArray(value) === false;
}
function textValue(value: unknown): string | undefined {
if (typeof value === 'string' && value.trim().length > 0) return value.trim();
if (typeof value === 'number' && Number.isFinite(value)) return String(value);
if (isRecord(value)) {
for (const key of ['id', 'item', 'name']) {
const found = textValue(value[key]);
if (found !== undefined) return found;
}
}
return undefined;
}
function findItem(container: Record<string, unknown>, depth: number): string | undefined {
for (const key of ['item', 'review-item', 'reviewItem', 'trackerItem', 'itemId', 'reviewItemId', 'trackerItemId', 'id']) {
const found = textValue(container[key]);
if (found !== undefined) return found;
}
if (depth < 2) {
for (const key of ['inputs', 'input', 'validated-inputs', 'validatedInputs']) {
const nested = container[key];
if (isRecord(nested)) {
const found = findItem(nested, depth + 1);
if (found !== undefined) return found;
}
}
}
return undefined;
}
function checkFlags(container: Record<string, unknown>, depth: number): void {
for (const key of ['designApproved', 'approved', 'design-approved']) {
if (container[key] === false) fail('DESIGN_NOT_APPROVED', 'Design is not approved.');
}
if (container['budgetCapReached'] === true || container['budget-cap-reached'] === true) fail('BUDGET_CAP_REACHED', 'Budget cap reached.');
if (depth < 2) {
const nested = container['inputs'];
if (isRecord(nested)) checkFlags(nested, depth + 1);
}
}
function isAlnum(ch: string): boolean {
const c = ch.charCodeAt(0);
return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
}
function extractFromText(content: string): string {
const lines = content.split(NL);
for (let i = 0; i < lines.length; i++) {
const lower = lines[i].toLowerCase();
if (!lower.includes('rework') || !lower.includes('feedback')) continue;
const parts: string[] = [];
let pos = lower.indexOf('feedback') + 8;
while (pos < lines[i].length && !isAlnum(lines[i].charAt(pos))) pos++;
const after = lines[i].slice(pos).trim();
if (after.length > 0) parts.push(after);
for (let j = i + 1; j < lines.length; j++) {
const trimmed = lines[j].trim();
if (trimmed.startsWith('#') || trimmed === '---') break;
parts.push(lines[j]);
}
return parts.join(NL).trim();
}
return '';
}
function extractFeedback(content: string): string {
const trimmed = content.trim();
if (trimmed.startsWith('{')) {
try {
const parsed: unknown = JSON.parse(trimmed);
if (isRecord(parsed)) {
for (const key of ['rework-feedback', 'reworkFeedback', 'feedback']) {
const value = parsed[key];
if (typeof value === 'string' && value.trim().length > 0) return value.trim();
}
const nested = parsed['content'];
if (typeof nested === 'string') return extractFromText(nested);
}
} catch {
return extractFromText(content);
}
}
return extractFromText(content);
}
if (!isRecord(input)) fail('INVALID_INPUTS', 'Input must contain validated-inputs.');
let raw: unknown = input['validated-inputs'];
if (raw === undefined) raw = input['validatedInputs'];
let item: string | undefined = undefined;
let container: Record<string, unknown> | undefined = undefined;
if (typeof raw === 'string') {
item = textValue(raw);
} else if (isRecord(raw)) {
container = raw;
item = findItem(raw, 0);
} else if (raw === undefined) {
container = input;
item = findItem(input, 0);
}
if (item === undefined) fail('INVALID_INPUTS', 'validated-inputs must contain a tracker item.');
const trackerRead = deps['tracker-read'];
if (typeof trackerRead !== 'function') fail('INVALID_INPUTS', 'tracker-read is required.');
let reply: Record<string, unknown> = {};
try {
reply = await trackerRead('read', { item });
} catch (err) {
const codeValue = (err as { code?: unknown } | null)?.code;
if (typeof codeValue === 'string' && codeValue.length > 0) {
if (err instanceof Error) throw err;
const replacement = new Error('tracker-read failed.') as Error & { code: string };
replacement.code = codeValue;
throw replacement;
}
fail('VALIDATION_FAILED', 'tracker-read failed.');
}
if (container !== undefined) checkFlags(container, 0);
if (!isRecord(reply)) fail('VALIDATION_FAILED', 'tracker-read must return an object.');
const content = reply['content'];
if (typeof content !== 'string' || content.trim().length === 0) fail('VALIDATION_FAILED', 'tracker-read must return non-empty content.');
return { 'review-item': content, 'rework-feedback': extractFeedback(content) };
}