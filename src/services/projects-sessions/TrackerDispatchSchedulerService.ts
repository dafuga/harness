// @harness-uid u_4rnjtzp6cn
import { trackerItemError } from '../../utils/projects-sessions/trackerItemError';
import type { TrackerDispatchRepository } from '../../repositories/projects-sessions/TrackerDispatchRepository';
import type { TrackerDispatcherService } from '../agents-providers/TrackerDispatcherService';
import { automaticEnabled } from '../agents-providers/tracker-dispatcher-service/launchEligibility';
import { pollTrackerDispatch, schedulerWaits } from './trackerDispatchObservations';
import type { TrackerDispatchSchedulerOptions } from './TrackerDispatchSchedulerService.types';
import {
	boundedDispatch,
	dispatchHeartbeat,
	TrackerDispatchFailures
} from './trackerDispatchFailures';
import { trackerFailureCause } from '../../utils/projects-sessions/trackerFailureCause';

const tickTimeout = 120_000;
const tickTimeoutMessage = 'dispatch tick timed out';

/** Reconcile committed attempts before reserving new work for the node. */
export class TrackerDispatchSchedulerService {
	private currentTick?: Promise<void>;
	private stopping = false;
	private readonly waits = new Map<string, { token: string; reason: string }>();
	private lastError: string | null = null;
	readonly heartbeat = dispatchHeartbeat(() => (this.options.policy?.now ?? Date.now)());
	private readonly failures = new TrackerDispatchFailures(
		(line) => console.error(line),
		() => this.closeInterruptedWrite()
	);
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
			enabled: this.enabled(),
			...this.heartbeat.status(),
			automatic_enabled: this.options.policy ? automaticEnabled(this.options.policy) : true,
			capacity: this.heartbeat.completed() ? (this.options.runner.capacity?.() ?? null) : null,
			last_error: this.lastError,
			...schedulerWaits(this.waits, limit)
		};
	}

	enabled() {
		return this.options.policy?.enabled !== false;
	}

	async stop(reference: string, signal: AbortSignal) {
		if (this.stopping) throw trackerItemError('another stop is in progress', 409);
		this.stopping = true;
		try {
			await this.currentTick?.catch(() => undefined);
			signal.throwIfAborted();
			const { item, run } = this.repository.launches.stopTarget(reference);
			if (run && (run.state !== 'finished' || run.outcome === 'blocked')) {
				const reserved = run.dispatch_at !== undefined || run.started_at !== null;
				if (reserved && !(await this.options.runner.stop?.(run, signal)))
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
		const context = {
			repository: this.repository,
			dispatcher: this.dispatcher,
			options: this.options,
			waits: this.waits,
			failures: this.failures
		};
		const watchdog = boundedDispatch(signal, (lifetime) => pollTrackerDispatch(context, lifetime), {
			ms: tickTimeout,
			message: tickTimeoutMessage
		});
		this.currentTick = watchdog.completed;
		try {
			await this.currentTick;
		} catch (failure) {
			if (watchdog.timedOut()) this.lastError = tickTimeoutMessage;
			else if (!signal.aborted)
				this.lastError = `dispatch tick failed: ${trackerFailureCause(failure)}`;
			throw failure;
		} finally {
			try {
				this.closeInterruptedWrite();
			} finally {
				this.currentTick = undefined;
			}
		}
		this.heartbeat.beat();
		this.lastError = null;
	}

	private closeInterruptedWrite() {
		if (this.repository.rollbackInterruptedWrite())
			console.error('tracker: rolled back an open SQLite transaction after dispatch');
	}
}
