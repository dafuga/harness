export async function executeInferData(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
const makeError = (code: string, message: string): Error => { const err = new Error(code + ': ' + message) as Error & { code: string }; err.code = code; return err; };
if (!input || typeof input !== 'object' || Array.isArray(input)) { throw makeError('INVALID_INPUTS', 'input must contain artboard-captures and shared-library-index'); }
const captures = input['artboard-captures'] !== undefined ? input['artboard-captures'] : input['artboardCaptures'];
const library = input['shared-library-index'] !== undefined ? input['shared-library-index'] : input['sharedLibraryIndex'];
if (!Array.isArray(captures) || captures.length === 0) { throw makeError('INVALID_INPUTS', 'artboard-captures must be a non-empty array'); }
for (const capture of captures) {
if (!capture || typeof capture !== 'object' || Array.isArray(capture)) { throw makeError('INVALID_INPUTS', 'each artboard capture must be an object'); }
const item = capture as Record<string, unknown>;
const hasIdentity = ['id', 'name', 'artboard', 'file'].some((key) => typeof item[key] === 'string' && (item[key] as string).trim().length > 0);
if (!hasIdentity) { throw makeError('INVALID_INPUTS', 'each artboard capture needs an id, name, artboard, or file'); }
}
if (!library || typeof library !== 'object' || Array.isArray(library)) { throw makeError('INVALID_INPUTS', 'shared-library-index must be an object'); }
const index = library as Record<string, unknown>;
if ('components' in index && index['components'] !== undefined && !Array.isArray(index['components'])) { throw makeError('INVALID_INPUTS', 'components must be an array when present'); }
if ('entries' in index && index['entries'] !== undefined && !Array.isArray(index['entries'])) { throw makeError('INVALID_INPUTS', 'entries must be an array when present'); }
if (!Array.isArray(index['components']) && !Array.isArray(index['entries'])) { throw makeError('INVALID_INPUTS', 'shared-library-index needs a components or entries array'); }
if (Array.isArray(index['entries'])) { for (const entry of index['entries']) { if (!entry || typeof entry !== 'object' || Array.isArray(entry)) { throw makeError('INVALID_INPUTS', 'each shared-library entry must be an object'); } } }
const facts: Record<string, unknown> = {};
for (const key of Object.keys(input)) { facts[key] = input[key]; }
if (facts['artboard-captures'] === undefined) { facts['artboard-captures'] = captures; }
if (facts['shared-library-index'] === undefined) { facts['shared-library-index'] = library; }
const prompt = 'InferData: produce a text-only DOM element inventory of the design from the artboard captures and shared library index in facts. Return only element-inventory. Describe per artboard the visible elements, semantic roles, text labels, hierarchy, and matching shared-library components. Do not invent artboards or components not present in facts. If the design is not approved, indicate DESIGN_NOT_APPROVED instead of returning an inventory.';
let replyRaw: unknown;
try { replyRaw = await deps.model({ prompt, facts }); } catch (error) { throw error; }
if (!replyRaw || typeof replyRaw !== 'object' || Array.isArray(replyRaw)) { throw makeError('VALIDATION_FAILED', 'model reply must be an object containing element-inventory'); }
const reply = replyRaw as Record<string, unknown>;
const lowerText = (value: unknown): string => typeof value === 'string' ? value.trim().toLowerCase() : '';
const refusalRaw: unknown = reply['refusal'];
const refusalString = typeof refusalRaw === 'string' ? refusalRaw.trim() : '';
const errorText = lowerText(reply['error']);
const signals = [lowerText(reply['status']), lowerText(reply['action']), errorText, lowerText(reply['code']), lowerText(reply['reason'])].join(' ');
if (signals.includes('budget_cap_reached')) { throw makeError('BUDGET_CAP_REACHED', 'model call reached the budget cap'); }
const refusalSignal = reply['refused'] === true || refusalRaw === true || refusalString.length > 0 || reply['approved'] === false || reply['design-approved'] === false || reply['designApproved'] === false || signals.includes('refused') || signals.includes('rejected') || signals.includes('not_approved') || signals.includes('not approved') || signals.includes('design_not_approved');
if (refusalSignal) { throw makeError('DESIGN_NOT_APPROVED', 'design is not approved for element inventory'); }
if (errorText.length > 0 && reply['element-inventory'] === undefined && reply['elementInventory'] === undefined) { throw makeError('VALIDATION_FAILED', 'model reply contained an error instead of element-inventory'); }
const inventory = reply['element-inventory'] !== undefined ? reply['element-inventory'] : reply['elementInventory'];
if (inventory === undefined || inventory === null) { throw makeError('VALIDATION_FAILED', 'model reply is missing element-inventory'); }
if (typeof inventory === 'string') {
const trimmed = inventory.trim();
const lowered = trimmed.toLowerCase();
if (trimmed.length === 0 || lowered.includes('placeholder') || lowered.includes('lorem ipsum')) { throw makeError('VALIDATION_FAILED', 'element-inventory is empty or placeholder text'); }
} else if (typeof inventory === 'object') {
const isEmpty = Array.isArray(inventory) ? inventory.length === 0 : Object.keys(inventory as Record<string, unknown>).length === 0;
let text = '';
try { text = (JSON.stringify(inventory) || '').toLowerCase(); } catch { text = ''; }
if (isEmpty || text.includes('placeholder') || text.includes('lorem ipsum')) { throw makeError('VALIDATION_FAILED', 'element-inventory is empty or placeholder text'); }
} else { throw makeError('VALIDATION_FAILED', 'element-inventory must be text, an array, or an object'); }
return { 'element-inventory': inventory };
}