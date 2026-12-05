// @harness-uid u_sbz3zzk4fx
import { dispatchExactCheck } from './checkExactDispatch';
import { CandidateConflict, checkGit, checkMain, combineCandidates } from './checkGit';
import { reportCompleted } from './checkNotifications';
import type { CheckQueue } from './checkQueue';
import type {
	CheckBatch,
	CheckRequest,
	CheckResult,
	CheckWorkerDependencies
} from './sharedCheck.types';

/** Elect one coordinator and drain compatible batches in priority order. */
export async function workCheckQueue(
	queue: CheckQueue,
	deps: CheckWorkerDependencies
): Promise<boolean> {
	return await queue.work(async () => {
		if (queue.pending().length) {
			await Bun.sleep(750);
			await drainBatches(queue, queue.pending(), deps);
		}
		await reportCompleted(queue, deps);
	});
}

async function drainBatches(
	queue: CheckQueue,
	waiting: CheckRequest[],
	deps: CheckWorkerDependencies
) {
	const first = waiting[0];
	if (!first) return;
	const second = waiting.find((request) => !batchCompatible(first, request));
	const local = finishBatch(queue, takeBatch(waiting, first), deps);
	if (
		!first.exact ||
		first.release ||
		!second?.exact ||
		second.release ||
		second.repo !== first.repo ||
		second.commit === first.commit
	)
		return await local;
	return await workAlongsidePeer(queue, takeBatch(waiting, second), { first, local, deps });
}

async function workAlongsidePeer(
	queue: CheckQueue,
	batch: CheckRequest[],
	{
		first,
		local,
		deps
	}: { first: CheckRequest; local: Promise<void>; deps: CheckWorkerDependencies }
) {
	const assigned = Promise.withResolvers<void>();
	let running = true;
	const remote = dispatchExactCheck(queue, batch, first, {
		signal: deps.signal,
		onClaim: assigned.resolve
	}).finally(() => {
		running = false;
	});
	try {
		await local;
		await Promise.race([remote, assigned.promise]);
		while (running && !deps.signal.aborted) {
			await reportCompleted(queue, deps);
			const active = new Set(batch.map(({ id }) => id));
			const waiting = queue.pending().filter(({ id }) => !active.has(id));
			const next = waiting[0];
			if (!next || sameCandidate(next, batch[0]!)) await Promise.race([remote, Bun.sleep(500)]);
			else await finishBatch(queue, takeBatch(waiting, next), deps);
		}
	} finally {
		await remote;
	}
}

function sameCandidate(a: CheckRequest, b: CheckRequest): boolean {
	return a.repo === b.repo && a.commit === b.commit;
}

function takeBatch(waiting: CheckRequest[], first: CheckRequest): CheckRequest[] {
	return waiting.filter((request) => batchCompatible(first, request)).slice(0, 24);
}

async function finishBatch(
	queue: CheckQueue,
	batch: CheckRequest[],
	deps: CheckWorkerDependencies
) {
	while (batch.length) {
		const interruption = new AbortController();
		const signal = AbortSignal.any([interruption.signal, deps.signal]);
		const inspect = () => {
			if (queue.interrupted(batch)) interruption.abort();
		};
		const watcher = setInterval(inspect, 250);
		try {
			inspect();
			const results = await runBatch(batch, { ...deps, signal });
			deps.signal.throwIfAborted();
			if (queue.finish(results, batch)) return;
		} catch (error) {
			deps.signal.throwIfAborted();
			if (!interruption.signal.aborted) throw error;
		} finally {
			clearInterval(watcher);
		}
		await reportCompleted(queue, deps);
		batch = batch.filter(({ id }) => !queue.result(id));
	}
}

function batchCompatible(first: CheckRequest, request: CheckRequest): boolean {
	return (
		first.repo === request.repo &&
		first.release === request.release &&
		first.base === request.base &&
		first.exact === request.exact &&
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
		remember(batch, results, {
			status: 'blocked',
			checks: [],
			elapsedMs: 0,
			detail:
				error instanceof Error ? error.message : 'The shared worker could not complete the batch.'
		});
	}
	return results;
}

async function bisectBatch(batch: CheckRequest[], context: CheckBatch): Promise<void> {
	const { deps, results } = context;
	deps.signal.throwIfAborted();
	const verdict = await tryBatch(batch, context);
	deps.signal.throwIfAborted();
	if (verdict.status !== 'failed' || batch.every(({ commit }) => commit === batch[0]!.commit)) {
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
					'The exact candidate is behind the default branch. Rebase the candidate and resubmit.'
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
