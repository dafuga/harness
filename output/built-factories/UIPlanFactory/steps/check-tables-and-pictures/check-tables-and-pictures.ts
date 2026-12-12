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

function settlement(markdown: unknown) {
	if (typeof markdown !== 'string') return;
	const table = markdown.split('\n## Shared Settlement\n')[1]?.split('\n## ')[0];
	const lines = table
		?.trim()
		.split('\n')
		.filter((line) => line.startsWith('| '));
	if (!lines || lines.length < 3) return;
	const cells = (line: string) =>
		line
			.slice(1, -1)
			.split('|')
			.map((cell) => cell.trim());
	return [
		{ title: 'Shared Settlement', headers: cells(lines[0]), rows: lines.slice(2).map(cells) }
	];
}

function checkedPictures(input: Record<string, unknown>) {
	const captures = input['artboard captures'];
	const pictures = input['multi-size responsive pictures'];
	const supplied = input['final pictures'] ?? input.finalPictures;
	if (input['routing decision: normal, mock, or shared-only'] !== 'normal')
		return supplied ?? pictures;
	if (
		!Array.isArray(captures) ||
		captures.length !== 3 ||
		!Array.isArray(pictures) ||
		pictures.length !== 3 ||
		(supplied !== undefined && JSON.stringify(supplied) !== JSON.stringify(pictures))
	)
		fail('INVALID_INPUT', 'Expected the three reviewed responsive pictures');
	for (const [i, picture] of pictures.entries()) {
		const source = captures[i];
		if (
			!record(picture) ||
			!record(source) ||
			typeof picture.png !== 'string' ||
			!picture.png.startsWith('iVBORw0KGgo') ||
			source.png !== picture.png ||
			source.id !== picture.id ||
			source.width !== picture.width ||
			source.height !== picture.height
		)
			fail('INVALID_INPUT', 'Responsive picture does not match the captured artboard');
	}
	return pictures;
}

function checkFacts(input: Record<string, unknown>) {
	if (!record(input)) fail('INVALID_INPUT', 'Input must be an object.');
	const markdown = input['plan.md'] ?? input.planMd;
	const verdict =
		input['parts sheet review verdict'] ?? input.partsSheetReviewVerdict ?? input.verdict;
	const label = record(verdict)
		? (verdict.status ?? verdict.verdict ?? verdict.decision ?? verdict.approved)
		: verdict;
	if (
		(record(verdict) && verdict.approved === false) ||
		(label !== true &&
			!(
				typeof label === 'string' &&
				/^(pass|passed|approved)(?:\s*[-:]\s*complete and accurate)?$/i.test(label.trim())
			))
	)
		fail('DESIGN_NOT_APPROVED', 'Parts sheet did not pass review.');
	const facts = {
		'plan.txt': input['plan.txt'] ?? input.planTxt,
		'plan.md': markdown,
		'change-plan': input['change-plan'] ?? input.changePlan,
		'parts sheet review verdict': verdict,
		'final tables': input['final tables'] ?? input.finalTables ?? settlement(markdown),
		'final pictures': checkedPictures(input)
	};
	for (const [key, value] of Object.entries(facts)) {
		if (!present(value)) fail('INVALID_INPUT', 'Missing mandatory input: ' + key);
	}
	return facts;
}

function checkedObject(value: unknown, field: string) {
	if (typeof value === 'string') {
		try {
			value = JSON.parse(value);
		} catch {
			fail('CHECK_FAILED', field + ' must contain valid JSON');
		}
	}
	if (
		!record(value) ||
		value.ok === false ||
		value.refused === true ||
		(typeof value.status === 'string' &&
			/^(failed|refused|denied|rejected|inconclusive)$/i.test(value.status.trim())) ||
		value.passed === false ||
		value.error ||
		(Array.isArray(value.errors) && value.errors.length)
	)
		fail('CHECK_FAILED', 'Invalid or unsuccessful ' + field);
	return value;
}

function verifiedReply(reply: unknown, facts: Record<string, unknown>) {
	const envelope = checkedObject(reply, 'response');
	const source =
		'check.json' in envelope
			? envelope
			: checkedObject(envelope.outputs ?? envelope.output ?? envelope.result, 'output');
	const check = checkedObject(source['check.json'], 'check.json');
	const run = checkedObject(source['run.json'], 'run.json');
	if (check.status !== 'passed' || run.status !== 'completed' || run.check !== 'passed')
		fail('CHECK_FAILED', 'Final table and picture checks must pass');
	for (const [field, key] of [
		['tablesChecked', 'final tables'],
		['picturesChecked', 'final pictures']
	]) {
		const items = facts[key];
		if (Array.isArray(items) && check[field] !== undefined && check[field] !== items.length)
			fail('CHECK_FAILED', 'Incomplete coverage of ' + key);
	}
	return check;
}

async function inputsHash(facts: Record<string, unknown>) {
	const data = new TextEncoder().encode(JSON.stringify(facts));
	const digest = await crypto.subtle.digest('SHA-256', data);
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function reviewCost(receipts: unknown) {
	if (!Array.isArray(receipts)) return null;
	return receipts.reduce((sum, step) => sum + step.costUsd, 0);
}

async function writeRecord(
	write: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>,
	path: string,
	content: string
) {
	try {
		const result = await write('write-plan', { path, content, encoding: 'utf-8' });
		if (result?.ok !== true) fail('SAVE_FAILED', 'Write was not acknowledged');
	} catch {
		fail('SAVE_FAILED', 'Failed to write ' + path);
	}
}

export async function executeCheckTablesAndPictures(
	input: Record<string, unknown>,
	deps: {
		'ai.call': (
			action: string,
			request: Record<string, unknown>
		) => Promise<Record<string, unknown>>;
		'filesystem.write-plan': (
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
	const facts = checkFacts(input);
	const dir = input['output/build-plans/<name>/run-*'];
	if (
		typeof dir !== 'string' ||
		!/^output\/build-plans\/[a-zA-Z0-9_][\w.-]*\/[Rr][Uu][Nn]-[\w.-]+$/.test(dir)
	)
		fail('INVALID_INPUT', 'Missing or invalid saved plan directory');
	const prompt =
		'Verify the final tables and pictures against the plan, change-plan and parts sheet verdict. Return JSON strings check.json (status passed or failed) and run.json (status completed and check passed only on success).';
	const check = verifiedReply(await deps.model({ prompt, facts }), facts);
	// The runner records the final step cost after this function returns.
	const run = {
		status: 'completed',
		step: 'check-tables-and-pictures',
		check: 'passed',
		name: input['validated target name'],
		dir,
		...(input.item === undefined ? {} : { item: input.item }),
		publishWarnings: [],
		inputsHash: await inputsHash(facts),
		costUsd: reviewCost(input['step-receipts']),
		costScope: 'through review-parts-sheet',
		outputs: [
			'plan.txt',
			'plan.md',
			'plan.json',
			...(input['routing decision: normal, mock, or shared-only'] === 'normal'
				? ['parts-sheet.png']
				: []),
			'check.json',
			'run.json'
		],
		published: false
	};
	const files = { 'check.json': JSON.stringify(check), 'run.json': JSON.stringify(run) };
	for (const [file, content] of Object.entries(files))
		await writeRecord(deps['filesystem.write-plan'], dir + '/' + file, content);
	return files;
}
