function fail(message: string, code = 'BUILD_CANCELLED'): never {
	throw Object.assign(new Error(message), { code });
}

function record(value: unknown): Record<string, unknown> {
	if (!value || typeof value !== 'object' || Array.isArray(value))
		fail('Expected a build result', 'INVALID_BUILD_REQUEST');
	return value as Record<string, unknown>;
}

function requirePass(result: Record<string, unknown>, code: string) {
	if (
		result.ok === false ||
		result.passed === false ||
		result.refused === true ||
		(result.ok !== true && result.passed !== true)
	)
		fail('UI wave gate did not pass', code);
}

function requireRows(rows: Record<string, unknown>[]) {
	for (const row of rows) {
		if (
			row.testerPassed !== true ||
			row.eyeReviewPassed !== true ||
			row.passed === false ||
			row.ok === false
		)
			fail('A UI part failed review', 'PART_REVIEW_FAILED');
		if (
			typeof row.part !== 'string' ||
			!row.part.trim() ||
			typeof row.target !== 'string' ||
			!row.target.trim()
		)
			fail('Missing reviewed part or target', 'INVALID_BUILD_REQUEST');
	}
}

function reviewedParts(input: Record<string, unknown>) {
	const code = input['ui-part-code'];
	if (typeof code !== 'string' || !code.trim()) fail('Missing UI code', 'INVALID_BUILD_REQUEST');
	const review = record(input['part-review-result']);
	requirePass(review, 'PART_REVIEW_FAILED');
	requirePass(record(input['module-test-result']), 'MODULE_UNIT_TESTS_FAILED');
	if (!Array.isArray(review.results) || !review.results.length)
		fail('Missing reviewed parts', 'INVALID_BUILD_REQUEST');
	const rows = review.results.map(record);
	requireRows(rows);
	return rows;
}

async function invoke(
	action: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>,
	name: string,
	request: Record<string, unknown>
): Promise<Record<string, unknown>> {
	try {
		const reply = await action(name, request);
		if (reply?.ok !== true) fail('Wave action refused');
		return reply;
	} catch (error) {
		const code = (error as { code?: unknown } | null)?.code;
		if (
			typeof code === 'string' &&
			[
				'INVALID_BUILD_REQUEST',
				'TRACKER_ITEM_NOT_FOUND',
				'RECEIPT_NOT_FOUND',
				'BUDGET_CAP_EXCEEDED',
				'MODULE_UNIT_TESTS_FAILED',
				'PART_REVIEW_FAILED',
				'TEST_FACTORY_FAILED',
				'BUILD_CANCELLED'
			].includes(code)
		)
			throw error;
		return fail('Wave action failed');
	}
}

function waveTargets(
	input: Record<string, unknown>,
	rows: Record<string, unknown>[],
	mock: boolean
) {
	const prepared = input['prepared-targets'];
	const targets = !mock && Array.isArray(prepared) ? prepared.map(record) : rows;
	const parts = targets.map((row) => row.part);
	const paths = [...new Set(targets.map((row) => row.target))];
	if (!parts.length || parts.length !== rows.length || new Set(parts).size !== parts.length)
		fail('Incomplete wave');
	return { parts, paths };
}

function requireCandidate(
	candidate: Record<string, unknown>,
	branch: string,
	count: number,
	paths: unknown[]
) {
	const { commit } = candidate;
	if (
		typeof commit !== 'string' ||
		!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit) ||
		candidate.branch !== branch ||
		candidate.updated !== count ||
		!Array.isArray(candidate.paths) ||
		candidate.paths.length !== paths.length ||
		candidate.paths.some((path, i) => path !== paths[i])
	)
		fail('Unverified registry update');
}

function requirePublication(
	pushed: Record<string, unknown>,
	branch: string,
	commit: unknown,
	mock: boolean
) {
	if ((!mock || pushed.branch !== undefined) && pushed.branch !== branch)
		fail('Wrong build branch');
	if (!mock && pushed.commit !== commit) fail('Wrong wave commit');
}

export async function executeLandWave(
	input: Record<string, unknown>,
	deps: Record<
		'git' | 'registry',
		(action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>
	>
): Promise<Record<string, unknown>> {
	const rows = reviewedParts(record(input));
	if (!deps?.git || !deps.registry) fail('Missing wave actions', 'INVALID_BUILD_REQUEST');
	const initial = record(input['initial-receipt']);
	const { branch, commit: baseCommit } = initial;
	const remote = 'origin';
	const mock = initial.mock === true;
	if (typeof branch !== 'string' || branch !== 'build/' + initial.item)
		fail('Missing build branch');
	const { parts, paths } = waveTargets(input, rows, mock);
	const request = { branch, parts, baseCommit };
	const candidate = await invoke(deps.registry, 'update', request);
	const { commit } = candidate;
	if (!mock) requireCandidate(candidate, branch, parts.length, paths);
	const pushed = await invoke(deps.git, 'push-branch', { ...request, remote, wave: true, commit });
	requirePublication(pushed, branch, commit, mock);
	return {
		'landed-parts': {
			branch,
			remote,
			target: paths[0],
			paths,
			parts,
			updated: parts.length,
			commit
		}
	};
}
