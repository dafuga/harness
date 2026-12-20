type Rec = Record<string, unknown>;
function makeError(code: string, message: string): Error {
const e = new Error(code + ': ' + message) as Error & { code: string };
e.name = code;
e.code = code;
return e;
}
function isObj(v: unknown): v is Rec {
return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function str(v: unknown): string | undefined {
return typeof v === 'string' && v.trim().length > 0 ? v : undefined;
}
function hasKey(input: Rec, keys: string[]): boolean {
return keys.some((k) => Object.prototype.hasOwnProperty.call(input, k));
}
function pick(input: Rec, keys: string[]): unknown {
for (const k of keys) {
if (Object.prototype.hasOwnProperty.call(input, k)) return input[k];
}
return undefined;
}
function arr(v: unknown): unknown[] {
if (Array.isArray(v)) return v;
if (v === undefined || v === null || v === '') return [];
return [v];
}
function classify(item: unknown, photos: unknown[], files: unknown[]): void {
if (isObj(item)) {
const kind = (str(item.kind) || str(item.type) || str(item.mimeType) || '').toLowerCase();
if (kind.indexOf('photo') >= 0 || kind.indexOf('image') >= 0) photos.push(item);
else files.push(item);
} else {
files.push(item);
}
}
function partsFrom(raw: unknown): { text: string; photos: unknown[]; files: unknown[] } {
const photos: unknown[] = [];
const files: unknown[] = [];
let text = '';
if (typeof raw === 'string') {
text = raw;
} else if (Array.isArray(raw)) {
const bits: string[] = [];
for (const item of raw) {
if (typeof item === 'string') {
bits.push(item);
} else if (isObj(item)) {
const inner = partsFrom(item);
if (inner.text) bits.push(inner.text);
for (const p of inner.photos) photos.push(p);
for (const f of inner.files) files.push(f);
if (!inner.text && inner.photos.length === 0 && inner.files.length === 0) classify(item, photos, files);
} else {
classify(item, photos, files);
}
}
text = bits.join(' ');
} else if (isObj(raw)) {
text = str(raw.text) || str(raw.body) || str(raw.content) || str(raw.message) || '';
for (const p of arr(raw.photos)) photos.push(p);
for (const p of arr(raw.images)) photos.push(p);
for (const f of arr(raw.files)) files.push(f);
for (const a of arr(raw.attachments)) classify(a, photos, files);
}
return { text, photos, files };
}
export async function executeProjectCommentThread(input: Record<string, unknown>): Promise<Record<string, unknown>> {
const inputObj: Rec = isObj(input) ? input : {};
const micKeys = ['microphoneAllowed', 'micAllowed', 'microphonePermission', 'micPermission'];
const actionsRaw = pick(inputObj, ['$actions', 'actions', 'actionErrors']);
const actionList: unknown[] = Array.isArray(actionsRaw) ? actionsRaw : actionsRaw === undefined ? [] : [actionsRaw];
for (const a of actionList) {
if (typeof a === 'string' && a.trim().length > 0) {
const up = a.toUpperCase();
if (up.indexOf('MICROPHONE') >= 0) throw makeError('MICROPHONE_NOT_ALLOWED', 'microphone permission was not allowed');
if (up.indexOf('PART') >= 0 && up.indexOf('GONE') >= 0) throw makeError('PICKED_PART_GONE', 'the picked part is no longer available');
throw makeError('AGENT_CANNOT_MAKE_CHANGE', 'an earlier action failed and the change cannot be made');
}
if (isObj(a)) {
const failing = a.fatal === true || a.ok === false || a.status === 'failed' || a.status === 'error' || (a.error !== undefined && a.error !== null && a.error !== false && a.error !== '');
if (failing) {
const em = (str(a.code) || str(a.errorCode) || str(a.error) || str(a.message) || '').toUpperCase();
if (em.indexOf('MICROPHONE') >= 0) throw makeError('MICROPHONE_NOT_ALLOWED', 'microphone permission was not allowed');
if (em.indexOf('PART') >= 0 && em.indexOf('GONE') >= 0) throw makeError('PICKED_PART_GONE', 'the picked part is no longer available');
throw makeError('AGENT_CANNOT_MAKE_CHANGE', 'an earlier action failed and the change cannot be made');
}
}
}
const inputMic = pick(inputObj, micKeys);
if (inputMic === false || inputObj.microphoneNotAllowed === true || (typeof inputMic === 'string' && inputMic.toLowerCase().indexOf('denied') >= 0)) {
throw makeError('MICROPHONE_NOT_ALLOWED', 'microphone permission was not allowed');
}
let targetRaw: unknown = pick(inputObj, ['scoped target', 'scopedTarget', 'scoped_target', 'target']);
if (targetRaw === undefined && (isObj(inputObj.pickedPart) || (str(inputObj.partId) !== undefined && str(inputObj.name) !== undefined))) {
targetRaw = inputObj;
}
let target: Rec = {};
if (typeof targetRaw === 'string' && targetRaw.trim().length > 0) {
target = { id: targetRaw, partId: targetRaw };
} else if (isObj(targetRaw)) {
target = targetRaw;
} else {
throw makeError('PICKED_PART_GONE', 'scoped target is missing');
}
const picked: Rec = isObj(target.pickedPart) ? target.pickedPart : {};
const partIdRaw = str(target.partId) || str(picked.id) || str(target.id) || str(target.pickedPartId);
if (!partIdRaw) throw makeError('PICKED_PART_GONE', 'scoped target has no picked part');
const partId: string = partIdRaw;
if (target.gone === true || target.pickedPartGone === true || picked.gone === true || target.status === 'gone' || target.status === 'missing') {
throw makeError('PICKED_PART_GONE', 'the picked part is no longer available');
}
if (target.authorized === false || picked.authorized === false) {
throw makeError('AGENT_CANNOT_MAKE_CHANGE', 'the agent is not authorized to make this change');
}
const targetMic = pick(target, micKeys);
if (targetMic === false || (typeof targetMic === 'string' && targetMic.toLowerCase().indexOf('denied') >= 0)) {
throw makeError('MICROPHONE_NOT_ALLOWED', 'microphone permission was not allowed');
}
const revision = typeof target.revision === 'number' ? target.revision : typeof picked.revision === 'number' ? picked.revision : undefined;
const designVersion = str(target.designVersion) || str(picked.designVersion);
const targetName = str(target.name) || str(picked.name) || partId;
const contentRaw = pick(inputObj, ['text, photos and files', 'textPhotosAndFiles', 'text_photos_and_files', 'content', 'draft', 'newComment']);
const hasTopContent = hasKey(inputObj, ['text', 'photos', 'files', 'attachments']);
const commentsRaw = pick(inputObj, ['comments', 'commentThreads', 'comment_threads', 'threads', 'existingComments']);
if (contentRaw === undefined && !hasTopContent && commentsRaw === undefined) {
throw makeError('AGENT_CANNOT_MAKE_CHANGE', 'text, photos and files and comments are missing');
}
if (isObj(contentRaw) && contentRaw.microphoneAllowed === false) {
throw makeError('MICROPHONE_NOT_ALLOWED', 'microphone permission was not allowed');
}
let content = partsFrom(contentRaw);
if (hasTopContent) {
const top = partsFrom({ text: inputObj.text, photos: inputObj.photos, files: inputObj.files, attachments: inputObj.attachments });
if (contentRaw === undefined) {
content = top;
} else {
if (!content.text && top.text) content.text = top.text;
content.photos = content.photos.concat(top.photos);
content.files = content.files.concat(top.files);
}
}
function normalizeComment(raw: unknown, idx: number): Rec | null {
if (typeof raw === 'string') {
if (raw.trim().length === 0) return null;
return {
id: 'thread-' + (idx + 1),
targetId: partId,
partId,
text: raw,
photos: [],
files: [],
attachments: [],
status: 'open',
sent: true,
localOnly: false,
storedOnDevice: false
};
}
if (!isObj(raw)) return null;
const p = partsFrom(raw);
const statusRaw = str(raw.status);
const unsent = raw.sent === false || raw.localOnly === true || statusRaw === 'draft' || statusRaw === 'unsent' || statusRaw === 'local' || statusRaw === 'pending';
return {
id: str(raw.id) || str(raw.threadId) || 'thread-' + (idx + 1),
targetId: str(raw.targetId) || str(raw.partId) || partId,
partId: str(raw.partId) || partId,
text: p.text,
photos: p.photos,
files: p.files,
attachments: p.photos.concat(p.files),
status: statusRaw || (unsent ? 'unsent' : 'open'),
sent: unsent ? false : typeof raw.sent === 'boolean' ? raw.sent : true,
localOnly: unsent,
storedOnDevice: unsent ? true : raw.storedOnDevice === true
};
}
const threads: Rec[] = [];
let commentList: unknown[] = [];
if (Array.isArray(commentsRaw)) {
commentList = commentsRaw;
} else if (isObj(commentsRaw) && Array.isArray(commentsRaw.threads)) {
commentList = commentsRaw.threads;
} else if (commentsRaw !== undefined && commentsRaw !== null && commentsRaw !== '') {
commentList = [commentsRaw];
}
commentList.forEach((c, i) => {
const t = normalizeComment(c, i);
if (t) threads.push(t);
});
const hasNew = content.text.trim().length > 0 || content.photos.length > 0 || content.files.length > 0;
if (hasNew) {
const dupIdx = content.text ? threads.findIndex((t) => t.text === content.text && JSON.stringify(t.photos) === JSON.stringify(content.photos) && JSON.stringify(t.files) === JSON.stringify(content.files)) : -1;
if (dupIdx >= 0) {
if (threads[dupIdx].status !== 'resolved') threads[dupIdx].status = 'unsent';
threads[dupIdx].sent = false;
threads[dupIdx].localOnly = true;
threads[dupIdx].storedOnDevice = true;
} else {
threads.push({
id: 'thread-' + (threads.length + 1),
targetId: partId,
partId,
text: content.text,
photos: content.photos,
files: content.files,
attachments: content.photos.concat(content.files),
status: 'unsent',
sent: false,
localOnly: true,
storedOnDevice: true
});
}
}
const markers: Rec[] = threads.map((t, i) => {
const marker: Rec = {
id: 'marker-' + partId + '-' + (i + 1),
threadId: t.id,
targetId: partId,
partId,
kind: 'comment',
status: t.status,
sent: t.sent,
localOnly: t.localOnly
};
if (designVersion) marker.designVersion = designVersion;
if (revision !== undefined) marker.revision = revision;
if (targetName) marker.name = targetName;
const txt = typeof t.text === 'string' ? t.text : '';
if (txt) marker.label = txt.slice(0, 80);
return marker;
});
return { 'comment threads': threads, markers };
}
