function fail(message: string, code = 'PART_REVIEW_FAILED'): never {
	throw Object.assign(new Error(message), { code });
}

function record(value: unknown) {
	if (!value || typeof value !== 'object' || Array.isArray(value)) fail('Expected a review record');
	return value as Record<string, unknown>;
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

function extractDesignSectionsFromHtml(html: string): string[] {
	const clean = html.replace(/<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)>/gi, ' ');
	const out = new Set<string>();
	const re = /<(h1|h2|h3|button)\b[^>]*>([\s\S]*?)<\/\1>/gi;
	for (let m = re.exec(clean); m; m = re.exec(clean)) {
		const text = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
		if (text && text.length <= 60 && !/^\d+$/.test(text)) out.add(text);
	}
	return [...out];
}

function designReviewContext(input: Record<string, unknown>) {
	const approvedPlan = isRecord(input.approvedPlan) ? input.approvedPlan : undefined;
	const uiWiring = approvedPlan && isRecord(approvedPlan.uiWiring) ? approvedPlan.uiWiring : undefined;
	const design = Array.isArray(uiWiring?.design)
		? uiWiring.design
		: Array.isArray(input['approved-design'])
			? input['approved-design']
			: [];
	const desktop = design.find((d) => isRecord(d) && d.viewport === 'desktop') ?? design[0];
	const designSections =
		isRecord(desktop) && typeof desktop.html === 'string'
			? extractDesignSectionsFromHtml(desktop.html)
			: [];
	const rawOmitted = Array.isArray(uiWiring?.omittedElements)
		? uiWiring.omittedElements
		: Array.isArray(input['omitted-elements'])
			? input['omitted-elements']
			: [];
	const omittedElements = rawOmitted.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
	const lastAccepted =
		typeof input['last-accepted-screenshot'] === 'string' && input['last-accepted-screenshot'].trim()
			? input['last-accepted-screenshot'].trim()
			: undefined;
	return { design, designSections, omittedElements, lastAccepted };
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return Boolean(value && typeof value === 'object' && !Array.isArray(value));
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
	const testerResults = [];
	for (const { part, target } of rows) {
		if (typeof part !== 'string' || !part.trim() || typeof target !== 'string' || !target.trim())
			fail('Missing judge row part or target', 'INVALID_BUILD_REQUEST');
		const result = record(await deps['part-tester']('run', { part, target }));
		if (!passed(result)) fail('Part tester did not pass');
		const domAudit = isRecord(result.domAudit) ? result.domAudit : undefined;
		if (Array.isArray(domAudit?.issues) && domAudit.issues.length) {
			fail(`Eye review hard DOM check failed for ${part}: ${domAudit.issues.slice(0, 4).join(' / ')}`);
		}
		testerResults.push({
			part,
			target,
			ok: result.ok,
			passed: result.passed,
			...(result.screenshots ? { screenshots: result.screenshots } : {}),
			...(domAudit ? { domAudit } : {})
		});
	}
	const { design, designSections, omittedElements, lastAccepted } = designReviewContext(input);
	const reply = await deps.model({
		prompt:
			'Compare every built page picture and DOM audit against (a) the approved design at the same viewport size with its listed sections, and (b) the last accepted picture for that page if provided. Fail (eyeReviewPassed: false and non-empty visualFailures) on: no <h1> with the page title, the title shown twice, an empty page or content area, cards without a title, raw ISO dates, cut-off text, icons or buttons outside their card, a count that does not match the visible items, missing design sections, or a large layout shift / empty gap above content. Elements explicitly listed in omitted-elements were left out on purpose because no operation exists and do NOT count as missing. Return part-review-result with overall verdict and per-part testerPassed and eyeReviewPassed.',
		facts: {
			'module-test-result': tests,
			'ui-part-code': code,
			'judge-rows': rows,
			'part-tester-results': testerResults,
			...(design.length ? { 'approved-design': design } : {}),
			...(designSections.length ? { 'design-sections': designSections } : {}),
			...(omittedElements.length ? { 'omitted-elements': omittedElements } : {}),
			...(lastAccepted ? { 'last-accepted-screenshot': lastAccepted } : {})
		}
	});
	const request = input['validated-request'] as Record<string, unknown> | undefined;
	return { 'part-review-result': checkResults(record(reply), rows, request?.mock === true) };
}
