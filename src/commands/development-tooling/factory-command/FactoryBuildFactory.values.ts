// @harness-uid u_kw7hf3onif
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import type {
	FactoryJudgeRowVerdict,
	FactoryRowOutcome,
	FactoryStepBuildContext
} from './factoryBuild.types';
import { buildFactoryTaskPrompt } from './factoryBuildJudge';
import { planStepWaves } from './FactoryBuildFactory.waves';
import { verdict } from './factoryBuildRowSamples';
import type { FactoryJudgeRow, FactoryPlannedPart } from './factoryPlan.types';

const record = z.record(z.string(), z.unknown());

const requests = z.array(z.strictObject({ action: z.string().min(1), input: record })).optional();

const casesSchema = z.array(
	z
		.object({
			id: z.string().min(1),
			lane: z.enum(['call', 'cli', 'transition', 'flow-replay', 'failure', 'ai-replay']),
			scenario: z.enum(['success', 'refused-action', 'model-failure', 'failure', 'transition']),
			description: z.string(),
			input: record,
			expect: z.union([
				z.strictObject({ output: record, requests }),
				z.strictObject({ error: z.string().min(1), requests })
			]),
			expectedTools: z.array(z.string()).optional(),
			heldOut: z.boolean().optional()
		})
		.strict()
);

/** Expected values written from the design, apart from the builder: `steps/<id>/judge-cases.json`. */
export function readJudgeCases(outDir: string, stepId: string): FactoryJudgeRow[] {
	const path = join(outDir, 'steps', stepId, 'judge-cases.json');
	if (!existsSync(path)) return [];
	const parsed = casesSchema.safeParse(JSON.parse(readFileSync(path, 'utf8')));
	if (!parsed.success) throw new ExpectedCliError(`Invalid judge cases for step ${stepId}.`);
	return parsed.data.map((row) => ({ ...row, checkMode: 'contract' as const }));
}

/** The plan's rows with each case laid over the row of the same id, then the other cases. */
export function withJudgeCases(
	part: FactoryPlannedPart,
	cases: FactoryJudgeRow[] = []
): FactoryPlannedPart {
	if (!cases.length) return part;
	const byId = new Map(cases.map((row) => [row.id, row]));
	const planned = new Set(part.judgeRows.map((row) => row.id));
	const rows = part.judgeRows.map((row) => ({ ...row, ...byId.get(row.id) }));
	return { ...part, judgeRows: [...rows, ...cases.filter((row) => !planned.has(row.id))] };
}

function heldOutProblem(planned: FactoryPlannedPart, rows: FactoryJudgeRow[]) {
	const held = rows.filter((row) => row.heldOut);
	if (!held.length) return 'no held-out case';
	const ids = new Set(planned.judgeRows.map((row) => row.id));
	if (held.some((row) => ids.has(row.id))) return 'a held-out case reuses a plan row id';
	const shown = rows.filter((row) => !row.heldOut);
	return held.some((row) => shown.some((other) => isDeepStrictEqual(row.input, other.input)))
		? 'a held-out case repeats a visible input'
		: undefined;
}

/** Why a step cannot be judged on values; undefined when every row states what it expects. */
export function missingValues(
	part: FactoryPlannedPart,
	cases: FactoryJudgeRow[] = []
): string | undefined {
	const rows = withJudgeCases(part, cases).judgeRows;
	const open = rows.filter((row) => !row.input || !row.expect).map((row) => row.id);
	if (open.length) return `no expected value for ${open.join(', ')}`;
	if (!rows.some((row) => row.expect && 'output' in row.expect)) return 'no expected output';
	if (part.contract.errors.length && !rows.some((row) => row.expect && 'error' in row.expect))
		return 'no expected error code';
	return heldOutProblem(part, rows);
}

const plain = (value: unknown) => JSON.parse(JSON.stringify(value ?? null)) as unknown;

/** Compare the call with the row's exact output or error code. */
export function expectationProblem(
	row: FactoryJudgeRow,
	outcome: FactoryRowOutcome
): string | undefined {
	const expect = row.expect;
	if (!expect) return undefined;
	if ('error' in expect) {
		if (!outcome.error) return `Expected error ${expect.error}, but the step accepted the input.`;
		return String(outcome.error.code) === expect.error
			? undefined
			: `Expected error ${expect.error}, got ${String(outcome.error.code)}.`;
	}
	if (outcome.error) return `Threw: ${outcome.error.message}`;
	return isDeepStrictEqual(plain(outcome.value), plain(expect.output))
		? undefined
		: `Expected output ${JSON.stringify(expect.output)}, got ${JSON.stringify(outcome.value)}.`;
}

/** A held-out verdict says only whether it passed, so nothing about it reaches the builder. */
export function hideHeldOut(
	row: FactoryJudgeRow,
	verdict: FactoryJudgeRowVerdict
): FactoryJudgeRowVerdict {
	if (!row.heldOut) return verdict;
	const reason = verdict.passed ? 'held-out case passed' : 'held-out case failed';
	const { lane, passed, requestsUnchecked } = verdict;
	return { rowId: 'held-out', lane, passed, reason, requestsUnchecked };
}

/** A real build refuses to start while any step cannot be judged on values. */
export function requireExpectedValues(outDir: string, parts: FactoryPlannedPart[]): void {
	const open = parts.flatMap((part) => {
		const problem = missingValues(part, readJudgeCases(outDir, part.stepId));
		return problem ? [`${part.stepId}: ${problem}`] : [];
	});
	if (open.length) throw new ExpectedCliError(`Cannot judge values. ${open.join('; ')}.`);
}

/** The builder's prompt: the part with its visible cases, never a held-out one. */
export function shownPrompt(
	ctx: FactoryStepBuildContext,
	options: Parameters<typeof buildFactoryTaskPrompt>[1]
): string {
	const cases = readJudgeCases(ctx.outDir, ctx.part.stepId).filter((row) => !row.heldOut);
	return buildFactoryTaskPrompt(withJudgeCases(ctx.part, cases), options);
}

/** The exact verdict for a row that states what it expects; undefined for the others. */
export function valueVerdict(row: FactoryJudgeRow, outcome: FactoryRowOutcome, missing?: string) {
	if (!row.expect) return undefined;
	const unscripted = outcome.error ? undefined : missing;
	const problem = unscripted ?? expectationProblem(row, outcome);
	return verdict(row, !problem, problem ?? 'Gave exactly the expected result.');
}

/** An expected output also needs the tool checks to pass; an expected error replaces them. */
export function aiValueVerdict(
	row: FactoryJudgeRow,
	replayed: {
		verdict: FactoryJudgeRowVerdict;
		output?: unknown;
		error?: FactoryRowOutcome['error'];
	}
) {
	if (!row.expect || (!replayed.verdict.passed && 'output' in row.expect)) return replayed.verdict;
	return valueVerdict(row, { value: replayed.output, error: replayed.error }) ?? replayed.verdict;
}

/** A real build stops here while a step has no values; an injected caller is a test seam. */
export function buildWaves(parts: FactoryPlannedPart[], outDir: string, live: boolean) {
	if (live) requireExpectedValues(outDir, parts);
	return planStepWaves(parts);
}
