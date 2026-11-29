// @harness-uid u_sbz3zzk4fx
import { getPriority, setPriority } from 'node:os';
import { ResourceQueueService } from '../../src/services/execution-runtimes/ResourceQueueService';
import { withMacHeavyTestLane } from '../../src/utils/execution-runtimes/withMacHeavyTestLane';
import { checkCommit, checkGit, checkRepository } from './checkGit';
import { runCheckAttempt } from './checkInvocation';
import { installCheckDependencies } from './checkPlanning';
import { CheckQueue, sharedCheckHome } from './checkQueue';
import { unitShard, unitTestCommand, unsafeShardCleanup } from './checkUnitWorkers';
import { hasUnsafeCheckCleanup, rootUnitTimeoutMs } from './checkTimeouts';
import type { CheckSnapshot } from './checkExecution.types';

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

if (import.meta.main) {
	const abort = new AbortController();
	const stop = () => abort.abort();
	for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, stop);
	try {
		if (getPriority() < 10) setPriority(10);
		process.exitCode = await primaryShard(abort.signal);
	} finally {
		for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.off(signal, stop);
	}
}
