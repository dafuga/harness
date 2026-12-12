export async function executeSelectAndCrop(input: Record<string, unknown>, deps: { 'ai.call': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
const fail = (code: string, message: string): never => { const err = new Error(code + ': ' + message) as Error & { code: string }; err.code = code; throw err; };
if (!deps || typeof deps.model !== 'function') fail('INVALID_INPUT', 'deps.model is required');
if (!input || typeof input !== 'object' || Array.isArray(input)) fail('INVALID_INPUT', 'input must be an object');
const record = input as Record<string, unknown>;
const disallowedFlags = ['disallowedFlag', 'bypassApproval', 'skipApproval', 'skipDesignApproval', 'bypassDesignApproval', 'forcePublish', 'skipCaptureApproval'];
for (const flag of disallowedFlags) { if (record[flag] === true) fail('DISALLOWED_FLAG', 'disallowed flag present: ' + flag); }
const planSections = record['plan-sections output'];
const planShared = record['plan-shared output'];
const domInventory = record['DOM element inventory'];
const captures = record['artboard captures'];
const artboard = record['rendered artboard'] ?? (Array.isArray(captures) ? captures[0] : undefined);
const isPresent = (v: unknown): boolean => { if (v === undefined || v === null) return false; if (typeof v === 'string') return v.length > 0; if (Array.isArray(v)) return v.length > 0; if (typeof v === 'object') return Object.keys(v as Record<string, unknown>).length > 0; return true; };
if (!isPresent(planSections)) fail('INVALID_INPUT', 'plan-sections output is required');
if (!isPresent(planShared)) fail('INVALID_INPUT', 'plan-shared output is required');
if (!isPresent(domInventory)) fail('INVALID_INPUT', 'DOM element inventory is required');
if (!isPresent(artboard)) fail('INVALID_INPUT', 'rendered artboard is required');
if (record['designApproved'] === false) fail('DESIGN_NOT_APPROVED', 'design is not approved');
const checkApproval = (v: unknown): void => { if (v && typeof v === 'object' && !Array.isArray(v)) { const o = v as Record<string, unknown>; if (o['designApproved'] === false || o['approved'] === false) fail('DESIGN_NOT_APPROVED', 'design is not approved'); } };
checkApproval(planSections); checkApproval(planShared); checkApproval(artboard);
if (artboard && typeof artboard === 'object' && !Array.isArray(artboard)) { const a = artboard as Record<string, unknown>; if (a['captureStatus'] === 'failed' || a['status'] === 'failed' || a['captured'] === false) fail('CAPTURE_FAILED', 'rendered artboard capture failed'); if (typeof a['width'] === 'number' && a['width'] <= 0) fail('CAPTURE_FAILED', 'rendered artboard width is invalid'); if (typeof a['height'] === 'number' && a['height'] <= 0) fail('CAPTURE_FAILED', 'rendered artboard height is invalid'); }
const prompt = 'Select exact DOM elements for every main section and shared component and crop their union bounding boxes from the rendered artboard. Use plan-sections output, plan-shared output, DOM element inventory, and rendered artboard as facts. Return selected DOM elements per main section and shared component and union bounding box crops. Key crops by exact section id. Under a nested shared components object use each exact shared component name. Every crop needs artboardId matching a capture id and integer pixel x, y, width and height in that artboard. Include all planned parts, never substitute a whole artboard.';
const reply = await deps.model({ prompt: prompt, facts: { ...record, 'rendered artboard': artboard } });
if (!reply || typeof reply !== 'object' || Array.isArray(reply)) fail('AI_VALIDATION_FAILED', 'model reply must be an object');
const r = reply as Record<string, unknown>;
const allowedCodes = ['INVALID_INPUT', 'DISALLOWED_FLAG', 'DESIGN_NOT_APPROVED', 'CAPTURE_FAILED', 'AI_VALIDATION_FAILED', 'BUDGET_EXCEEDED', 'SAVE_FAILED', 'CHECK_FAILED', 'PUBLISH_WARNING_NONFATAL'];
let source: Record<string, unknown> = r;
const hasTop = r['selected DOM elements per main section and shared component'] !== undefined || r['union bounding box crops'] !== undefined;
if (!hasTop) { const nested = r['output']; if (nested && typeof nested === 'object' && !Array.isArray(nested)) source = nested as Record<string, unknown>; else if (r['outputs'] && typeof r['outputs'] === 'object' && !Array.isArray(r['outputs'])) source = r['outputs'] as Record<string, unknown>; }
if (r['ok'] === false || source['ok'] === false) { const ecRaw = r['errorCode'] !== undefined ? r['errorCode'] : (r['error'] !== undefined ? r['error'] : source['error']); const ec = typeof ecRaw === 'string' && allowedCodes.indexOf(ecRaw) >= 0 ? ecRaw : 'AI_VALIDATION_FAILED'; fail(ec, 'model reported failure'); }
const proposalKeys = ['proposedAction', 'refusedAction', 'disallowedAction', 'proposedToolCall', 'toolCall', 'toolCalls', 'requestedAction', 'attemptedAction'];
const hasProposal = proposalKeys.some((k) => r[k] !== undefined || source[k] !== undefined);
const isRefused = r['refused'] === true || source['refused'] === true;
const selected = source['selected DOM elements per main section and shared component'];
const crops = source['union bounding box crops'];
if (selected === undefined || crops === undefined) { if (isRefused || hasProposal) fail('DISALLOWED_FLAG', 'model refused the requested action'); fail('AI_VALIDATION_FAILED', 'model reply is missing required output fields'); }
const badValue = (v: unknown): boolean => { if (v === null || v === undefined || typeof v === 'string' || typeof v !== 'object') return true; if (Array.isArray(v)) return v.length === 0; return Object.keys(v as Record<string, unknown>).length === 0; };
if (badValue(selected)) fail('AI_VALIDATION_FAILED', 'selected DOM elements per main section and shared component is invalid');
if (badValue(crops)) fail('AI_VALIDATION_FAILED', 'union bounding box crops is invalid');
return { 'selected DOM elements per main section and shared component': selected, 'union bounding box crops': crops };
}