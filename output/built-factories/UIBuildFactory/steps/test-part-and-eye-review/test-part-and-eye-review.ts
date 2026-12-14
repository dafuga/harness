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

function collectFindings(value: unknown, out: string[]): void {
	if (typeof value === 'string' && value.trim()) {
		out.push(value.trim());
		return;
	}
	if (Array.isArray(value)) {
		for (const item of value) collectFindings(item, out);
		return;
	}
	if (isRecord(value)) {
		for (const key of ['reason', 'message', 'detail', 'summary', 'notes', 'error']) {
			if (typeof value[key] === 'string' && value[key].trim()) out.push(String(value[key]).trim());
		}
	}
}

function summarizeJudgeFindings(reply: Record<string, unknown>, review?: Record<string, unknown>): string {
	const out: string[] = [];
	for (const src of [review, reply]) {
		if (!src) continue;
		for (const key of ['visualFailures', 'issues', 'failures', 'reason', 'summary', 'notes', 'error']) {
			if (key in src) collectFindings(src[key], out);
		}
		if (Array.isArray(src.results)) {
			for (const row of src.results) {
				if (!isRecord(row)) continue;
				const label = typeof row.part === 'string' ? `${row.part}: ` : '';
				const rowOut: string[] = [];
				for (const key of ['visualFailures', 'issues', 'failures', 'reason', 'notes', 'error']) {
					if (key in row) collectFindings(row[key], rowOut);
				}
				for (const item of rowOut) out.push(`${label}${item}`);
			}
		}
	}
	const unique = [...new Set(out)].slice(0, 6).join(' / ');
	return unique.length > 400 ? unique.slice(0, 397) + '...' : unique;
}

function checkResults(
	reply: Record<string, unknown>,
	rows: Record<string, unknown>[],
	mock: boolean
) {
	const maybeReview = isRecord(reply['part-review-result']) ? reply['part-review-result'] : undefined;
	const detail = summarizeJudgeFindings(reply, maybeReview);
	const withDetail = (base: string) => (detail ? `${base}: ${detail}` : base);
	if (reply.refused === true) fail(withDetail('Eye review refused'));
	const review = record(reply['part-review-result']);
	if (!passed(review) || !Array.isArray(review.results)) fail(withDetail('Eye review did not pass'));
	if (Array.isArray(review.visualFailures) && review.visualFailures.length)
		fail(withDetail('Visual review failed'));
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
		fail(withDetail('A part failed review'));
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

function extractViewportDesignFacts(html: string): {
	sections: string[];
	navItems: string[];
	buttons: string[];
} {
	const clean = html.replace(/<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)>/gi, ' ');
	const sections = new Set<string>();
	const navItems = new Set<string>();
	const buttons = new Set<string>();
	const navRe = /<nav\b[^>]*>([\s\S]*?)<\/nav>/gi;
	for (let nm = navRe.exec(clean); nm; nm = navRe.exec(clean)) {
		const itemRe = /<(?:a|button)\b[^>]*>([\s\S]*?)<\/(?:a|button)>/gi;
		for (let im = itemRe.exec(nm[1]); im; im = itemRe.exec(nm[1])) {
			const text = im[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
			if (text && text.length <= 60 && !/^\d+$/.test(text)) navItems.add(text);
		}
	}
	const withoutNav = clean.replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi, ' ');
	const re = /<(h1|h2|h3|button)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
	for (let m = re.exec(withoutNav); m; m = re.exec(withoutNav)) {
		const tag = m[1].toLowerCase();
		const attrs = m[2] ?? '';
		const text = m[3].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
		if (!text || text.length > 60 || /^\d+$/.test(text)) continue;
		if (tag === 'button') {
			if (/\bid=["']account-btn["']|\bclass=["'][^"']*\bacct-btn\b/i.test(attrs)) continue;
			if (/^[A-Za-z]$/.test(text)) continue;
			buttons.add(text);
		}
		sections.add(text);
	}
	return { sections: [...sections], navItems: [...navItems], buttons: [...buttons] };
}

function designReviewContext(input: Record<string, unknown>) {
	const approvedPlan = isRecord(input.approvedPlan) ? input.approvedPlan : undefined;
	const uiWiring = approvedPlan && isRecord(approvedPlan.uiWiring) ? approvedPlan.uiWiring : undefined;
	const design = Array.isArray(uiWiring?.design)
		? uiWiring.design
		: Array.isArray(input['approved-design'])
			? input['approved-design']
			: [];
	const designByViewport: Record<string, { sections: string[]; navItems: string[]; buttons: string[] }> = {};
	for (const entry of design) {
		if (!isRecord(entry) || typeof entry.html !== 'string') continue;
		const vp = typeof entry.viewport === 'string' && entry.viewport.trim() ? entry.viewport.trim() : 'desktop';
		designByViewport[vp] = extractViewportDesignFacts(entry.html);
	}
	const desktop = designByViewport.desktop ?? Object.values(designByViewport)[0];
	const designSections = desktop?.sections ?? [];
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
	return { design, designSections, designByViewport, omittedElements, lastAccepted };
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

const eyeReviewVerdictCache = new Map<string, Record<string, unknown>>();

function buildJudgeCacheKey(
	tests: Record<string, unknown>,
	testerResults: Array<Record<string, unknown>>,
	designByViewport: Record<string, unknown>,
	omittedElements: string[],
	lastAccepted: string | undefined
): string | undefined {
	const codeSha256 = typeof tests.codeSha256 === 'string' ? tests.codeSha256 : '';
	const planSha256 = typeof tests.planSha256 === 'string' ? tests.planSha256 : '';
	if (!codeSha256 || !planSha256) return undefined;
	const shotKeys: string[] = [];
	for (const row of testerResults) {
		const shots = Array.isArray(row.screenshots) ? row.screenshots : [];
		if (!shots.length) return undefined;
		for (const shot of shots) {
			if (!isRecord(shot) || typeof shot.sha256 !== 'string' || !shot.sha256) return undefined;
			shotKeys.push(`${row.part}:${shot.state ?? ''}:${shot.viewport ?? shot.width ?? ''}:${shot.sha256}`);
		}
	}
	shotKeys.sort();
	return JSON.stringify({
		codeSha256,
		planSha256,
		shotKeys,
		designByViewport,
		omittedElements,
		lastAccepted: lastAccepted ?? null
	});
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
	for (const { part, target } of rows) {
		if (typeof part !== 'string' || !part.trim() || typeof target !== 'string' || !target.trim())
			fail('Missing judge row part or target', 'INVALID_BUILD_REQUEST');
	}
	const request = input['validated-request'] as Record<string, unknown> | undefined;
	const isMock = request?.mock === true;
	const runOnePart = async ({ part, target }: Record<string, unknown>) => {
		const result = record(await deps['part-tester']('run', { part, target }));
		if (!passed(result)) fail('Part tester did not pass');
		const domAudit = isRecord(result.domAudit) ? result.domAudit : undefined;
		if (Array.isArray(domAudit?.issues) && domAudit.issues.length) {
			fail(`Eye review hard DOM check failed for ${part}: ${domAudit.issues.slice(0, 4).join(' / ')}`);
		}
		return {
			part,
			target,
			ok: result.ok,
			passed: result.passed,
			...(result.screenshots ? { screenshots: result.screenshots } : {}),
			...(domAudit ? { domAudit } : {})
		};
	};
	const testerResults: Array<Record<string, unknown>> = [];
	if (isMock || rows.length <= 1) {
		for (const row of rows) testerResults.push(await runOnePart(row));
	} else {
		testerResults.push(...(await Promise.all(rows.map(runOnePart))));
	}
	const { design, designSections, designByViewport, omittedElements, lastAccepted } = designReviewContext(input);
	const cacheKey = isMock
		? undefined
		: buildJudgeCacheKey(tests, testerResults, designByViewport, omittedElements, lastAccepted);
	const cached = cacheKey ? eyeReviewVerdictCache.get(cacheKey) : undefined;
	if (cached) {
		return { 'part-review-result': cached };
	}
	const reply = await deps.model({
		prompt:
			'Compare EVERY built screenshot (BOTH the viewport capture 1440/768/390.png AND the full-page capture 1440/768/390-full.png so nothing below the fold is missed) and DOM audit at EVERY viewport (desktop, tablet, phone) against (a) the approved design for THAT EXACT viewport (using design-by-viewport navItems, buttons, and sections), and (b) the last accepted picture for that page if provided. Answer explicitly per viewport (desktop, tablet, phone): same font family, page background, and card surfaces as the approved design (yes/no)? Treat ANY "no" (e.g. serif browser font, plain white background instead of warm cream, missing card surfaces, or empty broken image frames) as a page or setup fault and fail with eyeReviewPassed: false and non-empty visualFailures. Also fail on: missing navigation items at any viewport (e.g. phone tabbar missing Home/Tasks/Reminders/Agents/More), mismatched button labels for that viewport (e.g. Chief of Staff where phone design shows Chief), no active navigation item marked on the shell, hardcoded avatar/data literal, no <h1> with the page title (for pages), the title shown twice, an empty page or content area, cards without a title, raw ISO dates, cut-off text, icons or buttons outside their card, a count that does not match the visible items, missing design sections, or a large layout shift / empty gap above content. Elements explicitly listed in omitted-elements were left out on purpose because no operation exists and do NOT count as missing. Return part-review-result with overall verdict and per-part testerPassed and eyeReviewPassed.',
		facts: {
			'module-test-result': tests,
			'ui-part-code': code,
			'judge-rows': rows,
			'part-tester-results': testerResults,
			...(design.length ? { 'approved-design': design } : {}),
			...(designSections.length ? { 'design-sections': designSections } : {}),
			...(Object.keys(designByViewport).length ? { 'design-by-viewport': designByViewport } : {}),
			...(omittedElements.length ? { 'omitted-elements': omittedElements } : {}),
			...(lastAccepted ? { 'last-accepted-screenshot': lastAccepted } : {})
		}
	});
	const checked = checkResults(record(reply), rows, isMock);
	if (cacheKey) eyeReviewVerdictCache.set(cacheKey, checked);
	return { 'part-review-result': checked };
}
