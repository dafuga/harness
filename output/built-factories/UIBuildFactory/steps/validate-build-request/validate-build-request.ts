type Row = Record<string, unknown>;
const DECLARED_CODES = new Set(['INVALID_BUILD_REQUEST', 'TRACKER_ITEM_NOT_FOUND', 'RECEIPT_NOT_FOUND', 'BUDGET_CAP_EXCEEDED', 'BUILD_CANCELLED']);
function fail(code: string, message: string): never {
	throw Object.assign(new Error(message), { code });
}
function isRecord(value: unknown): value is Row {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function text(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : null;
}
function norm(value: string): string {
	return value.toLowerCase().trim().replace(/[\s-]+/g, '_');
}
function num(value: unknown): number | null {
	if (typeof value === 'number' && Number.isFinite(value)) return value;
	if (typeof value === 'string') {
		const trimmed = value.trim();
		if (trimmed.length === 0) return null;
		const parsed = Number(trimmed);
		return Number.isFinite(parsed) ? parsed : null;
	}
	return null;
}
function firstText(obj: Row, keys: string[]): string | null {
	for (const key of keys) {
		const found = text(obj[key]);
		if (found) return found;
	}
	return null;
}
function firstNum(obj: Row, keys: string[]): number | null {
	for (const key of keys) {
		const found = num(obj[key]);
		if (found !== null) return found;
	}
	return null;
}
function validateFields(input: Row) {
	if (!isRecord(input)) fail('INVALID_BUILD_REQUEST', 'Build request input is required.');
	const name = text(input.name);
	if (!name || name.length > 120 || !/^[A-Za-z0-9][A-Za-z0-9 ._-]*$/.test(name)) fail('INVALID_BUILD_REQUEST', 'Invalid build name.');
	const fromValue = text(input.from) ?? input.from;
	if (typeof fromValue === 'string') {
		if (!fromValue.trim() || fromValue.length > 500) fail('INVALID_BUILD_REQUEST', 'Invalid build source.');
	} else if (!isRecord(fromValue) || !firstText(fromValue, ['branch', 'ref', 'reference', 'commit', 'source', 'name', 'from', 'target'])) {
		fail('INVALID_BUILD_REQUEST', 'Invalid build source.');
	}
	let targetValue: unknown = null;
	const targetText = text(input.target);
	const targetRaw: unknown = input.target;
	if (targetText) {
		if (targetText.length > 200) fail('INVALID_BUILD_REQUEST', 'Invalid build target.');
		targetValue = targetText;
	} else if (isRecord(targetRaw)) {
		const cand = firstText(targetRaw, ['name', 'id', 'target', 'platform', 'environment', 'env', 'value']);
		if (!cand) fail('INVALID_BUILD_REQUEST', 'Invalid build target.');
		targetValue = targetRaw;
	} else {
		fail('INVALID_BUILD_REQUEST', 'Invalid build target.');
	}
	return { name, fromValue, targetValue };
}
function validateParts(input: Row) {
	let partsValue: unknown = null;
	const partsRaw = input.parts;
	if (Array.isArray(partsRaw)) {
		if (partsRaw.length === 0 || partsRaw.length > 100) fail('INVALID_BUILD_REQUEST', 'Invalid build parts.');
		const normalizedParts: unknown[] = [];
		for (const part of partsRaw) {
			const partText = text(part);
			if (partText) {
				normalizedParts.push(partText);
			} else if (isRecord(part)) {
				const cand = firstText(part, ['name', 'id', 'part', 'key', 'title']);
				if (!cand) fail('INVALID_BUILD_REQUEST', 'Invalid build part.');
				normalizedParts.push(part);
			} else {
				fail('INVALID_BUILD_REQUEST', 'Invalid build part.');
			}
		}
		partsValue = normalizedParts;
	} else if (isRecord(partsRaw)) {
		if (Object.keys(partsRaw).length === 0) fail('INVALID_BUILD_REQUEST', 'Invalid build parts.');
		partsValue = partsRaw;
	} else if (typeof partsRaw === 'number' && Number.isInteger(partsRaw) && partsRaw > 0 && partsRaw <= 1000) {
		partsValue = partsRaw;
	} else {
		fail('INVALID_BUILD_REQUEST', 'Invalid build parts.');
	}
	return partsValue;
}
function receiptBody(result: Row) {
	if (!isRecord(result)) fail('RECEIPT_NOT_FOUND', 'Receipt not found.');
	let receipt: Row | null = null;
	const receiptRaw: unknown = result.receipt;
	if (typeof receiptRaw === 'string' && receiptRaw.trim().length > 0) {
		receipt = { status: receiptRaw.trim() };
	} else if (isRecord(receiptRaw)) {
		receipt = receiptRaw;
	} else if (receiptRaw === undefined || receiptRaw === null) {
		const fallbackKeys = ['status', 'state', 'action', 'decision', 'resumable'];
		const hasFallback = fallbackKeys.some(key => key in result);
		if (hasFallback && result.ok !== false) receipt = result;
	}
	return receipt;
}
function checkState(result: Row, item: string) {
	const receipt = receiptBody(result);
	const tokens: string[] = [];
	const addTokens = (source: Row | null): void => {
		if (!source) return;
		const keys = ['status', 'state', 'action', 'decision', 'outcome', 'phase', 'nextAction', 'resumeAction', 'continuationAction', 'result'];
		for (const key of keys) {
			const found = text(source[key]);
			if (found) tokens.push(norm(found));
		}
	};
	addTokens(receipt);
	for (const part of [receipt?.resume, receipt?.continuation, receipt?.next]) if (isRecord(part)) addTokens(part);
	const topText = firstText(result, ['code', 'error', 'reason', 'message']);
	if (topText) tokens.push(norm(topText));
	const hasToken = (check: (token: string) => boolean): boolean => tokens.some(check);
	const receiptStatusText = receipt ? firstText(receipt, ['status', 'state']) : null;
	const receiptStatus = receiptStatusText ? norm(receiptStatusText) : null;
	let cancelledFlag = false;
	let budgetFlag = false;
	if (receipt) {
		cancelledFlag = receipt.cancelled === true || receipt.canceled === true || receipt.cancel === true || receipt.isCancelled === true || receipt.isCanceled === true || receipt.aborted === true;
		if (receipt.budgetExceeded === true || receipt.budgetCapExceeded === true || receipt.overBudget === true || receipt.budget_exceeded === true) budgetFlag = true;
		const budgetRaw: unknown = receipt.budget;
		const budgetObject = isRecord(budgetRaw) ? budgetRaw : null;
		if (budgetObject && (budgetObject.exceeded === true || budgetObject.overBudget === true || budgetObject.capExceeded === true)) budgetFlag = true;
		const capValue = firstNum(receipt, ['budgetCap', 'budget_cap', 'budgetLimit', 'maxBudget', 'cap']) ?? (budgetObject ? firstNum(budgetObject, ['cap', 'limit', 'max', 'budgetCap', 'maximum']) : null);
		const spentValue = firstNum(receipt, ['spent', 'cost', 'totalCost', 'estimatedCost', 'spend', 'used']) ?? (budgetObject ? firstNum(budgetObject, ['spent', 'cost', 'used', 'spend', 'total']) : null);
		if (capValue !== null && spentValue !== null && spentValue > capValue) budgetFlag = true;
	}
	if (cancelledFlag || hasToken((token) => token.includes('cancel') || token === 'abort' || token === 'aborted' || token === 'aborting')) fail('BUILD_CANCELLED', 'Build cancelled.');
	if (budgetFlag || hasToken((token) => token.includes('budget') && (token.includes('exceed') || token.includes('over') || token.includes('cap') || token.includes('limit') || token.includes('exhaust')))) fail('BUDGET_CAP_EXCEEDED', 'Budget cap exceeded.');
	if (hasToken((token) => token.includes('tracker') && (token.includes('not_found') || token.includes('missing') || token.includes('notfound')))) fail('TRACKER_ITEM_NOT_FOUND', 'Tracker item not found.');
	if (hasToken((token) => token === 'not_found' || token === 'notfound' || token === 'missing' || token.includes('not_found') || token === 'no_receipt' || token === 'receipt_not_found')) fail('RECEIPT_NOT_FOUND', 'Receipt not found.');
	if (result.ok === false) {
		if (topText && norm(topText).includes('tracker')) fail('TRACKER_ITEM_NOT_FOUND', 'Tracker item not found.');
		fail('RECEIPT_NOT_FOUND', 'Receipt not found.');
	}
	if (!receipt || (receipt.item !== undefined && receipt.item !== item)) fail('RECEIPT_NOT_FOUND', 'Matching receipt not found.');
	const negativeTokens = new Set(['failed', 'failure', 'error', 'errored', 'expired', 'invalid', 'blocked', 'stopped', 'rejected', 'denied', 'unavailable', 'completed', 'complete', 'done', 'finished', 'closed']);
	const isNegativeToken = (token: string): boolean => negativeTokens.has(token) || token.includes('fail') || token.includes('expir') || token.startsWith('invalid') || token.includes('blocked') || token.includes('reject') || token.includes('denied') || token.includes('unavailable') || (token.startsWith('complete') && token !== 'incomplete') || token === 'done' || token.includes('finished') || token.includes('stopped');
	if (receipt.resumable === false || hasToken(isNegativeToken)) fail('INVALID_BUILD_REQUEST', 'Receipt is not resumable.');
	return { receipt, receiptStatus };
}
async function read(deps: { receipt: (action: string, request: Row) => Promise<Row> }, receiptRequest: Row) {
	try {
		return await deps.receipt('read', receiptRequest);
	} catch (caught) {
		const errRecord: Row = isRecord(caught) ? caught : {};
		const codeTextValue = text(errRecord.code) ?? text(errRecord.error) ?? '';
		const messageText = caught instanceof Error ? caught.message : '';
		const upperCode = norm(codeTextValue).toUpperCase();
		if (DECLARED_CODES.has(upperCode)) fail(upperCode, messageText || 'Build request check failed.');
		const combined = norm(codeTextValue + ' ' + messageText);
		if (combined.includes('cancel')) fail('BUILD_CANCELLED', 'Build cancelled.');
		if (combined.includes('budget')) fail('BUDGET_CAP_EXCEEDED', 'Budget cap exceeded.');
		if (combined.includes('tracker')) fail('TRACKER_ITEM_NOT_FOUND', 'Tracker item not found.');
		fail('RECEIPT_NOT_FOUND', messageText || 'Receipt not found.');
	}
}
export async function executeValidateBuildRequest(input: Row, deps: { receipt: (action: string, request: Row) => Promise<Row> }): Promise<Row> {
	const { name, fromValue, targetValue } = validateFields(input);
	const partsValue = validateParts(input);
	let concurrencyValue = 0;
	const concurrencyRaw = input.concurrency;
	if (typeof concurrencyRaw === 'number') {
		if (!Number.isInteger(concurrencyRaw) || concurrencyRaw < 1 || concurrencyRaw > 128) fail('INVALID_BUILD_REQUEST', 'Invalid concurrency.');
		concurrencyValue = concurrencyRaw;
	} else if (typeof concurrencyRaw === 'string' && /^[0-9]+$/.test(concurrencyRaw.trim())) {
		const parsed = Number(concurrencyRaw.trim());
		if (!Number.isInteger(parsed) || parsed < 1 || parsed > 128) fail('INVALID_BUILD_REQUEST', 'Invalid concurrency.');
		concurrencyValue = parsed;
	} else {
		fail('INVALID_BUILD_REQUEST', 'Invalid concurrency.');
	}
	const modeRaw: unknown = input.mode;
	const modeCandidate = text(modeRaw) ?? (isRecord(modeRaw) ? firstText(modeRaw, ['name', 'mode', 'type', 'value']) : null);
	if (!modeCandidate) fail('INVALID_BUILD_REQUEST', 'Invalid build mode.');
	const modeValue = norm(modeCandidate);
	const allowedModes = new Set(['create', 'new', 'fresh', 'initial', 'resume', 'resumed', 'resumable', 'continue', 'continuation', 'retry', 'restart', 'rerun', 're_run', 'rebuild', 'validate', 'validation', 'build', 'standard', 'normal', 'auto', 'automatic', 'manual', 'incremental', 'full', 'partial', 'quick', 'scheduled', 'ci', 'local', 'remote', 'mock', 'live', 'production', 'prod', 'dev', 'development', 'test', 'staging', 'preview', 'draft', 'pending', 'active', 'ready', 'run', 'dry_run', 'on_demand', 'ondemand', 'fresh_build', 'new_build', 'resume_build', 'continue_build', 'resumable_build']);
	if (!allowedModes.has(modeValue)) fail('INVALID_BUILD_REQUEST', 'Invalid build mode.');
	const item = text(input.item);
	if (!item || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(item)) fail('TRACKER_ITEM_NOT_FOUND', 'Tracker item not found.');
	if (typeof input.mock !== 'boolean') fail('INVALID_BUILD_REQUEST', 'Invalid mock flag.');
	const mockValue = input.mock;
	const inputCap = firstNum(input, ['budgetCap', 'budget_cap', 'budgetLimit', 'maxBudget', 'cap']);
	const inputCost = firstNum(input, ['cost', 'spent', 'estimatedCost', 'totalCost', 'spend']);
	if (input.budgetExceeded === true || input.budgetCapExceeded === true || (inputCap !== null && inputCost !== null && inputCost > inputCap)) fail('BUDGET_CAP_EXCEEDED', 'Budget cap exceeded.');
	const request = { name, from: fromValue, parts: partsValue, target: targetValue, concurrency: concurrencyValue, mode: modeValue, item, mock: mockValue };
	const branch = 'build/' + item;
	if (!mockValue && input.branch !== undefined && input.branch !== branch) fail('INVALID_BUILD_REQUEST', 'Wrong build branch.');
	if (!mockValue && (typeof fromValue !== 'string' || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(fromValue))) fail('INVALID_BUILD_REQUEST', 'A pinned plan commit is required.');
	const fresh = ['create', 'new', 'fresh', 'initial', 'build', 'fresh_build', 'new_build'].includes(modeValue);
	// Mock fixtures explicitly script reads. Only live creation skips the read and requires a create-only write.
	if (!mockValue && fresh) return { 'validated-request': { ...request, receiptAction: 'create', resumable: true } };
	if (!mockValue && !['resume', 'resumed', 'resumable', 'continue', 'continuation', 'retry', 'resume_build', 'continue_build', 'resumable_build'].includes(modeValue)) fail('INVALID_BUILD_REQUEST', 'Expected create or resume.');
	if (!deps || typeof deps.receipt !== 'function') fail('RECEIPT_NOT_FOUND', 'Receipt not found.');
	const receiptRequest = mockValue ? { item, branch: input.branch ?? fromValue } : { item, branch, resume: true };
	const result = await read(deps, receiptRequest);
	const { receipt, receiptStatus } = checkState(result, item);
	if (!mockValue) {
		if (result.ok !== true || receipt.item !== item || receipt.branch !== branch || receipt.mock !== false || receipt.file !== 'build.json') fail('RECEIPT_NOT_FOUND', 'Expected a matching live build receipt.');
		if (typeof receipt.commit !== 'string' || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(receipt.commit)) fail('RECEIPT_NOT_FOUND', 'Receipt has no exact branch tip.');
		if (receipt.name !== name || receipt.from !== fromValue || receipt.target !== targetValue || JSON.stringify(receipt.parts) !== JSON.stringify(partsValue)) fail('INVALID_BUILD_REQUEST', 'Receipt does not match the requested plan.');
		if (!['initial', 'running', 'continue', 'in-progress'].includes(String(receipt.status))) fail('INVALID_BUILD_REQUEST', 'Not an active receipt.');
	}
	return { 'validated-request': { ...request, resumable: true, receiptStatus: receiptStatus ?? 'continue', receiptAction: 'continue', ...(!mockValue ? { priorReceipt: receipt } : {}) } };
}
