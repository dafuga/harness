type ReadReviewFn = (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
type Parsed = { latest?: unknown; feedback?: unknown; tracker?: true };
function makeError(code: string, message: string): Error {
const err = new Error(message) as Error & { code: string };
err.code = code;
return err;
}
function isRecord(value: unknown): value is Record<string, unknown> {
return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function pick(input: Record<string, unknown>, aliases: string[]): unknown {
for (const key of aliases) {
if (Object.prototype.hasOwnProperty.call(input, key)) {
const value = input[key];
if (value !== undefined && value !== null && value !== '') {
return value;
}
}
}
return undefined;
}
function extractIdString(value: unknown): string | undefined {
if (typeof value === 'string') {
const trimmed = value.trim();
return trimmed.length > 0 ? trimmed : undefined;
}
if (typeof value === 'number' && Number.isFinite(value)) {
return String(value);
}
if (isRecord(value)) {
const keys = ['id', 'item', 'name', 'title', 'key', 'reviewId', 'review_id', 'latest plan review item', 'latestPlanReviewItem', 'latestReviewItem'];
for (const key of keys) {
const field = value[key];
if (typeof field === 'string' && field.trim().length > 0) {
return field.trim();
}
if (typeof field === 'number' && Number.isFinite(field)) {
return String(field);
}
}
}
return undefined;
}
function valueToText(value: unknown): string | undefined {
if (typeof value === 'string') {
const trimmed = value.trim();
return trimmed.length > 0 ? trimmed : undefined;
}
if (typeof value === 'number' || typeof value === 'boolean') {
return String(value);
}
if (Array.isArray(value)) {
if (value.length === 0) {
return undefined;
}
const parts: string[] = [];
for (const entry of value) {
const part = valueToText(entry);
if (part !== undefined) {
parts.push(part);
}
}
return parts.length > 0 ? parts.join('\n') : undefined;
}
if (isRecord(value)) {
const keys = ['text', 'body', 'content', 'message', 'feedback', 'rework feedback', 'reworkFeedback'];
for (const key of keys) {
const field = value[key];
if (typeof field === 'string' && field.trim().length > 0) {
return field.trim();
}
}
try {
const text = JSON.stringify(value);
return text && text !== '{}' ? text : undefined;
} catch {
return undefined;
}
}
return undefined;
}
// tracker show renders chronological notes followed by optional scheduling and run details.
function trackerNotes(text: string): string[] {
	const notes: string[][] = [];
	const footer = /^  (?:callback:|recurring:|last (?:occurrence|result|missed):|auto-launch:|due scheduler:|launch on |run #|created )/;
	for (const line of text.split(/\r?\n/)) {
		const note = /^  note \S+ \[.*?\]:[ \t]*(.*)$/.exec(line);
		if (note) notes.push([note[1]]);
		else if (footer.test(line)) break;
		else notes.at(-1)?.push(line);
	}
	return notes.map(lines => lines.join('\n'));
}

function latestCorrection(notes: string[]): string | undefined {
	for (let index = notes.length - 1; index >= 0; index--) {
		const match = /^\s*rework feedback\s*:\s*([\s\S]*)$/i.exec(notes[index]);
		if (!match) continue;
		const text = match[1].trim();
		// A blank or clipped correction supersedes older instructions too.
		return text.endsWith('… [cut]') ? '' : text;
	}
	return undefined;
}

function parseUnknownContent(content: unknown): Parsed {
if (typeof content === 'string') {
return parseTextContent(content);
}
if (Array.isArray(content)) {
if (content.length === 0) {
return {};
}
const last = content[content.length - 1];
const parsedLast = parseUnknownContent(last);
if (parsedLast.tracker) return parsedLast;
const result: Parsed = {};
if (parsedLast.latest !== undefined) {
result.latest = parsedLast.latest;
} else {
result.latest = last;
}
if (parsedLast.feedback !== undefined) {
result.feedback = parsedLast.feedback;
} else if (typeof last === 'string') {
result.feedback = last;
} else {
const text = valueToText(last);
if (text !== undefined) {
result.feedback = text;
}
}
return result;
}
if (isRecord(content)) {
const result: Parsed = {};
const latestKeys = ['latest plan review item', 'latestPlanReviewItem', 'latestReviewItem', 'latest plan reviewItem', 'planReviewItem', 'reviewItem', 'latest'];
const feedbackKeys = ['rework feedback', 'reworkFeedback', 'feedback', 'rework'];
const trackerItem = 'notes_log' in content || ('id' in content && 'status' in content && 'notes' in content);
if (!trackerItem) feedbackKeys.push('comments', 'comment');
for (const key of latestKeys) {
if (Object.prototype.hasOwnProperty.call(content, key) && content[key] !== undefined && content[key] !== null && content[key] !== '') {
result.latest = content[key];
break;
}
}
for (const key of feedbackKeys) {
if (Object.prototype.hasOwnProperty.call(content, key) && content[key] !== undefined && content[key] !== null && content[key] !== '') {
result.feedback = content[key];
break;
}
}
if (trackerItem) {
	const log = Array.isArray(content.notes_log) ? content.notes_log : [];
	const notes = log.flatMap(note => isRecord(note) && typeof note.text === 'string' ? [note.text] : []);
	const correction = latestCorrection(notes);
	if (correction !== undefined || result.feedback === undefined) {
		return { tracker: true, feedback: correction ?? '' };
	}
}
if (result.latest === undefined && result.feedback === undefined) {
const nested = content['content'];
if (nested !== undefined && nested !== content) {
const parsedNested = parseUnknownContent(nested);
if (parsedNested.latest !== undefined || parsedNested.feedback !== undefined) {
return parsedNested;
}
}
}
if (result.feedback === undefined) {
const bodyKeys = ['body', 'text', 'content', 'message'];
for (const key of bodyKeys) {
const field = content[key];
if (typeof field === 'string' && field.trim().length > 0) {
const parsedBody = parseTextContent(field);
if (parsedBody.tracker) return parsedBody;
if (parsedBody.feedback !== undefined) {
result.feedback = parsedBody.feedback;
} else {
result.feedback = field.trim();
}
if (result.latest === undefined && parsedBody.latest !== undefined) {
result.latest = parsedBody.latest;
}
break;
}
}
}
if (result.latest === undefined) {
const id = extractIdString(content);
if (id !== undefined) {
const itemField = content['item'];
if (itemField !== undefined && (typeof itemField === 'string' || typeof itemField === 'number' || Array.isArray(itemField) || isRecord(itemField))) {
result.latest = itemField;
} else {
result.latest = id;
}
}
}
return result;
}
return {};
}
function parseTextContent(raw: string): Parsed {
const text = raw.trim();
if (text.length === 0) {
return {};
}
if (/^\[[\w-]+\] /.test(text) && /^  (?:id:|note )/m.test(text)) {
	return { tracker: true, feedback: latestCorrection(trackerNotes(text)) ?? '' };
}
if (text.startsWith('{') || text.startsWith('[')) {
try {
const parsed = JSON.parse(text) as unknown;
const fromJson = parseUnknownContent(parsed);
if (fromJson.latest !== undefined || fromJson.feedback !== undefined) {
return fromJson;
}
} catch {
return {};
}
}
const lower = text.toLowerCase();
const latestLabels = ['latest plan review item:', 'latest review item:', 'latest plan review item', 'latest review item'];
const feedbackLabels = ['rework feedback:', 'rework feedback', 'feedback:'];
type Pos = { start: number; after: number };
let latestPos: Pos | undefined;
let feedbackPos: Pos | undefined;
for (const label of latestLabels) {
const idx = lower.indexOf(label);
if (idx >= 0) {
latestPos = { start: idx, after: idx + label.length };
break;
}
}
for (const label of feedbackLabels) {
const idx = lower.indexOf(label);
if (idx >= 0) {
feedbackPos = { start: idx, after: idx + label.length };
break;
}
}
if (latestPos === undefined && feedbackPos === undefined) {
return {};
}
const segment = (pos: Pos, other: Pos | undefined): string => {
let end = text.length;
if (other !== undefined && other.start > pos.start && other.start < end) {
end = other.start;
}
let slice = text.slice(pos.after, end);
slice = slice.replace(/^\s*:\s*/, '').trim();
slice = slice.replace(/[;\s]+$/, '').trim();
return slice;
};
const result: Parsed = {};
if (latestPos !== undefined) {
let value = segment(latestPos, feedbackPos);
if (value.includes('\n')) {
const lines = value.split('\n');
for (const line of lines) {
const trimmed = line.trim();
if (trimmed.length > 0) {
value = trimmed;
break;
}
}
}
value = value.replace(/[;\s]+$/, '').trim();
if (value.length > 0) {
result.latest = value;
}
}
if (feedbackPos !== undefined) {
let value = segment(feedbackPos, latestPos);
value = value.replace(/[;\s]+$/, '').trim();
if (value.length > 0) {
result.feedback = value;
}
}
return result;
}
function scanFlagContainers(input: Record<string, unknown>): unknown {
let fromValue: unknown = undefined;
const containers = ['argv', 'args', 'flags', 'arguments', 'cliArgs', 'cliargs', 'options'];
for (const name of containers) {
if (!Object.prototype.hasOwnProperty.call(input, name)) {
continue;
}
const container = input[name];
if (Array.isArray(container)) {
for (let i = 0; i < container.length; i += 1) {
const token = container[i];
if (typeof token !== 'string') {
continue;
}
if (token === '--from') {
if (i + 1 < container.length) {
fromValue = container[i + 1];
i += 1;
}
} else if (token.startsWith('--from=')) {
fromValue = token.slice('--from='.length);
} else if (token.startsWith('-') && token.length > 1) {
throw makeError('DISALLOWED_FLAG', 'flag ' + token + ' is not allowed');
}
}
} else if (typeof container === 'string') {
const tokens = container.split(/\s+/).filter((part) => part.length > 0);
for (let i = 0; i < tokens.length; i += 1) {
const token = tokens[i];
if (token === '--from') {
if (i + 1 < tokens.length) {
fromValue = tokens[i + 1];
i += 1;
}
} else if (token.startsWith('--from=')) {
fromValue = token.slice('--from='.length);
} else if (token.startsWith('-') && token.length > 1) {
throw makeError('DISALLOWED_FLAG', 'flag ' + token + ' is not allowed');
}
}
} else if (isRecord(container)) {
for (const key of Object.keys(container)) {
if (key.startsWith('-') && key !== '--from') {
throw makeError('DISALLOWED_FLAG', 'flag ' + key + ' is not allowed');
}
}
if (container['--from'] !== undefined) {
fromValue = container['--from'];
}
}
}
return fromValue;
}
export async function executeFindRework(input: Record<string, unknown>, deps: { 'tracker.read-review': ReadReviewFn }): Promise<Record<string, unknown>> {
if (!isRecord(input)) {
throw makeError('INVALID_INPUT', 'input must be an object');
}
const ALLOWED_PLAN_FLAGS = new Set(['--from', '--mock', '--replies', '--shared-only', '--follow']);
for (const key of Object.keys(input)) {
if (key.startsWith('-') && !ALLOWED_PLAN_FLAGS.has(key)) {
const val = input[key];
if (val !== undefined && val !== null && val !== false && val !== '') {
throw makeError('DISALLOWED_FLAG', 'flag ' + key + ' is not allowed');
}
}
}
const disallowedSingle = input['disallowedFlag'];
if (disallowedSingle !== undefined && disallowedSingle !== null && disallowedSingle !== '' && disallowedSingle !== false) {
throw makeError('DISALLOWED_FLAG', 'flag ' + String(disallowedSingle) + ' is not allowed');
}
const disallowedList = input['disallowedFlags'];
if (Array.isArray(disallowedList) && disallowedList.length > 0) {
throw makeError('DISALLOWED_FLAG', 'flag ' + String(disallowedList[0]) + ' is not allowed');
}
const fromInContainer = scanFlagContainers(input);
const targetRaw = pick(input, ['validated target name', 'validatedTargetName', 'validated_target_name', 'target name', 'targetName', 'target_name', 'validated name', 'name', 'target']);
let targetName: string | undefined;
if (typeof targetRaw === 'string' && targetRaw.trim().length > 0) {
targetName = targetRaw.trim();
} else if (isRecord(targetRaw)) {
targetName = extractIdString(targetRaw);
}
if (targetName === undefined || targetName.length === 0) {
throw makeError('INVALID_INPUT', 'validated target name is missing');
}
let fromRaw = pick(input, ['--from', 'from', 'fromItem', 'from_item', 'reviewSource', 'source', 'selectedReviewItem', 'selectedItem', 'item', 'itemId']);
if (fromRaw === undefined && fromInContainer !== undefined) {
fromRaw = fromInContainer;
}
let fromValue: string | undefined;
if (fromRaw !== undefined) {
if (typeof fromRaw === 'string' && fromRaw.trim().length > 0) {
fromValue = fromRaw.trim();
} else if (typeof fromRaw === 'number' && Number.isFinite(fromRaw)) {
fromValue = String(fromRaw);
} else if (isRecord(fromRaw)) {
fromValue = extractIdString(fromRaw);
}
if (fromValue === undefined || fromValue.length === 0) {
throw makeError('INVALID_INPUT', '--from must be a non-empty value');
}
}
const trackerRaw = pick(input, ['tracker plan review items', 'trackerPlanReviewItems', 'tracker_plan_review_items', 'planReviewItems', 'reviewItems', 'trackerItems', 'tracker plan review item', 'reviews', 'items']);
if (trackerRaw !== undefined && typeof trackerRaw !== 'string' && !Array.isArray(trackerRaw) && !isRecord(trackerRaw)) {
throw makeError('INVALID_INPUT', 'tracker plan review items must be a list or text');
}
let rawLatestItem: unknown = undefined;
if (Array.isArray(trackerRaw) && trackerRaw.length > 0) {
rawLatestItem = trackerRaw[trackerRaw.length - 1];
}
let selectedItem = 'latest';
if (fromValue !== undefined) {
selectedItem = fromValue;
} else if (rawLatestItem !== undefined) {
const found = extractIdString(rawLatestItem);
if (found !== undefined) {
selectedItem = found;
}
} else if (typeof trackerRaw === 'string' && trackerRaw.trim().length > 0) {
const trimmed = trackerRaw.trim();
if (trimmed.length <= 120 && !trimmed.includes('\n')) {
selectedItem = trimmed;
}
} else if (isRecord(trackerRaw)) {
const found = extractIdString(trackerRaw);
if (found !== undefined) {
selectedItem = found;
rawLatestItem = trackerRaw;
}
}
const depsRecord = deps as unknown as Record<string, unknown> | null | undefined;
let reader: unknown = undefined;
if (depsRecord && typeof depsRecord === 'object') {
reader = depsRecord['tracker.read-review'];
if (typeof reader !== 'function') {
const alt = depsRecord['tracker'];
if (typeof alt === 'function') {
reader = alt;
} else if (isRecord(alt)) {
const nested = alt['read-review'];
if (typeof nested === 'function') {
reader = nested;
} else {
const nestedAlt = alt['readReview'];
if (typeof nestedAlt === 'function') {
reader = nestedAlt;
}
}
}
}
}
if (typeof reader !== 'function') {
throw makeError('CAPTURE_FAILED', 'tracker reader is unavailable');
}
const readFn = reader as ReadReviewFn;
let reply: Record<string, unknown> = {};
try {
const result = await readFn('read-review', { item: selectedItem });
if (!isRecord(result)) {
throw makeError('CAPTURE_FAILED', 'tracker reply must be an object');
}
reply = result;
} catch (caught) {
if (caught instanceof Error) {
const codeValue = (caught as Error & { code?: unknown }).code;
if (codeValue === 'INVALID_INPUT' || codeValue === 'DISALLOWED_FLAG' || codeValue === 'CAPTURE_FAILED') {
throw makeError(codeValue, caught.message);
}
throw makeError('CAPTURE_FAILED', caught.message.length > 0 ? caught.message : 'tracker read failed');
}
throw makeError('CAPTURE_FAILED', 'tracker read failed');
}
const replyError = reply['error'];
if (typeof replyError === 'string' && replyError.length > 0) {
if (replyError === 'INVALID_INPUT' || replyError === 'DISALLOWED_FLAG' || replyError === 'CAPTURE_FAILED') {
throw makeError(replyError, 'tracker read failed');
}
throw makeError('CAPTURE_FAILED', 'tracker read failed');
}
if (isRecord(replyError)) {
const codeField = replyError['code'];
if (codeField === 'INVALID_INPUT' || codeField === 'DISALLOWED_FLAG' || codeField === 'CAPTURE_FAILED') {
throw makeError(codeField, 'tracker read failed');
}
throw makeError('CAPTURE_FAILED', 'tracker read failed');
}
let content: unknown = undefined;
if (Object.prototype.hasOwnProperty.call(reply, 'content')) {
content = reply['content'];
} else if (Object.prototype.hasOwnProperty.call(reply, 'latest plan review item') || Object.prototype.hasOwnProperty.call(reply, 'rework feedback') || Object.prototype.hasOwnProperty.call(reply, 'feedback') || Object.prototype.hasOwnProperty.call(reply, 'latestPlanReviewItem') || Object.prototype.hasOwnProperty.call(reply, 'reworkFeedback')) {
content = reply;
} else {
throw makeError('CAPTURE_FAILED', 'tracker reply is missing content');
}
if (content === undefined || content === null || content === '' || (Array.isArray(content) && content.length === 0) || (isRecord(content) && Object.keys(content).length === 0)) {
throw makeError('CAPTURE_FAILED', 'tracker content is empty');
}
const parsed = parseUnknownContent(content);
// Keep the item reference separate from prose that could be mistaken for an approval.
if (parsed.tracker) {
	return { 'latest plan review item': selectedItem, 'rework feedback': parsed.feedback };
}
let latestOut: unknown = parsed.latest;
let feedbackOut: unknown = parsed.feedback;
if (feedbackOut === undefined) {
if (typeof content === 'string' && content.trim().length > 0) {
if (typeof parsed.latest === 'string' && parsed.latest.length > 0) {
feedbackOut = parsed.latest;
} else {
feedbackOut = content.trim();
}
} else {
feedbackOut = valueToText(content);
}
}
if (feedbackOut !== undefined && typeof feedbackOut !== 'string') {
const text = valueToText(feedbackOut);
if (text !== undefined) {
feedbackOut = text;
}
}
if (latestOut === undefined || latestOut === null || (typeof latestOut === 'string' && latestOut.trim().length === 0)) {
if (rawLatestItem !== undefined) {
latestOut = rawLatestItem;
} else if (fromValue !== undefined) {
latestOut = fromValue;
} else {
latestOut = selectedItem;
}
}
if (typeof latestOut === 'string') {
latestOut = latestOut.trim();
}
if (typeof feedbackOut === 'string') {
feedbackOut = feedbackOut.trim();
}
if (latestOut === undefined || latestOut === null || (typeof latestOut === 'string' && latestOut.length === 0) || (Array.isArray(latestOut) && latestOut.length === 0)) {
throw makeError('CAPTURE_FAILED', 'latest plan review item is empty');
}
if (feedbackOut === undefined || feedbackOut === null || (typeof feedbackOut === 'string' && feedbackOut.length === 0) || (Array.isArray(feedbackOut) && feedbackOut.length === 0)) {
throw makeError('CAPTURE_FAILED', 'rework feedback is empty');
}
return { 'latest plan review item': latestOut, 'rework feedback': feedbackOut };
}
