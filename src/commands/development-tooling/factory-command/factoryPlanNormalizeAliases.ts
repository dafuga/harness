export const TEST_ROW_LANES = [
	'call',
	'cli',
	'transition',
	'flow-replay',
	'failure',
	'ai-replay'
] as const;

export const TEST_ROW_SCENARIOS = [
	'success',
	'refused-action',
	'model-failure',
	'failure',
	'transition'
] as const;

export const TEST_ROW_CHECK_MODES = ['contract', 'tools-inputs-shape'] as const;

export const TEST_ROW_ALLOWED_KEYS = new Set([
	'id',
	'lane',
	'description',
	'scenario',
	'checkMode',
	'inputs',
	'expectedTools',
	'expectedOutputFields',
	'fixture'
]);

export const OPTIONAL_ROW_KEYS = new Set(['expectedTools', 'expectedOutputFields', 'fixture']);

function aliasMap<T extends string>(
	groups: ReadonlyArray<readonly [T, readonly string[]]>
): Record<string, T> {
	const map: Record<string, T> = {};
	for (const [target, aliases] of groups) {
		for (const alias of aliases) map[alias] = target;
	}
	return map;
}

export const LANE_ALIASES = aliasMap<(typeof TEST_ROW_LANES)[number]>([
	['call', ['unit', 'direct', 'function', 'call-direct', 'contract', 'api', 'service']],
	['cli', ['command', 'shell', 'terminal', 'cmd']],
	['transition', ['state', 'state-transition', 'fsm']],
	[
		'flow-replay',
		['flow', 'replay', 'workflow-replay', 'flowreplay', 'e2e', 'integration', 'workflow']
	],
	['failure', ['error', 'fail', 'negative', 'refusal', 'refused', 'exception', 'error-handling']],
	['ai-replay', ['ai', 'llm', 'model', 'model-replay', 'aireplay', 'ai-call', 'prompt']]
]);

export const SCENARIO_ALIASES = aliasMap<(typeof TEST_ROW_SCENARIOS)[number]>([
	['success', ['happy', 'happy-path', 'ok', 'pass', 'valid', 'nominal']],
	[
		'refused-action',
		['refused', 'refusal', 'reject', 'rejected', 'denied', 'forbidden', 'blocked']
	],
	[
		'model-failure',
		['ai-failure', 'llm-failure', 'model-error', 'provider-failure', 'modelfailure']
	],
	['failure', ['error', 'fail', 'invalid', 'exception', 'fault']],
	['transition', ['state-transition', 'state-change']]
]);

export const CHECK_MODE_ALIASES = aliasMap<(typeof TEST_ROW_CHECK_MODES)[number]>([
	['contract', ['schema', 'output', 'strict', 'exact', 'io']],
	[
		'tools-inputs-shape',
		['tools', 'tools-inputs', 'tool-inputs-shape', 'tools-shape', 'ai-shape', 'shape']
	]
]);

export function mapEnum<T extends string>(
	value: unknown,
	allowed: readonly T[],
	aliases: Record<string, T>
): unknown {
	if (typeof value !== 'string') return value;
	const token = value
		.trim()
		.toLowerCase()
		.replace(/[\s_]+/g, '-');
	if ((allowed as readonly string[]).includes(token)) return token;
	return aliases[token] ?? value;
}
