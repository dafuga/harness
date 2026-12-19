type Rec = Record<string, unknown>;
function fail(code: string, message: string): never {
const err = new Error(code + ': ' + message) as Error & { code: string };
err.code = code;
throw err;
}
function isRec(v: unknown): v is Rec {
return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function asList(v: unknown): unknown[] {
if (Array.isArray(v)) return v;
if (v === undefined || v === null) return [];
return [v];
}
function str(v: unknown): string | undefined {
return typeof v === 'string' && v.length > 0 ? v : undefined;
}
function strList(v: unknown): string[] {
const out: string[] = [];
for (const item of asList(v)) {
const s = str(item);
if (s) out.push(s);
}
return out;
}
function typeOf(rec: Rec): string | undefined {
return str(rec.type) || str(rec.operation) || str(rec.action) || str(rec.kind);
}
function idOf(v: unknown): string | undefined {
const s = str(v);
if (s) return s;
if (isRec(v)) return str(v.id) || str(v.name) || str(v.project) || str(v.projectId);
return undefined;
}
export async function executeBuildWriteResponse(input: Record<string, unknown>): Promise<Record<string, unknown>> {
let raw: unknown = undefined;
if (isRec(input)) {
raw = input['verified-write-data'] ?? input.verifiedWriteData ?? input.verified_write_data ?? input.data ?? input.output ?? input.result;
if (raw === undefined && (input.writes !== undefined || input.verified !== undefined || input.project !== undefined)) raw = input;
}
if (typeof raw === 'string') {
const text = raw;
try {
raw = JSON.parse(text);
} catch {
fail('HOST_READ_FAILED', 'verified write data is not readable');
}
}
if (isRec(raw) && isRec(raw['verified-write-data'])) raw = raw['verified-write-data'];
if (!isRec(raw)) fail('HOST_READ_FAILED', 'verified-write-data is missing');
const data: Rec = raw;
if (data.verified !== true) {
const list = asList(data.writes ?? data.receipts ?? data.writeReceipts);
const anyVerified = list.some((w) => isRec(w) && w.verified === true);
if (!anyVerified) fail('RECEIPT_MISMATCH', 'write data is not verified');
}
const scopes: string[] = [];
scopes.push(...strList(data.scope));
scopes.push(...strList(data.scopes));
if (scopes.length === 0) fail('FORBIDDEN_SCOPE', 'missing projects:write scope');
const hasScope = scopes.some((s) => s === 'projects:write' || s === 'projects:*' || s === '*');
if (!hasScope) fail('FORBIDDEN_SCOPE', 'actor lacks projects:write scope');
const actors = strList(data.actors);
const actor = str(data.actor) || str(data.actorId) || actors[0];
if (!actor) fail('NOT_MEMBER', 'no actor is identified');
if (actors.length > 0 && !actors.includes(actor)) fail('NOT_MEMBER', 'actor is not a member');
const corrSet = new Set<string>();
for (const c of strList(data.correlationId)) corrSet.add(c);
for (const c of strList(data.correlationIds)) corrSet.add(c);
for (const c of strList(data.correlation_id)) corrSet.add(c);
const hasTopCorr = corrSet.size > 0;
const projectNames: string[] = [];
for (const p of asList(data.projects)) {
const id = idOf(p);
if (id && !projectNames.includes(id)) projectNames.push(id);
}
const singleProject = str(data.project) || str(data.projectId) || str(data.projectName);
if (singleProject && !projectNames.includes(singleProject)) projectNames.push(singleProject);
const writesRaw = data.writes ?? data.receipts ?? data.writeReceipts ?? data.verifiedWrites;
if (!Array.isArray(writesRaw) || writesRaw.length === 0) fail('MISSING_RECEIPT', 'no verified write receipts are present');
const writes: Rec[] = [];
for (const w of writesRaw) {
if (!isRec(w)) fail('RECEIPT_MISMATCH', 'a write receipt is not an object');
writes.push(w);
}
for (const w of writes) {
const receiptId = str(w.receiptId) || str(w.receipt_id) || str(w.receipt);
if (!receiptId) fail('MISSING_RECEIPT', 'a write receipt has no receipt id');
if (w.verified === false) fail('RECEIPT_MISMATCH', 'a write receipt is not verified');
const wCorr = str(w.correlationId) || str(w.correlation_id);
if (wCorr) {
if (hasTopCorr && !corrSet.has(wCorr)) fail('RECEIPT_MISMATCH', 'write receipt correlation does not match');
corrSet.add(wCorr);
}
const wActor = str(w.actor) || str(w.actorId);
if (wActor && actors.length > 0 && !actors.includes(wActor)) fail('NOT_MEMBER', 'write actor is not a member');
const wProject = str(w.project) || str(w.projectId) || str(w.projectName);
if (wProject && projectNames.length > 0 && !projectNames.includes(wProject)) fail('RECEIPT_MISMATCH', 'write receipt project does not match');
}
const intentsRaw = data.intents ?? data.emittedIntents ?? data.writeIntents ?? data.expectedWrites;
const intents: Rec[] = [];
if (Array.isArray(intentsRaw)) {
for (const item of intentsRaw) {
if (!isRec(item)) fail('RECEIPT_MISMATCH', 'an emitted intent is not an object');
intents.push(item);
}
}
if (intents.length > 0) {
for (const intent of intents) {
const iType = typeOf(intent);
const iProject = str(intent.project) || str(intent.projectId) || str(intent.projectName);
const iActor = str(intent.actor) || str(intent.actorId);
const iEndpoint = str(intent.endpoint) || str(intent.path);
const iMethod = str(intent.method);
const iCorr = str(intent.correlationId) || str(intent.correlation_id);
const matched = writes.some((w) => {
const wType = typeOf(w);
if (iType && wType !== iType) return false;
const wProject = str(w.project) || str(w.projectId) || str(w.projectName);
if (iProject && wProject && wProject !== iProject) return false;
const wActor = str(w.actor) || str(w.actorId);
if (iActor && wActor && wActor !== iActor) return false;
const wEndpoint = str(w.endpoint) || str(w.path);
if (iEndpoint && wEndpoint && !iEndpoint.includes('{') && wEndpoint !== iEndpoint) return false;
const wMethod = str(w.method);
if (iMethod && wMethod && wMethod.toUpperCase() !== iMethod.toUpperCase()) return false;
const wCorr2 = str(w.correlationId) || str(w.correlation_id);
if (iCorr && wCorr2 && wCorr2 !== iCorr) return false;
return true;
});
if (!matched) fail('RECEIPT_MISMATCH', 'a write receipt does not match an emitted intent');
}
} else {
const hasProjectWrite = writes.some((w) => {
const t = (typeOf(w) || '').toLowerCase();
const ep = str(w.endpoint) || str(w.path) || '';
return t.includes('project') || ep.startsWith('/api/projects');
});
if (!hasProjectWrite) fail('MISSING_RECEIPT', 'no project write receipt is present');
}
let projectsOut: unknown[] = [];
if (Array.isArray(data.projects) && data.projects.length > 0) projectsOut = [...data.projects];
else if (data.projects !== undefined) projectsOut = asList(data.projects);
if (projectsOut.length === 0 && projectNames.length > 0) projectsOut = [...projectNames];
if (projectsOut.length === 0) {
const derivedProjects: string[] = [];
for (const w of writes) {
const wp = str(w.project) || str(w.projectId) || str(w.projectName);
if (wp && !derivedProjects.includes(wp)) derivedProjects.push(wp);
}
projectsOut = derivedProjects;
}
if (projectsOut.length === 0) fail('HOST_READ_FAILED', 'written project is not readable');
const primaryProject = idOf(projectsOut[0]) || singleProject || '';
let membersOut: unknown[] = [];
if (Array.isArray(data.members) && data.members.length > 0) {
membersOut = [...data.members];
} else if (data.members !== undefined && !Array.isArray(data.members)) {
membersOut = asList(data.members);
}
if (membersOut.length === 0) {
const derivedMembers: string[] = [];
const addMember = (v: unknown): void => {
const s = str(v) || idOf(v);
if (s && !derivedMembers.includes(s)) derivedMembers.push(s);
};
for (const w of writes) {
const t = (typeOf(w) || '').toLowerCase();
const ep = str(w.endpoint) || '';
if (t.includes('member') || ep.includes('/members')) {
addMember(w.member);
addMember(w.memberId);
addMember(w.user);
addMember(w.username);
addMember(w.invitee);
for (const m of strList(w.members)) addMember(m);
}
}
if (derivedMembers.length > 0) membersOut = derivedMembers;
else if (actors.length > 0) membersOut = [...actors];
else if (actor) membersOut = [actor];
}
if (membersOut.length === 0) fail('NOT_MEMBER', 'no project members are reported');
let repositoryOut: unknown = undefined;
if (data.repository !== undefined && data.repository !== null) repositoryOut = data.repository;
else if (data.repo !== undefined && data.repo !== null) repositoryOut = data.repo;
else if (Array.isArray(data.repositories) && data.repositories.length > 0) repositoryOut = data.repositories[0];
else if (str(data.repositoryUrl)) repositoryOut = data.repositoryUrl;
else if (str(data.repoUrl)) repositoryOut = data.repoUrl;
if (repositoryOut === undefined) {
for (const w of writes) {
const t = (typeOf(w) || '').toLowerCase();
const ep = str(w.endpoint) || '';
if (t.includes('repositor') || ep.includes('repositor')) {
if (w.repository !== undefined && w.repository !== null) repositoryOut = w.repository;
else if (w.repo !== undefined && w.repo !== null) repositoryOut = w.repo;
else {
const url = str(w.url) || str(w.repositoryUrl) || str(w.endpoint);
const name = str(w.name) || str(w.repositoryName) || primaryProject;
repositoryOut = { name: name, project: primaryProject, url: url };
}
break;
}
}
}
if (repositoryOut === undefined || repositoryOut === null) {
repositoryOut = { name: primaryProject, project: primaryProject };
}
return { projects: projectsOut, members: membersOut, repository: repositoryOut };
}
