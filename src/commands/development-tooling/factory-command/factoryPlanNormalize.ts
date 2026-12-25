// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import type { FactoryPartContractReply, FactoryPlannedPart } from './factoryPlan.types';
import {
	CHECK_MODE_ALIASES,
	LANE_ALIASES,
	OPTIONAL_ROW_KEYS,
	SCENARIO_ALIASES,
	TEST_ROW_ALLOWED_KEYS,
	TEST_ROW_CHECK_MODES,
	TEST_ROW_LANES,
	TEST_ROW_SCENARIOS,
	mapEnum
} from './factoryPlanNormalizeAliases';

export { TEST_ROW_CHECK_MODES, TEST_ROW_LANES, TEST_ROW_SCENARIOS };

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
		fixture: z.string().optional()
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
	return reply;
}

/** Explicit schema & enum guidance included in every part-contract prompt. */
export function contractPromptGuidance(): string[] {
	return [
		'Return ONLY valid JSON with exact top-level keys: inputs, outputs, errors, testRows.',
		'Each testRows item may contain ONLY these keys: id, lane, description, scenario, checkMode, inputs, and optional expectedTools, expectedOutputFields, fixture (no extra keys like expectedError).',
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
	if (/^E_(MUSE_BAD|MODEL)_OUTPUT/.test(Object(error).code ?? String(error))) return true;
	if (error instanceof ExpectedCliError) {
		return /^(bad-shape|unknown-field|bad-row):/.test(error.message);
	}
	return error instanceof SyntaxError;
}
