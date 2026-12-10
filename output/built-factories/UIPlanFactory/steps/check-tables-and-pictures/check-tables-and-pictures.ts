export async function executeCheckTablesAndPictures(input: Record<string, unknown>, deps: { 'ai.call': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'filesystem.write-plan': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
type CodedError = Error & { code: string };
const fail = (code: string, message: string): never => { const error = new Error(message) as CodedError; error.code = code; throw error; };
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
if (!isRecord(input)) { fail('INVALID_INPUT', 'Input must be an object.'); }
const pick = (...keys: string[]): unknown => { for (const key of keys) { if (Object.prototype.hasOwnProperty.call(input, key)) { return input[key]; } } return undefined; };
const planTxt = pick('plan.txt', 'planTxt');
const planMd = pick('plan.md', 'planMd');
const changePlan = pick('change-plan', 'changePlan');
const verdict = pick('parts sheet review verdict', 'partsSheetReviewVerdict', 'verdict');
const finalTables = pick('final tables', 'finalTables');
const finalPictures = pick('final pictures', 'finalPictures');
const present = (value: unknown): boolean => { if (value === undefined || value === null) { return false; } if (typeof value === 'string') { return value.trim().length > 0; } if (Array.isArray(value)) { return value.length > 0; } if (isRecord(value)) { return Object.keys(value).length > 0; } return true; };
if (!present(planTxt) || !present(planMd) || !present(changePlan) || !present(verdict) || !present(finalTables) || !present(finalPictures)) { fail('INVALID_INPUT', 'Missing mandatory input.'); }
const facts: Record<string, unknown> = { 'plan.txt': planTxt, 'plan.md': planMd, 'change-plan': changePlan, 'parts sheet review verdict': verdict, 'final tables': finalTables, 'final pictures': finalPictures };
const prompt = 'Run deterministic plan and change-plan checks plus vision verification of final tables and pictures against plan.txt, plan.md and change-plan. Use the parts sheet review verdict, final tables and final pictures from facts. Return exactly check.json and run.json as string fields.';
const modelReply = await deps.model({ prompt, facts });
let rejected = false;
if (verdict === false) { rejected = true; }
if (typeof verdict === 'string') { const label = verdict.trim().toLowerCase(); if (label === 'not approved' || label === 'rejected' || label === 'denied' || label.startsWith('not approved')) { rejected = true; } }
if (isRecord(verdict)) { if (verdict.approved === false) { rejected = true; } const labelValue = verdict.status ?? verdict.verdict ?? verdict.decision; if (typeof labelValue === 'string') { const label = labelValue.trim().toLowerCase(); if (label === 'not approved' || label === 'rejected' || label === 'denied' || label.startsWith('not approved')) { rejected = true; } } }
if (rejected) { fail('DESIGN_NOT_APPROVED', 'Parts sheet review verdict does not approve the design.'); }
if (!isRecord(modelReply)) { fail('AI_VALIDATION_FAILED', 'Model reply must be an object.'); }
let source: Record<string, unknown> = modelReply;
if (!('check.json' in source) || !('run.json' in source)) { const nested = source.outputs ?? source.output ?? source.result; if (isRecord(nested) && ('check.json' in nested || 'run.json' in nested)) { source = nested; } }
const normalize = (value: unknown, field: string): string => { if (typeof value === 'string' && value.trim().length > 0) { return value; } if (Array.isArray(value) || isRecord(value)) { return JSON.stringify(value); } return fail('AI_VALIDATION_FAILED', 'Model reply field ' + field + ' must be a non-empty string.'); };
const checkContent = normalize(source['check.json'], 'check.json');
const runContent = normalize(source['run.json'], 'run.json');
return { 'check.json': checkContent, 'run.json': runContent };
}
