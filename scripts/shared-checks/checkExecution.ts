// @harness-uid u_sbz3zzk4fx
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ResourceQueueService } from '../../src/services/execution-runtimes/ResourceQueueService';
import { SharedCheckCache } from './checkCache';
import { runBatchedChecks } from './checkBatching';
import { checkGit, inCheckWorktree } from './checkGit';
import { runCheck } from './checkInvocation';
import { withSharedCheckLease } from './checkLease';
import { checkPlan, installCheckChromium, installCheckDependencies } from './checkPlanning';
import type { CheckQueue } from './checkQueue';
import type { CheckExecutionOptions, CheckOutcome, CheckSnapshot } from './checkExecution.types';
import { existingProof, refreshSharedProof } from './checkProof';
import { candidateOutcome, earlyOutcome } from './checkOutcome';
import { checkNeedsHeavyLane, hasPendingBrowserWork } from './checkScheduling';
import { withMacHeavyTestLane } from '../../src/utils/execution-runtimes/withMacHeavyTestLane';
import { rustPreflight } from './checkToolchain';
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
	const result = await executePlannedCandidate(queue, candidate, plan, { signal });
	return { ...result, elapsedMs: Math.round(performance.now() - started) };
}

export async function executePlannedCandidate(
	queue: CheckQueue,
	candidate: CandidateTree,
	plan: CheckPlan,
	options: CheckExecutionOptions
): Promise<CheckOutcome> {
	const { readOnly, signal } = options;
	const finish = candidateOutcome(candidate, plan, performance.now());
	if (plan.mode === 'invalid') return finish('failed', []);
	const cache = new SharedCheckCache(queue, candidate, readOnly ? null : undefined);
	const satisfied = readOnly ? new Map() : existingProof(cache, candidate, plan);
	if (readOnly) refreshSharedProof(cache, plan.checks, satisfied);

	if (satisfied.size === plan.checks.length) return finish('passed', [...satisfied.values()]);
	const early = earlyOutcome({ plan, satisfied, cache }, options, finish);
	if (early) return early;
	return await withSharedCheckLease(candidate, cache.remote, signal, async (leaseSignal) => {
		refreshSharedProof(cache, plan.checks, satisfied);
		if (satisfied.size === plan.checks.length) return finish('passed', [...satisfied.values()]);
		const { status, detail, observed } = await runCandidateChecks(
			{ queue, candidate, plan, cache },
			satisfied,
			leaseSignal
		);
		return finish(status, observed, detail ?? plan.reason);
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

async function runCandidateChecks(
	{ queue, candidate, plan, cache }: CandidateRun,
	satisfied: ReadonlyMap<string, CheckObservation>,
	signal: AbortSignal
) {
	const observed: CheckObservation[] = [];
	const resources = new ResourceQueueService();
	try {
		const outcome = await withMacHeavyTestLane(
			{
				enabled: checkNeedsHeavyLane(plan),
				signal
			},
			async (env, beforeStart) => {
				await beforeStart();
				return await inCheckWorktree(candidate, queue.home, async (directory) => {
					const blocked = rustPreflight(directory, env);
					if (blocked) return { status: 'blocked' as const, detail: blocked };
					const failed = await runPlan(
						{ plan, satisfied },
						{ candidate, directory, queue, signal, env, resources, beforeStart },
						cache,
						observed
					);
					return { status: failed ? ('failed' as const) : ('passed' as const), detail: failed };
				});
			}
		);
		return { ...outcome, observed };
	} finally {
		resources.close();
	}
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
	let failed: string | undefined;
	try {
		failed = await runBatchedChecks(
			{ checks: plan.checks, satisfied },
			checkSnapshot,
			cache,
			observed
		);
		return failed;
	} finally {
		const executed = new Set(
			observed.filter(({ source }) => source === 'executed').map(({ id }) => id)
		);
		cache.publish(plan.checks.filter((check) => executed.has(check.id) && cache.source(check)));
		if (
			!failed &&
			observed.length === plan.checks.length &&
			(plan.mode === 'focused' || plan.mode === 'release')
		)
			cache.publishCandidateReceipt(plan.mode);
	}
}
