function fail(message: string, code = 'TEST_FACTORY_FAILED'): never {
	throw Object.assign(new Error(message), { code });
}

function record(value: unknown) {
	if (!value || typeof value !== 'object' || Array.isArray(value))
		fail('Missing TestFactory result');
	return value as Record<string, unknown>;
}

function requirePass(result: Record<string, unknown>, budgetUsd: number) {
	if (typeof result.budgetUsd === 'number' && result.budgetUsd > budgetUsd)
		fail('TestFactory exceeded its budget', 'BUDGET_CAP_EXCEEDED');
	if (
		result.refused === true ||
		(result.ok !== undefined && result.ok !== true) ||
		(result.passed !== undefined && result.passed !== true) ||
		(result.ok !== true && result.passed !== true)
	)
		fail('TestFactory did not pass');
}

export async function executeRunTestFactory(
	input: Record<string, unknown>,
	deps: {
		'test-factory': (
			action: string,
			request: Record<string, unknown>
		) => Promise<Record<string, unknown>>;
		model: (request: {
			prompt: string;
			facts: Record<string, unknown>;
		}) => Promise<Record<string, unknown>>;
	}
): Promise<Record<string, unknown>> {
	const landed = record(input['landed-parts']);
	const target = landed.target ?? landed.branch;
	if (typeof target !== 'string' || !target.trim()) fail('Missing test target');
	const request = input['validated-request'] as Record<string, unknown> | undefined;
	const mock = request?.mock === true;
	const modes = mock ? ['mock'] : ['mock', 'live'];
	const budgetUsd = mock ? 0 : 0.5;
	const reply = record(
		await deps.model({
			prompt:
				'Review TestFactory results for the built target. Return test-factory-result with ok and passed booleans. Reject missing or failed evidence.',
			facts: input
		})
	);
	if (reply.refused === true || reply.ok === false || reply.passed === false)
		fail('TestFactory review refused');
	requirePass(record(reply['test-factory-result'] ?? reply), budgetUsd);
	const result = await deps['test-factory']('invoke', { target, modes, budgetUsd });
	requirePass(record(result), budgetUsd);
	return { 'test-factory-result': { ok: true, passed: true } };
}
