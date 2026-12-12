const fail = (code: string, message: string): Error => {
	const error = new Error(message) as Error & { code: string };
	error.code = code;
	return error;
};
function checkedRequest(input: Record<string, unknown>) {
	if (!input || typeof input !== 'object') {
		throw fail('INVALID_BUILD_REQUEST', 'validated-request is required');
	}
	const validatedRaw = input['validated-request'];
	const trackerRaw = input['tracker-item'];
	if (!validatedRaw || typeof validatedRaw !== 'object' || Array.isArray(validatedRaw)) {
		throw fail('INVALID_BUILD_REQUEST', 'validated-request must be an object');
	}
	const validated = validatedRaw as Record<string, unknown>;
	const receiptStatus =
		typeof validated['receiptStatus'] === 'string'
			? String(validated['receiptStatus']).toLowerCase()
			: '';
	const receiptAction =
		typeof validated['receiptAction'] === 'string'
			? String(validated['receiptAction']).toLowerCase()
			: '';
	const statusValue =
		typeof validated['status'] === 'string' ? String(validated['status']).toLowerCase() : '';
	if (
		validated['cancelled'] === true ||
		receiptStatus === 'cancelled' ||
		receiptStatus === 'canceled' ||
		receiptAction === 'cancel' ||
		receiptAction === 'cancelled' ||
		receiptAction === 'canceled' ||
		statusValue === 'cancelled'
	) {
		throw fail('BUILD_CANCELLED', 'build request is cancelled');
	}
	if (validated['budgetExceeded'] === true) {
		throw fail('BUDGET_CAP_EXCEEDED', 'budget cap exceeded');
	}
	const budgetCap = validated['budgetCap'];
	const estimatedCost =
		validated['estimatedCost'] !== undefined
			? validated['estimatedCost']
			: validated['costEstimate'];
	if (
		typeof budgetCap === 'number' &&
		typeof estimatedCost === 'number' &&
		estimatedCost > budgetCap
	) {
		throw fail('BUDGET_CAP_EXCEEDED', 'budget cap exceeded');
	}
	return { validated, trackerRaw, receiptStatus, receiptAction };
}
function checkedFields(validated: Record<string, unknown>, trackerRaw: unknown) {
	const itemRaw = validated['item'];
	if (typeof itemRaw !== 'string' || String(itemRaw).trim() === '') {
		throw fail('INVALID_BUILD_REQUEST', 'validated-request item is required');
	}
	const item = itemRaw.trim();
	const partsRaw = validated['parts'];
	if (
		!Array.isArray(partsRaw) ||
		partsRaw.length === 0 ||
		partsRaw.some((part) => typeof part !== 'string' || String(part).trim() === '')
	) {
		throw fail(
			'INVALID_BUILD_REQUEST',
			'validated-request parts must be a non-empty array of strings'
		);
	}
	const parts = partsRaw.map((part) => String(part).trim());
	const stringFields = ['name', 'from', 'target', 'mode'];
	for (const field of stringFields) {
		const value = validated[field];
		if (value !== undefined && (typeof value !== 'string' || String(value).trim() === '')) {
			throw fail(
				'INVALID_BUILD_REQUEST',
				'validated-request ' + field + ' must be a non-empty string'
			);
		}
	}
	const concurrencyRaw = validated['concurrency'];
	if (
		concurrencyRaw !== undefined &&
		(typeof concurrencyRaw !== 'number' || !Number.isInteger(concurrencyRaw) || concurrencyRaw < 1)
	) {
		throw fail('INVALID_BUILD_REQUEST', 'validated-request concurrency must be a positive integer');
	}
	if (typeof trackerRaw !== 'string' || String(trackerRaw).trim() === '') {
		throw fail('TRACKER_ITEM_NOT_FOUND', 'tracker-item is required');
	}
	const fullId = trackerRaw
		.split('\n')[1]
		?.trim()
		.match(/^id: (\S+)$/)?.[1];
	const shortId = trackerRaw.match(/^\[([^\]]+)\]/)?.[1] ?? trackerRaw.split(':', 1)[0].trim();
	if ((shortId !== item && fullId !== item) || (fullId && !fullId.startsWith(shortId)))
		throw fail('TRACKER_ITEM_NOT_FOUND', 'Tracker item mismatch');
	return { item, parts, trackerRaw, concurrencyRaw };
}
export async function executeWriteInitialReceipt(
	input: Record<string, unknown>,
	deps: {
		git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
	}
): Promise<Record<string, unknown>> {
	const { validated, trackerRaw: raw, receiptStatus, receiptAction } = checkedRequest(input);
	const { item, parts, trackerRaw, concurrencyRaw } = checkedFields(validated, raw);
	const branch = 'build/' + item;
	const mock = validated.mock === true;
	if (!mock && receiptAction === 'continue') {
		const prior = validated.priorReceipt as Record<string, unknown> | undefined;
		if (
			!prior ||
			prior.item !== item ||
			prior.branch !== branch ||
			prior.mock !== false ||
			typeof prior.commit !== 'string' ||
			!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(prior.commit)
		)
			throw fail('RECEIPT_NOT_FOUND', 'Cannot continue without a matching build receipt');
		return { 'initial-receipt': prior };
	}
	if (!mock && (validated.mock !== false || receiptAction !== 'create'))
		throw fail('INVALID_BUILD_REQUEST', 'Missing create intent');
	const receipt = {
		item,
		mock,
		branch,
		requestedBranch: branch,
		file: 'build.json',
		name: validated.name,
		from: validated.from,
		target: validated.target,
		parts,
		mode: validated.mode,
		concurrency: concurrencyRaw,
		status: 'initial',
		receiptStatus: receiptStatus || 'initial',
		resumable: true,
		trackerItem: mock ? trackerRaw.trim() : item
	};
	if (!deps?.git) throw fail('INVALID_BUILD_REQUEST', 'Missing git adapter');
	const result = await deps.git(
		'push-branch',
		mock ? { branch } : { branch, remote: 'origin', receipt }
	);
	if (result?.ok !== true || (result.branch !== undefined && result.branch !== branch))
		throw fail('BUILD_CANCELLED', 'Build push failed');
	if (mock) return { 'initial-receipt': { ...receipt, pushed: true } };
	const stored = result.receipt as Record<string, unknown> | undefined;
	if (
		result.branch !== branch ||
		typeof result.commit !== 'string' ||
		!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(result.commit) ||
		!stored ||
		Object.entries(receipt).some(([k, v]) => JSON.stringify(stored[k]) !== JSON.stringify(v))
	) {
		throw fail('BUILD_CANCELLED', 'Missing verified initial receipt');
	}
	return { 'initial-receipt': { ...stored, commit: result.commit, pushed: true } };
}
