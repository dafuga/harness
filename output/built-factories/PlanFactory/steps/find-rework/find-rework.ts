export async function executeFindRework(input: Record<string, unknown>, deps: { 'tracker-read': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
const allowed: string[] = ['INVALID_INPUTS','DESIGN_NOT_APPROVED','VALIDATION_FAILED','BUDGET_CAP_REACHED','LOCAL_WRITE_FAILED'];
function fail(code: string, message: string): never { const err = new Error(message) as Error & { code: string }; err.code = code; throw err; }
function isRecord(v: unknown): v is Record<string, unknown> { return typeof v === 'object' && v !== null && !Array.isArray(v); }
function fromText(text: string): string { const lower = text.toLowerCase(); const idx = lower.indexOf('rework'); if (idx === -1) { const fi = lower.indexOf('feedback'); if (fi === -1) { return ''; } let r1 = text.slice(fi + 8); r1 = r1.replace(/^\s*[:\-]\s*/, ''); const h1 = r1.search(/\n#{1,6}\s/); if (h1 >= 0) { r1 = r1.slice(0, h1); } return r1.trim(); } let r2 = text.slice(idx + 6); r2 = r2.replace(/^\s*(?:[-_\s]*feedback)?\s*:?\s*/, ''); const h2 = r2.search(/\n#{1,6}\s/); if (h2 >= 0) { r2 = r2.slice(0, h2); } return r2.trim(); }
function fromObject(obj: Record<string, unknown>): unknown { const keys: string[] = ['rework-feedback','reworkFeedback','rework_feedback','rework','feedback']; for (const k of keys) { if (k in obj) { return obj[k]; } } return undefined; }
if (!isRecord(input)) { fail('INVALID_INPUTS','validated-inputs is required'); }
let validated: unknown = undefined;
if ('validated-inputs' in input) { validated = input['validated-inputs']; } else if ('validatedInputs' in input) { validated = input['validatedInputs']; } else if ('plan-name' in input || 'planName' in input || 'design-ref' in input) { validated = input; }
if (!isRecord(validated)) { fail('INVALID_INPUTS','validated-inputs is required'); }
const planRaw: unknown = 'plan-name' in validated ? validated['plan-name'] : validated['planName'];
if (typeof planRaw !== 'string' || planRaw.trim() === '') { fail('INVALID_INPUTS','validated-inputs.plan-name is required'); }
const planName: string = planRaw;
const trackerRead = deps?.['tracker-read'];
if (typeof trackerRead !== 'function') { fail('INVALID_INPUTS','tracker-read dependency is required'); }
let result: Record<string, unknown> = {};
try { result = await trackerRead('read', { item: planName }); } catch (caught) { const m: any = caught as any; const c: unknown = m && typeof m === 'object' ? m.code : undefined; if (typeof c === 'string' && allowed.indexOf(c) >= 0) { if (caught instanceof Error) { throw caught; } fail(c, typeof m.message === 'string' ? m.message : 'tracker-read failed'); } fail('VALIDATION_FAILED', m && typeof m.message === 'string' ? m.message : 'tracker-read failed'); }
if (!isRecord(result)) { fail('VALIDATION_FAILED','tracker-read returned an invalid result'); }
if (!('content' in result)) { fail('VALIDATION_FAILED','tracker-read result is missing content'); }
const contentRaw: unknown = result['content'];
let reviewItem: unknown = contentRaw;
let reworkFeedback: unknown = '';
if (typeof contentRaw === 'string') {
if (contentRaw.trim() === '') { return { 'review-item': contentRaw, 'rework-feedback': '' }; }
let parsed: Record<string, unknown> | null = null;
const trimmed: string = contentRaw.trim();
if (trimmed.startsWith('{') || trimmed.startsWith('[')) { try { const pv: unknown = JSON.parse(contentRaw); if (isRecord(pv)) { parsed = pv; } } catch { parsed = null; } }
if (parsed !== null) { const fo: unknown = fromObject(parsed); reworkFeedback = fo !== undefined ? fo : fromText(contentRaw); } else { reworkFeedback = fromText(contentRaw); }
} else if (isRecord(contentRaw) || Array.isArray(contentRaw)) {
if (isRecord(contentRaw)) { const fo: unknown = fromObject(contentRaw); if (fo !== undefined) { reworkFeedback = fo; } else { let t = ''; try { t = JSON.stringify(contentRaw); } catch { t = ''; } reworkFeedback = t ? fromText(t) : ''; } }
} else { fail('VALIDATION_FAILED','tracker-read content has an unsupported shape'); }
if (reworkFeedback === undefined || reworkFeedback === null) { reworkFeedback = ''; }
return { 'review-item': reviewItem, 'rework-feedback': reworkFeedback };
}