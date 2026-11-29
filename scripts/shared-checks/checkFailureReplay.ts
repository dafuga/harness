// @harness-uid u_sbz3zzk4fx
import { checkReplayEvidence, compareCheckFailures } from './checkFailureComparison';
import type { CheckReplayEvidence } from './checkFailureComparison';
import type { CheckSnapshot } from './checkExecution.types';
import { checkGit, inCheckWorktree } from './checkGit';
import { invokeCheck } from './checkInvocation';
import type { IsolatedResult } from '../../src/utils/reports-media/run-isolated/runIsolated';
import type { CandidateTree, SharedCheck } from './sharedCheck.types';

const replayBudgetMs = 20 * 60_000;

interface ReplayPlan {
	failed: SharedCheck;
	prerequisites: SharedCheck[];
}

/** Confirm a diagnostic on two fresh snapshots under the same host and resource lane. */
export async function replayCheckFailure(
	plan: ReplayPlan,
	snapshot: CheckSnapshot,
	original: IsolatedResult
) {
	const { candidate, directory } = snapshot;
	const { failed } = plan;
	const initial = await checkReplayEvidence(failed.id, {
		commit: candidate.commit,
		directory,
		result: original
	});
	if (!initial.failures.length || candidate.commit === candidate.base)
		return compareCheckFailures(failed.id, initial, {}, false);

	const main = pinnedMain(candidate);
	const signal = AbortSignal.any([snapshot.signal, AbortSignal.timeout(replayBudgetMs)]);
	const replay = { ...snapshot, signal };
	const equivalent = sameDependencies(candidate);
	const candidateReplay = await replaySnapshot(plan, replay, candidate);
	const mainReplay = await replaySnapshot(plan, replay, main);
	snapshot.signal.throwIfAborted();
	return compareCheckFailures(
		failed.id,
		initial,
		{ candidate: candidateReplay, main: mainReplay },
		equivalent
	);
}

function pinnedMain(candidate: CandidateTree): CandidateTree {
	const { repo, base } = candidate;
	return { repo, base, commit: base, tree: checkGit(repo, ['rev-parse', `${base}^{tree}`]) };
}

function sameDependencies({ repo, base, commit }: CandidateTree): boolean {
	return !checkGit(repo, [
		'diff',
		'--name-only',
		base,
		commit,
		'--',
		':(glob)**/bun.lock',
		':(glob)**/bun.lockb',
		':(glob)**/bunfig.toml',
		':(glob)**/package.json'
	]);
}

async function replaySnapshot(
	plan: ReplayPlan,
	snapshot: CheckSnapshot,
	candidate: CandidateTree
): Promise<CheckReplayEvidence> {
	const { queue } = snapshot;
	try {
		return await inCheckWorktree(candidate, queue.home, (directory) =>
			runReplay(plan, { ...snapshot, candidate, directory })
		);
	} catch {
		return { commit: candidate.commit, status: 'infrastructure', failures: [] };
	}
}

async function runReplay(plan: ReplayPlan, snapshot: CheckSnapshot): Promise<CheckReplayEvidence> {
	const { candidate, directory, resources, signal, env } = snapshot;
	const commit = candidate.commit;
	return await resources.run(
		{ label: 'Shared Harness failure replay', priority: 'agent-test', cpus: 1, memoryMiB: 2048 },
		async (context) => {
			for (const check of plan.prerequisites) {
				await snapshot.beforeStart();
				const result = await invokeCheck(snapshot, context, check, 1);
				signal.throwIfAborted();
				if (result.status !== 'passed')
					return { commit, status: 'infrastructure', failures: [], log: result.log.path };
				checkGit(directory, ['diff', '--quiet', 'HEAD', '--']);
			}
			await snapshot.beforeStart();
			const result = await invokeCheck(snapshot, context, plan.failed, 1);
			signal.throwIfAborted();
			return await checkReplayEvidence(plan.failed.id, { commit, directory, result });
		},
		{ signal, env }
	);
}
