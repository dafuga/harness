// @harness-uid u_kw7hf3onif
import { rememberFailure, singleCandidateStep } from './uiCandidateRun';
import {
	resolveAiModelLadder,
	type FactoryAiLadderRung,
	type FactoryStep
} from '../../../../packages/factory-runtime/src';
import { attemptLimit } from '../../../../packages/factory-runtime/src/workflows/factory-line/factoryLinePlan';
import type { FactoryRunRungRecord, FactoryRunStepReceipt } from './factoryRun.types';
import { factoryRunDeps } from './factoryRunDeps';
import type { FactoryStepRun } from './factoryRunStep.types';

const CLIMBABLE_CODES = new Set([
	'E_CHECK_FAILED',
	'E_MOCK_RUNG_FAILED',
	'E_MUSE_CAP_REACHED',
	'E_MUSE_KEY_MISSING',
	'E_MUSE_RATE_LIMIT',
	'E_MUSE_BAD_OUTPUT'
]);

function errorCode(error: unknown): string | undefined {
	const code = (error as { code?: unknown } | null)?.code;
	return typeof code === 'string' ? code : undefined;
}

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function canClimbOn(error: unknown): boolean {
	const code = errorCode(error);
	return !code || CLIMBABLE_CODES.has(code);
}

// The generated UI loader treats an alias containing “approved” as approval evidence.
// Preserve its first-present selection, then send only the neutral name for that value.
function stepArguments({ input, deps: { step } }: FactoryStepRun) {
	const primary = 'approved page or module design manifest';
	if (step.id !== 'load-and-capture' || !step.inputs?.includes(primary)) return input;
	const aliases = [
		primary,
		'approvedPageOrModuleDesignManifest',
		...'designManifest manifestPath designManifestPath manifest pageOrModuleManifest approvedManifest path'.split(
			' '
		)
	];
	const key = aliases.find((name) => Object.hasOwn(input, name));
	if (!key?.startsWith('approved')) return input;
	const normalized: Record<string, unknown> = { ...input, designManifest: input[key] };
	for (const alias of aliases) if (alias.startsWith('approved')) delete normalized[alias];
	return normalized;
}

/** One call of the step's `execute<Name>` with fresh deps; a non-object result is refused. */
async function attemptStep(
	run: FactoryStepRun,
	rung?: FactoryAiLadderRung,
	rungIndex?: number
): Promise<Record<string, unknown>> {
	const paidModel =
		rung && run.deps.paidModelForRung ? run.deps.paidModelForRung(rung) : run.deps.paidModel;
	const deps = factoryRunDeps({
		...run.deps,
		paidModel,
		rung,
		rungIndex,
		model: run.loaded.model,
		actions: run.loaded.actions
	});
	const result = await run.loaded.fn(stepArguments(run), deps);
	if (!isRecord(result)) {
		throw Object.assign(new Error('E_BAD_OUTPUT: step returned no outputs object'), {
			code: 'E_BAD_OUTPUT'
		});
	}
	return result;
}

function effectiveStepLadder(run: FactoryStepRun): FactoryAiLadderRung[] {
	const { step, modelLadder, pinnedModel } = run.deps;
	if (pinnedModel && modelLadder?.length) return modelLadder;
	const stepRungs = resolveAiModelLadder(step.ai);
	if (!modelLadder?.length) return stepRungs;
	const allowed = new Set(modelLadder.map((r) => r.model));
	const filtered = stepRungs.filter((r) => allowed.has(r.model));
	return filtered.length > 0 ? filtered : modelLadder;
}

async function runAiStepLadder(
	run: FactoryStepRun,
	attempt: number,
	beforeRun: number
): Promise<
	| { receipt: FactoryRunStepReceipt; outputs: Record<string, unknown> }
	| { error: unknown; rungHistory: FactoryRunRungRecord[] }
> {
	const { step, tally } = run.deps;
	const rungs = effectiveStepLadder(run);
	const rungHistory: FactoryRunRungRecord[] = [];
	let lastError: unknown;
	for (let i = 0; i < rungs.length; i += 1) {
		const rung = rungs[i];
		const beforeRung = tally.costUsd;
		try {
			const outputs = await attemptStep(run, rung, i);
			const rungCost = tally.costUsd - beforeRung;
			rungHistory.push({
				rungIndex: i,
				model: rung.model,
				effort: rung.effort,
				status: 'passed',
				costUsd: rungCost
			});
			return {
				receipt: {
					stepId: step.id,
					status: 'passed',
					attempts: attempt,
					costUsd: tally.costUsd - beforeRun,
					outputs: Object.keys(outputs),
					passedRung: { model: rung.model, effort: rung.effort },
					passedRungIndex: i,
					rungHistory
				},
				outputs
			};
		} catch (error) {
			lastError = error;
			rungHistory.push({
				rungIndex: i,
				model: rung.model,
				effort: rung.effort,
				status: 'failed',
				costUsd: tally.costUsd - beforeRung,
				error: errorText(error)
			});
			if (singleCandidateStep(step) || !canClimbOn(error)) return { error, rungHistory };
		}
	}
	return { error: lastError, rungHistory };
}

function failedReceipt(info: {
	stepId: string;
	attempt: number;
	costUsd: number;
	error: unknown;
	rungHistory?: FactoryRunRungRecord[];
}): { receipt: FactoryRunStepReceipt; outputs: Record<string, unknown> } {
	const receipt: FactoryRunStepReceipt = {
		stepId: info.stepId,
		status: 'failed',
		attempts: info.attempt,
		costUsd: info.costUsd,
		outputs: [],
		...(info.rungHistory ? { rungHistory: info.rungHistory } : {}),
		error: errorText(info.error),
		errorCode: errorCode(info.error)
	};
	return { receipt: rememberFailure(receipt, info.error), outputs: {} };
}

/**
 * Runs one step through its tries (factory-runtime attemptLimit: retries.maxAttempts or retry:N).
 * AI steps climb their resolved model ladder on check failures; fatal coded errors stand immediately.
 */
export async function runFactoryRunStep(
	run: FactoryStepRun
): Promise<{ receipt: FactoryRunStepReceipt; outputs: Record<string, unknown> }> {
	const { step, tally } = run.deps;
	const limit = singleCandidateStep(step) ? 1 : attemptLimit(step as unknown as FactoryStep);
	const before = tally.costUsd;
	let last: unknown;
	for (let attempt = 1; attempt <= limit; attempt += 1) {
		const res =
			step.kind === 'ai'
				? await runAiStepLadder(run, attempt, before)
				: await runCodeStepAttempt(run, attempt, before);
		if ('receipt' in res) return res;
		last = res.error;
		if (errorCode(res.error) || attempt === limit) {
			return failedReceipt({
				stepId: step.id,
				attempt,
				costUsd: tally.costUsd - before,
				error: res.error,
				rungHistory: res.rungHistory
			});
		}
		await run.sleep(step.retries?.backoffMs ?? 0);
	}
	throw last;
}

async function runCodeStepAttempt(
	run: FactoryStepRun,
	attempt: number,
	before: number
): Promise<
	| { receipt: FactoryRunStepReceipt; outputs: Record<string, unknown> }
	| { error: unknown; rungHistory?: undefined }
> {
	const { step, tally } = run.deps;
	try {
		const outputs = await attemptStep(run);
		const costUsd = tally.costUsd - before;
		const receipt = { stepId: step.id, status: 'passed' as const, attempts: attempt, costUsd };
		return { receipt: { ...receipt, outputs: Object.keys(outputs) }, outputs };
	} catch (error) {
		return { error };
	}
}
