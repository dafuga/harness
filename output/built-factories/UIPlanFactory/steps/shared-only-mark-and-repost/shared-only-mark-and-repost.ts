export async function executeSharedOnlyMarkAndRepost(input: Record<string, unknown>, deps: { 'ai.call': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'filesystem.read-design-manifest': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'filesystem.write-plan': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'git.commit': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'git.push-build-plans': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'git.push-registry': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'playwright.launch': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'tracker.flag-review': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'tracker.read-review': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; }): Promise<Record<string, unknown>> {
const allowed: Record<string, boolean> = { INVALID_INPUT: true, DISALLOWED_FLAG: true, DESIGN_NOT_APPROVED: true, SAVE_FAILED: true, CHECK_FAILED: true, PUBLISH_WARNING_NONFATAL: true };
const NL = String.fromCharCode(10);
function fail(code: string, message: string): Error {
const err = new Error(message) as Error & { code: string };
err.code = code;
return err;
}
function pickValue(source: Record<string, unknown>, aliases: string[]): unknown {
for (const alias of aliases) {
if (Object.prototype.hasOwnProperty.call(source, alias)) {
const v = source[alias];
if (v !== undefined && v !== null) return v;
}
}
const keys = Object.keys(source);
for (const alias of aliases) {
const lowered = alias.toLowerCase();
for (const key of keys) {
if (key.toLowerCase() === lowered) {
const v = source[key];
if (v !== undefined && v !== null) return v;
}
}
}
return undefined;
}
function splitTokens(text: string): string[] {
const out: string[] = [];
let cur = '';
for (let i = 0; i < text.length; i++) {
const codeNum = text.charCodeAt(i);
if (codeNum === 32 || codeNum === 9 || codeNum === 10 || codeNum === 13) {
if (cur.length > 0) { out.push(cur); cur = ''; }
} else { cur += text.charAt(i); }
}
if (cur.length > 0) out.push(cur);
return out;
}
function tokensFromValue(value: unknown): string[] {
if (typeof value === 'string') return splitTokens(value);
if (Array.isArray(value)) {
const out: string[] = [];
for (const entry of value) { for (const part of tokensFromValue(entry)) out.push(part); }
return out;
}
return [];
}
function textFromPlan(planValue: unknown): string {
if (typeof planValue === 'string') return planValue.trim();
if (Array.isArray(planValue)) {
const parts: string[] = [];
for (const entry of planValue) { const t = textFromPlan(entry); if (t.length > 0) parts.push(t); }
return parts.join(NL).trim();
}
if (planValue && typeof planValue === 'object') {
const obj = planValue as Record<string, unknown>;
const keys = ['content', 'text', 'body', 'markdown', 'planText', 'plan', 'title', 'name', 'summary', 'description'];
const parts: string[] = [];
for (const key of keys) { const v = obj[key]; if (typeof v === 'string' && v.trim().length > 0) parts.push(v.trim()); }
if (parts.length > 0) return parts.join(NL).trim();
try { const text = JSON.stringify(planValue); return typeof text === 'string' ? text.trim() : ''; } catch { return ''; }
}
return '';
}
function linesFromMarks(marksValue: unknown): string[] {
if (Array.isArray(marksValue)) {
const out: string[] = [];
for (const entry of marksValue) {
if (typeof entry === 'string') {
if (entry.trim().length > 0) out.push(entry.trim());
} else if (entry && typeof entry === 'object') {
const obj = entry as Record<string, unknown>;
const nameValue = pickValue(obj, ['name', 'component', 'componentName', 'title', 'mark']);
if (typeof nameValue === 'string' && nameValue.trim().length > 0) out.push(nameValue.trim());
else { try { const t = JSON.stringify(entry); if (t) out.push(t); } catch { out.push(String(entry)); } }
} else if (entry !== null && entry !== undefined) {
out.push(String(entry));
}
}
return out;
}
if (typeof marksValue === 'string') return marksValue.trim().length > 0 ? [marksValue.trim()] : [];
if (marksValue && typeof marksValue === 'object') {
const obj = marksValue as Record<string, unknown>;
const out: string[] = [];
for (const key of Object.keys(obj)) {
const v = obj[key];
if (typeof v === 'string' && v.trim().length > 0) out.push(key + ': ' + v.trim());
else out.push(key);
}
return out;
}
return [];
}
function assertApprovalText(text: string): void {
const lowered = text.trim().toLowerCase();
if (lowered.indexOf('not approved') >= 0 || lowered.indexOf('not_approved') >= 0 || lowered.indexOf('unapproved') >= 0 || lowered.indexOf('rejected') >= 0 || lowered.indexOf('pending approval') >= 0 || lowered === 'pending' || lowered === 'draft') throw fail('DESIGN_NOT_APPROVED', 'design is not approved');
}
function assertDesignApproved(source: Record<string, unknown>, planValue: unknown): void {
const direct = pickValue(source, ['designApproved', 'isDesignApproved', 'designApproval', 'approved']);
if (direct === false) throw fail('DESIGN_NOT_APPROVED', 'design is not approved');
if (typeof direct === 'string') assertApprovalText(direct);
const status = pickValue(source, ['designStatus', 'approvalStatus', 'design status']);
if (typeof status === 'string') assertApprovalText(status);
if (planValue && typeof planValue === 'object' && !Array.isArray(planValue)) {
const obj = planValue as Record<string, unknown>;
const planApproved = pickValue(obj, ['designApproved', 'isDesignApproved', 'designApproval', 'approved']);
if (planApproved === false) throw fail('DESIGN_NOT_APPROVED', 'design is not approved');
if (typeof planApproved === 'string') assertApprovalText(planApproved);
const planStatus = pickValue(obj, ['designStatus', 'approvalStatus', 'status']);
if (typeof planStatus === 'string') assertApprovalText(planStatus);
}
const designValue = source['design'];
if (designValue && typeof designValue === 'object' && !Array.isArray(designValue)) {
const dObj = designValue as Record<string, unknown>;
const dApproved = pickValue(dObj, ['approved', 'designApproved', 'approvalStatus', 'status']);
if (dApproved === false) throw fail('DESIGN_NOT_APPROVED', 'design is not approved');
if (typeof dApproved === 'string') assertApprovalText(dApproved);
}
}
function assertAllowedFlag(source: Record<string, unknown>): void {
const flagKeys = ['flag', 'flags', 'cliFlag', 'cliFlags', 'invocationFlag', 'args', 'cliArgs', 'argv', 'arguments'];
for (const key of flagKeys) {
if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
const tokens = tokensFromValue(source[key]);
for (const token of tokens) {
if (token === '--shared-only' || token === 'shared-only' || token === '-shared-only') continue;
if (token.indexOf('--') === 0) throw fail('DISALLOWED_FLAG', 'flag is not allowed in shared-only mode: ' + token);
const loweredToken = token.toLowerCase();
if (loweredToken === 'create-new-plan' || loweredToken === 'new-plan' || loweredToken === 'full-create' || loweredToken === 'create-plan') throw fail('DISALLOWED_FLAG', 'mode is not allowed in shared-only mode: ' + token);
}
}
const booleanKeys = ['createNewPlan', 'newPlan', 'createPlan', 'allowAiCalls', 'usePaidAi', 'paidAiCall'];
for (const key of booleanKeys) { if (source[key] === true) throw fail('DISALLOWED_FLAG', key + ' is not allowed in shared-only mode'); }
const modeValue = pickValue(source, ['mode']);
if (typeof modeValue === 'string') {
const loweredMode = modeValue.trim().toLowerCase();
if (loweredMode === 'create-new-plan' || loweredMode === 'new-plan' || loweredMode === 'full-create' || loweredMode === 'full') throw fail('DISALLOWED_FLAG', 'mode is not allowed in shared-only mode');
}
}
async function callOutside(flat: string, prefix: string, suffix: string, request: Record<string, unknown>, fallbackCode: string): Promise<Record<string, unknown>> {
const source = (deps as unknown as Record<string, unknown>) || {};
let fn: unknown = source[flat];
if (typeof fn !== 'function') {
const byPrefix: unknown = source[prefix];
if (typeof byPrefix === 'function') { fn = byPrefix; }
else if (byPrefix && typeof byPrefix === 'object') {
const nested = (byPrefix as Record<string, unknown>)[suffix];
fn = typeof nested === 'function' ? nested : (byPrefix as Record<string, unknown>)[flat];
}
}
if (typeof fn !== 'function') {
const bySuffix: unknown = source[suffix];
if (typeof bySuffix === 'function') fn = bySuffix;
}
if (typeof fn !== 'function') throw fail(fallbackCode, 'missing dependency for ' + flat);
try {
const result = await (fn as (action: string, req: Record<string, unknown>) => Promise<Record<string, unknown>>)(suffix, request);
if (result && typeof result === 'object') return result as Record<string, unknown>;
if (result === undefined || result === null) return {};
return { value: result } as Record<string, unknown>;
} catch (caught) {
const caughtObj = caught as { code?: unknown; message?: unknown } | null;
const codeValue = caughtObj ? caughtObj.code : undefined;
const messageValue = caught instanceof Error ? caught.message : 'dependency failed for ' + flat;
if (typeof codeValue === 'string' && allowed[codeValue] === true) throw fail(codeValue, messageValue);
throw fail(fallbackCode, messageValue);
}
}
if (!input || typeof input !== 'object' || Array.isArray(input)) throw fail('INVALID_INPUT', 'input must be an object');
const targetRaw = pickValue(input, ['validated target name', 'validatedTargetName', 'targetName', 'target name', 'name', 'target', 'validated_target_name', 'target_name']);
if (typeof targetRaw !== 'string' || targetRaw.trim().length === 0) throw fail('INVALID_INPUT', 'validated target name is missing');
const targetName = targetRaw.trim();
const planRaw = pickValue(input, ['latest published plan', 'latestPublishedPlan', 'publishedPlan', 'latestPlan', 'plan', 'latest_published_plan', 'published_plan', 'planText', 'planContent']);
const planText = textFromPlan(planRaw);
if (planText.length === 0) throw fail('INVALID_INPUT', 'latest published plan is missing');
const marksRaw = pickValue(input, ['shared component marks from latest published plan', 'sharedComponentMarksFromLatestPublishedPlan', 'shared component marks', 'sharedComponentMarks', 'sharedComponents', 'shared components', 'sharedMarks', 'marks']);
const marksLines = linesFromMarks(marksRaw);
if (marksLines.length === 0) throw fail('INVALID_INPUT', 'shared component marks are missing');
assertAllowedFlag(input);
const itemId = (input as Record<string, unknown>)['tracker item id'];
if (typeof itemId !== 'string' || !/^[a-z0-9]{6,10}$/.test(itemId)) throw fail('INVALID_INPUT', 'tracker item id is missing or not an id');
assertDesignApproved(input, planRaw);
const planCommit = input['plan commit'];
if (typeof planCommit !== 'string' || !/^[0-9a-f]{40}$/.test(planCommit)) throw fail('INVALID_INPUT', 'plan commit is missing or not 40 hex characters');
let approval: unknown = input['recorded approval'];
if (typeof approval === 'string') { try { approval = JSON.parse(approval); } catch { approval = undefined; } }
const record = approval && typeof approval === 'object' ? (approval as Record<string, unknown>) : {};
if (record['status'] !== 'approved' || record['commit'] !== planCommit) throw fail('DESIGN_NOT_APPROVED', 'recorded approval {status: approved, commit} of this plan commit is required');
// Shared-only mode reuses the latest published plan: no new plan is created and no paid model call is made.
const pushResult = await callOutside('git.push-registry', 'git', 'push-registry', { ref: 'refs/heads/planfactory/registry', remote: 'origin' }, 'SAVE_FAILED');
if (pushResult && typeof pushResult === 'object' && 'ok' in pushResult && pushResult.ok !== true) throw fail('SAVE_FAILED', 'registry push did not succeed');
const bodyLines: string[] = ['Review plan: ' + targetName, '', planText, '', 'Shared components marked on the registry branch:'];
for (const line of marksLines) bodyLines.push('- ' + line);
const reviewBody = bodyLines.join(NL);
const flagResult = await callOutside('tracker.flag-review', 'tracker', 'flag-review', { item: itemId, body: reviewBody }, 'CHECK_FAILED');
if (flagResult && typeof flagResult === 'object' && 'ok' in flagResult && flagResult.ok !== true) throw fail('CHECK_FAILED', 'review re-post did not succeed');
const marksOut: unknown = Array.isArray(marksRaw) ? marksRaw.slice() : marksRaw;
return { 'registry branch shared-component marks': marksOut, 're-posted Review plan: <name>': 'Review plan: ' + targetName };
}