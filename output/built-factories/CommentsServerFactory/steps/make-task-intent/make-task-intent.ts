type Obj = Record<string, unknown>;
function fail(code: string, message: string): never {
const error = new Error(message) as Error & { code: string };
error.code = code;
throw error;
}
function isRecord(value: unknown): value is Obj {
return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function asRecord(value: unknown): Obj | undefined {
return isRecord(value) ? value : undefined;
}
function asText(value: unknown): string | undefined {
return typeof value === 'string' && value.trim().length > 0 ? value : undefined;
}
function asBool(value: unknown): boolean | undefined {
if (typeof value === 'boolean') return value;
if (typeof value === 'string') {
const lowered = value.trim().toLowerCase();
if (lowered === 'true') return true;
if (lowered === 'false') return false;
}
if (typeof value === 'number') {
if (value === 1) return true;
if (value === 0) return false;
}
return undefined;
}
function firstPresent(record: Obj | undefined, keys: string[]): unknown {
if (!record) return undefined;
for (const key of keys) {
if (record[key] !== undefined) return record[key];
}
return undefined;
}
function firstText(record: Obj | undefined, keys: string[]): string | undefined {
if (!record) return undefined;
for (const key of keys) {
const text = asText(record[key]);
if (text !== undefined) return text;
}
return undefined;
}
function textList(value: unknown): string[] {
if (typeof value === 'string') {
return value.trim().length > 0 ? [value] : [];
}
if (Array.isArray(value)) {
const out: string[] = [];
for (const entry of value) {
const text = asText(entry);
if (text !== undefined) out.push(text);
}
return out;
}
return [];
}
function hashText(text: string): string {
let first = 2166136261;
let second = 16777619 ^ text.length;
for (let index = 0; index < text.length; index += 1) {
const code = text.charCodeAt(index);
first ^= code;
first = Math.imul(first, 16777619);
second ^= code + index + 1;
second = Math.imul(second, 16777619);
}
const firstHex = (first >>> 0).toString(16);
const secondHex = (second >>> 0).toString(16);
return firstHex.padStart(8, '0') + secondHex.padStart(8, '0');
}
function checkRevisionPair(record: Obj | undefined, label: string): void {
const revision = firstText(record, ['revision', 'currentRevision']);
const expected = firstText(record, ['expectedRevision', 'expectedRev']);
if (revision !== undefined && expected !== undefined && revision !== expected) {
fail('REVISION_CONFLICT', label + ' revision ' + revision + ' does not match expected revision ' + expected + '.');
}
}
type AgentInfo = { id: string | undefined; projectId: string | undefined; forbidden: boolean; busy: boolean };
function describeAgent(value: unknown): AgentInfo {
const direct = asText(value);
if (direct !== undefined) return { id: direct, projectId: undefined, forbidden: false, busy: false };
const record = asRecord(value);
if (!record) return { id: undefined, projectId: undefined, forbidden: false, busy: false };
const forbiddenFlag = asBool(firstPresent(record, ['forbidden', 'resolveForbidden', 'agentResolveForbidden', 'wakeForbidden']));
const allowedFlag = asBool(firstPresent(record, ['authorized', 'allowed']));
const forbidden = forbiddenFlag === true || allowedFlag === false;
const statusText = (firstText(record, ['status', 'state']) || '').toLowerCase();
const busyStatus = ['busy', 'unavailable', 'offline', 'disabled', 'away', 'full', 'maxed'].includes(statusText);
const busyTrue = asBool(record['busy']) === true;
const busyFalseFree = asBool(record['free']) === false || asBool(record['available']) === false;
const busy = busyTrue || busyFalseFree || busyStatus;
return { id: firstText(record, ['id', 'agentId', 'name']), projectId: firstText(record, ['projectId']), forbidden, busy };
}
function resolveAgent(containers: (Obj | undefined)[], extras: (Obj | undefined)[], projectId: string): { agentId: string; source: string } {
const all: Obj[] = [];
for (const item of containers) { if (item) all.push(item); }
for (const item of extras) { if (item) all.push(item); }
for (const record of all) {
const forbiddenFlag = asBool(firstPresent(record, ['agentResolveForbidden', 'resolveAgentForbidden', 'wakeForbidden', 'agentWakeForbidden', 'forbiddenAgent']));
const wakeAllowed = asBool(firstPresent(record, ['canWakeAgent', 'wakeAllowed', 'agentWakeAllowed']));
if (forbiddenFlag === true || wakeAllowed === false) {
fail('AGENT_RESOLVE_FORBIDDEN', 'Resolving an agent for this project is forbidden.');
}
}
for (const record of all) {
if (asBool(record['noAgentFree']) === true) fail('NO_AGENT_FREE', 'No free agent is available for project ' + projectId + '.');
if (asBool(record['hasFreeAgent']) === false) fail('NO_AGENT_FREE', 'No free agent is available for project ' + projectId + '.');
if (asBool(record['agentFree']) === false) fail('NO_AGENT_FREE', 'No free agent is available for project ' + projectId + '.');
if (asBool(record['anyAgentFree']) === false) fail('NO_AGENT_FREE', 'No free agent is available for project ' + projectId + '.');
if (asBool(record['freeAgentAvailable']) === false) fail('NO_AGENT_FREE', 'No free agent is available for project ' + projectId + '.');
}
const arrayKeys = ['freeAgents', 'availableAgents', 'agents', 'candidateAgents', 'agentCandidates'];
for (const record of all) {
for (const key of arrayKeys) {
const value = record[key];
if (!Array.isArray(value)) continue;
if (value.length === 0) fail('NO_AGENT_FREE', 'No free agent is available for project ' + projectId + '.');
let sawUsable = false;
let sawBusy = false;
let sawForbidden = false;
let sawMismatch = false;
for (const entry of value) {
const info = describeAgent(entry);
if (info.forbidden) { sawForbidden = true; continue; }
if (info.projectId !== undefined && info.projectId !== projectId) { sawMismatch = true; continue; }
sawUsable = true;
if (info.busy) { sawBusy = true; continue; }
return { agentId: info.id || ('agent:' + projectId), source: 'configured-agent-list' };
}
if (sawUsable && sawBusy) fail('NO_AGENT_FREE', 'No free agent is available for project ' + projectId + '.');
if (sawForbidden || sawMismatch) fail('AGENT_RESOLVE_FORBIDDEN', 'No agent for this project can be resolved.');
fail('NO_AGENT_FREE', 'No free agent is available for project ' + projectId + '.');
}
}
const agentKeys = ['agent', 'assignedAgent', 'preferredAgent', 'projectAgent', 'wakeAgent'];
const idKeys = ['agentId', 'assignedAgentId', 'preferredAgentId', 'projectAgentId', 'wakeAgentId'];
for (const record of all) {
for (const key of agentKeys) {
const raw = record[key];
if (raw === undefined || raw === null || raw === true || raw === false) continue;
const info = describeAgent(raw);
if (info.forbidden) fail('AGENT_RESOLVE_FORBIDDEN', 'Resolving an agent for this project is forbidden.');
if (info.projectId !== undefined && info.projectId !== projectId) fail('AGENT_RESOLVE_FORBIDDEN', 'The configured agent belongs to a different project.');
if (info.busy) fail('NO_AGENT_FREE', 'No free agent is available for project ' + projectId + '.');
return { agentId: info.id || ('agent:' + projectId), source: 'configured-agent' };
}
for (const key of idKeys) {
const id = asText(record[key]);
if (id !== undefined) return { agentId: id, source: 'configured-agent-id' };
}
}
return { agentId: 'agent:' + projectId, source: 'project-agent-default' };
}
type ScopeContext = { projectId: string; partId: string | undefined; pageId: string | undefined; commentId: string | undefined; host: string | undefined; requester: string | undefined };
function scopeMatches(entry: unknown, ctx: ScopeContext): boolean {
const direct = asText(entry);
if (direct !== undefined) {
const lowered = direct.trim().toLowerCase();
const grants = ['write', 'create', 'task', 'tasks', 'comment', 'comments', 'intent', 'wake', 'agent', 'all', '*'];
if (grants.includes(lowered)) return true;
const ids = [ctx.projectId, ctx.partId, ctx.pageId, ctx.commentId, ctx.host, ctx.requester];
for (const id of ids) { if (id !== undefined && lowered === id.toLowerCase()) return true; }
return false;
}
const record = asRecord(entry);
if (!record) return false;
if (asBool(firstPresent(record, ['write', 'canWrite', 'allowed'])) === false) return false;
const checks: Array<[string, string | undefined]> = [['projectId', ctx.projectId], ['partId', ctx.partId], ['pageId', ctx.pageId], ['commentId', ctx.commentId], ['host', ctx.host], ['requester', ctx.requester]];
let saw = false;
for (const pair of checks) {
const val = asText(record[pair[0]]);
if (val !== undefined) { saw = true; if (pair[1] !== undefined && val !== pair[1]) return false; }
}
return saw;
}
export async function executeMakeTaskIntent(input: Record<string, unknown>): Promise<Record<string, unknown>> {
const root: Obj = isRecord(input) ? input : {};
const scoped = asRecord(root['scoped-access'] ?? root['scopedAccess'] ?? root['scoped_access']);
if (!scoped) fail('SCOPE_UNAUTHORIZED', 'scoped-access is missing or is not an object.');
const selectionRaw = root['selection'];
if (selectionRaw === undefined || selectionRaw === null) fail('SCOPE_UNAUTHORIZED', 'selection is missing.');
const contentRaw = root['content'];
if (contentRaw === undefined || contentRaw === null) fail('SCOPE_UNAUTHORIZED', 'content is missing.');
const commentsRaw = root['comments'];
if (commentsRaw === undefined || commentsRaw === null) fail('SCOPE_UNAUTHORIZED', 'comments is missing.');
const selection = asRecord(selectionRaw);
const content = asRecord(contentRaw);
let commentValues: unknown[] = [];
if (Array.isArray(commentsRaw)) commentValues = commentsRaw;
else if (isRecord(commentsRaw)) commentValues = [commentsRaw];
else { fail('SCOPE_UNAUTHORIZED', 'comments must be a list of comment objects.'); commentValues = []; }
if (commentValues.length === 0) fail('SCOPE_UNAUTHORIZED', 'comments is empty.');
const authorized = asBool(firstPresent(scoped, ['authorized', 'allowed', 'accessGranted', 'granted']));
if (authorized === false) fail('PROJECT_FORBIDDEN', 'Requester is not authorized for this project.');
const writeAccess = asBool(firstPresent(scoped, ['write', 'canWrite', 'writeAccess']));
if (writeAccess === false) fail('SCOPE_UNAUTHORIZED', 'Scoped access does not include write access for task creation.');
checkRevisionPair(scoped, 'scoped-access');
checkRevisionPair(selection, 'selection');
checkRevisionPair(content, 'content');
const visible: Obj[] = [];
for (let index = 0; index < commentValues.length; index += 1) {
const rec = asRecord(commentValues[index]);
if (!rec) fail('SCOPE_UNAUTHORIZED', 'comments[' + index + '] is not an object.');
if (asBool(rec['visible']) === false) continue;
const status = (asText(rec['status']) || '').toLowerCase();
if (['deleted', 'hidden', 'removed'].includes(status)) continue;
visible.push(rec);
}
if (visible.length === 0) fail('SCOPE_UNAUTHORIZED', 'No visible comments are present.');
let projectId = firstText(scoped, ['projectId', 'project_id']);
if (!projectId) projectId = firstText(selection, ['projectId', 'project_id']);
if (!projectId) projectId = firstText(content, ['projectId', 'project_id']);
if (!projectId) projectId = firstText(visible[0], ['projectId', 'project_id']);
if (!projectId) fail('PROJECT_FORBIDDEN', 'A projectId is missing from the inputs.');
const projectSources: Array<[Obj | undefined, string]> = [[scoped, 'scoped-access'], [selection, 'selection'], [content, 'content']];
for (const pair of projectSources) {
const pid = firstText(pair[0], ['projectId', 'project_id']);
if (pid !== undefined && pid !== projectId) fail('PROJECT_FORBIDDEN', pair[1] + ' belongs to a different project than ' + projectId + '.');
}
for (let index = 0; index < visible.length; index += 1) {
const pid = firstText(visible[index], ['projectId', 'project_id']);
if (pid !== undefined && pid !== projectId) fail('PROJECT_FORBIDDEN', 'comments[' + index + '] belongs to a different project than ' + projectId + '.');
}
let selectedIds: string[] = [];
if (selection) {
for (const key of ['commentIds', 'selectedCommentIds', 'selectedIds', 'commentId']) {
selectedIds = selectedIds.concat(textList(selection[key]));
}
}
let candidates = visible;
if (selectedIds.length > 0) {
candidates = visible.filter(function (rec) { const cid = firstText(rec, ['id', 'commentId']); return cid !== undefined && selectedIds.includes(cid); });
if (candidates.length === 0) fail('SCOPE_UNAUTHORIZED', 'The selected comments are not present in comments.');
}
const requester = firstText(scoped, ['requester', 'requesterId', 'userId', 'actorId']);
const host = firstText(scoped, ['host', 'hostId']) || firstText(selection, ['host', 'hostId']) || firstText(content, ['host', 'hostId']);
const revision = firstText(scoped, ['revision', 'currentRevision']);
const expectedRevision = firstText(scoped, ['expectedRevision', 'expectedRev']);
const scopeRaw = scoped ? scoped['scope'] : undefined;
const scopeRecord = asRecord(scopeRaw);
const selectionPartId = firstText(selection, ['partId']);
const selectionPageId = firstText(selection, ['pageId']);
const firstComment = candidates[0];
const ctxPart = selectionPartId || firstText(firstComment, ['partId']) || firstText(content, ['partId']);
const ctxPage = selectionPageId || firstText(firstComment, ['pageId']) || firstText(content, ['pageId']);
const ctxComment = firstText(firstComment, ['id', 'commentId']);
if (scopeRaw !== null && scopeRaw !== undefined && scopeRaw !== true) {
const scopeText = asText(scopeRaw);
if (scopeText !== undefined) {
const lowered = scopeText.trim().toLowerCase();
const idValues = [projectId, ctxPart, ctxPage, ctxComment, host, requester];
const matchesId = idValues.some(function (val) { return val !== undefined && lowered === val.toLowerCase(); });
const mentionsGrant = ['write', 'create', 'task', 'comment', 'intent', 'wake', 'agent', 'all'].some(function (token) { return lowered.includes(token); }) || lowered.includes('*');
if (!matchesId && !mentionsGrant) fail('SCOPE_UNAUTHORIZED', 'Scoped access scope does not cover this request.');
} else if (Array.isArray(scopeRaw)) {
if (scopeRaw.length === 0) fail('SCOPE_UNAUTHORIZED', 'Scoped access scope is empty.');
const ctx: ScopeContext = { projectId, partId: ctxPart, pageId: ctxPage, commentId: ctxComment, host, requester };
let matched = false;
for (const entry of scopeRaw) { if (scopeMatches(entry, ctx)) matched = true; }
if (!matched) fail('SCOPE_UNAUTHORIZED', 'Scoped access scope does not cover this request.');
} else if (scopeRecord) {
if (asBool(firstPresent(scopeRecord, ['write', 'canWrite', 'allowed'])) === false) fail('SCOPE_UNAUTHORIZED', 'Scoped access scope does not include write access.');
const checks: Array<[string, string | undefined]> = [['projectId', projectId], ['partId', ctxPart], ['pageId', ctxPage], ['commentId', ctxComment], ['host', host], ['requester', requester]];
for (const pair of checks) {
const val = asText(scopeRecord[pair[0]]);
if (val !== undefined && pair[1] !== undefined && val !== pair[1]) fail('SCOPE_UNAUTHORIZED', 'Scoped access scope does not cover ' + pair[0] + '.');
}
const listChecks: Array<[string, string | undefined]> = [['allowedProjectIds', projectId], ['projectIds', projectId], ['partIds', ctxPart], ['pageIds', ctxPage], ['commentIds', ctxComment], ['allowedPartIds', ctxPart], ['allowedPageIds', ctxPage]];
for (const pair of listChecks) {
const ids = textList(scopeRecord[pair[0]]);
if (ids.length > 0 && pair[1] !== undefined && !ids.includes(pair[1])) fail('SCOPE_UNAUTHORIZED', 'Scoped access scope does not cover ' + pair[0] + '.');
}
} else {
fail('SCOPE_UNAUTHORIZED', 'Scoped access scope is not supported.');
}
}
const scopePartId = scopeRecord ? firstText(scopeRecord, ['partId']) : undefined;
const scopePageId = scopeRecord ? firstText(scopeRecord, ['pageId']) : undefined;
const intents: Obj[] = [];
const commentIds: string[] = [];
for (let index = 0; index < candidates.length; index += 1) {
const comment = candidates[index];
const suppliedPartId = firstText(comment, ['partId']);
const suppliedPageId = firstText(comment, ['pageId']);
if (selectionPartId && suppliedPartId && suppliedPartId !== selectionPartId) fail('SCOPE_UNAUTHORIZED', 'A comment is outside the selected part.');
if (selectionPageId && suppliedPageId && suppliedPageId !== selectionPageId) fail('SCOPE_UNAUTHORIZED', 'A comment is outside the selected page.');
if (scopePartId && suppliedPartId && suppliedPartId !== scopePartId) fail('SCOPE_UNAUTHORIZED', 'A comment is outside the scoped part.');
if (scopePageId && suppliedPageId && suppliedPageId !== scopePageId) fail('SCOPE_UNAUTHORIZED', 'A comment is outside the scoped page.');
const partId = suppliedPartId || selectionPartId || firstText(content, ['partId']);
const pageId = suppliedPageId || selectionPageId || firstText(content, ['pageId']);
const versionId = firstText(comment, ['versionId', 'version']) || firstText(selection, ['versionId']) || firstText(content, ['versionId']);
const authorId = firstText(comment, ['authorId', 'author', 'createdBy']) || requester;
const body = firstText(comment, ['body', 'text', 'message', 'content']) || firstText(content, ['body', 'text', 'title']) || firstText(selection, ['body', 'text', 'title']) || '';
const title = firstText(comment, ['title']) || (body.length > 120 ? body.slice(0, 117) + '...' : body);
let commentId = firstText(comment, ['id', 'commentId']);
if (!commentId) {
const seed = [projectId, partId || '', pageId || '', versionId || '', authorId || '', body, String(index)].join('|');
commentId = 'comment-' + hashText(seed).slice(0, 12);
}
commentIds.push(commentId);
const keySeed = [projectId, commentId, partId || '', pageId || '', versionId || '', authorId || '', body].join('|');
const idempotencyKey = 'task-intent:' + projectId + ':' + commentId + ':' + hashText(keySeed);
intents.push({
id: 'task-intent:' + projectId + ':' + commentId,
idempotencyKey,
kind: 'make-task-intent',
operation: 'create-task',
factory: 'tasks-server-factory',
projectId,
commentId,
partId: partId || null,
pageId: pageId || null,
versionId: versionId || null,
authorId: authorId || null,
requester: requester || null,
host: host || null,
revision: revision || null,
title,
body,
status: 'intent',
});
}
const overallSeed = intents.map(function (intent) { return String(intent['idempotencyKey']); }).join('|');
const overallHash = hashText(overallSeed);
const agent = resolveAgent([content, selection, scoped, root], [scopeRecord], projectId);
const wakes: Obj[] = [];
const taskIntentIds: string[] = [];
for (const intent of intents) {
const taskId = String(intent['id']);
taskIntentIds.push(taskId);
wakes.push({
id: 'agent-wake-intent:' + projectId + ':' + agent.agentId + ':' + taskId,
idempotencyKey: 'agent-wake:' + projectId + ':' + agent.agentId + ':' + String(intent['idempotencyKey']),
kind: 'agent-wake-intent',
operation: 'wake-agent',
projectId,
agentId: agent.agentId,
targetAgentId: agent.agentId,
taskIntentId: taskId,
commentId: intent['commentId'] || null,
host: host || null,
revision: revision || null,
});
}
const taskIntent: Obj = {
id: 'task-intent:' + projectId + ':' + overallHash,
idempotencyKey: 'task-intent:' + projectId + ':' + overallHash,
kind: 'make-task-intent',
operation: 'create-task',
factory: 'tasks-server-factory',
projectId,
requester: requester || null,
host: host || null,
revision: revision || null,
expectedRevision: expectedRevision || null,
count: intents.length,
commentIds,
intents,
};
const wakeIntent: Obj = {
id: 'agent-wake-intent:' + projectId + ':' + agent.agentId + ':' + overallHash,
idempotencyKey: 'agent-wake:' + projectId + ':' + agent.agentId + ':' + overallHash,
kind: 'agent-wake-intent',
operation: 'wake-agent',
projectId,
agentId: agent.agentId,
targetAgentId: agent.agentId,
agentSource: agent.source,
requester: requester || null,
host: host || null,
revision: revision || null,
count: wakes.length,
taskIntentId: taskIntentIds[0] || null,
taskIntentIds,
commentIds,
wakes,
intents: wakes,
};
return { 'task-intent': taskIntent, 'agent-wake-intent': wakeIntent };
}