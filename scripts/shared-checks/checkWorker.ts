// @harness-uid u_sbz3zzk4fx
import {
	checkExecutionRoute,
	classifyCheckExecutionContext
} from '../../src/utils/projects-sessions/checkExecutionContext';
import { trustedCheckRemote } from './checkCache';
import { markChecking } from './checkProgressAlert';
import { reportDefaultBranchOutcome } from './checkDefaultBranchFailure';
import { nucEnabled } from './checkPrimaryDispatch';
import { hostname } from 'node:os';
import {
	CandidateConflict,
	checkGit,
	checkMain,
	combineCandidates,
	unpinCandidate
} from './checkGit';
import type { CheckQueue } from './checkQueue';
import { stalledResults, watchWorkerStall } from './checkStall';
import type {
	CheckBatch,
	CheckRequest,
	CheckResult,
	CheckWorkerDependencies
} from './sharedCheck.types';

/** Elect a worker, drain one compatible priority batch, and deliver durable results. */
export async function workCheckQueue(
	queue: CheckQueue,
	deps: CheckWorkerDependencies
): Promise<boolean> {
	return await queue.work(async () => {
		let delivery = Promise.resolve();
		const report = () => (delivery = delivery.then(() => reportCompleted(queue, deps)));
		if (queue.pending().length) {
			await Bun.sleep(750);
			const waiting = queue.pending();
			const first = waiting[0];
			if (
				first &&
				!first.release &&
				deps.candidateSlots &&
				waiting.length > 1 &&
				(first.exact || trustedCheckRemote(first.repo))
			) {
				const slots = await deps.candidateSlots();
				const batches = new Map<string, CheckRequest[]>();
				for (const request of waiting) {
					if (
						Boolean(request.exact) !== Boolean(first.exact) ||
						request.release ||
						request.repo !== first.repo ||
						request.base !== first.base
					)
						break;
					const batch = batches.get(request.commit);
					if (batch && batch.length < 24) batch.push(request);
					else if (!batch && (batches.size < slots || !batches.size))
						batches.set(request.commit, [request]);
				}
				const outcomes = await Promise.allSettled(
					[...batches.values()].map((batch) => finishBatch(queue, batch, deps, report).then(report))
				);
				for (const outcome of outcomes) if (outcome.status === 'rejected') throw outcome.reason;
			} else if (first) {
				// Results commit atomically after bisection. A failed pair costs at most three runs.
				const batch = waiting
					.filter((request) => batchCompatible(first, request))
					.slice(0, first.exact ? 24 : 2);
				const local = () => finishBatch(queue, batch, deps, report);
				if (!deps.routeCandidate && first.exact && nucEnabled(queue.home)) {
					const { alongsideNuc } = await import('./checkDrainer');
					await alongsideNuc(queue, first, deps, local);
				} else await local();
			}
		}
		await reportCompleted(queue, deps);
	});
}

async function finishBatch(
	queue: CheckQueue,
	batch: CheckRequest[],
	deps: CheckWorkerDependencies,
	report: () => Promise<void>
) {
	while (batch.length) {
		const interruption = new AbortController();
		const stall = watchWorkerStall(deps.stallLimitMs);
		const signal = AbortSignal.any([interruption.signal, deps.signal, stall.signal]);
		const inspect = () => {
			if (queue.interrupted(batch)) interruption.abort();
		};
		const watcher = setInterval(inspect, 250);
		const done = markChecking(queue.home, batch);
		try {
			inspect();
			const results = await stall.run(() => runBatch(batch, { ...deps, signal }));
			deps.signal.throwIfAborted();
			stall.signal.throwIfAborted();
			if (queue.finish(results, batch)) return;
		} catch (error) {
			deps.signal.throwIfAborted();
			if (stall.signal.aborted && queue.finish(stalledResults(batch), batch)) return;
			if (!interruption.signal.aborted && !stall.signal.aborted) throw error;
		} finally {
			clearInterval(watcher);
			done();
			stall.stop();
		}
		await report();
		batch = batch.filter(({ id }) => !queue.result(id));
	}
}

export function batchCompatible(first: CheckRequest, request: CheckRequest): boolean {
	return (
		first.repo === request.repo &&
		first.release === request.release &&
		first.base === request.base &&
		Boolean(first.exact) === Boolean(request.exact) &&
		(!first.exact || first.commit === request.commit)
	);
}

async function runBatch(batch: CheckRequest[], deps: CheckWorkerDependencies) {
	const results = new Map<string, CheckResult>();
	try {
		deps.signal.throwIfAborted();
		const first = batch[0]!;
		const base = first.base ?? checkMain(first.repo);
		await bisectBatch(batch, { base, deps, results, trees: new Map() });
	} catch (error) {
		deps.signal.throwIfAborted();
		const detail =
			error instanceof Error ? error.message : 'The shared worker could not complete the batch.';
		const context = classifyCheckExecutionContext(detail);
		remember(batch, results, {
			status: 'blocked',
			checks: [],
			elapsedMs: 0,
			detail,
			...(context && { contextKind: context.kind })
		});
	}
	return results;
}

async function bisectBatch(batch: CheckRequest[], context: CheckBatch): Promise<void> {
	const { deps, results } = context;
	deps.signal.throwIfAborted();
	const verdict = await tryBatch(batch, context);
	deps.signal.throwIfAborted();
	if (
		verdict.status !== 'failed' ||
		verdict.failureKind !== undefined ||
		batch.every(({ commit }) => commit === batch[0]!.commit)
	) {
		remember(batch, results, verdict);
		return;
	}
	const midpoint = Math.ceil(batch.length / 2);
	await bisectBatch(batch.slice(0, midpoint), context);
	await bisectBatch(batch.slice(midpoint), context);
	const allPassed = batch.every(({ id }) => results.get(id)?.status === 'passed');
	for (const request of batch) {
		const single = results.get(request.id)!;
		const detail =
			`Combined batch of ${batch.length} failed${verdict.tree ? ` at tree ${verdict.tree}` : ''}. ${verdict.detail ?? ''}`.trim();
		results.set(request.id, {
			...single,
			status: allPassed ? 'failed' : single.status,
			detail: [detail, single.detail].filter(Boolean).join(' '),
			elapsedMs:
				single.tree && single.tree === verdict.tree
					? single.elapsedMs
					: single.elapsedMs + verdict.elapsedMs
		});
	}
}

async function tryBatch(batch: CheckRequest[], { base, deps, trees }: CheckBatch) {
	try {
		const first = batch[0]!;
		if (first.exact && checkGit(first.repo, ['merge-base', base, first.commit]) !== base) {
			return {
				status: 'blocked' as const,
				base,
				checks: [],
				elapsedMs: 0,
				detail:
					'The exact candidate is behind the default branch. Rebase the candidate and resubmit.',
				contextKind: 'stale-candidate' as const
			};
		}
		const candidate = combineCandidates(base, batch);
		const prior = trees.get(candidate.tree);
		if (prior) return prior;
		const outcome = await deps.run(candidate, first.release, deps.signal);
		trees.set(candidate.tree, outcome);
		return outcome;
	} catch (error) {
		if (!(error instanceof CandidateConflict)) throw error;
		return { status: 'failed' as const, checks: [], elapsedMs: 0, detail: error.message };
	}
}

function remember(
	batch: CheckRequest[],
	results: Map<string, CheckResult>,
	verdict: Omit<CheckResult, 'batch'>
): void {
	const commits = batch.map(({ commit }) => commit);
	for (const request of batch) results.set(request.id, { ...verdict, batch: commits });
}

export async function reportCompleted(
	queue: CheckQueue,
	deps: Pick<
		CheckWorkerDependencies,
		'note' | 'recordReceipt' | 'escalateDefaultBranchFailure' | 'recordDefaultBranchFix'
	>
): Promise<void> {
	for (const { request, result } of queue.unreported()) {
		try {
			unpinCandidate(request);
		} catch {
			/* Retained ref does not hide a durable result. */
		}
		await reportDefaultBranchOutcome(request, result, deps);
		try {
			if (request.item) await deps.note(request.item, trackerResult(request, result));
			queue.reported(request.id);
		} catch {
			console.error(`Tracker delivery pending for check request ${request.id}.`);
		}
	}
}

function trackerResult(request: CheckRequest, result: CheckResult): string {
	const { status, mode, base, tree, batch, elapsedMs, checks, detail, contextKind } = result;
	const executed = checks.filter(({ source }) => source === 'executed').length;
	const reused = checks.length - executed;
	const selection = checks.map(({ id }) => id).join(', ');
	const ci = checks.find(({ source }) => source === 'github-ci')?.log;
	return [
		`Shared check ${status} on ${hostname()} for ${request.commit} (request ${request.id}).`,
		mode ? `Mode ${mode}.` : '',
		tree ? `Tree ${tree} against base ${base}.` : '',
		status === 'cancelled'
			? ''
			: `Batch ${batch.map((commit) => commit.slice(0, 12)).join(', ')}. Elapsed ${elapsedMs} ms. ${executed} executed, ${reused} reused.`,
		selection ? `Checks: ${selection.slice(0, 700)}.` : '',
		ci ? `GitHub CI: ${ci}.` : '',
		detail ?? '',
		contextKind
			? `Execution context: ${contextKind}. Route: ${checkExecutionRoute(contextKind)}.`
			: ''
	]
		.filter(Boolean)
		.join(' ');
}
