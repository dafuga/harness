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

type OmittedSlotEntry = {
	component: string;
	selector: string;
	kind?: string;
	droppedReason: string;
};

type WaivedFinding = {
	status: 'waived by plan';
	selector: string;
	component: string;
	reason: string;
	originalFinding: string;
};

const NON_OMIT_DEFECT_RE =
	/\b(?:overflow|clip(?:ping|ped)?|serif|font[- ]family|white background|background|contrast|broken image|naturalWidth|duplicate.*title|no <h1>|missing <h1>|missing navigation|active nav|hardcoded|raw iso|empty page|max-height|ny-scope-chip|ny-card-title|ny-badge|ny-agent)\b/i;

function findingText(item: unknown): string {
	if (typeof item === 'string') return item.trim();
	if (isRecord(item)) {
		const sel = typeof item.selector === 'string' && item.selector.trim() ? `[${item.selector.trim()}] ` : '';
		for (const key of ['reason', 'message', 'detail', 'summary', 'notes', 'error']) {
			if (typeof item[key] === 'string' && item[key].trim()) return `${sel}${String(item[key]).trim()}`;
		}
	}
	return '';
}

function matchOmittedSlot(item: unknown, omittedSlots: readonly OmittedSlotEntry[]): OmittedSlotEntry | undefined {
	const text = findingText(item);
	if (!text) return undefined;
	if (NON_OMIT_DEFECT_RE.test(text)) return undefined;
	const explicitSel = isRecord(item) && typeof item.selector === 'string' ? item.selector.trim() : '';
	const lower = text.toLowerCase();
	for (const slot of omittedSlots) {
		const sel = slot.selector.trim();
		if (!sel) continue;
		if (explicitSel && (explicitSel === sel || explicitSel.endsWith(sel) || sel.endsWith(explicitSel))) {
			return slot;
		}
		const selLower = sel.toLowerCase();
		const classMatch = /\.([a-z0-9_-]+)/i.exec(sel);
		const className = classMatch?.[1]?.toLowerCase() ?? '';
		const idMatch = /#([a-z0-9_-]+)/i.exec(sel);
		const idName = idMatch?.[1]?.toLowerCase() ?? '';
		if (lower.includes(selLower) || (className && lower.includes(className)) || (idName && lower.includes(idName))) {
			return slot;
		}
		// Also match descriptive paraphrase when the finding clearly talks ONLY about omitting/lacking that slot kind (e.g. "scope description" / "scope paragraph" for p.ny-card-scope)
		if (className && /\b(?:missing|lacks?|omits?|absent)\b/i.test(lower)) {
			const words = className
				.replace(/^ny-/, '')
				.replace(/^card-/, '')
				.split('-')
				.filter((w) => w.length >= 4);
			if (
				words.length > 0 &&
				words.every((w) => lower.includes(w)) &&
				/\b(?:paragraphs?|descriptions?|texts?|lines?|subtitles?|copy|sections?)\b/i.test(lower)
			) {
				return slot;
			}
		}
	}
	return undefined;
}

function filterFindingsArray(
	arr: unknown[],
	omittedSlots: readonly OmittedSlotEntry[],
	waived: WaivedFinding[]
): unknown[] {
	const kept: unknown[] = [];
	for (const item of arr) {
		const matched = matchOmittedSlot(item, omittedSlots);
		if (matched) {
			waived.push({
				status: 'waived by plan',
				selector: matched.selector,
				component: matched.component,
				reason: matched.droppedReason,
				originalFinding: findingText(item)
			});
		} else {
			kept.push(item);
		}
	}
	return kept;
}

function applyOmitSlotWaivers(
	review: Record<string, unknown>,
	omittedSlots: readonly OmittedSlotEntry[]
): { review: Record<string, unknown>; waivedFindings: WaivedFinding[] } {
	if (!omittedSlots.length) return { review, waivedFindings: [] };
	const waived: WaivedFinding[] = [];
	const next: Record<string, unknown> = { ...review };
	if (Array.isArray(next.visualFailures)) {
		next.visualFailures = filterFindingsArray(next.visualFailures, omittedSlots, waived);
	}
	if (Array.isArray(next.issues)) {
		next.issues = filterFindingsArray(next.issues, omittedSlots, waived);
	}
	if (Array.isArray(next.results)) {
		next.results = next.results.map((entry) => {
			if (!isRecord(entry)) return entry;
			const row: Record<string, unknown> = { ...entry };
			let rowWaivedCount = 0;
			let rowRemaining = 0;
			for (const key of ['visualFailures', 'issues', 'failures'] as const) {
				if (Array.isArray(row[key])) {
					const before = waived.length;
					const kept = filterFindingsArray(row[key] as unknown[], omittedSlots, waived);
					rowWaivedCount += waived.length - before;
					rowRemaining += kept.length;
					row[key] = kept;
				}
			}
			for (const key of ['reason', 'notes', 'error'] as const) {
				if (typeof row[key] === 'string' && String(row[key]).trim()) {
					const matched = matchOmittedSlot(row[key], omittedSlots);
					if (matched) {
						waived.push({
							status: 'waived by plan',
							selector: matched.selector,
							component: matched.component,
							reason: matched.droppedReason,
							originalFinding: String(row[key]).trim()
						});
						rowWaivedCount += 1;
						delete row[key];
					} else if (row.eyeReviewPassed === false || row.passed === false || row.ok === false) {
						rowRemaining += 1;
					}
				}
			}
			if (rowWaivedCount > 0 && rowRemaining === 0 && row.testerPassed === true) {
				row.eyeReviewPassed = true;
				row.passed = true;
				row.ok = true;
			}
			return row;
		});
	}
	for (const key of ['reason', 'summary', 'notes', 'error'] as const) {
		if (typeof next[key] === 'string' && String(next[key]).trim()) {
			const matched = matchOmittedSlot(next[key], omittedSlots);
			if (matched) {
				waived.push({
					status: 'waived by plan',
					selector: matched.selector,
					component: matched.component,
					reason: matched.droppedReason,
					originalFinding: String(next[key]).trim()
				});
				delete next[key];
			}
		}
	}
	if (waived.length > 0) {
		const topRemaining =
			(Array.isArray(next.visualFailures) ? next.visualFailures.length : 0) +
			(Array.isArray(next.issues) ? next.issues.length : 0);
		const rowsAllPass =
			Array.isArray(next.results) &&
			next.results.length > 0 &&
			next.results.every(
				(r) =>
					isRecord(r) &&
					r.testerPassed === true &&
					r.eyeReviewPassed === true &&
					r.passed !== false &&
					r.ok !== false
			);
		if (topRemaining === 0 && rowsAllPass) {
			next.ok = true;
			next.passed = true;
			delete next.refused;
		}
		next.waivedFindings = waived;
	}
	return { review: next, waivedFindings: waived };
}

function checkResults(
	reply: Record<string, unknown>,
	rows: Record<string, unknown>[],
	mock: boolean,
	omittedSlots: readonly OmittedSlotEntry[] = []
) {
	const rawReview = isRecord(reply['part-review-result']) ? reply['part-review-result'] : undefined;
	const waivedResult = rawReview ? applyOmitSlotWaivers(rawReview, omittedSlots) : undefined;
	const maybeReview = waivedResult?.review ?? rawReview;
	const detail = summarizeJudgeFindings(reply, maybeReview);
	const withDetail = (base: string) => (detail ? `${base}: ${detail}` : base);
	if (reply.refused === true && !waivedResult?.waivedFindings.length) fail(withDetail('Eye review refused'));
	const review = record(maybeReview);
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
	const rawSlotMaps = Array.isArray(uiWiring?.slotMaps)
		? uiWiring.slotMaps
		: Array.isArray(input['slot-maps'])
			? input['slot-maps']
			: [];
	const slotMaps = rawSlotMaps.filter(isRecord);
	const omittedSlots: OmittedSlotEntry[] = [];
	for (const map of slotMaps) {
		const component = typeof map.component === 'string' ? map.component : '';
		const slots = Array.isArray(map.slots) ? map.slots : [];
		for (const s of slots) {
			if (!isRecord(s)) continue;
			if (typeof s.selector === 'string' && typeof s.droppedReason === 'string' && s.droppedReason.trim()) {
				omittedSlots.push({
					component,
					selector: s.selector.trim(),
					...(typeof s.kind === 'string' ? { kind: s.kind } : {}),
					droppedReason: s.droppedReason.trim()
				});
			}
		}
	}
	const lastAccepted =
		typeof input['last-accepted-screenshot'] === 'string' && input['last-accepted-screenshot'].trim()
			? input['last-accepted-screenshot'].trim()
			: undefined;
	return { design, designSections, designByViewport, omittedElements, slotMaps, omittedSlots, lastAccepted };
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
	const storedTesterResults = Array.isArray(input['stored-part-tester-results'])
		? input['stored-part-tester-results'].filter(isRecord)
		: undefined;
	const repeatedFromStoredPictures = Boolean(
		storedTesterResults &&
			storedTesterResults.length === rows.length &&
			rows.every(({ part, target }) =>
				storedTesterResults.some((r) => r.part === part && r.target === target && passed(r))
			)
	);
	const testerResults: Array<Record<string, unknown>> = [];
	if (repeatedFromStoredPictures && storedTesterResults) {
		testerResults.push(...storedTesterResults);
	} else if (isMock || rows.length <= 1) {
		for (const row of rows) testerResults.push(await runOnePart(row));
	} else {
		testerResults.push(...(await Promise.all(rows.map(runOnePart))));
	}
	const { design, designSections, designByViewport, omittedElements, slotMaps, omittedSlots, lastAccepted } =
		designReviewContext(input);
	const cacheKey = isMock || repeatedFromStoredPictures
		? undefined
		: buildJudgeCacheKey(
				tests,
				testerResults,
				designByViewport,
				[...omittedElements, ...omittedSlots.map((s) => `${s.component}:${s.selector}:${s.droppedReason}`)],
				lastAccepted
			);
	const cached = cacheKey ? eyeReviewVerdictCache.get(cacheKey) : undefined;
	if (cached) {
		return { 'part-review-result': cached };
	}
	const reply = await deps.model({
		prompt:
			'Compare EVERY built screenshot (BOTH the viewport capture 1440/768/390.png AND the full-page capture 1440/768/390-full.png so nothing below the fold is missed) and DOM audit at EVERY viewport (desktop, tablet, phone) against (a) the approved design for THAT EXACT viewport (using design-by-viewport navItems, buttons, and sections), and (b) the last accepted picture for that page if provided. PRECEDENCE: slot-maps (and omitted-slots) OUTRANK the approved design picture; any slot marked OMIT with a droppedReason was intentionally dropped by the plan and MUST NOT be demanded or reported as missing, while every non-OMIT mapped slot MUST be present. Answer explicitly per viewport (desktop, tablet, phone): same font family, page background, and card surfaces as the approved design (yes/no)? Treat ANY "no" (e.g. serif browser font, plain white background instead of warm cream, missing card surfaces, or empty broken image frames) as a page or setup fault and fail with eyeReviewPassed: false and non-empty visualFailures. Also fail on: missing navigation items at any viewport (e.g. phone tabbar missing Home/Tasks/Reminders/Agents/More), mismatched button labels for that viewport (e.g. Chief of Staff where phone design shows Chief), no active navigation item marked on the shell, hardcoded avatar/data literal, no <h1> with the page title (for pages), the title shown twice, an empty page or content area, cards without a title, raw ISO dates, cut-off text, icons or buttons outside their card, a count that does not match the visible items, missing non-omitted design sections, or a large layout shift / empty gap above content. Include the CSS selector in each visualFailures entry. Elements listed in omitted-elements or omitted-slots were left out on purpose and do NOT count as missing. Return part-review-result with overall verdict and per-part testerPassed and eyeReviewPassed.',
		facts: {
			'module-test-result': tests,
			'ui-part-code': code,
			'judge-rows': rows,
			'part-tester-results': testerResults,
			...(design.length ? { 'approved-design': design } : {}),
			...(designSections.length ? { 'design-sections': designSections } : {}),
			...(Object.keys(designByViewport).length ? { 'design-by-viewport': designByViewport } : {}),
			...(omittedElements.length ? { 'omitted-elements': omittedElements } : {}),
			...(slotMaps.length ? { 'slot-maps': slotMaps } : {}),
			...(omittedSlots.length ? { 'omitted-slots': omittedSlots } : {}),
			...(lastAccepted ? { 'last-accepted-screenshot': lastAccepted } : {})
		}
	});
	const checked = checkResults(record(reply), rows, isMock, omittedSlots);
	const finalReview = repeatedFromStoredPictures
		? { ...checked, judgeRepeatedFromStoredPictures: true }
		: checked;
	if (cacheKey) eyeReviewVerdictCache.set(cacheKey, finalReview);
	return { 'part-review-result': finalReview };
}
