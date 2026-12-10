const ALLOWED_CODES: string[] = ['TARGET_LOAD_FAILED', 'CONTRACT_VALIDATION_FAILED', 'SEAM_CHECK_FAILED', 'BASELINE_COMPARE_FAILED', 'BUDGET_CAP_EXCEEDED', 'MOCK_GUARD_VIOLATION', 'DIAGNOSIS_FAILED', 'TEST_FAILED'];
const PASS_WORDS: string[] = ['pass', 'passed', 'ok', 'success', 'successful', 'succeeded', 'match', 'matched', 'matches', 'matching', 'identical', 'same', 'no-diff', 'no_diff', 'nodiff', 'healthy', 'clean', 'clear', 'complete', 'completed', 'done', 'no-issue', 'no_issue', 'no-issues', 'no_issues', 'true'];
const FAIL_WORDS: string[] = ['fail', 'failed', 'failure', 'error', 'errored', 'mismatch', 'mismatched', 'diff', 'differ', 'differs', 'diverged', 'different', 'broken', 'invalid', 'not-ok', 'issue-found', 'issues-found'];
const FONT: Record<string, number[]> = {
A: [2, 5, 7, 5, 5],
B: [6, 5, 6, 5, 6],
C: [3, 4, 4, 4, 3],
D: [6, 5, 5, 5, 6],
E: [7, 4, 6, 4, 7],
F: [7, 4, 6, 4, 4],
G: [3, 4, 5, 5, 3],
H: [5, 5, 7, 5, 5],
I: [7, 2, 2, 2, 7],
J: [1, 1, 1, 5, 2],
K: [5, 6, 4, 6, 5],
L: [4, 4, 4, 4, 7],
M: [5, 7, 5, 5, 5],
N: [5, 7, 7, 7, 5],
O: [2, 5, 5, 5, 2],
P: [6, 5, 6, 4, 4],
Q: [2, 5, 5, 6, 3],
R: [6, 5, 6, 5, 5],
S: [3, 4, 2, 1, 6],
T: [7, 2, 2, 2, 2],
U: [5, 5, 5, 5, 7],
V: [5, 5, 5, 5, 2],
W: [5, 5, 5, 7, 5],
X: [5, 5, 2, 5, 5],
Y: [5, 5, 2, 2, 2],
Z: [7, 1, 2, 4, 7],
'0': [3, 5, 5, 5, 6],
'1': [2, 6, 2, 2, 7],
'2': [6, 1, 2, 4, 7],
'3': [6, 1, 2, 1, 6],
'4': [5, 5, 7, 1, 1],
'5': [7, 4, 6, 1, 6],
'6': [3, 4, 6, 5, 2],
'7': [7, 1, 2, 2, 2],
'8': [2, 5, 2, 5, 2],
'9': [2, 5, 3, 1, 6],
' ': [0, 0, 0, 0, 0],
'-': [0, 0, 7, 0, 0],
':': [0, 2, 0, 2, 0],
'/': [1, 1, 2, 4, 4],
'.': [0, 0, 0, 0, 2],
',': [0, 0, 0, 2, 4],
'$': [3, 6, 2, 3, 6],
'%': [5, 1, 2, 4, 5],
'(': [1, 2, 2, 2, 1],
')': [4, 2, 2, 2, 4],
'+': [0, 2, 7, 2, 0],
'=': [0, 7, 0, 7, 0],
'?': [6, 1, 2, 0, 2],
'!': [2, 2, 2, 0, 2],
'#': [5, 7, 5, 7, 5],
'*': [0, 2, 5, 2, 0],
'&': [2, 5, 2, 5, 3],
'<': [1, 2, 4, 2, 1],
'>': [4, 2, 1, 2, 4],
'_': [0, 0, 0, 0, 7]
};
type Drawing = { width: number; height: number; pixels: Uint8Array; palette: number[][]; lookup: Record<string, number> };
type RenderedSheet = { base64: string; width: number; height: number };
function makeError(code: string, message: string): Error & { code: string } {
const err = new Error(message) as Error & { code: string };
err.code = code;
return err;
}
function fail(code: string, message: string): never {
throw makeError(code, message);
}
function isRecord(value: unknown): value is Record<string, unknown> {
return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function pick(entry: Record<string, unknown>, keys: string[]): unknown {
for (let i = 0; i < keys.length; i++) {
const key = keys[i] || '';
const value = entry[key];
if (value !== undefined) {
return value;
}
}
return undefined;
}
function wordState(raw: unknown): boolean | undefined {
if (typeof raw === 'boolean') {
return raw;
}
if (typeof raw !== 'string') {
return undefined;
}
const word = raw.trim().toLowerCase();
if (PASS_WORDS.indexOf(word) >= 0) {
return true;
}
if (FAIL_WORDS.indexOf(word) >= 0) {
return false;
}
return undefined;
}
function stateOf(entry: Record<string, unknown>): boolean | undefined {
const keys: string[] = ['passed', 'pass', 'ok', 'success', 'succeeded', 'status', 'result', 'outcome', 'state', 'conclusion'];
for (let i = 0; i < keys.length; i++) {
const key = keys[i] || '';
const state = wordState(entry[key]);
if (state !== undefined) {
return state;
}
}
const errVal = entry['error'];
if (errVal !== undefined && errVal !== null && errVal !== false && errVal !== '') {
return false;
}
const errs = pick(entry, ['errors', 'failures']);
if (Array.isArray(errs) && errs.length > 0) {
return false;
}
return undefined;
}
function scanExplicit(entry: Record<string, unknown>, where: string): void {
if (entry['mockGuardViolation'] === true || entry['mockViolation'] === true || entry['guardViolation'] === true) {
fail('MOCK_GUARD_VIOLATION', where + ' reports a mock guard violation');
}
const keys: string[] = ['code', 'errorCode', 'failureCode', 'error'];
for (let i = 0; i < keys.length; i++) {
const key = keys[i] || '';
const value = entry[key];
if (value === 'MOCK_GUARD_VIOLATION') {
fail('MOCK_GUARD_VIOLATION', where + ' reports a mock guard violation');
}
if (value === 'TARGET_LOAD_FAILED') {
fail('TARGET_LOAD_FAILED', where + ' reports a target load failure');
}
}
}
function numField(entry: Record<string, unknown>, keys: string[], label: string): number | undefined {
const value = pick(entry, keys);
if (value === undefined) {
return undefined;
}
if (typeof value !== 'number' || !isFinite(value) || value < 0) {
fail('CONTRACT_VALIDATION_FAILED', label + ' must be a finite non-negative number');
}
return value;
}
function intField(entry: Record<string, unknown>, keys: string[], label: string): number | undefined {
const value = pick(entry, keys);
if (value === undefined) {
return undefined;
}
if (typeof value !== 'number' || !isFinite(value) || value < 0 || Math.floor(value) !== value) {
fail('CONTRACT_VALIDATION_FAILED', label + ' must be a finite non-negative integer');
}
return value;
}
function anyCountPositive(entry: Record<string, unknown>, keys: string[]): boolean {
for (let i = 0; i < keys.length; i++) {
const key = keys[i] || '';
const value = entry[key];
if (value === undefined) {
continue;
}
if (typeof value === 'number') {
if (!isFinite(value) || value < 0) {
fail('CONTRACT_VALIDATION_FAILED', 'count field ' + key + ' must be non-negative');
}
if (value > 0) {
return true;
}
} else if (Array.isArray(value) && value.length > 0) {
return true;
}
}
return false;
}
function roundMoney(value: number): number {
return Math.round(value * 1000000) / 1000000;
}
function colorIndex(drawing: Drawing, r: number, g: number, b: number): number {
const key = String(((r & 255) << 16) | ((g & 255) << 8) | (b & 255));
const existing = drawing.lookup[key];
if (existing !== undefined) {
return existing;
}
const idx = drawing.palette.length;
drawing.palette.push([r, g, b]);
drawing.lookup[key] = idx;
return idx;
}
function createDrawing(width: number, height: number, bg: number[]): Drawing {
const drawing: Drawing = { width: width, height: height, pixels: new Uint8Array(width * height), palette: [], lookup: {} };
const idx = colorIndex(drawing, bg[0] || 0, bg[1] || 0, bg[2] || 0);
drawing.pixels.fill(idx);
return drawing;
}
function fillRect(drawing: Drawing, x: number, y: number, w: number, h: number, color: number[]): void {
const idx = colorIndex(drawing, color[0] || 0, color[1] || 0, color[2] || 0);
const x0 = Math.max(0, x);
const y0 = Math.max(0, y);
const x1 = Math.min(drawing.width, x + w);
const y1 = Math.min(drawing.height, y + h);
for (let yy = y0; yy < y1; yy++) {
const row = yy * drawing.width;
for (let xx = x0; xx < x1; xx++) {
drawing.pixels[row + xx] = idx;
}
}
}
function fitText(text: string, maxChars: number): string {
const clean = text.trim().toUpperCase();
if (maxChars <= 0) {
return '';
}
if (clean.length <= maxChars) {
return clean;
}
return clean.slice(0, maxChars).trim();
}
function textPixelWidth(text: string, scale: number): number {
if (text.length === 0) {
return 0;
}
return text.length * 4 * scale - scale;
}
function drawText(drawing: Drawing, x: number, y: number, text: string, scale: number, color: number[]): void {
const clean = text.toUpperCase();
let cx = x;
for (let i = 0; i < clean.length; i++) {
const ch = clean.charAt(i);
const glyph = FONT[ch] || FONT['?'] || [0, 0, 0, 0, 0];
for (let row = 0; row < 5; row++) {
const bits = glyph[row] || 0;
for (let col = 0; col < 3; col++) {
const mask = col === 0 ? 4 : (col === 1 ? 2 : 1);
if ((bits & mask) !== 0) {
fillRect(drawing, cx + col * scale, y + row * scale, scale, scale, color);
}
}
}
cx += 4 * scale;
}
}
function setUint32BE(bytes: Uint8Array, offset: number, value: number): void {
bytes[offset] = (value >>> 24) & 255;
bytes[offset + 1] = (value >>> 16) & 255;
bytes[offset + 2] = (value >>> 8) & 255;
bytes[offset + 3] = value & 255;
}
function concatBytes(parts: Uint8Array[]): Uint8Array {
let total = 0;
for (let i = 0; i < parts.length; i++) {
const part = parts[i];
if (part) {
total += part.length;
}
}
const out = new Uint8Array(total);
let offset = 0;
for (let i = 0; i < parts.length; i++) {
const part = parts[i];
if (!part) {
continue;
}
out.set(part, offset);
offset += part.length;
}
return out;
}
function crcTable(): number[] {
const table: number[] = [];
for (let n = 0; n < 256; n++) {
let c = n;
for (let k = 0; k < 8; k++) {
c = (c & 1) !== 0 ? (3988292384 ^ (c >>> 1)) : (c >>> 1);
}
table.push(c >>> 0);
}
return table;
}
function crc32(bytes: Uint8Array): number {
const table = crcTable();
let crc = 4294967295;
for (let i = 0; i < bytes.length; i++) {
const idx = (crc ^ (bytes[i] || 0)) & 255;
const tableVal = table[idx] || 0;
crc = tableVal ^ (crc >>> 8);
}
return (crc ^ 4294967295) >>> 0;
}
function adler32(bytes: Uint8Array): number {
let a = 1;
let b = 0;
for (let i = 0; i < bytes.length; i++) {
a = (a + (bytes[i] || 0)) % 65521;
b = (b + a) % 65521;
}
return ((b * 65536) + a) >>> 0;
}
function pngChunk(type: string, data: Uint8Array): Uint8Array {
const out = new Uint8Array(data.length + 12);
setUint32BE(out, 0, data.length);
for (let i = 0; i < 4; i++) {
out[4 + i] = type.charCodeAt(i) & 255;
}
out.set(data, 8);
const crcBytes = new Uint8Array(data.length + 4);
for (let i = 0; i < 4; i++) {
crcBytes[i] = type.charCodeAt(i) & 255;
}
crcBytes.set(data, 4);
setUint32BE(out, data.length + 8, crc32(crcBytes));
return out;
}
function zlibStored(raw: Uint8Array): Uint8Array {
const parts: Uint8Array[] = [new Uint8Array([120, 1])];
let offset = 0;
if (raw.length === 0) {
parts.push(new Uint8Array([1, 0, 0, 255, 255]));
}
while (offset < raw.length) {
const blockLen = Math.min(65535, raw.length - offset);
const last = offset + blockLen >= raw.length ? 1 : 0;
const head = new Uint8Array(5);
head[0] = last;
head[1] = blockLen & 255;
head[2] = (blockLen >>> 8) & 255;
head[3] = (~blockLen) & 255;
head[4] = ((~blockLen) >>> 8) & 255;
parts.push(head);
parts.push(raw.slice(offset, offset + blockLen));
offset += blockLen;
}
const tail = new Uint8Array(4);
setUint32BE(tail, 0, adler32(raw));
parts.push(tail);
return concatBytes(parts);
}
function base64Encode(bytes: Uint8Array): string {
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
let out = '';
for (let i = 0; i < bytes.length; i += 3) {
const b0 = bytes[i] || 0;
const has1 = i + 1 < bytes.length;
const has2 = i + 2 < bytes.length;
const b1 = has1 ? (bytes[i + 1] || 0) : 0;
const b2 = has2 ? (bytes[i + 2] || 0) : 0;
out += alphabet.charAt((b0 >>> 2) & 63);
out += alphabet.charAt(((b0 & 3) << 4) | ((b1 >>> 4) & 15));
out += has1 ? alphabet.charAt(((b1 & 15) << 2) | ((b2 >>> 6) & 3)) : '=';
out += has2 ? alphabet.charAt(b2 & 63) : '=';
}
return out;
}
function encodePngBase64(drawing: Drawing): string {
const rowBytes = drawing.width + 1;
const raw = new Uint8Array(rowBytes * drawing.height);
for (let y = 0; y < drawing.height; y++) {
const rawOff = y * rowBytes;
raw[rawOff] = 0;
const start = y * drawing.width;
raw.set(drawing.pixels.subarray(start, start + drawing.width), rawOff + 1);
}
const plte = new Uint8Array(drawing.palette.length * 3);
for (let i = 0; i < drawing.palette.length; i++) {
const c = drawing.palette[i] || [0, 0, 0];
plte[i * 3] = c[0] || 0;
plte[i * 3 + 1] = c[1] || 0;
plte[i * 3 + 2] = c[2] || 0;
}
const ihdr = new Uint8Array(13);
setUint32BE(ihdr, 0, drawing.width);
setUint32BE(ihdr, 4, drawing.height);
ihdr[8] = 8;
ihdr[9] = 3;
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;
const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const png = concatBytes([sig, pngChunk('IHDR', ihdr), pngChunk('PLTE', plte), pngChunk('IDAT', zlibStored(raw)), pngChunk('IEND', new Uint8Array(0))]);
return base64Encode(png);
}
function renderSheet(steps: Array<any>, seamPassed: number, seamTotal: number, baselinePassed: boolean, diagnosisPassed: boolean, diagnosisSummary: string, totalCostUsd: number, totalPaidCalls: number, capUsd: number | undefined): RenderedSheet {
const width = 390;
const headerH = 72;
const top = 88;
const rowPitch = 64;
const rowH = 54;
const summaryH = 116;
const footerH = 52;
const summaryY = top + steps.length * rowPitch + 6;
const height = summaryY + summaryH + 14 + footerH;
const drawing = createDrawing(width, height, [243, 244, 246]);
let passedCount = 0;
for (let i = 0; i < steps.length; i++) {
const item = steps[i];
if (item && item.passed === true) {
passedCount++;
}
}
const allPassed = passedCount === steps.length;
fillRect(drawing, 0, 0, width, headerH, [15, 23, 42]);
fillRect(drawing, 0, headerH, width, 4, [37, 99, 235]);
drawText(drawing, 16, 16, 'TEST RESULT', 3, [255, 255, 255]);
drawText(drawing, 16, 44, fitText(String(steps.length) + ' STEPS - ' + String(passedCount) + ' PASSED', 40), 2, [148, 163, 184]);
const pillLabel = allPassed ? 'PASS' : 'FAIL';
fillRect(drawing, 306, 18, 68, 26, allPassed ? [22, 163, 74] : [220, 38, 38]);
drawText(drawing, 306 + Math.floor((68 - textPixelWidth(pillLabel, 2)) / 2), 26, pillLabel, 2, [255, 255, 255]);
for (let i = 0; i < steps.length; i++) {
const item = steps[i];
const y = top + i * rowPitch;
const isPass = !item || item.passed === true;
const statusColor: number[] = isPass ? [22, 163, 74] : [220, 38, 38];
const stepName = item && item.step !== undefined ? String(item.step) : ('STEP ' + String(i + 1));
const stepCost = item && typeof item.costUsd === 'number' ? item.costUsd : 0;
const stepPaid = item && typeof item.paidCalls === 'number' ? item.paidCalls : 0;
fillRect(drawing, 16, y, 358, rowH, [203, 213, 225]);
fillRect(drawing, 17, y + 1, 356, rowH - 2, [255, 255, 255]);
fillRect(drawing, 16, y, 6, rowH, statusColor);
fillRect(drawing, 310, y + 9, 52, 18, statusColor);
const label = isPass ? 'PASS' : 'FAIL';
drawText(drawing, 310 + Math.floor((52 - textPixelWidth(label, 2)) / 2), y + 13, label, 2, [255, 255, 255]);
drawText(drawing, 32, y + 9, fitText(stepName, 32), 2, [15, 23, 42]);
drawText(drawing, 32, y + 30, fitText('$' + stepCost.toFixed(2) + ' - ' + String(stepPaid) + ' PAID CALLS', 34), 2, [100, 116, 139]);
}
fillRect(drawing, 16, summaryY, 358, summaryH, [203, 213, 225]);
fillRect(drawing, 17, summaryY + 1, 356, summaryH - 2, [255, 255, 255]);
fillRect(drawing, 16, summaryY, 6, summaryH, [37, 99, 235]);
drawText(drawing, 32, summaryY + 10, 'SEAM AND BUDGET', 2, [15, 23, 42]);
const spendLine = capUsd !== undefined ? ('SPEND $' + totalCostUsd.toFixed(2) + ' / $' + capUsd.toFixed(2)) : ('SPEND $' + totalCostUsd.toFixed(2));
const diagnosisLine = diagnosisPassed ? 'DIAGNOSIS OK' : ('DIAGNOSIS ' + fitText(diagnosisSummary, 20));
const lines: string[] = ['SEAMS ' + String(seamPassed) + '/' + String(seamTotal) + ' PASSED', baselinePassed ? 'BASELINE MATCH' : 'BASELINE DIFF', spendLine, diagnosisLine];
for (let i = 0; i < lines.length; i++) {
drawText(drawing, 32, summaryY + 32 + i * 20, fitText(lines[i] || '', 38), 2, [71, 85, 105]);
}
const footerY = height - footerH;
fillRect(drawing, 0, footerY, width, footerH, [15, 23, 42]);
fillRect(drawing, 0, footerY, width, 3, [37, 99, 235]);
drawText(drawing, 16, footerY + 9, fitText('TOTAL $' + totalCostUsd.toFixed(2), 38), 2, [255, 255, 255]);
drawText(drawing, 16, footerY + 29, fitText(String(totalPaidCalls) + ' PAID CALLS' + (allPassed ? ' - ALL PASSED' : ' - HAS FAILURES'), 38), 2, [148, 163, 184]);
return { base64: encodePngBase64(drawing), width: width, height: height };
}
export async function executeRenderResultSheet(input: Record<string, unknown>, deps: { 'write-test-artifacts': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
if (!isRecord(input)) {
fail('CONTRACT_VALIDATION_FAILED', 'input must be an object');
}
const needed: string[] = ['stepResults', 'seamChecks', 'baselineDiff', 'diagnosis', 'budgetLedger'];
for (let i = 0; i < needed.length; i++) {
const key = needed[i] || '';
if (input[key] === undefined || input[key] === null) {
fail('CONTRACT_VALIDATION_FAILED', 'missing input ' + key);
}
}
const rawSteps: unknown = input['stepResults'];
if (!Array.isArray(rawSteps) || rawSteps.length === 0) {
fail('CONTRACT_VALIDATION_FAILED', 'stepResults must be a non-empty array');
}
const rawSeams: unknown = input['seamChecks'];
if (!Array.isArray(rawSeams) && !isRecord(rawSeams)) {
fail('CONTRACT_VALIDATION_FAILED', 'seamChecks must be an array or an object');
}
const rawBaseline: unknown = input['baselineDiff'];
if (!isRecord(rawBaseline) && typeof rawBaseline !== 'string') {
fail('CONTRACT_VALIDATION_FAILED', 'baselineDiff must be an object or a string');
}
if (typeof rawBaseline === 'string' && rawBaseline.trim() === '') {
fail('CONTRACT_VALIDATION_FAILED', 'baselineDiff must not be empty');
}
const rawDiagnosis: unknown = input['diagnosis'];
if (!isRecord(rawDiagnosis) && typeof rawDiagnosis !== 'string') {
fail('CONTRACT_VALIDATION_FAILED', 'diagnosis must be an object or a string');
}
if (typeof rawDiagnosis === 'string' && rawDiagnosis.trim() === '') {
fail('CONTRACT_VALIDATION_FAILED', 'diagnosis must not be empty');
}
if (isRecord(rawDiagnosis) && Object.keys(rawDiagnosis).length === 0) {
fail('CONTRACT_VALIDATION_FAILED', 'diagnosis must not be empty');
}
const rawBudget: unknown = input['budgetLedger'];
if (!isRecord(rawBudget)) {
fail('CONTRACT_VALIDATION_FAILED', 'budgetLedger must be an object');
}
const steps: Array<any> = [];
let stepCostSum = 0;
let stepPaidSum = 0;
for (let i = 0; i < rawSteps.length; i++) {
const entryRaw: unknown = rawSteps[i];
if (!isRecord(entryRaw)) {
fail('CONTRACT_VALIDATION_FAILED', 'stepResults[' + String(i) + '] must be an object');
}
const entry = entryRaw as Record<string, unknown>;
scanExplicit(entry, 'stepResults[' + String(i) + ']');
const passedState = stateOf(entry);
if (passedState === undefined) {
fail('CONTRACT_VALIDATION_FAILED', 'stepResults[' + String(i) + '] must carry a pass state');
}
const nameRaw = pick(entry, ['step', 'id', 'name', 'title', 'key', 'action', 'label']);
let stepName = 'step-' + String(i + 1);
if (typeof nameRaw === 'string' && nameRaw.trim() !== '') {
stepName = nameRaw.trim();
} else if (typeof nameRaw === 'number' && isFinite(nameRaw)) {
stepName = String(nameRaw);
}
const cost = numField(entry, ['costUsd', 'cost', 'usd', 'spendUsd', 'priceUsd'], 'stepResults[' + String(i) + '].costUsd') || 0;
const paid = intField(entry, ['paidCalls', 'paidCallCount', 'calls', 'paid', 'callCount'], 'stepResults[' + String(i) + '].paidCalls') || 0;
stepCostSum += cost;
stepPaidSum += paid;
const stepObj: Record<string, unknown> = { step: stepName, status: passedState ? 'passed' : 'failed', passed: passedState, costUsd: cost, paidCalls: paid };
const outputsRaw = pick(entry, ['outputs', 'output']);
if (outputsRaw !== undefined) {
stepObj['outputs'] = outputsRaw;
}
steps.push(stepObj);
}
const stepCostRounded = roundMoney(stepCostSum);
const seamInputs: Array<any> = [];
if (Array.isArray(rawSeams)) {
for (let i = 0; i < rawSeams.length; i++) {
seamInputs.push(rawSeams[i]);
}
} else if (isRecord(rawSeams)) {
const seamRecord = rawSeams as Record<string, unknown>;
const seamKeys = Object.keys(seamRecord);
for (let i = 0; i < seamKeys.length; i++) {
const key = seamKeys[i] || '';
const value = seamRecord[key];
if (isRecord(value)) {
const merged: Record<string, unknown> = {};
const valueKeys = Object.keys(value);
for (let j = 0; j < valueKeys.length; j++) {
const vk = valueKeys[j] || '';
merged[vk] = value[vk];
}
if (merged['name'] === undefined) {
merged['name'] = key;
}
seamInputs.push(merged);
} else if (typeof value === 'boolean') {
seamInputs.push({ name: key, passed: value });
} else if (typeof value === 'string') {
seamInputs.push({ name: key, status: value });
} else {
fail('CONTRACT_VALIDATION_FAILED', 'seamChecks entry must carry a pass state');
}
}
}
const seams: Array<any> = [];
let seamPassedCount = 0;
const failedSeamNames: string[] = [];
for (let i = 0; i < seamInputs.length; i++) {
const raw: unknown = seamInputs[i];
let seamName = 'seam-' + String(i + 1);
let seamPassedVal: boolean | undefined = undefined;
if (typeof raw === 'boolean') {
seamPassedVal = raw;
} else if (typeof raw === 'string') {
seamPassedVal = wordState(raw);
} else if (isRecord(raw)) {
const rec = raw as Record<string, unknown>;
scanExplicit(rec, 'seamChecks[' + String(i) + ']');
const nameRaw = pick(rec, ['name', 'id', 'check', 'seam', 'title', 'key', 'step']);
if (typeof nameRaw === 'string' && nameRaw.trim() !== '') {
seamName = nameRaw.trim();
} else if (typeof nameRaw === 'number' && isFinite(nameRaw)) {
seamName = String(nameRaw);
}
seamPassedVal = stateOf(rec);
} else {
fail('CONTRACT_VALIDATION_FAILED', 'seamChecks[' + String(i) + '] must carry a pass state');
}
if (seamPassedVal === undefined) {
fail('CONTRACT_VALIDATION_FAILED', 'seamChecks[' + String(i) + '] must carry a pass state');
}
if (seamPassedVal === false && seamName.toLowerCase().indexOf('mock') >= 0) {
fail('MOCK_GUARD_VIOLATION', 'seam check ' + seamName + ' reports a mock guard failure');
}
if (seamPassedVal) {
seamPassedCount++;
} else {
failedSeamNames.push(seamName);
}
seams.push({ name: seamName, status: seamPassedVal ? 'passed' : 'failed', passed: seamPassedVal });
}
let baselinePassed = true;
if (typeof rawBaseline === 'string') {
const bs = wordState(rawBaseline);
if (bs === undefined) {
fail('CONTRACT_VALIDATION_FAILED', 'baselineDiff must carry a match state');
}
baselinePassed = bs === true;
} else if (isRecord(rawBaseline)) {
const rec = rawBaseline as Record<string, unknown>;
scanExplicit(rec, 'baselineDiff');
const bs = stateOf(rec);
let bad = false;
if (bs === false) {
bad = true;
}
if (rec['mismatched'] === true || rec['hasMismatch'] === true || rec['hasDiff'] === true || rec['differs'] === true) {
bad = true;
}
if (anyCountPositive(rec, ['mismatchCount', 'mismatches', 'diffCount', 'differenceCount', 'differences', 'discrepancyCount', 'discrepancies'])) {
bad = true;
}
const errVal = rec['error'];
if (errVal !== undefined && errVal !== null && errVal !== false && errVal !== '') {
bad = true;
}
baselinePassed = !bad;
}
const budgetRec = rawBudget as Record<string, unknown>;
scanExplicit(budgetRec, 'budgetLedger');
const ledgerCost = numField(budgetRec, ['costUsd', 'totalCostUsd', 'totalCost', 'spentUsd', 'spendUsd', 'amountUsd', 'totalSpendUsd'], 'budgetLedger.costUsd');
const ledgerPaid = intField(budgetRec, ['paidCalls', 'totalPaidCalls', 'paidCallCount', 'totalCalls', 'calls'], 'budgetLedger.paidCalls');
const capUsd = numField(budgetRec, ['budgetCapUsd', 'capUsd', 'maxCostUsd', 'budgetUsd', 'cap', 'limitUsd', 'maxSpendUsd', 'ceilingUsd'], 'budgetLedger.budgetCapUsd');
const capPaid = intField(budgetRec, ['maxPaidCalls', 'paidCallCap', 'capPaidCalls', 'maxCalls'], 'budgetLedger.maxPaidCalls');
let budgetBad = false;
if (budgetRec['exceeded'] === true || budgetRec['overBudget'] === true || budgetRec['budgetExceeded'] === true) {
budgetBad = true;
}
const budgetStatus = budgetRec['status'];
if (typeof budgetStatus === 'string') {
const lowered = budgetStatus.toLowerCase();
if (lowered.indexOf('exceed') >= 0 || lowered.indexOf('over-budget') >= 0 || lowered.indexOf('over_budget') >= 0) {
budgetBad = true;
}
}
const totalCostUsd = roundMoney(ledgerCost !== undefined ? ledgerCost : stepCostSum);
const totalPaidCalls = ledgerPaid !== undefined ? ledgerPaid : stepPaidSum;
if (capUsd !== undefined && (totalCostUsd > capUsd + 0.000000001 || stepCostRounded > capUsd + 0.000000001)) {
budgetBad = true;
}
if (capPaid !== undefined && (totalPaidCalls > capPaid || stepPaidSum > capPaid)) {
budgetBad = true;
}
let diagnosisPassed = true;
let diagnosisSummary = '';
if (typeof rawDiagnosis === 'string') {
diagnosisSummary = rawDiagnosis.trim();
const ds = wordState(diagnosisSummary);
if (ds === false) {
diagnosisPassed = false;
}
} else if (isRecord(rawDiagnosis)) {
const rec = rawDiagnosis as Record<string, unknown>;
scanExplicit(rec, 'diagnosis');
const summaryRaw = pick(rec, ['summary', 'message', 'detail', 'details', 'conclusion', 'finding', 'rootCause']);
if (typeof summaryRaw === 'string') {
diagnosisSummary = summaryRaw.trim();
} else if (Array.isArray(summaryRaw) && summaryRaw.length > 0 && typeof summaryRaw[0] === 'string') {
diagnosisSummary = String(summaryRaw[0]).trim();
}
if (rec['passed'] === false || rec['pass'] === false || rec['ok'] === false || rec['success'] === false || rec['failed'] === true || rec['hasFailure'] === true) {
diagnosisPassed = false;
}
const ds = stateOf(rec);
if (ds === false) {
diagnosisPassed = false;
}
const errVal = rec['error'];
if (errVal !== undefined && errVal !== null && errVal !== false && errVal !== '') {
diagnosisPassed = false;
}
const issueRaw = pick(rec, ['issues', 'failures']);
if (Array.isArray(issueRaw) && issueRaw.length > 0 && rec['passed'] !== true) {
diagnosisPassed = false;
}
const codeRaw = pick(rec, ['code', 'errorCode', 'failureCode']);
if (typeof codeRaw === 'string' && codeRaw !== 'OK' && ALLOWED_CODES.indexOf(codeRaw) >= 0) {
diagnosisPassed = false;
}
}
if (failedSeamNames.length > 0) {
fail('SEAM_CHECK_FAILED', 'seam check failed: ' + failedSeamNames.join(', '));
}
if (!baselinePassed) {
fail('BASELINE_COMPARE_FAILED', 'baseline comparison did not match');
}
if (budgetBad) {
fail('BUDGET_CAP_EXCEEDED', 'budget cap exceeded');
}
const failedSteps: string[] = [];
let passedStepCount = 0;
for (let i = 0; i < steps.length; i++) {
const item = steps[i];
if (item && item.passed === true) {
passedStepCount++;
} else {
failedSteps.push(item && item.step !== undefined ? String(item.step) : ('step-' + String(i + 1)));
}
}
if (failedSteps.length > 0) {
fail('TEST_FAILED', 'step failed: ' + failedSteps.join(', '));
}
if (!diagnosisPassed) {
fail('DIAGNOSIS_FAILED', 'diagnosis reported a failure');
}
const stepSummary: Record<string, unknown> = { total: steps.length, passed: passedStepCount, failed: failedSteps.length, costUsd: totalCostUsd, paidCalls: totalPaidCalls, steps: steps };
const seamSummary: Record<string, unknown> = { total: seams.length, passed: seamPassedCount, failed: failedSeamNames.length, checks: seams };
let baselineSummary: Record<string, unknown> = { passed: baselinePassed, status: baselinePassed ? 'match' : 'mismatch' };
if (isRecord(rawBaseline)) {
const rec = rawBaseline as Record<string, unknown>;
baselineSummary = { ...rec, passed: baselinePassed };
}
let diagnosisReceipt: Record<string, unknown> = { passed: diagnosisPassed, summary: diagnosisSummary, status: diagnosisPassed ? 'ok' : 'failed' };
if (isRecord(rawDiagnosis)) {
const rec = rawDiagnosis as Record<string, unknown>;
diagnosisReceipt = { ...rec, passed: diagnosisPassed, summary: diagnosisSummary };
}
const budgetSummary: Record<string, unknown> = { costUsd: totalCostUsd, paidCalls: totalPaidCalls, budgetCapUsd: capUsd !== undefined ? capUsd : null, maxPaidCalls: capPaid !== undefined ? capPaid : null, stepCostUsd: stepCostRounded, stepPaidCalls: stepPaidSum, ledgerCostUsd: ledgerCost !== undefined ? ledgerCost : null, ledgerPaidCalls: ledgerPaid !== undefined ? ledgerPaid : null };
const rendered = renderSheet(steps, seamPassedCount, seams.length, baselinePassed, diagnosisPassed, diagnosisSummary, totalCostUsd, totalPaidCalls, capUsd);
const receipt: Record<string, unknown> = { adapter: 'adapter.testfactory-render-result-sheet', unit: 'RenderResultSheet', status: 'passed', passed: true, sheetPath: 'result-sheet.png', receiptPath: 'test-receipt.json', sheet: { path: 'result-sheet.png', format: 'png', encoding: 'base64', width: rendered.width, height: rendered.height }, stepSummary: stepSummary, seamChecks: seamSummary, baselineDiff: baselineSummary, diagnosis: diagnosisReceipt, budgetLedger: budgetSummary, totals: { costUsd: totalCostUsd, paidCalls: totalPaidCalls, steps: steps.length, passedSteps: passedStepCount, failedSteps: failedSteps.length } };
const testReceiptJson = JSON.stringify(receipt, null, 2);
if (typeof deps['write-test-artifacts'] !== 'function') {
fail('CONTRACT_VALIDATION_FAILED', 'write-test-artifacts dep is missing');
}
const writeOne = async (path: string, content: string, encoding?: string): Promise<void> => {
const request: Record<string, unknown> = encoding !== undefined ? { path: path, content: content, encoding: encoding } : { path: path, content: content };
let reply: Record<string, unknown> = {};
try {
reply = await deps['write-test-artifacts']('write', request);
} catch (e) {
const wrapped = e as Error & { code?: unknown };
let code = 'CONTRACT_VALIDATION_FAILED';
const rawCode = wrapped ? wrapped.code : undefined;
if (typeof rawCode === 'string' && ALLOWED_CODES.indexOf(rawCode) >= 0) {
code = rawCode;
}
const message = wrapped instanceof Error ? wrapped.message : 'write-test-artifacts write failed for ' + path;
fail(code, message);
}
if (!reply || reply['ok'] !== true) {
let code = 'CONTRACT_VALIDATION_FAILED';
const replyCode = reply ? reply['code'] : undefined;
const replyError = reply ? reply['error'] : undefined;
if (typeof replyCode === 'string' && ALLOWED_CODES.indexOf(replyCode) >= 0) {
code = replyCode;
} else if (typeof replyError === 'string' && ALLOWED_CODES.indexOf(replyError) >= 0) {
code = replyError;
}
fail(code, 'write-test-artifacts write failed for ' + path);
}
};
await writeOne('result-sheet.png', rendered.base64, 'base64');
await writeOne('test-receipt.json', testReceiptJson, 'utf8');
return { resultSheetPng: rendered.base64, testReceiptJson: testReceiptJson, stepSummary: stepSummary, costUsd: totalCostUsd, paidCalls: totalPaidCalls };
}
