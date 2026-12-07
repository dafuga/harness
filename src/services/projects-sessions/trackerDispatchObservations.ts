// @harness-uid u_4rnjtzp6cn
import type { TrackerDispatchRepository } from '../../repositories/projects-sessions/TrackerDispatchRepository';
import type {
	TrackerDispatchResult,
	TrackerRunReceipt
} from '../agents-providers/TrackerDispatcherService';
import { liveOverdueSuffix } from '../agents-providers/tracker-dispatcher-service/runMonitor';
import type { TrackerDispatchReconciliation } from './trackerDispatchObservations.types';
import { attemptKey } from '../agents-providers/tracker-dispatcher-service/launchEligibility';
import { launchStartupGrace } from '../agents-providers/tracker-dispatcher-service/runClaim';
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
		await failures.isolate(attempt, () => reconcileWithinBudget(context, run, signal));
	}
	return queued;
}

/** Per-run share of the 120 s tick: one slow host reading waits for the next tick, not the rest. */
const runObservationBudget = 15_000;

async function reconcileWithinBudget(
	context: TrackerDispatchReconciliation,
	run: TrackerRunReceipt,
	signal: AbortSignal
) {
	const deadline = new AbortController();
	let timer: ReturnType<typeof setTimeout> | undefined;
	const expired = new Promise<false>((resolve) => {
		timer = setTimeout(() => {
			resolve(false);
			deadline.abort(new Error('host observation budget expired'));
		}, runObservationBudget);
	});
	try {
		const runSignal = AbortSignal.any([signal, deadline.signal]);
		const done = await Promise.race([reconcileRun(context, run, runSignal), expired]);
		signal.throwIfAborted();
		if (!done)
			context.waits.set(run.item_id, {
				token: run.auto_token,
				reason: `host observation took longer than ${runObservationBudget / 1000} s; retrying next tick`
			});
		return done;
	} finally {
		clearTimeout(timer);
	}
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
	runner: TrackerDispatchRunner,
	signal: AbortSignal
): Promise<void> {
	if (!runner.legacySession && !runner.confirmLegacyNeverStarted) return;
	for (const run of repository.legacyRuns()) {
		signal.throwIfAborted();
		if (run.state === 'queued') {
			const absent = await runner.confirmLegacyNeverStarted?.(run, signal).catch(() => false);
			signal.throwIfAborted();
			if (absent) repository.retireLegacy(run);
			continue;
		}
		const session = runner.legacySession?.(run);
		if (session) repository.adoptLegacy(run, session);
	}
}
