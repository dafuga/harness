// @harness-uid u_sbz3zzk4fx
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { trustedCheckRemote } from './checkCache';
import { nucReceipt, nucSelection, validNucJob } from './checkScheduling';
import { homedir, getPriority, setPriority } from 'node:os';
import { ResourceQueueService } from '../../src/services/execution-runtimes/ResourceQueueService';
import { withMacHeavyTestLane } from '../../src/utils/execution-runtimes/withMacHeavyTestLane';
import { checkCommit, checkGit, checkRepository, inCheckWorktree } from './checkGit';
import { nucBatches } from './checkBatching';
import { runCheck, runCheckAttempt } from './checkInvocation';
import { checkPlan, installCheckDependencies } from './checkPlanning';
import { CheckQueue, sharedCheckHome } from './checkQueue';
import { unitShard, unitTestCommand, unsafeShardCleanup } from './checkUnitWorkers';
import { hasUnsafeCheckCleanup, rootUnitTimeoutMs } from './checkTimeouts';
import type { CandidateTree, CheckPlan } from './sharedCheck.types';
import type { CheckSnapshot } from './checkExecution.types';
import type { CapacityDecision } from './checkPrimaryHostCapacity.types';

async function primaryShard(signal: AbortSignal): Promise<number> {
	const [commit, tree] = process.argv.slice(2);
	const directory = process.cwd();
	if (
		checkCommit(directory, 'HEAD') !== commit ||
		checkGit(directory, ['rev-parse', 'HEAD^{tree}']) !== tree
	)
		return 75;
	const queue = new CheckQueue(sharedCheckHome);
	const resources = new ResourceQueueService();
	const candidate = {
		repo: checkRepository(directory),
		base: commit!,
		commit: commit!,
		tree: tree!
	};
	let status = 75;
	try {
		await queue.work(async () => {
			if (queue.pending().length) return;
			status = await withMacHeavyTestLane(
				{ enabled: true, signal, waitTimeoutMs: 5_000 },
				(env, beforeStart) =>
					runPrimaryChecks({
						directory,
						candidate,
						queue,
						resources,
						env,
						signal,
						beforeStart,
						waitTimeoutMs: 5_000
					})
			);
		});
	} catch (error) {
		console.error(error instanceof Error ? error.message : 'Primary unit shard unavailable.');
		return signal.aborted ? 130 : 75;
	} finally {
		resources.close();
		queue.close();
	}
	return status;
}

async function runPrimaryChecks(snapshot: CheckSnapshot): Promise<number> {
	const setup = [
		installCheckDependencies,
		{ id: 'build:kernel', command: ['bun', 'run', 'build:kernel'] }
	];
	for (const check of setup) {
		const result = await runCheckAttempt(snapshot, check);
		snapshot.signal.throwIfAborted();
		console.log(`${check.id} ${result.status}. Primary log: ${result.log.path}`);
		if (hasUnsafeCheckCleanup(result)) return unsafeShardCleanup;
		if (result.status !== 'passed') return 75;
	}
	const result = await runCheckAttempt(
		snapshot,
		unitShard({ id: 'test:unit', command: unitTestCommand, timeoutMs: rootUnitTimeoutMs }, 2)
	);
	snapshot.signal.throwIfAborted();
	console.log(`test:unit shard 2/2 ${result.status}. Primary log: ${result.log.path}`);
	if (hasUnsafeCheckCleanup(result)) return unsafeShardCleanup;
	checkGit(snapshot.directory, ['diff', '--quiet', 'HEAD', '--']);
	return result.status === 'passed' ? 0 : result.status === 'timeout' ? 124 : 66;
}

function acceptsNucWork() {
	if (
		process.platform !== 'linux' ||
		process.arch !== 'x64' ||
		process.env.GITHUB_ACTIONS === 'true'
	)
		return false;
	const node = JSON.parse(
		readFileSync(join(homedir(), '.config/harness/tracker.json'), 'utf8')
	).node;
	return (
		node === 'dcnuc3' &&
		readFileSync(join(sharedCheckHome, 'linux-worker'), 'utf8').trim() === 'harbor-mbp-2'
	);
}

export async function nucWorker(
	signal: AbortSignal,
	args = process.argv.slice(3),
	admit?: () => CapacityDecision | Promise<CapacityDecision>
): Promise<number> {
	if (!acceptsNucWork() || !validNucJob(args)) return 75;
	if (admit && !(await admit()).admitted) return 75;
	const [base, commit, tree, nonce, signature] = args;
	const repo = checkRepository(process.cwd());
	if (!trustedCheckRemote(repo)) return 75;
	checkGit(repo, ['fetch', '--no-auto-gc', '--no-tags', '--no-write-fetch-head', 'origin', commit]);
	if (
		checkGit(repo, ['merge-base', base, commit]) !== base ||
		checkGit(repo, ['rev-parse', commit + '^{tree}']) !== tree
	)
		return 75;
	const candidate = { repo, base, commit, tree };
	let plan = await checkPlan(candidate, false);
	if (nucReceipt(candidate, plan, 'plan') !== signature) plan = await checkPlan(candidate, true);
	const selected = nucSelection(plan);
	if (!selected || nucReceipt(candidate, plan, 'plan') !== signature) return 75;
	if (!(await executeNuc(candidate, selected, signal))) return 75;
	signal.throwIfAborted();
	console.log(nucReceipt(candidate, plan, nonce));
	return 0;
}

async function executeNuc(candidate: CandidateTree, plan: CheckPlan, signal: AbortSignal) {
	const { commit } = candidate;
	const resources = new ResourceQueueService();
	try {
		return await inCheckWorktree(candidate, sharedCheckHome, async (directory) => {
			const snapshot = {
				candidate,
				directory,
				signal,
				resources,
				queue: { home: sharedCheckHome },
				env: process.env,
				beforeStart: async () => signal.throwIfAborted(),
				waitTimeoutMs: 5000
			};
			for (const step of [
				installCheckDependencies,
				...(plan.setup ?? []),
				...nucBatches(plan.checks)
			]) {
				const result = await runCheck(snapshot, step);
				if (result.status !== 'passed' || checkCommit(directory, 'HEAD') !== commit) return false;
				checkGit(directory, ['diff', '--quiet', commit, '--']);
			}
			return true;
		});
	} finally {
		resources.close();
	}
}

if (import.meta.main) {
	console.error('retired: use harness test units');
	process.exit(1);
}
async function _archivedMain() {
	const abort = new AbortController();
	const stop = () => abort.abort();
	for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, stop);
	try {
		if (getPriority() < 10) setPriority(10);
		process.exitCode = await (process.argv[2] === '--nuc' ? nucWorker : primaryShard)(abort.signal);
	} finally {
		for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.off(signal, stop);
	}
}
