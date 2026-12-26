// @harness-uid u_4rnjtzp6cn
import type { TrackerDispatchRepository } from '../../repositories/projects-sessions/TrackerDispatchRepository';
import type {
	TrackerDispatchResult,
	TrackerRunReceipt
} from '../agents-providers/TrackerDispatcherService';
import { liveOverdueSuffix } from '../agents-providers/tracker-dispatcher-service/runMonitor';
import type { TrackerDispatchReconciliation } from './trackerDispatchObservations.types';
import { TrackerDispatchFailures } from './trackerDispatchFailures';
import { attemptKey } from '../agents-providers/tracker-dispatcher-service/launchEligibility';
import {
	launchStartupGrace,
	launchStartupWarningAfter
} from '../agents-providers/tracker-dispatcher-service/runClaim';
import type {
	TrackerDispatchRunner,
	TrackerDispatchSchedulerOptions
} from './TrackerDispatchSchedulerService.types';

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
	signal: AbortSignal,
	inspected?: ReadonlySet<number>
): Promise<TrackerRunReceipt[]> {
	const { repository, waits, failures } = context;
	const queued: TrackerRunReceipt[] = [];
	for (const run of repository.managedRuns()) {
		// A newly answered block needs fresh session evidence before we can reopen it.
		if (run.outcome === 'blocked' && inspected && !inspected.has(run.id)) continue;
		signal.throwIfAborted();
		const attempt = { id: run.item_id, token: run.auto_token, waits, signal };
		await failures.isolate(attempt, async (lifetime) => {
			if (run.state !== 'queued' || run.dispatch_at !== undefined)
				return reconcileRun(context, run, lifetime);
			// Retire superseded retries before manual work can occupy this tick's only start.
			if (repository.readSnapshot(run.item_id).item?.launch?.token === run.auto_token)
				queued.push(run);
			else await context.dispatcher.record(run.item_id, run, { type: 'never-started' });
			return true;
		});
	}
	return queued;
}

async function reconcileRun(
	{ repository, dispatcher, options, waits }: TrackerDispatchReconciliation,
	run: TrackerRunReceipt,
	signal: AbortSignal
) {
	const event = await observeReservedRun(run, { repository, options }, signal);
	signal.throwIfAborted();
	if (event) {
		const result = await dispatcher.record(run.item_id, run, event);
		signal.throwIfAborted();
		reportOverdue(run, result, options);
	} else if (run.state === 'queued' && run.dispatch_at !== undefined) {
		if (!waits.has(run.item_id))
			waits.set(run.item_id, {
				token: run.auto_token,
				reason: 'waiting for host startup evidence'
			});
		await recordStartupProgress(run, dispatcher, options, signal);
	}
	return true;
}

/**
 * Persist the no-evidence phase on the receipt (and warn once before expiry).
 * Skips the dispatcher call while the recorded phase already says the same thing.
 */
async function recordStartupProgress(
	run: TrackerRunReceipt,
	dispatcher: TrackerDispatchReconciliation['dispatcher'],
	{ policy }: TrackerDispatchSchedulerOptions,
	signal: AbortSignal
) {
	const now = policy ? policy.now() : Date.now();
	const dispatchedAt = run.dispatch_at ?? now;
	const stalled = now - dispatchedAt >= launchStartupWarningAfter;
	if (run.startup_phase === 'startup-stalled') return;
	if (
		!stalled &&
		(run.startup_phase === 'awaiting-evidence' || run.startup_phase === 'startup-failed')
	)
		return;
	await dispatcher.record(run.item_id, run, { type: 'startup-progress' });
	signal.throwIfAborted();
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
	{
		repository,
		options
	}: { repository: TrackerDispatchRepository; options: TrackerDispatchSchedulerOptions },
	signal: AbortSignal
) {
	const event = await options.runner.observe(run, attemptKey(run), signal);
	signal.throwIfAborted();
	if (event) return event;
	if (await confirmedMissingRun(run, options.runner, signal))
		return { type: 'monitor', session: 'lost' } as const;
	return expiredStartEvent(run, { repository, options }, signal);
}

/** A running attempt can lose its entire directory. Missing inventory alone proves nothing. */
export async function confirmedMissingRun(
	run: TrackerRunReceipt,
	runner: TrackerDispatchRunner,
	signal: AbortSignal,
	{ forStop = false }: { forStop?: boolean } = {}
) {
	if (!canConfirmMissingRun(run, forStop)) return false;
	const absent = await runner.confirmNeverStarted?.(run, signal);
	signal.throwIfAborted();
	return absent === true;
}

function canConfirmMissingRun(run: TrackerRunReceipt, forStop: boolean) {
	if (!run.tmux) return false;
	if (!forStop) return run.state === 'running' && !run.host_session_id && Boolean(run.session_id);
	const stoppable =
		run.state !== 'queued' && (run.state !== 'finished' || run.outcome === 'blocked');
	return stoppable && Boolean(run.session_id ?? run.host_session_id);
}

async function expiredStartEvent(
	run: TrackerRunReceipt,
	{
		repository,
		options: { runner, policy }
	}: { repository: TrackerDispatchRepository; options: TrackerDispatchSchedulerOptions },
	signal: AbortSignal
) {
	if (run.state !== 'queued' || run.dispatch_at === undefined) return undefined;
	const item = repository.readSnapshot(run.item_id).item;
	const superseded = item?.launch?.token !== run.auto_token;
	const now = policy ? policy.now() : Date.now();
	if (!superseded && now - run.dispatch_at < launchStartupGrace) return undefined;
	const confirmed = await runner.confirmNeverStarted?.(run, signal);
	signal.throwIfAborted();
	return confirmed ? ({ type: 'never-started' } as const) : undefined;
}

export async function reconcileLegacyRuns(
	repository: TrackerDispatchRepository,
	target:
		| TrackerDispatchRunner
		| (Pick<TrackerDispatchReconciliation, 'waits' | 'failures'> &
				Pick<TrackerDispatchSchedulerOptions, 'runner'>),
	signal: AbortSignal
): Promise<void> {
	const runner = 'runner' in target ? target.runner : target;
	if (!runner.legacySession && !runner.confirmLegacyNeverStarted) return;
	const waits = 'waits' in target ? target.waits : new Map();
	const failures =
		'failures' in target
			? target.failures
			: new TrackerDispatchFailures(
					(line) => console.error(line),
					() => repository.rollbackInterruptedWrite()
				);
	for (const run of repository.legacyRuns()) {
		signal.throwIfAborted();
		const attempt = { id: run.item_id, token: run.auto_token, waits, signal };
		await failures.isolate(attempt, (lifetime) =>
			reconcileLegacyRun({ repository, runner }, run, lifetime, !('failures' in target))
		);
	}
}

async function reconcileLegacyRun(
	{ repository, runner }: { repository: TrackerDispatchRepository; runner: TrackerDispatchRunner },
	run: TrackerRunReceipt,
	signal: AbortSignal,
	swallowConfirmError = false
) {
	if (run.state === 'queued') {
		const confirm = runner.confirmLegacyNeverStarted?.(run, signal);
		const absent = swallowConfirmError ? await confirm?.catch(() => false) : await confirm;
		signal.throwIfAborted();
		if (absent) repository.retireLegacy(run);
		return;
	}
	const session = runner.legacySession?.(run);
	if (session) repository.adoptLegacy(run, session);
}
