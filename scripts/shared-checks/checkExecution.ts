// @harness-uid u_sbz3zzk4fx
import { ResourceQueueService } from '../../src/services/execution-runtimes/ResourceQueueService';
import { checkKey, SharedCheckCache } from './checkCache';
import { runBatchedChecks } from './checkBatching';
import { finalizeCandidateOutcome } from './checkDefaultBranchFailure';
import { routeNucCandidate } from './checkNucPublisher';
import { currentCheckPlacement, nucEnabled } from './checkPrimaryDispatch';
import { inCheckWorktree } from './checkGit';
import { withSharedCheckLease } from './checkLease';
import { checkPlan } from './checkPlanning';
import { partialSharedPlan } from './checkSharedPlan';
import { gateFocusedObservations } from './checkReleaseJoin';
import { releaseClaims } from './checkReleaseClaims';
import { runReleaseShards } from './checkReleaseShards';
import { hasPendingBrowserWork, prepareSnapshot } from './checkSnapshot';
import type { CheckQueue } from './checkQueue';
import type { CheckFailure, CheckOutcome, CheckSnapshot } from './checkExecution.types';
import { existingProof, refreshSharedProof } from './checkProof';
import {
	isDedicatedRunner,
	nucSelection,
	allowsE2e,
	checkNeedsHeavyLane,
	candidateOutcome
} from './checkScheduling';
import {
	testFactoryPlacement,
	candidateTestFactoryChecks,
	isTestFactoryCheck
} from './checkTestFactory';
import { withMacHeavyTestLane } from '../../src/utils/execution-runtimes/withMacHeavyTestLane';
import type { CandidateTree, CheckObservation, CheckPlan, CandidateRun } from './sharedCheck.types';

// The worker holds the queue latch and a lease, so load pressure may delay a start but not pin it.
const workerLoadWaitCapMs = 10 * 60_000;

/** Admit a second snapshot only with room for two minimum reservations plus session headroom. */
export async function candidateSlots(): Promise<number> {
	if (process.env.GITHUB_ACTIONS === 'true' || process.env.HARNESS_RESOURCE_LEASE) return 1;
	const resources = new ResourceQueueService();
	try {
		const sample = await resources.snapshot();
		return sample.status === 'available' &&
			sample.memoryPressure === 'normal' &&
			sample.cpuAvailableCores >= 6 &&
			sample.memoryAvailableBytes >= 12 * 1024 ** 3
			? 2
			: 1;
	} catch {
		return 1;
	} finally {
		resources.close();
	}
}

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
	if (
		!plan.parts &&
		(plan.mode === 'focused' || plan.mode === 'release') &&
		// Old or CI-produced candidate receipts can omit live TestFactory checks.
		!plan.checks.some((check) => isTestFactoryCheck(check) && !satisfied.has(check.id)) &&
		cache.hasCandidateReceipt(plan.mode)
	) {
		return finish(
			'passed',
			plan.checks.map((check) => ({
				id: check.id,
				key: checkKey(check),
				source: 'shared-cache' as const
			}))
		);
	}
	if (plan.mode === 'unknown') {
		return finish(
			'blocked',
			[...satisfied.values()],
			`${plan.reason} Include this candidate in the combined release check.`
		);
	}
	if (!plan.parts && !candidate.share && cache.remote === 'origin' && nucEnabled(queue.home)) {
		const hostGate = candidateHostGate(plan);
		const proof =
			hostGate && (await routeNucCandidate({ queue, candidate, plan, hostGate }, signal));
		if (proof) return finish('passed', proof.checks, proof.detail);
	}
	if (!allowsE2e() && hasPendingBrowserWork(plan, satisfied)) {
		return {
			...finish(
				'blocked',
				[...satisfied.values()],
				'This batch needs automated E2E or a full check. Submit the exact candidates on harbor-mbp-2.'
			),
			requiredHost: 'harbor-mbp-2',
			contextKind: 'host-routing'
		};
	}
	// Claims already keep two computers from running the same part of a shared release.
	const leaseRemote = candidate.share ? undefined : cache.remote;
	return await withSharedCheckLease(candidate, leaseRemote, signal, async (leaseSignal) => {
		refreshSharedProof(cache, plan.checks, satisfied);
		if (satisfied.size === plan.checks.length) return finish('passed', [...satisfied.values()]);
		const { failed, observed } = await runCandidateChecks(
			{ queue, candidate, plan, cache },
			satisfied,
			leaseSignal
		);
		const outcome = finish(failed ? 'failed' : 'passed', observed, failed?.detail, failed?.kind);
		return finalizeCandidateOutcome(
			{ queue, candidate, plan, failed, signal: leaseSignal },
			outcome
		);
	});
}

async function loadCandidatePlan(
	queue: CheckQueue,
	candidate: CandidateTree,
	release: boolean,
	signal: AbortSignal
): Promise<CheckPlan> {
	const saved = release ? undefined : queue.plan(candidate);
	const previous =
		saved?.importsChecked &&
		!saved.checks.some(isTestFactoryCheck) &&
		!candidateTestFactoryChecks(candidate).length
			? saved
			: undefined;
	const full = previous ?? (await checkPlan(candidate, release));
	signal.throwIfAborted();
	if (!previous && full.mode === 'focused') queue.storePlan(candidate, full);
	return partialSharedPlan(full, candidate);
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
			{ enabled: checkNeedsHeavyLane(plan), signal, loadWaitCapMs: workerLoadWaitCapMs },
			async (env, beforeStart) => {
				await beforeStart();
				const base = { candidate, queue, signal, env, resources, beforeStart };
				if (plan.mode === 'release' || candidate.share || candidate.parts)
					return await runShardedPlan({ plan, satisfied }, base, cache, observed);
				return await inCheckWorktree(candidate, queue.home, (directory) =>
					runPlan({ plan, satisfied }, { ...base, directory }, cache, observed)
				);
			}
		);
		return { failed, observed };
	} finally {
		resources.close();
	}
}

// Shards share one machine, so each takes at most two workers and setup runs one shard at a time.
async function runShardedPlan(
	{ plan, satisfied }: { plan: CheckPlan; satisfied: ReadonlyMap<string, CheckObservation> },
	base: Omit<CheckSnapshot, 'directory'>,
	cache: SharedCheckCache,
	observed: CheckObservation[]
) {
	const env = { HARNESS_SHARED_CHECK_MAX_WORKERS: '2', ...base.env };
	let turn = Promise.resolve();
	const failed = await runReleaseShards({
		plan,
		satisfied,
		signal: base.signal,
		cache,
		observed,
		...(base.candidate.share && {
			claims: releaseClaims(base.candidate, () => base.resources.snapshot())
		}),
		open: (checks, run) =>
			inCheckWorktree(base.candidate, base.queue.home, async (directory) => {
				const setup = turn.then(() =>
					prepareSnapshot({ ...plan, checks }, satisfied, { ...base, env, directory })
				);
				turn = setup.then(
					() => undefined,
					() => undefined
				);
				const prepared = await setup;
				if (prepared.failed) throw new Error(prepared.failed.detail);
				await run(prepared.snapshot);
			})
	});
	publishChecks(cache, plan, observed, failed);
	return failed;
}

async function runPlan(
	{ plan, satisfied }: { plan: CheckPlan; satisfied: ReadonlyMap<string, CheckObservation> },
	snapshot: CheckSnapshot,
	cache: SharedCheckCache,
	observed: CheckObservation[]
): Promise<CheckFailure | undefined> {
	const prepared = await prepareSnapshot(plan, satisfied, snapshot);
	if (prepared.failed) return prepared.failed;
	let failed: CheckFailure | undefined;
	try {
		const run = { checks: plan.checks, satisfied };
		failed =
			(await runBatchedChecks(run, prepared.snapshot, cache, observed)) ??
			(await gateFocusedObservations(plan.checks, observed));
		return failed;
	} finally {
		publishChecks(cache, plan, observed, failed);
	}
}
function publishChecks(
	cache: SharedCheckCache,
	plan: CheckPlan,
	observed: CheckObservation[],
	failed?: CheckFailure
) {
	const executed = new Set(
		observed.filter(({ source }) => source === 'executed').map(({ id }) => id)
	);
	cache.publish(plan.checks.filter((check) => executed.has(check.id) && cache.source(check)));
	if (
		!failed &&
		!plan.parts &&
		observed.length === plan.checks.length &&
		(plan.mode === 'focused' || plan.mode === 'release')
	)
		cache.publishCandidateReceipt(plan.mode);
}

// Keep mixed evidence private until the dispatcher validates the final lease and base.
export async function completeNucPlan(
	input: Omit<CandidateRun, 'cache'>,
	linux: CheckObservation[],
	signal: AbortSignal
) {
	const { queue, candidate, plan } = input;
	const cache = new SharedCheckCache(queue, candidate, '');
	const known = new Map(linux.map((step) => [step.id, step]));
	const { failed, observed } = await runCandidateChecks({ ...input, cache }, known, signal);
	signal.throwIfAborted();
	if (failed || observed.length !== plan.checks.length) return undefined;
	const byId = new Map(observed.map((step) => [step.id, step]));
	for (const check of plan.checks) {
		const step = byId.get(check.id);
		if (step?.source !== 'executed' || step.key !== (known.get(check.id)?.key ?? checkKey(check)))
			return undefined;
	}
	return plan.checks.map((check) => byId.get(check.id)!);
}

// A partial receipt runs all remaining checks locally. Never leave a browser step
// on a primary publisher, even if the original cache had a prior observation.
export function candidateHostGate(plan: CheckPlan) {
	const selected = nucSelection(plan);
	if (!selected) return undefined;
	const local = isDedicatedRunner() ? 'harbor-mbp-2' : 'daniel-primary-mbp';
	if (
		local !== 'harbor-mbp-2' &&
		(plan.setup?.some((step) => step.browser) ||
			plan.checks.some((step) => step.browser && !selected.checks.includes(step)))
	)
		return undefined;
	const memory = selected.checks.reduce(
		(peak, step) => Math.max(peak, step.e2eContainer?.memoryMiB ?? 2048),
		0
	);
	return testFactoryPlacement(selected, local, currentCheckPlacement(memory));
}
