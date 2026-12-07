// @harness-uid u_sbz3zzk4fx
import { ExpectedCliError } from '../../src/core/errors';
import type { CheckRequest, CheckResult } from './sharedCheck.types';

export const workerStallLimitMs = 30 * 60_000;
export const workerStallDetail =
	'The shared check worker made no progress for 30 minutes (no check step started or finished), so it released the queue. Resubmit the candidate.';

let runningSteps = 0;
let lastProgress = Date.now();

/** Count a check step as progress for the worker latch; the step's own timeout bounds it. */
export async function trackCheckStep<T>(step: () => Promise<T>): Promise<T> {
	runningSteps++;
	lastProgress = Date.now();
	try {
		return await step();
	} finally {
		runningSteps--;
		lastProgress = Date.now();
	}
}

/**
 * The latch holder may wait (load gate, tree lease, resources) but not forever: after
 * the limit with no running step, abort the batch so the queue can move on.
 */
export function watchWorkerStall(
	limitMs: number = workerStallLimitMs,
	intervalMs: number = Math.min(30_000, limitMs)
): { signal: AbortSignal; stop: () => void } {
	const stall = new AbortController();
	lastProgress = Date.now();
	const timer = setInterval(() => {
		if (runningSteps === 0 && Date.now() - lastProgress >= limitMs)
			stall.abort(new ExpectedCliError(workerStallDetail));
	}, intervalMs);
	return { signal: stall.signal, stop: () => clearInterval(timer) };
}

export function stalledResults(batch: CheckRequest[]): Map<string, CheckResult> {
	const commits = batch.map(({ commit }) => commit);
	const result: CheckResult = {
		status: 'blocked',
		checks: [],
		batch: commits,
		elapsedMs: 0,
		detail: workerStallDetail
	};
	return new Map(batch.map(({ id }) => [id, result]));
}
