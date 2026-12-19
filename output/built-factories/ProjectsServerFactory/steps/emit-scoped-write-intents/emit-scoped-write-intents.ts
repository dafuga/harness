type FailCode = 'NOT_MEMBER' | 'FORBIDDEN_SCOPE' | 'MISSING_RECEIPT' | 'RECEIPT_MISMATCH' | 'HOST_READ_FAILED';
function fail(code: FailCode): never { const err = new Error(code) as Error & { code: string }; err.code = code; throw err; }
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); }
function text(value: unknown): string | undefined { return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined; }
function safeId(value: unknown): string | undefined { const s = text(value); return s !== undefined && /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(s) ? s : undefined; }
export async function executeEmitScopedWriteIntents(input: Record<string, unknown>): Promise<Record<string, unknown>> {
if (!isRecord(input)) fail('MISSING_RECEIPT');
let raw: unknown = input['authorized-request'];
if (raw === undefined) raw = input['authorizedRequest'];
if (raw === undefined && (input['actor'] !== undefined || input['authorizedScope'] !== undefined || input['correlationId'] !== undefined)) raw = input;
if (!isRecord(raw)) fail('MISSING_RECEIPT');
const requestRaw: unknown = raw['request'];
const request: Record<string, unknown> = isRecord(requestRaw) ? requestRaw : {};
const actorRaw: unknown = raw['actor'];
if (!isRecord(actorRaw)) fail('NOT_MEMBER');
const actorAccount = text(actorRaw['account']);
if (actorAccount === undefined) fail('NOT_MEMBER');
const targetProject = safeId(request['project']) ?? safeId(request['projectName']) ?? safeId(request['name']) ?? 'projects-server-factory';
const memberOfRaw = actorRaw['memberOf'];
let isMember = false;
if (actorRaw['member'] === true && memberOfRaw === undefined) isMember = true;
if (Array.isArray(memberOfRaw)) { const names = memberOfRaw.filter((v): v is string => typeof v === 'string'); isMember = names.indexOf(targetProject) >= 0; }
if (actorRaw['member'] === false) isMember = false;
if (!isMember) fail('NOT_MEMBER');
const scopeRaw = raw['authorizedScope'] ?? raw['scopes'];
let scopes: string[] = [];
if (Array.isArray(scopeRaw)) { scopes = scopeRaw.filter((v): v is string => typeof v === 'string'); } else { const s = text(scopeRaw); if (s !== undefined) scopes = s.split(',').map((v) => v.trim()).filter((v) => v.length > 0); }
if (scopes.indexOf('projects:write') < 0 && scopes.indexOf('projects:*') < 0 && scopes.indexOf('*') < 0) fail('FORBIDDEN_SCOPE');
if (raw['authorized'] === false || request['authorized'] === false) fail('FORBIDDEN_SCOPE');
const topReceipt = text(raw['correlationId']) ?? text(raw['receiptId']) ?? text(raw['receipt']);
const requestReceipt = text(request['correlationId']) ?? text(request['receiptId']) ?? text(request['receipt']);
if (topReceipt === undefined && requestReceipt === undefined) fail('MISSING_RECEIPT');
if (topReceipt !== undefined && requestReceipt !== undefined && topReceipt !== requestReceipt) fail('RECEIPT_MISMATCH');
const expectedReceipt = text(raw['expectedCorrelationId']) ?? text(request['expectedCorrelationId']);
if (expectedReceipt !== undefined && topReceipt !== undefined && expectedReceipt !== topReceipt) fail('RECEIPT_MISMATCH');
const requestActor = text(request['actorAccount']) ?? text(request['account']) ?? text(request['actor']);
if (requestActor !== undefined && requestActor !== actorAccount) fail('RECEIPT_MISMATCH');
const correlationId = topReceipt ?? requestReceipt ?? '';
const createIntent: Record<string, unknown> = { type: 'createProject', method: 'POST', endpoint: '/api/projects', project: targetProject, actor: actorAccount, scope: 'projects:write', correlationId: correlationId };
const displayName = safeId(request['displayName']);
if (displayName !== undefined) createIntent['name'] = displayName;
const inviteIntent: Record<string, unknown> = { type: 'inviteProjectMember', method: 'POST', endpoint: '/api/projects/invitations', project: targetProject, actor: actorAccount, scope: 'projects:write', correlationId: correlationId };
const invitedAccount = safeId(request['invitedAccount']) ?? safeId(request['invitee']) ?? safeId(request['memberAccount']);
if (invitedAccount !== undefined) inviteIntent['invitedAccount'] = invitedAccount;
const role = text(request['role']);
if (role !== undefined && ['member', 'viewer', 'editor', 'admin', 'owner'].indexOf(role) >= 0) inviteIntent['role'] = role;
return { 'write-intents': [createIntent, inviteIntent] };
}