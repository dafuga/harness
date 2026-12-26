// @harness-uid u_4rnjtzp6cn
import { trackerItemError } from '../../utils/projects-sessions/trackerItemError';
import type { TrackerDispatchRepository } from '../../repositories/projects-sessions/TrackerDispatchRepository';
import type { TrackerRunReceipt } from '../agents-providers/TrackerDispatcherService.types';
import type { TrackerDispatcherService } from '../agents-providers/TrackerDispatcherService';
import { automaticEnabled } from '../agents-providers/tracker-dispatcher-service/launchEligibility';
import {
	confirmedMissingRun,
	reconcileManagedRuns,
	reconcileLegacyRuns,
	schedulerWaits
} from './trackerDispatchObservations';
import type { TrackerDispatchSchedulerOptions } from './TrackerDispatchSchedulerService.types';
import { TrackerDispatchQueue } from './trackerDispatchQueue';
import { TrackerDispatchFailures } from './trackerDispatchFailures';
import { serveQueue } from './trackerDispatchLanes';
import { trackerFailureCause } from '../../utils/projects-sessions/trackerFailureCause';

const tickTimeout = 120_000;
const tickTimeoutMessage = 'dispatch tick timed out';

/** Reconcile committed attempts before reserving new work for the node. */
export class TrackerDispatchSchedulerService {
	private currentTick?: Promise<void>;
	private stopping = false;
	private readonly waits = new Map<string, { token: string; reason: string }>();
	private lastTickAt: string | null = null;
	private lastError: string | null = null;
	private readonly failures = new TrackerDispatchFailures((line) => console.error(line));
	constructor(
		private readonly repository: TrackerDispatchRepository,
		private readonly dispatcher: TrackerDispatcherService,
		private readonly options: TrackerDispatchSchedulerOptions
	) {}

	status(minimumAge?: number) {
		return {
			enabled: this.options.policy ? automaticEnabled(this.options.policy) : true,
			stuck: this.repository.stuckRequests(minimumAge).map(({ flagged, ...item }) => ({
				...item,
				computer: item.computer ?? 'box',
				reason: flagged
					? 'waiting on Daniel (flagged)'
					: (this.waits.get(item.id)?.reason ?? 'ready but has not started')
			}))
		};
	}

	runnerStatus(limit = 100) {
		return {
			enabled: this.options.policy?.enabled !== false,
			last_tick_at: this.lastTickAt,
			automatic_enabled: this.options.policy ? automaticEnabled(this.options.policy) : true,
			capacity: this.lastTickAt ? (this.options.runner.capacity?.() ?? null) : null,
			last_error: this.lastError,
			...schedulerWaits(this.waits, limit)
		};
	}

	async stop(reference: string, signal: AbortSignal) {
		if (this.stopping) throw trackerItemError('another stop is in progress', 409);
		this.stopping = true;
		try {
			await this.currentTick?.catch(() => undefined);
			signal.throwIfAborted();
			const { item, run, missing } = await this.repository.launches.stopTarget(reference, (run) =>
				confirmedMissingRun(run, this.options.runner, signal, { forStop: true })
			);
			if (run && (run.state !== 'finished' || run.outcome === 'blocked')) {
				const reserved = hasReservation(run);
				if (reserved && !missing && !(await this.options.runner.stop?.(run, signal)))
					throw trackerItemError(
						`Run #${run.id} is opted out; Tracker could not confirm its session stopped`,
						409
					);
				this.repository.launches.finishStoppedRun(run);
			}
			return item;
		} finally {
			this.stopping = false;
		}
	}

	async tick(signal: AbortSignal): Promise<void> {
		if (signal.aborted || this.stopping || this.currentTick) return;
		const watchdog = dispatchWatchdog(signal, (lifetime) => this.poll(lifetime));
		this.currentTick = watchdog.poll;
		try {
			await this.currentTick;
		} catch (failure) {
			if (watchdog.timedOut()) throw this.recordTimeout(failure);
			if (!signal.aborted) this.lastError = `dispatch tick failed: ${trackerFailureCause(failure)}`;
			throw failure;
		} finally {
			try {
				if (this.repository.rollbackInterruptedWrite())
					console.error('tracker: rolled back an open SQLite transaction after dispatch');
			} finally {
				this.currentTick = undefined;
			}
		}
	}

	private recordTimeout(failure: unknown) {
		const item = this.failures.timedOut();
		this.lastError = tickTimeoutMessage;
		if (item) console.error(`tracker: ${tickTimeoutMessage} while dispatching item ${item}`);
		return failure;
	}

	private async poll(signal: AbortSignal): Promise<void> {
		const { repository, dispatcher, options, waits, failures } = this;
		const nextWaits = new Map<string, { token: string; reason: string }>();
		const inventory = repository.managedRuns();
		await options.runner.refresh?.(signal, inventory);
		signal.throwIfAborted();
		await reconcileLegacyRuns(repository, options.runner, signal);
		signal.throwIfAborted();
		const queued = await reconcileManagedRuns(
			{ repository, dispatcher, options, waits: nextWaits, failures },
			signal,
			new Set(inventory.map((run) => run.id))
		);
		await creditHumanRedos(repository, dispatcher, signal);
		signal.throwIfAborted();
		const queue = new TrackerDispatchQueue(repository, dispatcher, options, nextWaits, waits);
		const candidates = repository.candidates();
		try {
			await serveQueue(queue, { candidates, queued }, { failures, waits: nextWaits, signal });
		} finally {
			mergeRetainedWaits(waits, nextWaits, candidates, queued);
		}
		signal.throwIfAborted();
		this.lastTickAt = new Date((this.options.policy?.now ?? Date.now)()).toISOString();
		this.lastError = null;
	}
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

function dispatchWatchdog(signal: AbortSignal, poll: (signal: AbortSignal) => Promise<void>) {
	const deadline = new AbortController();
	const lifetime = AbortSignal.any([signal, deadline.signal]);
	const timer = setTimeout(() => deadline.abort(new Error(tickTimeoutMessage)), tickTimeout);
	let cancel!: () => void;
	const aborted = new Promise<never>((_, reject) => {
		cancel = () => reject(lifetime.reason);
		lifetime.addEventListener('abort', cancel, { once: true });
	});
	const completed = Promise.race([poll(lifetime), aborted]).finally(() => {
		clearTimeout(timer);
		lifetime.removeEventListener('abort', cancel);
	});
	return { poll: completed, timedOut: () => deadline.signal.aborted };
}

function hasReservation(run: TrackerRunReceipt) {
	return run.dispatch_at !== undefined || run.started_at !== null;
}

function mergeRetainedWaits(
	waits: Map<string, { token: string; reason: string }>,
	nextWaits: Map<string, { token: string; reason: string }>,
	candidates: readonly { id: string; auto: string | null }[],
	queued: readonly TrackerRunReceipt[]
) {
	const activeTokens = new Map<string, string>();
	for (const candidate of candidates)
		if (candidate.auto) activeTokens.set(candidate.id, candidate.auto);
	for (const run of queued) activeTokens.set(run.item_id, run.auto_token);
	for (const [id, prior] of waits) {
		if (!nextWaits.has(id) && activeTokens.get(id) === prior.token) nextWaits.set(id, prior);
	}
	waits.clear();
	for (const [id, entry] of nextWaits) waits.set(id, entry);
}
