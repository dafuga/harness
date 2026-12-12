type Row = Record<string, unknown>;
function fail(code: string, message: string): never {
	throw Object.assign(new Error(message), { code });
}

function record(value: unknown) {
	return value && typeof value === 'object' && !Array.isArray(value) ? (value as Row) : undefined;
}

function text(value: unknown) {
	return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function checkOutcome(initial: Row, landed: Row, test: Row) {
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

function completedParts(initial: Row, landed: Row) {
	const wave = landed.parts;
	const prior = initial.landedParts ?? initial.completedParts ?? [];
	if (
		!Array.isArray(wave) ||
		!wave.length ||
		!Array.isArray(prior) ||
		[...wave, ...prior].some((part) => !text(part))
	)
		fail('INVALID_BUILD_REQUEST', 'Missing landed parts');
	const names = new Set([...prior, ...wave]);
	const requested = initial.parts ?? wave;
	if (
		!Array.isArray(requested) ||
		requested.length !== names.size ||
		requested.some((part) => !names.has(part)) ||
		new Set(requested).size !== names.size
	)
		fail('INVALID_BUILD_REQUEST', 'Landed parts differ from the requested parts');
	return [...requested];
}

function verifyPaths(prepared: unknown, landed: Row) {
	if (!Array.isArray(prepared) || !prepared.length)
		fail('INVALID_BUILD_REQUEST', 'Missing prepared targets');
	const paths = [
		...new Set(prepared.map((entry) => text(record(entry)?.path ?? record(entry)?.target ?? entry)))
	];
	if (
		!paths[0] ||
		paths[0] !== landed.target ||
		paths.includes(undefined) ||
		JSON.stringify(paths) !== JSON.stringify(landed.paths)
	)
		fail('INVALID_BUILD_REQUEST', 'Wave does not match prepared paths');
}

function completedBuild(initial: Row, landed: Row) {
	const trackerItem = text(initial.trackerItem);
	const item =
		text(initial.item ?? initial.trackerItemId ?? initial.id) ?? trackerItem?.split(':')[0].trim();
	if (!item) fail('TRACKER_ITEM_NOT_FOUND', 'Missing tracker item');
	const parts = completedParts(initial, landed);
	const target = text(initial.target);
	if (!target || (initial.mock === true && target !== landed.target))
		fail('INVALID_BUILD_REQUEST', 'Missing or mismatched target');
	const branch = 'build/' + item;
	if (initial.branch !== branch || (initial.requestedBranch && initial.requestedBranch !== branch))
		fail('INVALID_BUILD_REQUEST', 'Receipt does not belong to the requested build branch');
	return {
		item,
		trackerItem: trackerItem ?? item,
		branch,
		requestedBranch: branch,
		name: text(initial.name) ?? 'ui-build-factory',
		file: text(initial.file) ?? 'build.json',
		from: text(initial.from) ?? 'main',
		target,
		parts,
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

async function persist(
	build: ReturnType<typeof completedBuild>,
	landed: Row,
	remote: string,
	git: (action: string, request: Row) => Promise<Row>
) {
	const receipt: Row = { ...build, receiptStatus: 'completed', resumable: false };
	const branch = build.branch;
	if (!build.mock) {
		if (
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
	const result = await git('push-branch', request);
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
		...(build.mock ? receipt : { ...stored, commit: result.commit }),
		pushed: true,
		pushedBranch: branch
	};
}

export async function executeFinishBuild(
	input: Row,
	deps: {
		git: (action: string, request: Row) => Promise<Row>;
	}
): Promise<Row> {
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
	if (initial.mock !== true) {
		if (initial.mock !== false) fail('INVALID_BUILD_REQUEST', 'Missing receipt mode');
		verifyPaths(input['prepared-targets'], landed);
	}
	const result = await persist(build, landed, remote, deps.git);
	return {
		receipt: build.mock ? { ...initial, ...result } : result,
		'build-sheet': {
			...build,
			remote,
			buildBranch: build.branch,
			pushedBranch: build.branch,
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
