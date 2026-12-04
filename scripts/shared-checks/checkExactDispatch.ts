// @harness-uid u_sbz3zzk4fx
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runIsolated } from '../../src/utils/reports-media/run-isolated/runIsolated';
import { exactWorkerLifetime, offerExactCheck } from './checkExactOffer';
import { trustedCheckRemote } from './checkCache';
import { exactPlanId, verifiedExactReceipt } from './checkExactReceipt';
import { checkGit, checkMain, combineCandidates } from './checkGit';
import { checkPlan } from './checkPlanning';
import type { CheckQueue } from './checkQueue';
import { allowsWorkerPlan } from './checkScheduling';
import type { CheckRequest, PeerDispatch } from './sharedCheck.types';

export async function dispatchExactCheck(
	queue: CheckQueue,
	batch: CheckRequest[],
	primary: CheckRequest,
	{ signal, onClaim }: PeerDispatch
): Promise<void> {
	const first = batch[0];
	if (!first) return;
	if (!hasPullWorker(queue, first) && !existsSync(join(queue.home, 'exact-worker'))) return;
	const cancelled = new AbortController();
	const inspect = () => {
		if (queue.interrupted(batch)) cancelled.abort();
	};
	const watcher = setInterval(inspect, 250);
	try {
		inspect();
		const result = await remoteOutcome(queue, batch, primary, {
			signal: AbortSignal.any([signal, cancelled.signal]),
			onClaim
		});
		if (result && !signal.aborted && !cancelled.signal.aborted) {
			const receipt = { ...result, batch: batch.map(({ commit }) => commit) };
			queue.finish(new Map(batch.map(({ id }) => [id, receipt])), batch);
		}
	} catch {
		// An unavailable or incomplete peer leaves the exact request queued for the local worker.
	} finally {
		clearInterval(watcher);
	}
}

async function remoteOutcome(
	queue: CheckQueue,
	batch: CheckRequest[],
	primary: CheckRequest,
	dispatch: PeerDispatch
) {
	const { signal, onClaim } = dispatch;
	signal.throwIfAborted();
	const { repo, commit, base: requestedBase } = batch[0]!;
	const base = requestedBase ?? checkMain(repo);
	if (checkGit(repo, ['merge-base', base, commit]) !== base) return;
	const candidate = combineCandidates(base, batch);
	if (candidate.tree === checkGit(repo, ['rev-parse', `${primary.commit}^{tree}`])) return;
	const plan = await checkPlan(candidate, false);
	const planId = exactPlanId(plan);
	if (!planId) return;
	const args = [base, commit, candidate.tree, planId];
	const pull = hasPullWorker(queue, batch[0]!);
	if (pull && !allowsWorkerPlan(plan, new Map(), true)) return;
	const output = pull
		? await offerExactCheck(queue.home, args, signal, onClaim)
		: await runExactTransport(queue, args, dispatch);
	if (output) return verifiedExactReceipt(output, candidate, plan, planId);
}

function hasPullWorker(queue: CheckQueue, request: CheckRequest) {
	return existsSync(join(queue.home, 'exact-pull')) && trustedCheckRemote(request.repo);
}

async function runExactTransport(
	queue: CheckQueue,
	args: string[],
	{ signal, onClaim }: PeerDispatch
) {
	const outcome = await runIsolated({
		command: join(queue.home, 'exact-worker'),
		args,
		cwd: queue.home,
		env: process.env,
		signal,
		onSpawn: onClaim,
		timeoutMs: exactWorkerLifetime,
		log: join(queue.home, 'logs', `exact-worker-${randomUUID()}.log`),
		maxLogBytes: 2 * 1024 * 1024
	});
	if (outcome.status === 'passed') return readFileSync(outcome.log.path, 'utf8');
}
