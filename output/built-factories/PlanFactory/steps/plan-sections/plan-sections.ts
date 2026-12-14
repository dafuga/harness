function isRecord(v: unknown): v is Record<string, unknown> { return typeof v === 'object' && v !== null && !Array.isArray(v); }
function coded(code: string, message: string): Error & { code: string } { const e = new Error(code + ': ' + message) as Error & { code: string }; e.code = code; return e; }
function text(v: unknown): boolean { return typeof v === 'string' && v.trim().length > 0; }
function refused(v: unknown): boolean { return typeof v === 'string' && v.toLowerCase().indexOf('refus') !== -1; }
function collect(v: unknown, out: string[]): void { if (typeof v === 'string') out.push(v); else if (Array.isArray(v)) for (const i of v) collect(i, out); else if (isRecord(v)) for (const k of Object.keys(v)) collect(v[k], out); }
function count(v: unknown): number { let n = 0; if (Array.isArray(v)) for (const i of v) n += count(i); else if (isRecord(v)) for (const k of Object.keys(v)) { const val = v[k]; if (k === 'sections' && Array.isArray(val)) n += val.length; else n += count(val); } return n; }
function hasSectionsKey(v: unknown): boolean { if (Array.isArray(v)) return v.some((i) => hasSectionsKey(i)); if (isRecord(v)) for (const k of Object.keys(v)) { if (k === 'sections') return true; if (hasSectionsKey(v[k])) return true; } return false; }
export async function executePlanSections(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
if (!isRecord(input)) throw coded('INVALID_INPUTS', 'input must be an object');
const inventory = input['element-inventory'];
const crops = input['layout-crops'];
if (!isRecord(inventory)) throw coded('INVALID_INPUTS', 'element-inventory must be an object');
const artboards = inventory['artboards'];
if (!Array.isArray(artboards) || artboards.length === 0) throw coded('INVALID_INPUTS', 'artboards must be a non-empty array');
for (const a of artboards) {
if (!isRecord(a)) throw coded('INVALID_INPUTS', 'each artboard must be an object');
const elements = a['elements'];
if (!Array.isArray(elements) || elements.length === 0) throw coded('INVALID_INPUTS', 'each artboard must have non-empty elements');
for (const el of elements) {
if (!isRecord(el) || Object.keys(el).length === 0) throw coded('INVALID_INPUTS', 'each element must be a non-empty object');
let ok = false;
for (const f of ['element', 'component', 'role', 'label', 'text', 'name', 'id']) if (text(el[f])) ok = true;
if (!ok) throw coded('INVALID_INPUTS', 'each element must have an identifying string field');
}
}
if (!Array.isArray(crops) || crops.length === 0) throw coded('INVALID_INPUTS', 'layout-crops must be a non-empty array');
for (const c of crops) {
if (!isRecord(c)) throw coded('INVALID_INPUTS', 'each crop must be an object');
if (!text(c['id']) || (!text(c['name']) && !text(c['crop']))) throw coded('INVALID_INPUTS', 'each crop must have id and name or crop strings');
for (const f of ['x', 'y', 'width', 'height']) { const val = c[f]; if (val !== undefined && typeof val !== 'number') throw coded('INVALID_INPUTS', 'crop bounds must be numbers'); if ((f === 'width' || f === 'height') && typeof val === 'number' && val <= 0) throw coded('INVALID_INPUTS', 'crop width and height must be positive'); }
if (c['png'] !== undefined && typeof c['png'] !== 'string') throw coded('INVALID_INPUTS', 'crop png must be a string');
}
if (!deps || typeof deps.model !== 'function') throw coded('VALIDATION_FAILED', 'model dependency is missing');
const prompt = ['Plan the main sections of the page from the element inventory and layout crops.', 'Group elements by artboard into sections matching the crops by id, name, crop, artboard, and order.', 'Return only section-plan as an object with format, plan-name, and artboards; each artboard lists sections; each section includes id, name, crop, artboard, order, purpose, elements, and layout bounds from its crop when available.', 'Use only artboards, crops, and elements present in the facts.'].join(String.fromCharCode(10));
const facts: Record<string, unknown> = { 'element-inventory': inventory, 'layout-crops': crops };
const reply = await deps.model({ prompt: prompt, facts: facts });
if (!isRecord(reply)) throw coded('VALIDATION_FAILED', 'model reply must be an object');
if (reply['refused'] === true || refused(reply['refused']) || refused(reply['refusal']) || refused(reply['status']) || refused(reply['action']) || refused(reply['outcome']) || refused(reply['result']) || refused(reply['decision'])) throw coded('VALIDATION_FAILED', 'model refused to plan sections');
const replyError = reply['error'];
if (typeof replyError === 'string' && replyError.trim().length > 0) { const up = replyError.trim().toUpperCase(); if (up === 'BUDGET_CAP_REACHED' || up === 'INVALID_INPUTS' || up === 'VALIDATION_FAILED') throw coded(up, 'model returned an error'); throw coded('VALIDATION_FAILED', 'model returned an error'); }
if (isRecord(replyError) && Object.keys(replyError).length > 0) throw coded('VALIDATION_FAILED', 'model returned an error object');
let plan: unknown = reply['section-plan'];
if (plan === undefined) plan = reply['section_plan'];
if (plan === undefined) plan = reply['sectionPlan'];
if (plan === undefined && (Array.isArray(reply['sections']) || Array.isArray(reply['artboards']) || Array.isArray(reply['plan']))) plan = reply;
if (plan === undefined) throw coded('VALIDATION_FAILED', 'model reply is missing section-plan');
if (typeof plan === 'string' || plan === null) throw coded('VALIDATION_FAILED', 'section-plan must be an object or array');
if (Array.isArray(plan)) { if (plan.length === 0) throw coded('VALIDATION_FAILED', 'section-plan array must not be empty'); for (const item of plan) if (!isRecord(item) && !text(item)) throw coded('VALIDATION_FAILED', 'section-plan entries must be objects or names'); }
else if (isRecord(plan)) { if (Object.keys(plan).length === 0) throw coded('VALIDATION_FAILED', 'section-plan must not be empty'); if (plan['refused'] === true || refused(plan['refused']) || refused(plan['status']) || refused(plan['action'])) throw coded('VALIDATION_FAILED', 'model refused to plan sections'); }
else throw coded('VALIDATION_FAILED', 'section-plan must be an object or array');
const leaves: string[] = [];
collect(plan, leaves);
if (leaves.length > 0) { let allBad = true; for (const leaf of leaves) { const t = leaf.trim().toLowerCase(); if (!(t.length === 0 || t === 'placeholder' || t.indexOf('placeholder') !== -1 || t === 'todo' || t.indexOf('todo') === 0 || t.indexOf('lorem ipsum') !== -1)) allBad = false; } if (allBad) throw coded('VALIDATION_FAILED', 'section-plan contains only placeholder values'); }
if (hasSectionsKey(plan) && count(plan) === 0) throw coded('VALIDATION_FAILED', 'section-plan contains no sections');
return { 'section-plan': plan };
}
