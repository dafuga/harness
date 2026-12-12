function fail(code: string, message: string): never {
	throw Object.assign(new Error(message), { code });
}

function record(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === 'object' && !Array.isArray(value);
}

function present(value: unknown) {
	if (typeof value === 'string') return !!value.trim();
	if (Array.isArray(value)) return value.length > 0;
	return record(value) && Object.keys(value).length > 0;
}

// Only scripted replay may synthesize a stand-in from the plan text.
function mockSheet(markdown: unknown) {
	if (typeof markdown !== 'string') return undefined;
	const rows = markdown.split('\n').filter((line) => /^### \d+\. |^\| /.test(line));
	if (!rows.some((line) => line.startsWith('### '))) return undefined;
	return rows.join('\n');
}

function reviewImage(input: Record<string, unknown>) {
	const supplied = input['generated parts sheet'];
	const route = input['routing decision: normal, mock, or shared-only'];
	if (route === 'mock') return supplied ?? mockSheet(input['plan.md']);
	if (route === 'normal') {
		if (
			!record(supplied) ||
			typeof supplied.png !== 'string' ||
			!supplied.png.startsWith('iVBORw0KGgo')
		)
			fail('INVALID_INPUT', 'The current saved PNG parts sheet is required');
		return { png: supplied.png };
	}
	return supplied;
}

const categories = [
	'MISSING',
	'EXTRA',
	'LABEL_MISMATCH',
	'LAYOUT_MISMATCH',
	'WRONG_CROP',
	'CLIPPED',
	'OVERLAP',
	'ILLEGIBLE'
];

// Snapshot identities before the call. A reply can select a checked ID, never supply a new one.
function checkedIds(crops: unknown) {
	const ids = new Map<string, string>();
	if (!Array.isArray(crops)) return ids;
	for (const row of crops) {
		if (!record(row) || row.status !== 'pass' || typeof row.id !== 'string') continue;
		if (!Array.isArray(row.issues) || row.issues.length) continue;
		if (/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(row.id)) ids.set(row.id, row.id);
	}
	return ids;
}

function readIssues(feedback: string) {
	if (feedback.length > 2048) return [];
	try {
		const value: unknown = JSON.parse(feedback);
		return Array.isArray(value) ? value : [];
	} catch {
		return [];
	}
}

function checkedPart(id: unknown, ids: Map<string, string>) {
	if (id === null) return null;
	return typeof id === 'string' ? ids.get(id) : undefined;
}

// Receipts and rung history persist the error message. Rebuild it from local allowlists only.
function rejection(feedback: string, ids: Map<string, string>) {
	const issues: { category: string; partId: string | null }[] = [];
	for (const row of readIssues(feedback)) {
		if (!record(row)) continue;
		const category = categories.find((code) => code === row.category);
		if (!category) continue;
		const partId = checkedPart(row.partId, ids);
		if (partId === undefined) continue;
		if (issues.some((issue) => issue.category === category && issue.partId === partId)) continue;
		issues.push({ category, partId });
		if (issues.length === 4) break;
	}
	if (!issues.length) return undefined;
	return JSON.stringify({ reason: 'PARTS_SHEET_REJECTED', issues });
}

function checkedVerdict(verdict: unknown, feedback: unknown, ids: Map<string, string>) {
	if (
		typeof verdict !== 'string' ||
		!verdict.trim() ||
		typeof feedback !== 'string' ||
		!feedback.trim()
	)
		fail('AI_VALIDATION_FAILED', 'missing parts sheet verdict or feedback');
	const diagnostic = rejection(feedback, ids);
	if (diagnostic) fail('AI_VALIDATION_FAILED', diagnostic);
	if (!/^(pass|passed|approved)(?:\s*[-:]\s*complete and accurate)?$/i.test(verdict.trim()))
		fail('AI_VALIDATION_FAILED', 'Parts sheet did not pass review');
	return {
		'parts sheet review verdict': verdict,
		'completeness and accuracy feedback': feedback
	};
}

function guardReply(value: Record<string, unknown>) {
	if (
		value.ok === false ||
		value.refused === true ||
		value.error ||
		(typeof value.status === 'string' &&
			/^(failed|refused|denied|rejected|inconclusive)$/i.test(value.status.trim()))
	)
		fail('AI_VALIDATION_FAILED', 'model reply indicates refusal');
}

function review(reply: unknown, ids: Map<string, string>) {
	let value = reply;
	for (let depth = 0; depth <= 3 && record(value); depth++) {
		guardReply(value);
		const verdict = value['parts sheet review verdict'];
		const feedback = value['completeness and accuracy feedback'];
		if (verdict !== undefined || feedback !== undefined)
			return checkedVerdict(verdict, feedback, ids);
		value = value.output ?? value.result ?? value.data;
		if (typeof value === 'string') {
			try {
				value = JSON.parse(value);
			} catch {
				fail('AI_VALIDATION_FAILED', 'invalid review reply');
			}
		}
	}
	return fail('AI_VALIDATION_FAILED', 'missing parts sheet review');
}

export async function executeReviewPartsSheet(
	input: Record<string, unknown>,
	deps: {
		'ai.call': (
			action: string,
			request: Record<string, unknown>
		) => Promise<Record<string, unknown>>;
		tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>;
		model: (request: {
			prompt: string;
			facts: Record<string, unknown>;
		}) => Promise<Record<string, unknown>>;
	}
): Promise<Record<string, unknown>> {
	if (!record(input)) fail('INVALID_INPUT', 'input must be an object');
	const rows = input['parts sheet rows'];
	const facts = {
		...(Array.isArray(rows) ? {'parts sheet rows':rows} : {}),
		'plan.txt': input['plan.txt'],
		'plan.md': input['plan.md'],
		'generated parts sheet': reviewImage(input),
		'vision-checked crops': input['vision-checked crops']
	};
	for (const [key, value] of Object.entries(facts)) {
		if (!present(value)) fail('INVALID_INPUT', 'missing or empty input: ' + key);
	}
	if (typeof deps?.model !== 'function')
		fail('AI_VALIDATION_FAILED', 'model dependency is unavailable');
	const ids = checkedIds(facts['vision-checked crops']);
	const prompt = [
		'Vision-review the generated parts sheet against plan.txt, plan.md and the vision-checked crops. Check every section and shared part for omissions, extras, labels and layout. Return parts sheet review verdict (PASS only if complete and accurate, otherwise FAIL) and completeness and accuracy feedback.',
		'Walk every numbered row in parts sheet rows from top to bottom. For each row, use printedLabel to locate the crop and partId as its exact plan identity. The number gives its position even when vision-checked crops are in another order.',
		'For labelVerified rows the host checked the printed number and matched the bitmap label to one unique partId. Label comparison is case-insensitive. Runs of space, hyphen, underscore or dot are equivalent separators. Keep word boundaries and all digits. A title or componentName may differ from the printed ID.',
		'Inspect the entire crop below each number, including the last row and short shared controls. A matching label identifies the row only. Independently judge its content and report any real label discrepancy, missing content, clipping or ambiguity.',
		'Judge the visible pixels even after a previous crop pass. A section may contain a shared part that is also shown in its own row. Index and settlement entries are not extra visual rows.',
		'Check every expected instance and control against the plan, including text and actions. Fail for a missing or clipped control even when its row label is present. Reject wrong, extra, unreadable or ambiguous content.',
		'Keep both outputs as strings. For PASS, give a short confirmation. For FAIL, encode the feedback string as a JSON array of up to four distinct objects with only category and partId.',
		'Choose category from ' +
			categories.join(', ') +
			'. Copy partId exactly from the id of the affected entry in vision-checked crops. Use null only for a sheet-wide issue. Never include free text in a rejection.',
		'For FAIL, use a string such as [{"category":"WRONG_CROP","partId":"<exact crop id>"}].'
	].join(' ');
	return review(await deps.model({ prompt, facts }), ids);
}
