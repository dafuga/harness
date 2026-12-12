const DECLARED_ERRORS = new Set([
	'INVALID_BUILD_REQUEST',
	'TRACKER_ITEM_NOT_FOUND',
	'RECEIPT_NOT_FOUND',
	'BUDGET_CAP_EXCEEDED',
	'MODULE_UNIT_TESTS_FAILED',
	'PART_REVIEW_FAILED',
	'TEST_FACTORY_FAILED',
	'BUILD_CANCELLED'
]);
type CodedError = Error & { code: string };
function makeError(code: string, message: string): CodedError {
	const err = new Error(message) as CodedError;
	err.code = code;
	return err;
}
function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function textOrEmpty(value: unknown): string {
	return typeof value === 'string' ? value.trim() : '';
}
function partName(value: unknown): string {
	if (typeof value === 'string') return value.trim();
	if (isRecord(value)) {
		return (
			textOrEmpty(value['name']) ||
			textOrEmpty(value['id']) ||
			textOrEmpty(value['part']) ||
			textOrEmpty(value['title'])
		);
	}
	return '';
}
function remainingNames(plan: Record<string, unknown>) {
	const values = plan.remainingParts ?? plan.parts ?? plan.settledParts ?? plan.toBuild;
	const names = Array.isArray(values) ? values.map(partName) : [];
	if (!names.length || names.includes('') || new Set(names).size !== names.length)
		throw makeError('INVALID_BUILD_REQUEST', 'Missing or duplicate UI parts');
	return names;
}

function bindings(rows: unknown, parts: string[]) {
	const files = new Map<string, string>();
	if (!Array.isArray(rows) || rows.length !== parts.length)
		throw makeError('BUILD_CANCELLED', 'Incomplete target evidence');
	for (const row of rows) {
		if (!isRecord(row) || typeof row.part !== 'string' || !textOrEmpty(row.target))
			throw makeError('BUILD_CANCELLED', 'Invalid target evidence');
		files.set(row.part, String(row.target));
	}
	if (parts.some((part) => !files.has(part)))
		throw makeError('BUILD_CANCELLED', 'Target evidence does not cover the settled parts');
	return files;
}

function requestedTargets(value: unknown): unknown[] {
	const raw = isRecord(value) && Array.isArray(value.targets) ? value.targets : value;
	const targets = Array.isArray(raw) ? raw : [raw];
	if (
		!targets.length ||
		targets.some((entry) => !textOrEmpty(entry) && !(isRecord(entry) && Object.keys(entry).length))
	)
		throw makeError('INVALID_BUILD_REQUEST', 'target is missing');
	return targets;
}

function normalizeThrown(err: unknown, fallbackCode: string, fallbackMessage: string): CodedError {
	let code = '';
	let message = fallbackMessage;
	if (err !== null && typeof err === 'object') {
		const maybe = err as { code?: unknown; message?: unknown };
		if (typeof maybe.code === 'string') code = maybe.code;
		if (typeof maybe.message === 'string' && maybe.message) message = maybe.message;
	}
	if (code && DECLARED_ERRORS.has(code)) return makeError(code, message);
	return makeError(fallbackCode, message);
}
function mockEvidence(targets: unknown[], parts: string[], settledPlan: Record<string, unknown>) {
	const first = targets[0];
	const target =
		textOrEmpty(isRecord(first) ? (first.target ?? first.name ?? first.id) : first) ||
		textOrEmpty(settledPlan.target);
	if (!target) throw makeError('INVALID_BUILD_REQUEST', 'Missing mock target');
	return {
		'prepared-targets': targets,
		'judge-rows': parts.map((part) => ({ part, target, status: 'pending-review' }))
	};
}

function confirmPreparation(result: unknown) {
	if (!isRecord(result)) {
		throw makeError('BUILD_CANCELLED', 'target preparation failed');
	}
	if (result['ok'] === false) {
		const codeRaw = result['code'];
		const code =
			typeof codeRaw === 'string' && DECLARED_ERRORS.has(codeRaw) ? codeRaw : 'BUILD_CANCELLED';
		throw makeError(code, textOrEmpty(result['message']) || 'target preparation failed');
	}
	if (result.ok !== true) throw makeError('BUILD_CANCELLED', 'Target preparation not confirmed');
}

function verifyEvidence(prepared: unknown, judgeRows: unknown, parts: string[]) {
	const files = bindings(prepared, parts);
	const reviewed = bindings(judgeRows, parts);
	if (parts.some((part) => files.get(part) !== reviewed.get(part)))
		throw makeError('BUILD_CANCELLED', 'Review target differs from prepared file');
	return { 'prepared-targets': prepared, 'judge-rows': judgeRows };
}

function readPlan(input: Record<string, unknown>) {
	if (!isRecord(input)) {
		throw makeError('INVALID_BUILD_REQUEST', 'settled-plan and target are missing');
	}
	const settledPlanRaw = input['settled-plan'] ?? input['settledPlan'] ?? input['settled_plan'];
	if (!isRecord(settledPlanRaw)) {
		throw makeError('INVALID_BUILD_REQUEST', 'settled-plan is missing');
	}
	return settledPlanRaw;
}

export async function executePrepareTargetsAndJudge(
	input: Record<string, unknown>,
	deps: {
		target: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
	}
): Promise<Record<string, unknown>> {
	const settledPlan = readPlan(input);
	const targets = requestedTargets(input.target);
	const parts = remainingNames(settledPlan);
	if (!deps || typeof deps.target !== 'function')
		throw makeError('INVALID_BUILD_REQUEST', 'target adapter is missing');
	let result: Record<string, unknown>;
	try {
		result = await deps.target('prepare', { targets, plan: settledPlan });
	} catch (err) {
		throw normalizeThrown(err, 'BUILD_CANCELLED', 'target preparation failed');
	}
	confirmPreparation(result);
	const { prepared, judgeRows } = result;
	const request = input['validated-request'];
	if (
		isRecord(request) &&
		request.mock === true &&
		prepared === undefined &&
		judgeRows === undefined
	) {
		return mockEvidence(targets, parts, settledPlan);
	}
	return verifyEvidence(prepared, judgeRows, parts);
}
