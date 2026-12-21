// @harness-uid u_sbz3zzk4fx
import { AsyncLocalStorage } from 'node:async_hooks';
import { ExpectedCliError } from '../../src/core/errors';
import type { CheckRequest, CheckResult } from './sharedCheck.types';

export const workerStallLimitMs = 30 * 60_000;
export const workerStallDetail =
	'The shared check worker made no progress for 30 minutes (no check step started or finished), so it released the queue. Resubmit the candidate.';

const progress = new AsyncLocalStorage<{ runningSteps: number; lastProgress: number }>();

/** A waiting peer may have finished all its work. Count each planned completion only once. */
export function peerProgress(parts: readonly { name: string }[]) {
	const remaining = new Set(parts.map(({ name }) => name));
	return (done: ReadonlySet<string>) => {
		const state = progress.getStore();
		if (!state) return;
		for (const name of done) {
			if (remaining.delete(name)) state.lastProgress = Date.now();
		}
	};
}

/** Count a check step as progress for the worker latch; the step's own timeout bounds it. */
export async function trackCheckStep<T>(step: () => Promise<T>): Promise<T> {
	const state = progress.getStore();
	if (!state) return step();
	state.runningSteps++;
	state.lastProgress = Date.now();
	try {
		return await step();
	} finally {
		state.runningSteps--;
		state.lastProgress = Date.now();
	}
}

/**
 * The latch holder may wait (load gate, tree lease, resources) but not forever: after
 * the limit with no running step, abort the batch so the queue can move on.
 */
export function watchWorkerStall(
	limitMs: number = workerStallLimitMs,
	intervalMs: number = Math.min(30_000, limitMs)
) {
	const stall = new AbortController();
	const state = { runningSteps: 0, lastProgress: Date.now() };
	const timer = setInterval(() => {
		if (state.runningSteps === 0 && Date.now() - state.lastProgress >= limitMs)
			stall.abort(new ExpectedCliError(workerStallDetail));
	}, intervalMs);
	return {
		run: <T>(fn: () => Promise<T>) => progress.run(state, fn),
		signal: stall.signal,
		stop: () => clearInterval(timer)
	};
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
