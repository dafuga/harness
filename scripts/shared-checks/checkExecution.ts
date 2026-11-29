// @harness-uid u_sbz3zzk4fx
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ResourceQueueService } from '../../src/services/execution-runtimes/ResourceQueueService';
import { checkKey, SharedCheckCache } from './checkCache';
import { checkGit, inCheckWorktree } from './checkGit';
import { runCheck } from './checkInvocation';
import { withSharedCheckLease } from './checkLease';
import { checkPlan, installCheckDependencies } from './checkPlanning';
import type { CheckQueue } from './checkQueue';
import { hasUnsafeCheckCleanup } from './checkTimeouts';
import type {
	CheckAttempt,
	CheckFailure,
	CheckOutcome,
	CheckSnapshot
} from './checkExecution.types';
import { existingProof, refreshSharedProof } from './checkProof';
import { allowsE2e, checkNeedsHeavyLane } from './checkScheduling';
import { withMacHeavyTestLane } from '../../src/utils/execution-runtimes/withMacHeavyTestLane';
import type {
	CandidateTree,
	CheckObservation,
	CheckPlan,
	CheckResult,
	CandidateRun,
	SharedCheck
} from './sharedCheck.types';

export async function executeCandidate(
	queue: CheckQueue,
	candidate: CandidateTree,
	release: boolean,
	signal: AbortSignal
): Promise<CheckOutcome> {
	const started = performance.now();
	const previous = release ? undefined : queue.plan(candidate);
	const plan = previous ?? (await checkPlan(candidate, release));
	signal.throwIfAborted();
	if (!previous && plan.mode === 'focused') queue.storePlan(candidate, plan);
	const finish = candidateOutcome(candidate, plan, started);
	const cache = new SharedCheckCache(queue, candidate);
	const satisfied = existingProof(cache, candidate, plan);

	if (satisfied.size === plan.checks.length) return finish('passed', [...satisfied.values()]);
	if (plan.mode === 'unknown') {
		return finish(
			'blocked',
			[...satisfied.values()],
			`${plan.reason} Include this candidate in the combined release check.`
		);
	}
	if (
		!allowsE2e() &&
		(plan.checks.some((check) => check.browser && !satisfied.has(check.id)) ||
			plan.setup?.some((check) => check.browser))
	) {
		return finish(
			'blocked',
			[...satisfied.values()],
			'This batch needs automated E2E or a full check. Submit the exact candidates on harbor-mbp-2.'
		);
	}
	return await withSharedCheckLease(candidate, cache.remote, signal, async (leaseSignal) => {
		refreshSharedProof(cache, plan.checks, satisfied);
		if (satisfied.size === plan.checks.length) return finish('passed', [...satisfied.values()]);
		const { failed, observed } = await runCandidateChecks(
			{ queue, candidate, plan, cache },
			satisfied,
			leaseSignal
		);
		return finish(failed ? 'failed' : 'passed', observed, failed?.detail, failed?.kind);
	});
}

async function runCandidateChecks(
	{ queue, candidate, plan, cache }: CandidateRun,
	satisfied: ReadonlyMap<string, CheckObservation>,
	signal: AbortSignal
) {
	const observed: CheckObservation[] = [];
	const resources = new ResourceQueueService();
	try {
		const failed = await withMacHeavyTestLane(
			{ enabled: checkNeedsHeavyLane(plan), signal },
			async (env, beforeStart) => {
				await beforeStart();
				return await inCheckWorktree(candidate, queue.home, (directory) =>
					runPlan(
						{ plan, satisfied },
						{ candidate, directory, queue, signal, env, resources, beforeStart },
						cache,
						observed
					)
				);
			}
		);
		return { failed, observed };
	} finally {
		resources.close();
	}
}

function candidateOutcome(candidate: CandidateTree, plan: CheckPlan, started: number) {
	return (
		status: CheckOutcome['status'],
		checks: CheckObservation[],
		detail = plan.reason,
		failureKind?: CheckResult['failureKind']
	): CheckOutcome => ({
		status,
		mode: plan.mode,
		base: candidate.base,
		testedCommit: candidate.commit,
		workerRssBytes: process.memoryUsage().rss,
		tree: candidate.tree,
		checks,
		detail,
		...(failureKind ? { failureKind } : {}),
		elapsedMs: Math.round(performance.now() - started)
	});
}

async function runPlan(
	{ plan, satisfied }: { plan: CheckPlan; satisfied: ReadonlyMap<string, CheckObservation> },
	snapshot: CheckSnapshot,
	cache: SharedCheckCache,
	observed: CheckObservation[]
): Promise<CheckFailure | undefined> {
	const setup = [installCheckDependencies, ...(plan.setup ?? [])].filter(
		(check) =>
			check !== installCheckDependencies || existsSync(join(snapshot.directory, 'bun.lock'))
	);
	for (const check of setup) {
		const result = await runCheck(snapshot, check);
		snapshot.signal.throwIfAborted();
		if (result.status !== 'passed') return checkFailure(check, result);
		checkGit(snapshot.directory, ['diff', '--quiet', 'HEAD', '--']);
	}
	try {
		return await runChecks({ checks: plan.checks, satisfied }, snapshot, cache, observed);
	} finally {
		const executed = new Set(
			observed.filter(({ source }) => source === 'executed').map(({ id }) => id)
		);
		cache.publish(plan.checks.filter((check) => executed.has(check.id) && cache.source(check)));
	}
}

async function runChecks(
	{
		checks,
		satisfied
	}: { checks: SharedCheck[]; satisfied: ReadonlyMap<string, CheckObservation> },
	snapshot: CheckSnapshot,
	cache: SharedCheckCache,
	observed: CheckObservation[]
): Promise<CheckFailure | undefined> {
	for (const [index, check] of checks.entries()) {
		const previous = satisfied.get(check.id);
		const prepare =
			['build', 'build:kernel'].includes(check.id) &&
			checks.slice(index + 1).some((next) => !satisfied.has(next.id));
		if (previous && !prepare) {
			observed.push(previous);
			continue;
		}
		const result = await runCheck(snapshot, check);
		snapshot.signal.throwIfAborted();
		observed.push({
			id: check.id,
			key: checkKey(check),
			source: 'executed',
			ms: result.durationMs,
			log: result.log.path,
			...(result.shardLogs ? { shardLogs: result.shardLogs } : {}),
			...(result.timeoutRetry ? { timeoutRetry: result.timeoutRetry } : {})
		});
		if (result.status !== 'passed') return checkFailure(check, result);
		checkGit(snapshot.directory, ['diff', '--quiet', 'HEAD', '--']);
		cache.save(check);
	}
}

function checkFailure(check: SharedCheck, result: CheckAttempt): CheckFailure {
	const retry = result.timeoutRetry ? ` Initial timeout log: ${result.timeoutRetry.log}.` : '';
	const kind = hasUnsafeCheckCleanup(result)
		? 'unsafe-cleanup'
		: result.status === 'timeout'
			? 'timeout'
			: undefined;
	return {
		detail: `${check.id} ${result.status}. Log: ${result.log.path}.${retry}`,
		kind
	};
}
