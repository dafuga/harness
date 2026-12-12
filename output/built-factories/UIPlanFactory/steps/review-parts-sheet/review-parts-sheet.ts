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
	if (typeof markdown !== 'string') return;
	const rows = markdown.split('\n').filter((line) => /^### \d+\. |^\| /.test(line));
	if (!rows.some((line) => line.startsWith('### '))) return;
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

function review(reply: unknown) {
	let value = reply;
	for (let depth = 0; depth <= 3 && record(value); depth++) {
		if (
			value.ok === false ||
			value.refused === true ||
			value.error ||
			(typeof value.status === 'string' &&
				/^(failed|refused|denied|rejected|inconclusive)$/i.test(value.status.trim()))
		)
			fail('AI_VALIDATION_FAILED', 'model reply indicates refusal');
		const verdict = value['parts sheet review verdict'];
		const feedback = value['completeness and accuracy feedback'];
		if (verdict !== undefined || feedback !== undefined) {
			if (
				typeof verdict !== 'string' ||
				!verdict.trim() ||
				typeof feedback !== 'string' ||
				!feedback.trim()
			)
				fail('AI_VALIDATION_FAILED', 'missing parts sheet verdict or feedback');
			if (!/^(pass|passed|approved)(?:\s*[-:]\s*complete and accurate)?$/i.test(verdict.trim()))
				fail('AI_VALIDATION_FAILED', 'Parts sheet did not pass review');
			return {
				'parts sheet review verdict': verdict,
				'completeness and accuracy feedback': feedback
			};
		}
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
	const facts = {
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
	const prompt =
		'Vision-review the generated parts sheet against plan.txt, plan.md and the vision-checked crops. Check every section and shared part for omissions, extras, labels and layout. Return parts sheet review verdict (PASS only if complete and accurate, otherwise FAIL) and completeness and accuracy feedback.';
	return review(await deps.model({ prompt, facts }));
}
