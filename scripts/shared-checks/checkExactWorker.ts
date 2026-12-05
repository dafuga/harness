// @harness-uid u_sbz3zzk4fx
import { getPriority, hostname, setPriority } from 'node:os';
import { executePlannedCandidate } from './checkExecution';
import { withSharedCheckLease } from './checkLease';
import { exactPlanId, exactReceiptPrefix } from './checkExactReceipt';
import { checkCommit, checkGit, checkRepository } from './checkGit';
import { checkPlan } from './checkPlanning';
import { CheckQueue, sharedCheckHome } from './checkQueue';
import { trustedCheckRemote } from './checkCache';

async function checkExactWorker(signal: AbortSignal): Promise<number> {
	const args = process.argv.slice(2);
	const pulled = args[0] === '--pulled';
	const repo = checkRepository(process.cwd());
	const offer = validatedOffer(repo, pulled ? args.slice(1) : args);
	if (!offer) return 75;
	const { planId, ...candidate } = offer;
	if (!fetchExactCandidate(repo, candidate.base, candidate.commit, candidate.tree)) return 75;
	const queue = new CheckQueue(sharedCheckHome);
	try {
		let passed = false;
		await queue.work(async () => {
			const plan = await checkPlan(candidate, false);
			signal.throwIfAborted();
			if (exactPlanId(plan) !== planId) return;
			const run = (checkSignal: AbortSignal) =>
				executePlannedCandidate(queue, candidate, plan, {
					signal: checkSignal,
					readOnly: true,
					primaryWorker: pulled
				});
			// The coordinator may fall back after losing its SSH session. Reuse its tree
			// lease so the replacement cannot execute until this worker has stopped.
			const result = await withSharedCheckLease(
				candidate,
				pulled ? 'origin' : undefined,
				signal,
				run
			);
			if (result.status !== 'passed') {
				console.error(result.detail ?? 'The second worker could not pass this candidate.');
				return;
			}
			passed = true;
			console.log(
				exactReceiptPrefix + JSON.stringify({ ...result, planId, workerHost: hostname() })
			);
		});
		return passed ? 0 : 75;
	} finally {
		queue.close();
	}
}

function validatedOffer(repo: string, args: string[]) {
	const [base, commit, tree, planId, ...extra] = args;
	const format = checkGit(repo, ['rev-parse', '--show-object-format']);
	const oid = /^[a-f0-9]+$/;
	const width = format === 'sha1' ? 40 : format === 'sha256' ? 64 : 0;
	if (
		extra.length ||
		!planId ||
		!/^[a-f0-9]{64}$/.test(planId) ||
		!base ||
		!commit ||
		!tree ||
		![base, commit, tree].every((id) => id.length === width && oid.test(id)) ||
		!trustedCheckRemote(repo)
	)
		return;
	return { repo, base, commit, tree, planId };
}

function fetchExactCandidate(repo: string, base: string, commit: string, tree: string): boolean {
	checkGit(repo, [
		'fetch',
		'--quiet',
		'--no-tags',
		'--no-auto-gc',
		'--no-write-fetch-head',
		'origin',
		commit
	]);
	return (
		checkCommit(repo, commit) === commit &&
		checkGit(repo, ['merge-base', base, commit]) === base &&
		checkGit(repo, ['rev-parse', `${commit}^{tree}`]) === tree
	);
}

if (import.meta.main) {
	const abort = new AbortController();
	const stop = () => abort.abort();
	for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, stop);
	try {
		if (getPriority() < 10) setPriority(10);
		process.exitCode = await checkExactWorker(abort.signal);
	} catch (error) {
		console.error(error instanceof Error ? error.message : 'Second exact worker unavailable.');
		process.exitCode = abort.signal.aborted ? 130 : 75;
	} finally {
		for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.off(signal, stop);
	}
}
