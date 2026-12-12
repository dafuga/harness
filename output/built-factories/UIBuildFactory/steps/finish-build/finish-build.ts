function fail(code: string, message: string): never {
	throw Object.assign(new Error(message), { code });
}

function record(value: unknown) {
	return value && typeof value === 'object' && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: undefined;
}

function text(value: unknown) {
	return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function checkOutcome(
	initial: Record<string, unknown>,
	landed: Record<string, unknown>,
	test: Record<string, unknown>
) {
	const states = [initial.status, initial.receiptStatus, test.status, test.state, landed.status];
	if (
		initial.cancelled ||
		test.cancelled ||
		states.some((s) => /^cancelled$|^canceled$/i.test(text(s) ?? ''))
	)
		fail('BUILD_CANCELLED', 'Build was cancelled');
	const cap = initial.budgetCap ?? initial.budgetLimit ?? initial.cap ?? test.budgetCap;
	const spent =
		initial.budgetSpent ??
		initial.spent ??
		initial.cost ??
		initial.totalCost ??
		test.cost ??
		test.spent;
	if (typeof cap === 'number' && typeof spent === 'number' && spent > cap)
		fail('BUDGET_CAP_EXCEEDED', 'Budget cap exceeded');
	if (
		[test, landed, initial].some(
			(row) => row.partReviewPassed === false || row.reviewFailed === true
		)
	)
		fail('PART_REVIEW_FAILED', 'Part review failed');
	if (
		test.moduleUnitTestsPassed === false ||
		test.moduleTestsPassed === false ||
		test.unitTestsPassed === false ||
		landed.moduleUnitTestsPassed === false
	)
		fail('MODULE_UNIT_TESTS_FAILED', 'Module unit tests failed');
	if (
		test.refused === true ||
		test.ok === false ||
		test.passed === false ||
		(test.ok !== true && test.passed !== true) ||
		text(test.status ?? test.state)?.toLowerCase() === 'failed'
	) {
		const reason =
			text(test.code ?? test.errorCode ?? test.error ?? test.failureType ?? test.reason) ?? '';
		if (/MODULE_(UNIT_)?TEST/i.test(reason))
			fail('MODULE_UNIT_TESTS_FAILED', 'Module unit tests failed');
		if (/PART_REVIEW/i.test(reason)) fail('PART_REVIEW_FAILED', 'Part review failed');
		if (/BUDGET_CAP_EXCEEDED/i.test(reason)) fail('BUDGET_CAP_EXCEEDED', 'Budget cap exceeded');
		if (/CANCEL/i.test(reason)) fail('BUILD_CANCELLED', 'Build cancelled');
		fail('TEST_FACTORY_FAILED', 'TestFactory did not pass');
	}
}

function completedBuild(initial: Record<string, unknown>, landed: Record<string, unknown>) {
	const trackerItem = text(initial.trackerItem);
	const item =
		text(initial.item ?? initial.trackerItemId ?? initial.id) ?? trackerItem?.split(':')[0].trim();
	if (!item) fail('TRACKER_ITEM_NOT_FOUND', 'Missing tracker item');
	const parts = landed.parts;
	const target = text(initial.target) ?? text(landed.target);
	if (!Array.isArray(parts) || !parts.length || parts.some((part) => !text(part)) || !target)
		fail('INVALID_BUILD_REQUEST', 'Missing landed parts or target');
	if (
		landed.target &&
		landed.target !== target &&
		(!Array.isArray(landed.paths) || landed.paths[0] !== landed.target)
	)
		fail('INVALID_BUILD_REQUEST', 'Landed target differs from the requested target');
	if (
		Array.isArray(initial.parts) &&
		(initial.parts.length !== parts.length || initial.parts.some((part) => !parts.includes(part)))
	)
		fail('INVALID_BUILD_REQUEST', 'Landed parts differ from the requested parts');
	const branch = 'build/' + item;
	if (initial.branch !== branch || (initial.requestedBranch && initial.requestedBranch !== branch))
		fail('INVALID_BUILD_REQUEST', 'Receipt does not belong to the requested build branch');
	return {
		item,
		trackerItem: trackerItem ?? item,
		branch,
		requestedBranch: branch,
		pushedBranch: branch,
		name: text(initial.name) ?? 'ui-build-factory',
		file: text(initial.file) ?? 'build.json',
		from: text(initial.from) ?? 'main',
		target,
		parts: [...parts],
		mode: text(initial.mode) ?? 'resume',
		mock: initial.mock === true,
		updated: landed.updated ?? parts.length,
		...(typeof initial.concurrency === 'number' ? { concurrency: initial.concurrency } : {}),
		status: 'completed',
		state: 'completed',
		outcome: 'completed',
		testFactoryPassed: true
	};
}

export async function executeFinishBuild(
	input: Record<string, unknown>,
	deps: {
		git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
	}
): Promise<Record<string, unknown>> {
	const initial = record(input?.['initial-receipt'] ?? input?.initialReceipt);
	const landed = record(input?.['landed-parts'] ?? input?.landedParts);
	const factory = record(input?.['test-factory-result'] ?? input?.testFactoryResult);
	if (!initial) fail('RECEIPT_NOT_FOUND', 'Missing initial receipt');
	if (!landed) fail('INVALID_BUILD_REQUEST', 'Missing landed parts');
	if (!factory) fail('TEST_FACTORY_FAILED', 'Missing TestFactory result');
	checkOutcome(initial, landed, factory);
	const build = completedBuild(initial, landed);
	const remote = text(landed.remote) ?? text(initial.remote) ?? 'origin';
	if (!deps?.git) fail('INVALID_BUILD_REQUEST', 'Missing git adapter');
	const receipt: Record<string, unknown> = {
		...build,
		receiptStatus: 'completed',
		resumable: false
	};
	const branch = build.branch;
	if (!build.mock) {
		if (
			initial.mock !== false ||
			landed.branch !== branch ||
			remote !== 'origin' ||
			typeof landed.commit !== 'string' ||
			!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(landed.commit)
		)
			fail('INVALID_BUILD_REQUEST', 'Missing verified build wave');
		receipt.waveCommit = landed.commit;
		if (landed.paths) receipt.paths = landed.paths;
	}
	const request = build.mock
		? { branch, remote }
		: { branch, remote, receipt, expectedCommit: landed.commit };
	const result = await deps.git('push-branch', request);
	if (result?.ok !== true || (result.branch !== undefined && result.branch !== branch))
		fail('BUILD_CANCELLED', 'Build branch push refused');
	const stored = record(result.receipt);
	if (
		!build.mock &&
		(result.branch !== branch ||
			typeof result.commit !== 'string' ||
			!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(result.commit) ||
			result.commit === landed.commit ||
			!stored ||
			Object.entries(receipt).some(([k, v]) => JSON.stringify(stored[k]) !== JSON.stringify(v)))
	)
		fail('BUILD_CANCELLED', 'Missing verified final receipt');
	return {
		receipt: build.mock
			? { ...initial, ...receipt, pushed: true }
			: { ...stored, commit: result.commit, pushed: true },
		'build-sheet': {
			...build,
			remote,
			buildBranch: build.branch,
			passed: true,
			pushed: true,
			waves: input['dependency-waves'],
			'test-results': {
				module: input['module-test-result'],
				review: input['part-review-result'],
				factory
			}
		}
	};
}
