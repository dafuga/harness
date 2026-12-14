// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import { validateDataActionReplies } from './factoryPlanActionReplies';
import type { FactoryPartContractReply, FactoryPlannedPart } from './factoryPlan.types';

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

export const looseMuseReplySchema = z.record(z.string(), z.unknown());

const testRowSchema = z
	.object({
		id: z.string().min(1),
		lane: z.enum(TEST_ROW_LANES),
		description: z.string().min(1),
		scenario: z.enum(TEST_ROW_SCENARIOS),
		checkMode: z.enum(TEST_ROW_CHECK_MODES),
		inputs: z.array(z.string()),
		expectedTools: z.array(z.string()).optional(),
		expectedOutputFields: z.array(z.string()).optional(),
		fixture: z.string().optional(),
		actionReplies: z.record(z.string(), z.record(z.string(), z.unknown())).optional()
	})
	.strict();

/** Reply every part-contract call must match exactly; unknown top-level fields are refused. */
export const partContractReplySchema = z
	.object({
		inputs: z.array(z.string()),
		outputs: z.array(z.string()),
		errors: z.array(z.string()),
		testRows: z.array(testRowSchema).min(1)
	})
	.strict();

const TEST_ROW_ALLOWED_KEYS = new Set([
	'id',
	'lane',
	'description',
	'scenario',
	'checkMode',
	'inputs',
	'expectedTools',
	'expectedOutputFields',
	'fixture',
	'actionReplies'
]);

const OPTIONAL_ROW_KEYS = new Set([
	'expectedTools',
	'expectedOutputFields',
	'fixture',
	'actionReplies'
]);

function aliasMap<T extends string>(
	groups: ReadonlyArray<readonly [T, readonly string[]]>
): Record<string, T> {
	const map: Record<string, T> = {};
	for (const [target, aliases] of groups) {
		for (const alias of aliases) map[alias] = target;
	}
	return map;
}

const LANE_ALIASES = aliasMap<(typeof TEST_ROW_LANES)[number]>([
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

const SCENARIO_ALIASES = aliasMap<(typeof TEST_ROW_SCENARIOS)[number]>([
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

const CHECK_MODE_ALIASES = aliasMap<(typeof TEST_ROW_CHECK_MODES)[number]>([
	['contract', ['schema', 'output', 'strict', 'exact', 'io']],
	[
		'tools-inputs-shape',
		['tools', 'tools-inputs', 'tool-inputs-shape', 'tools-shape', 'ai-shape', 'shape']
	]
]);

function mapEnum<T extends string>(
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

function shouldKeepRowEntry(key: string, value: unknown): boolean {
	if (!TEST_ROW_ALLOWED_KEYS.has(key)) return false;
	return !(value === null && OPTIONAL_ROW_KEYS.has(key));
}

function normalizeRowEnums(out: Record<string, unknown>): void {
	if ('lane' in out) out.lane = mapEnum(out.lane, TEST_ROW_LANES, LANE_ALIASES);
	if ('scenario' in out) out.scenario = mapEnum(out.scenario, TEST_ROW_SCENARIOS, SCENARIO_ALIASES);
	if ('checkMode' in out) {
		out.checkMode = mapEnum(out.checkMode, TEST_ROW_CHECK_MODES, CHECK_MODE_ALIASES);
	}
}

function normalizeTestRow(row: unknown): unknown {
	if (typeof row !== 'object' || row === null || Array.isArray(row)) return row;
	const out: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(row as Record<string, unknown>)) {
		if (shouldKeepRowEntry(key, value)) out[key] = value;
	}
	normalizeRowEnums(out);
	return out;
}

function normalizePartContractReply(data: unknown): unknown {
	if (typeof data !== 'object' || data === null || Array.isArray(data)) return data;
	const record = data as Record<string, unknown>;
	if (!Array.isArray(record.testRows)) return data;
	return { ...record, testRows: record.testRows.map(normalizeTestRow) };
}

function refuseOutside(unitId: string, what: string, used: string[], allowed: string[]): void {
	const unknown = used.find((name) => !allowed.includes(name));
	if (unknown) {
		throw new ExpectedCliError(`bad-row: ${what} of ${unitId} uses ${unknown}, which it lacks.`);
	}
}

function formatZodIssues(issues: z.core.$ZodIssue[]): string {
	return issues
		.map((issue) => `${issue.path.length > 0 ? `${issue.path.join('.')}: ` : ''}${issue.message}`)
		.join('; ');
}

/** Normalize safe testRow quirks, validate against partContractReplySchema, and check contract bounds. */
export function parsePartContractReply(
	part: FactoryPlannedPart,
	data: object | string | number | boolean | null | undefined
): FactoryPartContractReply {
	const parsed = partContractReplySchema.safeParse(normalizePartContractReply(data));
	if (!parsed.success) {
		const unknownField = parsed.error.issues.find((issue) => issue.code === 'unrecognized_keys');
		const kind = unknownField ? 'unknown-field' : 'bad-shape';
		throw new ExpectedCliError(
			`${kind}: the contract reply for ${part.unitId} was refused: ${formatZodIssues(parsed.error.issues)}`
		);
	}
	const reply = parsed.data;
	refuseOutside(part.unitId, 'the contract', reply.inputs, part.contract.inputs);
	refuseOutside(part.unitId, 'the contract', reply.outputs, part.contract.outputs);
	for (const row of reply.testRows) {
		refuseOutside(part.unitId, `row ${row.id}`, row.inputs, reply.inputs);
		refuseOutside(part.unitId, `row ${row.id}`, row.expectedOutputFields ?? [], reply.outputs);
	}
	validateDataActionReplies(part, reply.outputs, reply.testRows);
	return reply;
}

/** Explicit schema & enum guidance included in every part-contract prompt. */
export function contractPromptGuidance(): string[] {
	return [
		'Return ONLY valid JSON with exact top-level keys: inputs, outputs, errors, testRows.',
		'Each testRows item may contain ONLY these keys: id, lane, description, scenario, checkMode, inputs, and optional expectedTools, expectedOutputFields, fixture, actionReplies (no extra keys like expectedError).',
		`Allowed testRows[].lane values: ${TEST_ROW_LANES.join(' | ')}.`,
		`Allowed testRows[].scenario values: ${TEST_ROW_SCENARIOS.join(' | ')}.`,
		`Allowed testRows[].checkMode values: ${TEST_ROW_CHECK_MODES.join(' | ')}.`
	];
}

/** Append exact schema validation errors to the base prompt for a same-rung retry. */
export function buildSchemaRetryPrompt(basePrompt: string, validationErrors: string): string {
	return [
		basePrompt,
		'',
		'Your previous JSON reply failed schema validation with these exact errors:',
		validationErrors,
		'Fix every error above and return ONLY valid JSON matching the exact schema and allowed enum values.'
	].join('\n');
}

/** True when a Muse reply failure is a schema/output error eligible for same-rung retry. */
export function isRetryableSchemaError(
	error: Error | { code?: string; message?: string } | string | null | undefined
): boolean {
	if ((error as { code?: string } | null)?.code === 'E_MUSE_BAD_OUTPUT') return true;
	if (error instanceof ExpectedCliError) {
		return /^(bad-shape|unknown-field|bad-row):/.test(error.message);
	}
	return false;
}
