function fail(message: string, code = 'PART_REVIEW_FAILED'): never {
	throw Object.assign(new Error(message), { code });
}

function record(value: unknown) {
	if (!isRecord(value)) fail('Expected a review record');
	return value;
}

function passed(result: Record<string, unknown>) {
	return (
		result.refused !== true &&
		(result.ok === undefined || result.ok === true) &&
		(result.passed === undefined || result.passed === true) &&
		(result.ok === true || result.passed === true)
	);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === 'object' && !Array.isArray(value);
}

const checks = 'layout content typography color spacing visibility actions structure'.split(' ');
const reasons = 'missing incorrect clipped overlap duplicate unexpected'.split(' ');

function isIssue(value: unknown): value is Record<string, unknown> {
	return (
		isRecord(value) &&
		Object.hasOwn(value, 'checkId') &&
		Object.hasOwn(value, 'reason') &&
		Object.keys(value).length === 2
	);
}

// Only positions in the requested judge order and fixed enums can enter a receipt.
function issueDetails(value: unknown, rows: Record<string, unknown>[]) {
	if (value === undefined) return [];
	if (!Array.isArray(value) || value.length > 16) return ['invalid_issues'];
	const ids = rows.flatMap((_, i) => checks.map((name) => 'R' + (i + 1) + '.' + name));
	const valid: { id: number; reason: number }[] = [];
	let invalid = false;
	for (const issue of value) {
		if (!isIssue(issue)) {
			invalid = true;
			continue;
		}
		const id = ids.findIndex((key) => key === issue.checkId);
		const reason = reasons.findIndex((code) => code === issue.reason);
		if (id < 0 || reason < 0) invalid = true;
		else valid.push({ id, reason });
	}
	const details = valid
		.sort((a, b) => a.id - b.id || a.reason - b.reason)
		.map(({ id, reason }) => ids[id] + '=' + reasons[reason]);
	if (invalid) details.unshift('invalid_issues');
	return [...new Set(details)];
}

function rejectReview(category: string, issues: string[] = []): never {
	const details = [category, ...issues].filter(Boolean).join(', ');
	fail('Eye review did not pass: ' + details);
}

function failedRow(row: Record<string, unknown>) {
	return (
		row.testerPassed !== true ||
		row.eyeReviewPassed !== true ||
		row.refused === true ||
		(row.passed !== undefined && row.passed !== true) ||
		(row.ok !== undefined && row.ok !== true)
	);
}

function reviewEvidence(reply: unknown, rows: Record<string, unknown>[]) {
	if (!isRecord(reply)) rejectReview('invalid_review');
	const review = reply['part-review-result'];
	const issues = isRecord(review) ? issueDetails(review.issues, rows) : [];
	if (reply.refused === true || (isRecord(review) && review.refused === true))
		rejectReview('refused', issues);
	if (review === undefined) rejectReview('missing_review');
	if (!isRecord(review)) rejectReview('invalid_review');
	return { review, results: reviewResults(review.results, issues), issues };
}

function reviewResults(value: unknown, issues: string[]) {
	if (value === undefined) rejectReview('missing_results', issues);
	if (!Array.isArray(value)) rejectReview('invalid_results', issues);
	if (!value.length) rejectReview('missing_results', issues);
	const results: Record<string, unknown>[] = [];
	for (const row of value) {
		if (!isRecord(row)) rejectReview('invalid_results', issues);
		results.push(row);
	}
	return results;
}

// Recover only verified identifiers when the reviewer omitted structured reasons.
function failureIds(
	rows: Record<string, unknown>[],
	results: Record<string, unknown>[],
	visual: unknown
) {
	const reported = new Set(Array.isArray(visual) ? visual.slice(0, 16) : []);
	return rows
		.flatMap(({ part, target }, index) => {
			const id = 'R' + (index + 1);
			const ids = checks.map((name) => id + '.' + name).filter((key) => reported.has(key));
			const failed = results.some(
				(row) => row.part === part && row.target === target && failedRow(row)
			);
			return failed && !ids.length ? [id] : ids;
		})
		.slice(0, 16);
}

function verifyVerdict(
	rows: Record<string, unknown>[],
	review: Record<string, unknown>,
	results: Record<string, unknown>[],
	issues: string[]
) {
	if (review.visualFailures !== undefined && !Array.isArray(review.visualFailures))
		rejectReview('invalid_review', issues);
	if (issues.length) rejectReview('', issues);
	const ids = failureIds(rows, results, review.visualFailures);
	if (!passed(review)) rejectReview('review_failed', ids);
	if (review.visualFailures?.length) rejectReview('visual_failures', ids);
	if (results.some(failedRow)) rejectReview('row_failed', ids);
}

function checkResults(reply: unknown, rows: Record<string, unknown>[], mock: boolean) {
	const { review, results, issues } = reviewEvidence(reply, rows);
	const template = results[0];
	const expand =
		mock &&
		results.length === 1 &&
		template.part === '{{part}}' &&
		template.target === '{{target}}';
	if (!expand && !coversRows(rows, results)) rejectReview('invalid_coverage', issues);
	verifyVerdict(rows, review, results, issues);
	// Expand only the explicit mock template, after every tester and review gate passed.
	if (expand) {
		return {
			...review,
			results: rows.map(({ part, target }) => ({ ...template, part, target })),
			eyeReview: { ...record(review.eyeReview), reviewedParts: rows.length }
		};
	}
	return review;
}

function coversRows(rows: Record<string, unknown>[], results: Record<string, unknown>[]) {
	return (
		results.length === rows.length &&
		rows.every(({ part, target }) =>
			results.some((row) => row.part === part && row.target === target)
		)
	);
}

function nonempty(value: unknown) {
	return typeof value === 'string' && value.trim().length > 0;
}

export async function executeTestPartAndEyeReview(
	input: Record<string, unknown>,
	deps: {
		'part-tester': (
			action: string,
			request: Record<string, unknown>
		) => Promise<Record<string, unknown>>;
		model: (request: {
			prompt: string;
			facts: Record<string, unknown>;
		}) => Promise<Record<string, unknown>>;
	}
): Promise<Record<string, unknown>> {
	const tests = record(input['module-test-result']);
	if (!passed(tests)) fail('Module tests did not pass', 'MODULE_UNIT_TESTS_FAILED');
	const code = input['ui-part-code'];
	const judge = input['judge-rows'];
	if (!nonempty(code) || !Array.isArray(judge) || !judge.length)
		fail('Missing code or judge rows', 'INVALID_BUILD_REQUEST');
	const rows = judge.map(record);
	const testerResults = [];
	for (const { part, target } of rows) {
		if (!nonempty(part) || !nonempty(target))
			fail('Missing judge row part or target', 'INVALID_BUILD_REQUEST');
		const result = await deps['part-tester']('run', { part, target });
		if (!passed(record(result))) fail('Part tester did not pass');
		testerResults.push({ part, target, ok: result.ok, passed: result.passed });
	}
	const reply = await deps.model({
		prompt:
			'Review the code and tester results against every judge row. Return part-review-result with the overall verdict and per-part testerPassed and eyeReviewPassed for each requested part and target. Report any visual or structural failures.',
		facts: {
			'module-test-result': tests,
			'ui-part-code': code,
			'judge-rows': rows,
			'part-tester-results': testerResults
		}
	});
	const request = input['validated-request'] as Record<string, unknown> | undefined;
	return { 'part-review-result': checkResults(reply, rows, request?.mock === true) };
}
