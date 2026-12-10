const ALLOWED_CODES: string[] = ['INVALID_BUILD_REQUEST', 'PLAN_NOT_APPROVED', 'LIVE_RECEIPT_EXISTS', 'PLAN_STALE', 'ITEM_NOT_FOUND', 'BUDGET_EXHAUSTED', 'PAGE_TEST_FAILED'];
type CodedError = Error & { code: string };
function codedError(code: string, message: string): CodedError { const error = new Error(message) as CodedError; error.code = code; return error; }
function rethrowAllowed(error: unknown, fallbackCode: string, fallbackMessage: string): never { if (typeof error === 'object' && error !== null && 'code' in error) { const code = (error as { code: unknown }).code; if (typeof code === 'string' && ALLOWED_CODES.includes(code)) { throw error as CodedError; } } if (error instanceof Error && error.message.length > 0) { throw codedError(fallbackCode, error.message); } throw codedError(fallbackCode, fallbackMessage); }
function asTrimmedString(value: unknown): string | undefined { return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined; }
function isValidIdentifier(value: string): boolean { return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value); }
function parseConcurrency(value: unknown): number | undefined { if (value === undefined || value === null) { return undefined; } let parsed = 0; if (typeof value === 'number') { parsed = value; } else if (typeof value === 'string' && /^[0-9]+$/.test(value.trim())) { parsed = Number(value.trim()); } else { throw codedError('INVALID_BUILD_REQUEST', 'concurrency must be a whole number from 1 to 12'); } if (!Number.isInteger(parsed) || parsed < 1 || parsed > 12) { throw codedError('INVALID_BUILD_REQUEST', 'concurrency must be a whole number from 1 to 12'); } return parsed; }
function parseMock(value: unknown): boolean { if (value === undefined || value === null) { return false; } if (typeof value === 'boolean') { return value; } if (typeof value === 'string') { const normalized = value.trim().toLowerCase(); if (normalized === 'true' || normalized === '--mock') { return true; } if (normalized === 'false') { return false; } } throw codedError('INVALID_BUILD_REQUEST', 'mock must be true or false when supplied'); }
function parseParts(value: unknown): string[] | undefined { if (value === undefined || value === null) { return undefined; } let parts: string[] = []; if (typeof value === 'string') { parts = value.split(',').map((entry) => entry.trim()).filter((entry) => entry.length > 0); } else if (Array.isArray(value)) { for (const entry of value) { if (typeof entry !== 'string' || entry.trim().length === 0) { throw codedError('INVALID_BUILD_REQUEST', 'parts entries must be non-empty strings'); } parts.push(entry.trim()); } } else { throw codedError('INVALID_BUILD_REQUEST', 'parts must be a list or a comma separated string'); } if (parts.length === 0) { throw codedError('INVALID_BUILD_REQUEST', 'parts must contain at least one entry when supplied'); } for (const part of parts) { if (!isValidIdentifier(part)) { throw codedError('INVALID_BUILD_REQUEST', 'parts entries must use letters, numbers, dot, underscore or hyphen'); } } return parts; }
function parseOptionalText(value: unknown, field: string): string | undefined { if (value === undefined || value === null) { return undefined; } const text = asTrimmedString(value); if (!text) { throw codedError('INVALID_BUILD_REQUEST', field + ' must be a non-empty string when supplied'); } return text; }
function entryMatches(entry: unknown, target: string): boolean { if (typeof entry === 'string') { const text = entry.trim(); return text === target || text.includes(target); } if (typeof entry === 'object' && entry !== null) { const record = entry as Record<string, unknown>; const fields = ['name', 'id', 'item', 'path']; for (const field of fields) { const fieldValue = record[field]; if (typeof fieldValue === 'string' && (fieldValue === target || fieldValue.includes(target))) { return true; } } } return false; }
function hasLiveReceipt(entries: unknown): boolean { if (!Array.isArray(entries)) { return false; } for (const entry of entries) { if (typeof entry === 'string') { if (entry.toLowerCase().includes('receipt')) { return true; } continue; } if (typeof entry === 'object' && entry !== null) { const record = entry as Record<string, unknown>; if (record['liveReceipt'] === true || record['receipt'] === true) { return true; } const fields = ['name', 'id', 'item', 'path', 'type', 'kind']; for (const field of fields) { const fieldValue = record[field]; if (typeof fieldValue === 'string' && fieldValue.toLowerCase().includes('receipt')) { return true; } } } } return false; }
function hasPageTestFailure(items: unknown): boolean { if (!Array.isArray(items)) { return false; } for (const entry of items) { if (typeof entry === 'string') { if (entry.toLowerCase().includes('page-test-failed')) { return true; } continue; } if (typeof entry === 'object' && entry !== null) { const record = entry as Record<string, unknown>; if (record['ok'] === false) { return true; } const fields = ['pageTest', 'page_test', 'testStatus', 'test', 'status']; for (const field of fields) { const fieldValue = record[field]; if (typeof fieldValue === 'string' && fieldValue.trim().toLowerCase() === 'failed') { return true; } } } } return false; }
export async function executeValidateBuildRequest(input: Record<string, unknown>, deps: { git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; inventory: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; plan: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!input || typeof input !== 'object') { throw codedError('INVALID_BUILD_REQUEST', 'build request must be an object'); }
  if (input['mode'] !== undefined && input['mode'] !== null && !asTrimmedString(input['mode'])) { throw codedError('INVALID_BUILD_REQUEST', 'mode must be a non-empty string when supplied'); }
  const modeText = asTrimmedString(input['mode']);
  const mode = modeText ? modeText.toLowerCase() : undefined;
  const mock = parseMock(input['mock']);
  const concurrency = parseConcurrency(input['concurrency']);
  const from = parseOptionalText(input['from'], 'from');
  const target = parseOptionalText(input['target'], 'target');
  const parts = parseParts(input['parts']);
  if (mode === 'status' || mode === 'continue' || mode === 'cancel') {
    const item = asTrimmedString(input['item']);
    if (!item || !isValidIdentifier(item)) { throw codedError('ITEM_NOT_FOUND', 'build item not found'); }
    const buildPath = 'build/' + item + ':build.json';
    let transitionInventory: Record<string, unknown> = {};
    try { transitionInventory = await deps.inventory('run', { name: item }); } catch (error) { rethrowAllowed(error, 'ITEM_NOT_FOUND', 'build item not found'); }
    if (!transitionInventory || transitionInventory['ok'] !== true) { throw codedError('ITEM_NOT_FOUND', 'build item not found at ' + buildPath); }
    const transitionItems = transitionInventory['items'];
    if (!Array.isArray(transitionItems) || !transitionItems.some((entry) => entryMatches(entry, item))) { throw codedError('ITEM_NOT_FOUND', 'build item not found at ' + buildPath); }
    let transitionPlan: Record<string, unknown> = {};
    try { transitionPlan = await deps.plan('verify', { name: item }); } catch (error) { rethrowAllowed(error, 'PLAN_NOT_APPROVED', 'a current Daniel-approved published plan is needed'); }
    if (!transitionPlan || transitionPlan['approved'] !== true) { throw codedError('PLAN_NOT_APPROVED', 'a current Daniel-approved published plan is needed'); }
    if (transitionPlan['ok'] !== true) { throw codedError('PLAN_STALE', 'published plan is stale'); }
    let transitionGit: Record<string, unknown> = {};
    try { transitionGit = await deps.git('read', {}); } catch (error) { rethrowAllowed(error, 'INVALID_BUILD_REQUEST', 'git state could not be read'); }
    if (transitionGit && hasLiveReceipt(transitionGit['staged'])) { throw codedError('LIVE_RECEIPT_EXISTS', 'a live receipt already exists for this build'); }
    const transitionRequest: Record<string, unknown> = { name: item, item: item, mode: mode, source: buildPath, path: buildPath };
    if (from !== undefined) { transitionRequest['from'] = from; }
    if (parts !== undefined) { transitionRequest['parts'] = parts; }
    if (target !== undefined) { transitionRequest['target'] = target; }
    if (concurrency !== undefined) { transitionRequest['concurrency'] = concurrency; }
    if (mock) { transitionRequest['mock'] = true; }
    return { 'validated-request': transitionRequest, 'inventory': transitionInventory, 'published-plan': transitionPlan };
  }
  const name = asTrimmedString(input['name']);
  if (!name || !isValidIdentifier(name)) { throw codedError('INVALID_BUILD_REQUEST', 'name must be a non-empty string using letters, numbers, dot, underscore or hyphen'); }
  let inventoryReply: Record<string, unknown> = {};
  try { inventoryReply = await deps.inventory('run', { name: name }); } catch (error) { rethrowAllowed(error, 'PAGE_TEST_FAILED', 'inventory run failed'); }
  const inventoryItems = inventoryReply ? inventoryReply['items'] : undefined;
  if (hasLiveReceipt(inventoryItems)) { throw codedError('LIVE_RECEIPT_EXISTS', 'a live receipt already exists for this build'); }
  if (!inventoryReply || inventoryReply['ok'] !== true || hasPageTestFailure(inventoryItems)) { throw codedError('PAGE_TEST_FAILED', 'page testing failed for the targeted parts'); }
  let planReply: Record<string, unknown> = {};
  try { planReply = await deps.plan('verify', { name: name }); } catch (error) { rethrowAllowed(error, 'PLAN_NOT_APPROVED', 'a current Daniel-approved published plan is needed'); }
  if (!planReply || planReply['approved'] !== true) { throw codedError('PLAN_NOT_APPROVED', 'a current Daniel-approved published plan is needed from harness plan ui'); }
  if (planReply['ok'] !== true) { throw codedError('PLAN_STALE', 'published plan is stale'); }
  let gitReply: Record<string, unknown> = {};
  try { gitReply = await deps.git('read', {}); } catch (error) { rethrowAllowed(error, 'INVALID_BUILD_REQUEST', 'git state could not be read'); }
  if (gitReply && hasLiveReceipt(gitReply['staged'])) { throw codedError('LIVE_RECEIPT_EXISTS', 'a live receipt already exists for this build'); }
  const validatedRequest: Record<string, unknown> = { name: name, mode: mode ? mode : 'validate', mock: mock };
  if (from !== undefined) { validatedRequest['from'] = from; }
  if (parts !== undefined) { validatedRequest['parts'] = parts; }
  if (target !== undefined) { validatedRequest['target'] = target; }
  if (concurrency !== undefined) { validatedRequest['concurrency'] = concurrency; }
  return { 'validated-request': validatedRequest, 'inventory': inventoryReply, 'published-plan': planReply };
}