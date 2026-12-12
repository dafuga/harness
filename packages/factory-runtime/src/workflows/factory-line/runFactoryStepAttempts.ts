// @harness-uid u_tvv3624y6f
import type {
	FactoryAiLadderRung,
	FactoryStep
} from '../../validators/factory-spec/FactorySpec.types';
import { resolveAiModelLadder } from '../../validators/factory-spec/aiModelLadder';
import { FactoryPermissionGuard } from './FactoryPermissionGuard';
import { callFactoryStep } from './callFactoryStep';
import { FactoryLineError, errorMessage } from './FactoryLineError';
import type {
	FactoryAttemptResult,
	FactoryAttemptsOutcome,
	FactoryBranchTask,
	FactoryLineRun,
	FactoryRungRunState,
	FactorySingleRungResult
} from './factoryLineRun.types';
import { attemptLimit } from './factoryLinePlan';
import type { FactoryExitCheck, FactoryRungAttemptRecord } from './FactoryLineRunner.types';

/** Runs one branch through its tries; an infrastructure-style refusal (guard, budget) is never retried. */
export async function runFactoryStepAttempts(
	run: FactoryLineRun,
	step: FactoryStep,
	branch: FactoryBranchTask
): Promise<FactoryAttemptsOutcome> {
	const limit = attemptLimit(step);
	const tally = { costUsd: 0, rungHistory: [] as FactoryRungAttemptRecord[] };
	let lastError: unknown;
	for (let attempt = 1; attempt <= limit; attempt += 1) {
		try {
			const result = await runAttempt(run, step, branch, { attempt, tally });
			return {
				status: 'passed',
				output: result.output,
				costUsd: result.costUsd,
				attempts: attempt,
				passedRung: result.passedRung,
				passedRungIndex: result.passedRungIndex,
				rungHistory: result.rungHistory
			};
		} catch (error) {
			lastError = error;
			const outcome = {
				output: {},
				costUsd: tally.costUsd,
				attempts: attempt,
				...(tally.rungHistory.length > 0 ? { rungHistory: tally.rungHistory } : {}),
				error: errorMessage(error)
			};
			if (run.controller.signal.aborted) return { ...outcome, status: 'cancelled' };
			if (!isRetryable(error) || attempt === limit) return { ...outcome, status: 'failed' };
			await backoff(run, step);
		}
	}
	return {
		status: 'failed',
		output: {},
		costUsd: tally.costUsd,
		attempts: limit,
		...(tally.rungHistory.length > 0 ? { rungHistory: tally.rungHistory } : {}),
		error: errorMessage(lastError)
	};
}

function isRetryable(error: unknown): boolean {
	return error instanceof FactoryLineError ? error.retryable : true;
}

async function backoff(run: FactoryLineRun, step: FactoryStep): Promise<void> {
	const ms = step.retries?.backoffMs ?? 0;
	if (ms > 0) await run.clock.sleep(ms, run.controller.signal).catch(() => undefined);
}

async function enterGuard(
	run: FactoryLineRun,
	step: FactoryStep,
	branch: FactoryBranchTask,
	state: Pick<FactoryRungRunState, 'attempt' | 'tally'>
): Promise<FactoryPermissionGuard> {
	const { attempt, tally } = state;
	const request = {
		factory: run.spec.name,
		step: globalThis.structuredClone(step),
		branchKey: branch.key,
		attempt
	};
	const decision = await run.guard.enter(request);
	if (decision.allowed) return new FactoryPermissionGuard(run, step, tally);
	throw new FactoryLineError(`guard refused step "${step.id}": ${decision.reason}`);
}

function exitCheckFor(run: FactoryLineRun, step: FactoryStep): FactoryExitCheck {
	if (!step.fixLoop) return () => true;
	const check = run.checks[step.fixLoop.exitCheck];
	if (!check) throw new FactoryLineError(`no exit check named "${step.fixLoop.exitCheck}"`);
	return check;
}

function roundLimit(step: FactoryStep) {
	return step.fixLoop?.maxRounds ?? 1;
}
async function runSingleRung(
	run: FactoryLineRun,
	step: FactoryStep,
	branch: FactoryBranchTask,
	state: FactoryRungRunState
): Promise<FactorySingleRungResult> {
	const { rung, rungIndex } = state;
	const rounds = roundLimit(step);
	const base = { runId: run.runId, step, branchKey: branch.key, inputs: branch.inputs };
	const fanOut = { item: branch.item, branchIndex: branch.index, branches: branch.branches };
	let feedback = state.feedback;
	let rungCostUsd = 0;
	for (let round = 1; round <= rounds; round += 1) {
		const call = { ...base, ...fanOut, attempt: state.attempt, round, rung, rungIndex, feedback };
		const before = state.tally.costUsd;
		const outcome = await callFactoryStep(run, step, call, state.guard);
		rungCostUsd += state.tally.costUsd - before + (outcome.costUsd ?? 0);
		state.tally.costUsd += outcome.costUsd ?? 0;
		if (rung?.maxBudgetUsd !== undefined && rungCostUsd > rung.maxBudgetUsd) {
			return {
				passed: false,
				feedback: `rung "${rung.model}" exceeded per-rung budget ($${rungCostUsd.toFixed(4)} > $${rung.maxBudgetUsd.toFixed(4)})`,
				rungCostUsd,
				error: `rung "${rung.model}" exceeded per-rung budget`
			};
		}
		if (outcome.failure !== undefined)
			return { passed: false, error: outcome.failure, feedback: outcome.failure, rungCostUsd };
		const output = outcome.output ?? {};
		const verdict = await state.check(output);
		if (verdict === true) return { passed: true, output, rungCostUsd };
		feedback = verdict;
	}
	return {
		passed: false,
		feedback,
		rungCostUsd,
		error: `step "${step.id}" fix loop ended after ${rounds} rounds: ${feedback}`
	};
}

/** One try: pass the guard, then walk the AI model ladder (or run once for code steps). */
async function runAttempt(
	run: FactoryLineRun,
	step: FactoryStep,
	branch: FactoryBranchTask,
	state: { attempt: number; tally: { costUsd: number; rungHistory: FactoryRungAttemptRecord[] } }
): Promise<FactoryAttemptResult> {
	const guard = await enterGuard(run, step, branch, state);
	const check = exitCheckFor(run, step);
	const rungState: FactoryRungRunState = { ...state, guard, check };
	if (step.kind !== 'ai') {
		const res = await runSingleRung(run, step, branch, rungState);
		if (res.passed) return { output: res.output, costUsd: state.tally.costUsd };
		throw new FactoryLineError(res.error, { retryable: true });
	}
	return runAiLadder(run, step, branch, rungState);
}

function recordRung(
	state: FactoryRungRunState,
	rung: FactoryAiLadderRung,
	entry: { rungIndex: number; status: 'passed' | 'failed'; costUsd: number; error?: string }
): void {
	state.tally.rungHistory.push({
		rungIndex: entry.rungIndex,
		model: rung.model,
		effort: rung.effort,
		status: entry.status,
		costUsd: entry.costUsd,
		...(entry.error === undefined ? {} : { error: entry.error })
	});
}

async function runAiLadder(
	run: FactoryLineRun,
	step: Extract<FactoryStep, { kind: 'ai' }>,
	branch: FactoryBranchTask,
	state: FactoryRungRunState
): Promise<FactoryAttemptResult> {
	const rungs = resolveAiModelLadder(step.ai);
	let lastError: unknown;
	for (let i = 0; i < rungs.length; i += 1) {
		const rung = rungs[i];
		try {
			const res = await runSingleRung(run, step, branch, { ...state, rung, rungIndex: i });
			if (res.passed) {
				recordRung(state, rung, { rungIndex: i, status: 'passed', costUsd: res.rungCostUsd });
				return {
					output: res.output,
					costUsd: state.tally.costUsd,
					passedRung: rung,
					passedRungIndex: i,
					rungHistory: [...state.tally.rungHistory]
				};
			}
			recordRung(state, rung, {
				rungIndex: i,
				status: 'failed',
				costUsd: res.rungCostUsd,
				error: res.error
			});
			state.feedback = res.feedback;
			lastError = new FactoryLineError(res.error, { retryable: true });
		} catch (error) {
			if (run.controller.signal.aborted || !isRetryable(error)) throw error;
			const msg = errorMessage(error);
			recordRung(state, rung, { rungIndex: i, status: 'failed', costUsd: 0, error: msg });
			state.feedback = msg;
			lastError = error;
		}
	}
	throw (
		lastError ??
		new FactoryLineError(`step "${step.id}" exhausted all model ladder rungs`, { retryable: true })
	);
}
