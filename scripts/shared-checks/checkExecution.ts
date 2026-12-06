// @harness-uid u_sbz3zzk4fx
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ResourceQueueService } from '../../src/services/execution-runtimes/ResourceQueueService';
import { checkKey, SharedCheckCache } from './checkCache';
import { checkGit, inCheckWorktree } from './checkGit';
import { runCheck } from './checkInvocation';
import { withSharedCheckLease } from './checkLease';
import { checkPlan, installCheckChromium, installCheckDependencies } from './checkPlanning';
import type { CheckQueue } from './checkQueue';
import type { CheckOutcome, CheckSnapshot } from './checkExecution.types';
import { existingProof, refreshSharedProof } from './checkProof';
import { allowsE2e, checkNeedsHeavyLane } from './checkScheduling';
import { withMacHeavyTestLane } from '../../src/utils/execution-runtimes/withMacHeavyTestLane';
import type {
	CandidateTree,
	CheckObservation,
	CheckPlan,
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
	const plan = await loadCandidatePlan(queue, candidate, release, signal);
	const finish = candidateOutcome(candidate, plan, started);
	if (plan.mode === 'invalid') return finish('failed', []);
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
	const blocked = blockedReason(plan, satisfied);
	if (blocked) return finish('blocked', [...satisfied.values()], blocked);
	return await withSharedCheckLease(candidate, cache.remote, signal, async (leaseSignal) => {
		refreshSharedProof(cache, plan.checks, satisfied);
		if (satisfied.size === plan.checks.length) return finish('passed', [...satisfied.values()]);
		const { failed, observed } = await runCandidateChecks(
			{ queue, candidate, plan, cache },
			satisfied,
			leaseSignal
		);
		return finish(failed ? 'failed' : 'passed', observed, failed ?? plan.reason);
	});
}

async function loadCandidatePlan(
	queue: CheckQueue,
	candidate: CandidateTree,
	release: boolean,
	signal: AbortSignal
): Promise<CheckPlan> {
	const saved = release ? undefined : queue.plan(candidate);
	const previous = saved?.importsChecked ? saved : undefined;
	const plan = previous ?? (await checkPlan(candidate, release));
	signal.throwIfAborted();
	if (!previous && plan.mode === 'focused') queue.storePlan(candidate, plan);
	return plan;
}

const nativeDesktopCheck =
	/(?:^|[\\/\s'"])(?:native-desktop|game-native|mac-tracker-(?:inbox|realtime)|project-overview-(?:electron|publisher))\.spec\.ts\b|\btest:native\b|--project=native\b/;

function blockedReason(
	plan: CheckPlan,
	satisfied: ReadonlyMap<string, CheckObservation>
): string | undefined {
	if (!allowsE2e() && hasPendingBrowserWork(plan, satisfied))
		return 'This batch needs automated E2E or a full check. Submit the exact candidates on harbor-mbp-2.';
	const hasDisplay =
		process.platform !== 'linux' || Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);
	const pendingNative = plan.checks.some(
		(check) =>
			!satisfied.has(check.id) && nativeDesktopCheck.test(`${check.id} ${check.command.join(' ')}`)
	);
	if (pendingNative && (!allowsE2e() || !hasDisplay))
		return 'This batch needs native desktop E2E, which requires a graphical display. Submit the exact candidates on harbor-mbp-2.';
}

function hasPendingBrowserWork(
	plan: CheckPlan,
	satisfied: ReadonlyMap<string, CheckObservation>
): boolean {
	return (
		plan.checks.some((check) => check.browser && !satisfied.has(check.id)) ||
		Boolean(plan.setup?.some((check) => check.browser))
	);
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
		detail = plan.reason
	): CheckOutcome => ({
		status,
		mode: plan.mode,
		base: candidate.base,
		testedCommit: candidate.commit,
		workerRssBytes: process.memoryUsage().rss,
		tree: candidate.tree,
		checks,
		detail,
		elapsedMs: Math.round(performance.now() - started)
	});
}

async function runPlan(
	{ plan, satisfied }: { plan: CheckPlan; satisfied: ReadonlyMap<string, CheckObservation> },
	snapshot: CheckSnapshot,
	cache: SharedCheckCache,
	observed: CheckObservation[]
): Promise<string | undefined> {
	// GitHub Actions provisions the locked browser on its isolated runner before starting checks.
	const provisionChromium =
		snapshot.env.GITHUB_ACTIONS !== 'true' && hasPendingBrowserWork(plan, satisfied);
	const checkSnapshot = provisionChromium
		? {
				...snapshot,
				env: {
					...snapshot.env,
					PLAYWRIGHT_BROWSERS_PATH: join(snapshot.queue.home, 'playwright-browsers')
				}
			}
		: snapshot;
	const setup = [
		...(existsSync(join(snapshot.directory, 'bun.lock')) ? [installCheckDependencies] : []),
		...(provisionChromium ? [installCheckChromium] : []),
		...(plan.setup ?? [])
	];
	for (const check of setup) {
		const result = await runCheck(checkSnapshot, check);
		snapshot.signal.throwIfAborted();
		if (result.status !== 'passed') return `${check.id} ${result.status}. Log: ${result.log.path}`;
		checkGit(snapshot.directory, ['diff', '--quiet', 'HEAD', '--']);
	}
	try {
		return await runChecks({ checks: plan.checks, satisfied }, checkSnapshot, cache, observed);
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
): Promise<string | undefined> {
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
			...(result.shardLogs ? { shardLogs: result.shardLogs } : {})
		});
		if (result.status !== 'passed') return `${check.id} ${result.status}. Log: ${result.log.path}`;
		checkGit(snapshot.directory, ['diff', '--quiet', 'HEAD', '--']);
		cache.save(check);
	}
}
