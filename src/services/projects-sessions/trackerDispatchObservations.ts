// @harness-uid u_4rnjtzp6cn
import type { TrackerDispatchRepository } from '../../repositories/projects-sessions/TrackerDispatchRepository';
import type {
	TrackerDispatchResult,
	TrackerDispatcherService,
	TrackerRunReceipt
} from '../agents-providers/TrackerDispatcherService';
import { liveOverdueSuffix } from '../agents-providers/tracker-dispatcher-service/runMonitor';
import { TrackerDispatchQueue } from './trackerDispatchQueue';
import { serveQueue } from './trackerDispatchLanes';
import type { TrackerDispatchReconciliation } from './trackerDispatchObservations.types';
import { attemptKey } from '../agents-providers/tracker-dispatcher-service/launchEligibility';
import { launchStartupGrace } from '../agents-providers/tracker-dispatcher-service/runClaim';
import type { TrackerDispatchSchedulerOptions } from './TrackerDispatchSchedulerService.types';

export function schedulerWaits(
	waits: ReadonlyMap<string, { token: string; reason: string }>,
	limit: number
) {
	const entries = [...waits].slice(0, limit);
	return {
		waiting_on: entries[0]?.[1].reason ?? null,
		waiting: Object.fromEntries(entries.map(([id, { reason }]) => [id, reason])),
		waiting_tokens: Object.fromEntries(entries.map(([id, { token }]) => [id, token]))
	};
}

/** Record what the host says about each reserved run; one unreadable run leaves the rest alone. */
export async function reconcileManagedRuns(
	context: TrackerDispatchReconciliation,
	signal: AbortSignal
): Promise<TrackerRunReceipt[]> {
	const { repository, waits, failures } = context;
	const queued: TrackerRunReceipt[] = [];
	for (const run of repository.managedRuns()) {
		signal.throwIfAborted();
		if (run.state === 'queued' && run.dispatch_at === undefined) {
			queued.push(run);
			continue;
		}
		const attempt = { id: run.item_id, token: run.auto_token, waits, signal };
		await failures.isolate(attempt, (lifetime) => reconcileRun(context, run, lifetime));
	}
	return queued;
}

async function reconcileRun(
	{ dispatcher, options, waits }: TrackerDispatchReconciliation,
	run: TrackerRunReceipt,
	signal: AbortSignal
) {
	const event = await observeReservedRun(run, options, signal);
	signal.throwIfAborted();
	if (event) {
		const result = await dispatcher.record(run.item_id, run, event);
		signal.throwIfAborted();
		reportOverdue(run, result, options);
	} else if (run.state === 'queued' && !waits.has(run.item_id))
		waits.set(run.item_id, {
			token: run.auto_token,
			reason: 'waiting for host startup evidence'
		});
	return true;
}

function reportOverdue(
	run: TrackerRunReceipt,
	result: TrackerDispatchResult,
	{ runner }: TrackerDispatchSchedulerOptions
) {
	if (result.status === 'held' && result.reason.endsWith(liveOverdueSuffix))
		runner.overdue?.(run, result.reason);
}

async function observeReservedRun(
	run: TrackerRunReceipt,
	options: TrackerDispatchSchedulerOptions,
	signal: AbortSignal
) {
	const event = await options.runner.observe(run, attemptKey(run), signal);
	signal.throwIfAborted();
	return event ?? (await expiredStartEvent(run, options, signal));
}

async function expiredStartEvent(
	run: TrackerRunReceipt,
	{ runner, policy }: TrackerDispatchSchedulerOptions,
	signal: AbortSignal
) {
	if (run.state !== 'queued' || run.dispatch_at === undefined) return undefined;
	const now = policy ? policy.now() : Date.now();
	if (now - run.dispatch_at < launchStartupGrace) return undefined;
	const confirmed = await runner.confirmNeverStarted?.(run, signal);
	signal.throwIfAborted();
	return confirmed ? ({ type: 'never-started' } as const) : undefined;
}

export async function reconcileLegacyRuns(
	repository: TrackerDispatchRepository,
	{
		runner,
		waits,
		failures
	}: Pick<TrackerDispatchReconciliation, 'waits' | 'failures'> &
		Pick<TrackerDispatchSchedulerOptions, 'runner'>,
	signal: AbortSignal
): Promise<void> {
	if (!runner.legacySession && !runner.confirmLegacyNeverStarted) return;
	for (const run of repository.legacyRuns()) {
		signal.throwIfAborted();
		const attempt = { id: run.item_id, token: run.auto_token, waits, signal };
		await failures.isolate(attempt, async (lifetime) => {
			if (run.state === 'queued') {
				const absent = await runner.confirmLegacyNeverStarted?.(run, lifetime);
				lifetime.throwIfAborted();
				if (absent) repository.retireLegacy(run);
			} else {
				const session = runner.legacySession?.(run);
				if (session) repository.adoptLegacy(run, session);
			}
		});
	}
}

export async function pollTrackerDispatch(
	context: TrackerDispatchReconciliation,
	signal: AbortSignal
) {
	const { repository, dispatcher, options, waits, failures } = context;
	waits.clear();
	await options.runner.refresh?.(signal, repository.managedRuns());
	signal.throwIfAborted();
	await reconcileLegacyRuns(repository, { runner: options.runner, waits, failures }, signal);
	signal.throwIfAborted();
	const queued = await reconcileManagedRuns(context, signal);
	await creditHumanRedos(repository, dispatcher, signal);
	signal.throwIfAborted();
	const queue = new TrackerDispatchQueue(repository, dispatcher, options, waits);
	const candidates = repository.candidates();
	await serveQueue(queue, { candidates, queued }, { failures, waits, signal });
	signal.throwIfAborted();
}

async function creditHumanRedos(
	repository: TrackerDispatchRepository,
	dispatcher: TrackerDispatcherService,
	signal: AbortSignal
) {
	for (const [itemId, runIds] of repository.humanRedoCandidates()) {
		signal.throwIfAborted();
		await dispatcher.creditHumanRedo(itemId, runIds);
	}
}
