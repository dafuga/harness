const ALLOWED_CODES: Set<string> = new Set<string>(['PLAN_NOT_APPROVED', 'RECEIPT_EXISTS', 'BUDGET_CAP_REACHED', 'REGISTRY_SETTLE_FAILED', 'HOST_UNAVAILABLE', 'PAGE_TEST_FAILED', 'PUSH_REJECTED']);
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
function strVal(value: unknown): string | undefined {
if (typeof value !== 'string') return undefined;
const trimmed = value.trim();
return trimmed === '' ? undefined : trimmed;
}
function firstStr(...values: unknown[]): string | undefined {
for (const value of values) {
const found = strVal(value);
if (found !== undefined) return found;
}
return undefined;
}
function badStatus(value: unknown): boolean {
const s = strVal(value);
if (s === undefined) return false;
const bad: string[] = ['draft', 'pending', 'unpublished', 'rejected', 'not-approved', 'not approved', 'planned', 'proposed', 'failed'];
return bad.indexOf(s.toLowerCase()) >= 0;
}
function splitTokens(text: string): string[] {
const out: string[] = [];
let current = '';
for (let i = 0; i < text.length; i++) {
const ch = text.charAt(i);
if (ch === ',' || ch === ';' || ch === '(' || ch === ')' || ch.trim() === '') {
if (current !== '') {
out.push(current);
current = '';
}
} else {
current += ch;
}
}
if (current !== '') out.push(current);
return out;
}
function firstLine(text: string): string {
const nl = text.indexOf(String.fromCharCode(10));
let result = nl >= 0 ? text.slice(0, nl) : text;
const cr = result.indexOf(String.fromCharCode(13));
if (cr >= 0) result = result.slice(0, cr);
return result;
}
function partsFromText(text: string): string[] {
if (!text) return [];
const marker = '--parts';
const idx = text.indexOf(marker);
if (idx < 0) return [];
let rest = text.slice(idx + marker.length);
rest = rest.trimStart();
if (rest.charAt(0) === '=') rest = rest.slice(1).trimStart();
rest = firstLine(rest);
const tokens = splitTokens(rest);
const out: string[] = [];
for (const token of tokens) {
if (token.startsWith('--')) break;
out.push(token);
}
return out;
}
function flagFromText(text: string, name: string): string | undefined {
if (!text) return undefined;
const marker = '--' + name;
const idx = text.indexOf(marker);
if (idx >= 0) {
let rest = text.slice(idx + marker.length);
rest = rest.trimStart();
if (rest.charAt(0) === '=') rest = rest.slice(1).trimStart();
const tokens = splitTokens(firstLine(rest));
if (tokens.length > 0 && !tokens[0].startsWith('--')) return tokens[0];
}
const lower = text.toLowerCase();
const lname = name.toLowerCase();
const colonIdx = lower.indexOf(lname + ':');
if (colonIdx >= 0) {
const value = firstLine(text.slice(colonIdx + lname.length + 1)).trim();
if (value !== '') return value;
}
const eqIdx = lower.indexOf(lname + '=');
if (eqIdx >= 0) {
const value2 = firstLine(text.slice(eqIdx + lname.length + 1)).trim();
if (value2 !== '') return value2;
}
return undefined;
}
function partId(entry: unknown): string | undefined {
if (typeof entry === 'string') return strVal(entry);
if (isRecord(entry)) return firstStr(entry['id'], entry['partId'], entry['inventoryId'], entry['itemId'], entry['name'], entry['key']);
return undefined;
}
function normalizePart(entry: unknown): Record<string, unknown> | undefined {
if (typeof entry === 'string') {
const id = strVal(entry);
return id === undefined ? undefined : { id: id };
}
if (typeof entry === 'number') return { id: String(entry) };
if (isRecord(entry)) {
const id = partId(entry);
if (id !== undefined) return { ...entry, id: id };
return { ...entry };
}
return undefined;
}
function idsFromValue(value: unknown): string[] {
if (Array.isArray(value)) {
const out: string[] = [];
for (const entry of value) {
const id = partId(entry);
if (id !== undefined) out.push(id);
}
return out;
}
if (typeof value === 'string') {
if (value.indexOf('--parts') >= 0) return partsFromText(value);
const tokens = splitTokens(value);
const out2: string[] = [];
for (const token of tokens) {
if (token.startsWith('--')) break;
out2.push(token);
}
return out2;
}
if (isRecord(value)) {
const keys: string[] = ['ids', 'parts', 'selectedParts', 'items', 'inventory', 'selection'];
for (const key of keys) {
const found = idsFromValue(value[key]);
if (found.length > 0) return found;
}
}
return [];
}
function normalizeOption(value: unknown): Record<string, unknown> {
if (isRecord(value)) return { ...value };
if (typeof value === 'string') {
const trimmed = value.trim();
if (trimmed.startsWith('{')) {
try {
const parsed: unknown = JSON.parse(trimmed);
if (isRecord(parsed)) return { ...parsed };
} catch {
}
}
if (trimmed !== '') return { mode: trimmed };
}
if (typeof value === 'boolean') return { enabled: value };
return { mode: 'default', enabled: true };
}
function optionFromRecords(records: Record<string, unknown>[], name: string): unknown {
const keys: string[] = [name, name + 'Options', name + 'Option', name + 'Mode'];
for (const rec of records) {
for (const key of keys) {
if (rec[key] !== undefined) return rec[key];
}
const containers: unknown[] = [rec['options'], rec['buildOptions'], rec['taskOptions'], rec['settings'], rec['config']];
for (const container of containers) {
if (isRecord(container)) {
for (const key2 of keys) {
if (container[key2] !== undefined) return container[key2];
}
}
}
}
return undefined;
}
export async function executePrepareTaskBuild(input: Record<string, unknown>, deps: { 'tracker-read': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
if (!isRecord(input)) fail('PLAN_NOT_APPROVED', 'missing input object');
const validatedRaw: unknown = input['validated-request'] ?? input['validatedRequest'] ?? input['validated_request'] ?? input['validated'];
const trackerRaw: unknown = input['tracker-build-item'] ?? input['trackerBuildItem'] ?? input['tracker_build_item'] ?? input['trackerItem'] ?? input['tracker'];
const publishedRaw: unknown = input['published-plan'] ?? input['publishedPlan'] ?? input['published_plan'] ?? input['plan'];
if (!isRecord(validatedRaw)) fail('PLAN_NOT_APPROVED', 'missing validated-request input');
const validated: Record<string, unknown> = validatedRaw;
let tracker: Record<string, unknown> = {};
if (typeof trackerRaw === 'string') {
const tid = strVal(trackerRaw);
tracker = tid === undefined ? {} : { id: tid };
} else if (isRecord(trackerRaw)) {
tracker = trackerRaw;
} else {
fail('HOST_UNAVAILABLE', 'missing tracker-build-item input');
}
let plan: Record<string, unknown> = {};
if (typeof publishedRaw === 'string') {
const textRaw = publishedRaw.trim();
let parsedOk = false;
if (textRaw.startsWith('{')) {
try {
const parsed: unknown = JSON.parse(textRaw);
if (isRecord(parsed)) {
plan = parsed;
parsedOk = true;
}
} catch {
}
}
if (!parsedOk) plan = { content: publishedRaw, status: 'published' };
} else if (isRecord(publishedRaw)) {
plan = publishedRaw;
} else {
fail('PLAN_NOT_APPROVED', 'missing published-plan input');
}
if (validated['approved'] === false || validated['planApproved'] === false) fail('PLAN_NOT_APPROVED', 'plan is not approved');
if (plan['approved'] === false || plan['planApproved'] === false) fail('PLAN_NOT_APPROVED', 'plan is not approved');
if (badStatus(validated['status']) || badStatus(plan['status'])) fail('PLAN_NOT_APPROVED', 'plan is not approved');
const validatedPlanId = firstStr(validated['planId'], validated['planID']);
const trackerPlanId = firstStr(tracker['planId'], tracker['planID']);
let publishedPlanId = firstStr(plan['planId'], plan['planID']);
const nestedPlanForId: unknown = plan['plan'];
if (publishedPlanId === undefined && isRecord(nestedPlanForId)) publishedPlanId = firstStr(nestedPlanForId['planId'], nestedPlanForId['planID']);
if (validatedPlanId !== undefined && publishedPlanId !== undefined && validatedPlanId !== publishedPlanId) fail('PLAN_NOT_APPROVED', 'plan mismatch');
if (validatedPlanId !== undefined && trackerPlanId !== undefined && validatedPlanId !== trackerPlanId) fail('PLAN_NOT_APPROVED', 'plan mismatch');
const validatedIdForCheck = firstStr(validated['id'], validated['buildId']);
const trackerBuildId = firstStr(tracker['buildId']);
if (validatedIdForCheck !== undefined && trackerBuildId !== undefined && validatedIdForCheck !== trackerBuildId) fail('PLAN_NOT_APPROVED', 'build mismatch');
let trackerContent = '';
const trackerIdForCall: unknown = firstStr(tracker['id'], tracker['itemId'], tracker['trackerId']) ?? tracker;
let trackerFn: unknown = undefined;
try {
trackerFn = (deps as unknown as Record<string, unknown>)['tracker-read'];
} catch {
trackerFn = undefined;
}
if (typeof trackerFn === 'function') {
try {
const reply: unknown = await (trackerFn as (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>)('read', { item: trackerIdForCall });
if (typeof reply === 'string') {
trackerContent = reply;
} else if (isRecord(reply)) {
const c: unknown = reply['content'];
if (typeof c === 'string') {
trackerContent = c;
} else if (c !== undefined && c !== null) {
try {
trackerContent = JSON.stringify(c);
} catch {
trackerContent = '';
}
} else if (typeof reply['text'] === 'string') {
trackerContent = reply['text'] as string;
}
}
} catch (err) {
let code: string | undefined = undefined;
let msg: string | undefined = undefined;
if (err && typeof err === 'object') {
const rec = err as Record<string, unknown>;
if (typeof rec['code'] === 'string') code = rec['code'] as string;
}
if (err instanceof Error) msg = err.message;
if (code !== undefined && ALLOWED_CODES.has(code)) fail(code, msg !== undefined && msg !== '' ? msg : 'tracker-read failed');
}
}
const planCandidates: Record<string, unknown>[] = [plan];
const nestedKeys: string[] = ['plan', 'data', 'publishedPlan', 'published', 'release'];
for (const key of nestedKeys) {
const nested: unknown = plan[key];
if (isRecord(nested)) planCandidates.push(nested);
}
let planText = '';
for (const cand of planCandidates) {
const ct: unknown = cand['content'] ?? cand['text'];
if (typeof ct === 'string' && ct !== '') planText = planText === '' ? ct : planText + String.fromCharCode(10) + ct;
}
let definedRaw: unknown[] = [];
for (const cand of planCandidates) {
if (definedRaw.length > 0) break;
const pkeys: string[] = ['parts', 'buildParts', 'taskParts', 'partList'];
for (const key of pkeys) {
const v: unknown = cand[key];
if (Array.isArray(v) && v.length > 0) {
definedRaw = v as unknown[];
break;
}
}
}
if (definedRaw.length === 0) {
for (const cand of planCandidates) {
const v2: unknown = cand['inventory'] ?? cand['items'];
if (Array.isArray(v2) && v2.length > 0) {
definedRaw = v2 as unknown[];
break;
}
}
}
let selectionIds: string[] = [];
const selectionSources: unknown[] = [];
for (const cand of planCandidates) {
selectionSources.push(cand['selectedParts']);
selectionSources.push(cand['partsSelection']);
selectionSources.push(cand['selection']);
selectionSources.push(cand['selected']);
selectionSources.push(cand['chosenParts']);
selectionSources.push(cand['--parts']);
selectionSources.push(cand['partsFlag']);
const candOptions: unknown = cand['options'];
if (isRecord(candOptions)) {
selectionSources.push(candOptions['parts']);
selectionSources.push(candOptions['--parts']);
selectionSources.push(candOptions['selectedParts']);
}
const candBuildOptions: unknown = cand['buildOptions'];
if (isRecord(candBuildOptions)) {
selectionSources.push(candBuildOptions['parts']);
selectionSources.push(candBuildOptions['--parts']);
}
}
selectionSources.push(validated['selectedParts']);
selectionSources.push(validated['partsSelection']);
selectionSources.push(validated['selection']);
const validatedOptions: unknown = validated['options'];
if (isRecord(validatedOptions)) {
selectionSources.push(validatedOptions['parts']);
selectionSources.push(validatedOptions['--parts']);
}
for (const src of selectionSources) {
const foundIds = idsFromValue(src);
if (foundIds.length > 0) {
selectionIds = foundIds;
break;
}
}
if (selectionIds.length === 0) selectionIds = partsFromText(trackerContent);
if (selectionIds.length === 0) selectionIds = partsFromText(planText);
const optionRecords: Record<string, unknown>[] = [...planCandidates, validated, tracker];
let coderOpt: unknown = optionFromRecords(optionRecords, 'coder');
if (coderOpt === undefined) coderOpt = flagFromText(trackerContent, 'coder');
if (coderOpt === undefined) coderOpt = flagFromText(planText, 'coder');
let eyeOpt: unknown = optionFromRecords(optionRecords, 'eye');
if (eyeOpt === undefined) eyeOpt = flagFromText(trackerContent, 'eye');
if (eyeOpt === undefined) eyeOpt = flagFromText(planText, 'eye');
const coder: Record<string, unknown> = normalizeOption(coderOpt);
const eye: Record<string, unknown> = normalizeOption(eyeOpt);
const definedParts: Record<string, unknown>[] = [];
for (const entry of definedRaw) {
const norm = normalizePart(entry);
if (norm !== undefined) definedParts.push(norm);
}
let validatedItemIds: string[] = idsFromValue(validated['items']);
if (validatedItemIds.length === 0) validatedItemIds = idsFromValue(validated['inventory']);
let selectedParts: Record<string, unknown>[] = [];
if (selectionIds.length > 0) {
const byId = new Map<string, Record<string, unknown>>();
for (const part of definedParts) {
const pid = partId(part);
if (pid !== undefined && !byId.has(pid)) byId.set(pid, part);
}
const usedIds = new Set<string>();
for (const sid of selectionIds) {
if (usedIds.has(sid)) continue;
usedIds.add(sid);
const foundPart = byId.get(sid);
if (foundPart !== undefined) selectedParts.push(foundPart);
else selectedParts.push({ id: sid });
}
} else if (definedParts.length > 0) {
selectedParts = definedParts;
} else if (validatedItemIds.length > 0) {
for (const vid of validatedItemIds) selectedParts.push({ id: vid });
} else {
fail('PLAN_NOT_APPROVED', 'missing parts in published plan');
}
const dedupedParts: Record<string, unknown>[] = [];
const seenKeys = new Set<string>();
for (const part of selectedParts) {
const keyForPart = partId(part) ?? strVal(part['title']) ?? JSON.stringify(part);
if (seenKeys.has(keyForPart)) continue;
seenKeys.add(keyForPart);
dedupedParts.push(part);
}
selectedParts = dedupedParts;
if (selectedParts.length === 0) fail('PLAN_NOT_APPROVED', 'missing parts in published plan');
const selectedIds: string[] = [];
for (const part of selectedParts) {
const pid = partId(part);
if (pid !== undefined) selectedIds.push(pid);
}
const planIdOut: string | null = validatedPlanId ?? publishedPlanId ?? trackerPlanId ?? firstStr(plan['id']) ?? null;
const buildIdOut: string | null = validatedIdForCheck ?? trackerBuildId ?? null;
const trackerIdOut: string | null = firstStr(tracker['id'], tracker['itemId'], tracker['trackerId']) ?? null;
const titleOut: string = firstStr(validated['title'], tracker['title'], plan['title']) ?? 'Prepared task build';
const inventoryOut: unknown = Array.isArray(validated['inventory']) ? validated['inventory'] : selectedIds;
const taskBuild: Record<string, unknown> = {
id: buildIdOut,
buildId: buildIdOut,
planId: planIdOut,
title: titleOut,
trackerItemId: trackerIdOut,
trackerId: trackerIdOut,
status: 'prepared',
parts: selectedParts,
selectedParts: selectedIds,
partsSelection: selectedIds,
inventory: inventoryOut,
items: selectedIds,
coder: coder,
eye: eye,
coderOptions: coder,
eyeOptions: eye,
approved: true,
planApproved: true
};
return { 'task-build': taskBuild };
}
