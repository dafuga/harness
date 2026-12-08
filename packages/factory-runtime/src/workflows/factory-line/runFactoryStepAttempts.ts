// @harness-uid u_tvv3624y6f
import type { FactoryStep } from '../../validators/factory-spec/FactorySpec.types';
import { callFactoryStep } from './callFactoryStep';
import { FactoryLineError, errorMessage } from './FactoryLineError';
import type {
	FactoryAttemptResult,
	FactoryAttemptsOutcome,
	FactoryBranchTask,
	FactoryLineRun
} from './factoryLineRun.types';
import { attemptLimit } from './factoryLinePlan';
import type { FactoryExitCheck } from './FactoryLineRunner.types';

/** Runs one branch through its tries; an infrastructure-style refusal (guard, budget) is never retried. */
export async function runFactoryStepAttempts(
	run: FactoryLineRun,
	step: FactoryStep,
	branch: FactoryBranchTask
): Promise<FactoryAttemptsOutcome> {
	const limit = attemptLimit(step);
	const tally = { costUsd: 0 };
	let lastError: unknown;
	for (let attempt = 1; attempt <= limit; attempt += 1) {
		try {
			const result = await runAttempt(run, step, branch, { attempt, tally });
			return {
				status: 'passed',
				output: result.output,
				costUsd: result.costUsd,
				attempts: attempt
			};
		} catch (error) {
			lastError = error;
			const outcome = {
				output: {},
				costUsd: tally.costUsd,
				attempts: attempt,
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
	attempt: number
): Promise<Record<string, unknown>> {
	const request = { factory: run.spec.name, step, branchKey: branch.key, attempt };
	const decision = await run.guard.enter(request);
	if (decision.allowed) return decision.actions;
	throw new FactoryLineError(`guard refused step "${step.id}": ${decision.reason}`);
}

function exitCheckFor(run: FactoryLineRun, step: FactoryStep): FactoryExitCheck {
	if (!step.fixLoop) return () => true;
	const check = run.checks[step.fixLoop.exitCheck];
	if (!check) throw new FactoryLineError(`no exit check named "${step.fixLoop.exitCheck}"`);
	return check;
}

/** One try: pass the guard, then run the step through its bounded fix loop until the exit check accepts. */
async function runAttempt(
	run: FactoryLineRun,
	step: FactoryStep,
	branch: FactoryBranchTask,
	state: { attempt: number; tally: { costUsd: number } }
): Promise<FactoryAttemptResult> {
	const actions = await enterGuard(run, step, branch, state.attempt);
	const check = exitCheckFor(run, step);
	const rounds = step.fixLoop?.maxRounds ?? 1;
	const base = { runId: run.runId, step, branchKey: branch.key, inputs: branch.inputs };
	const fanOut = { item: branch.item, branchIndex: branch.index, branches: branch.branches };
	let feedback: string | undefined;
	for (let round = 1; round <= rounds; round += 1) {
		const call = { ...base, ...fanOut, attempt: state.attempt, round, feedback, actions };
		const outcome = await callFactoryStep(run, step, call);
		state.tally.costUsd += outcome.costUsd ?? 0;
		const output = outcome.output ?? {};
		const verdict = await check(output);
		if (verdict === true) return { output, costUsd: state.tally.costUsd };
		feedback = verdict;
	}
	const message = `step "${step.id}" fix loop ended after ${rounds} rounds: ${feedback}`;
	throw new FactoryLineError(message, { retryable: true });
}
