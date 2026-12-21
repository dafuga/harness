function fail(message: string, code = 'PART_REVIEW_FAILED'): never {
	throw Object.assign(new Error(message), { code });
}

function record(value: unknown) {
	if (!value || typeof value !== 'object' || Array.isArray(value)) fail('Expected a review record');
	return value as Record<string, unknown>;
}

function designMatchOf(result: Record<string, unknown>) {
	const dm = result.designMatch;
	if (!dm || typeof dm !== 'object' || Array.isArray(dm)) return undefined;
	if (typeof (dm as Record<string, unknown>).minMatchPercent !== 'number') return undefined;
	return dm as Record<string, unknown>;
}

function aggregateDesignMatch(results: Record<string, unknown>[]) {
	const matches = results
		.map((r) => r.designMatch)
		.filter((dm): dm is Record<string, unknown> => !!dm);
	if (!matches.length) return undefined;
	return {
		targetPercent: matches[0].targetPercent,
		passed: matches.every((m) => m.passed === true),
		minMatchPercent: Math.min(
			...matches.map((m) => m.minMatchPercent as number)
		),
		comparisons: matches.flatMap((m) =>
			Array.isArray(m.comparisons) ? m.comparisons : []
		)
	};
}

function passed(result: Record<string, unknown>) {
	return (
		result.refused !== true &&
		(result.ok === undefined || result.ok === true) &&
		(result.passed === undefined || result.passed === true) &&
		(result.ok === true || result.passed === true)
	);
}

function checkResults(
	reply: Record<string, unknown>,
	rows: Record<string, unknown>[],
	mock: boolean
) {
	if (reply.refused === true) fail('Eye review refused');
	const review = record(reply['part-review-result']);
	if (!passed(review) || !Array.isArray(review.results)) fail('Eye review did not pass');
	if (Array.isArray(review.visualFailures) && review.visualFailures.length)
		fail('Visual review failed');
	const results = review.results.map(record);
	if (
		results.some(
			(row) =>
				row.testerPassed !== true ||
				row.eyeReviewPassed !== true ||
				row.passed === false ||
				row.ok === false
		)
	)
		fail('A part failed review');
	// Expand only the explicit mock template, after every tester and review gate passed.
	const template = results[0];
	if (
		mock &&
		results.length === 1 &&
		template.part === '{{part}}' &&
		template.target === '{{target}}'
	) {
		return {
			...review,
			results: rows.map(({ part, target }) => ({ ...template, part, target })),
			eyeReview: { ...record(review.eyeReview), reviewedParts: rows.length }
		};
	}
	if (
		results.length !== rows.length ||
		rows.some(
			({ part, target }) => !results.some((row) => row.part === part && row.target === target)
		)
	) {
		fail('Review does not cover the requested parts and target');
	}
	return review;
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
	if (typeof code !== 'string' || !code.trim() || !Array.isArray(judge) || !judge.length)
		fail('Missing code or judge rows', 'INVALID_BUILD_REQUEST');
	const rows = judge.map(record);
	const testerResults: Record<string, unknown>[] = [];
	for (const { part, target } of rows) {
		if (typeof part !== 'string' || !part.trim() || typeof target !== 'string' || !target.trim())
			fail('Missing judge row part or target', 'INVALID_BUILD_REQUEST');
		const result = record(await deps['part-tester']('run', { part, target }));
		if (!passed(result)) fail('Part tester did not pass');
		const designMatch = designMatchOf(result);
		testerResults.push({
			part,
			target,
			ok: result.ok,
			passed: result.passed,
			...(designMatch ? { designMatch } : {})
		});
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
	const review = checkResults(record(reply), rows, request?.mock === true);
	const designMatch = aggregateDesignMatch(testerResults);
	return {
		'part-review-result': { ...review, ...(designMatch ? { designMatch } : {}) }
	};
}
