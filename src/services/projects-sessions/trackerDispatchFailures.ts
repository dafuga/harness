// @harness-uid u_4rnjtzp6cn
import { trackerFailureCause } from '../../utils/projects-sessions/trackerFailureCause';
import type { TrackerDispatchSchedulerService } from './TrackerDispatchSchedulerService';
import type { TrackerSupervisorOptions } from './TrackerSupervisorService.types';
import type {
	TrackerDispatchAttempt,
	TrackerDispatchWorker
} from './trackerDispatchFailures.types';

/** Keeps one launch that throws or hangs from stopping every launch queued behind it. */
export class TrackerDispatchFailures {
	/** Items whose last attempt timed out give healthy work priority. */
	private readonly hung = new Set<string>();
	private readonly logged = new Map<string, string>();

	constructor(
		private readonly log: (line: string) => void,
		private readonly closeInterruptedWrite: () => void
	) {}

	async isolate<Result>(
		{ id, token, waits, signal }: TrackerDispatchAttempt,
		work: (lifetime: AbortSignal) => Promise<Result>
	): Promise<Result | false> {
		signal.throwIfAborted();
		const attempt = boundedDispatch(signal, work, {
			ms: 40_000,
			message: 'item dispatch timed out'
		});
		try {
			const result = await attempt.completed;
			signal.throwIfAborted();
			this.hung.delete(id);
			this.logged.delete(id);
			return result;
		} catch (error) {
			signal.throwIfAborted();
			if (attempt.timedOut()) this.hung.add(id);
			const cause = trackerFailureCause(error);
			waits.set(id, { token, reason: `launch failed: ${cause}` });
			this.report(id, cause);
			return false;
		} finally {
			this.closeInterruptedWrite();
		}
	}

	isHung(id: string): boolean {
		return this.hung.has(id);
	}

	/** Ticks repeat every few seconds, so each item's cause is logged once until it changes. */
	private report(id: string, cause: string): void {
		if (this.logged.get(id) === cause) return;
		this.logged.set(id, cause);
		this.log(`tracker: dispatch of item ${id} failed: ${cause}`);
	}
}

export function boundedDispatch<T>(
	parent: AbortSignal,
	work: (signal: AbortSignal) => Promise<T>,
	{ ms, message }: { ms: number; message: string }
) {
	const deadline = new AbortController();
	const lifetime = AbortSignal.any([parent, deadline.signal]);
	const timer = setTimeout(() => deadline.abort(new Error(message)), ms);
	const completed = untilDispatchAbort(lifetime, work).finally(() => clearTimeout(timer));
	return { completed, timedOut: () => deadline.signal.aborted };
}

function untilDispatchAbort<T>(signal: AbortSignal, work: (signal: AbortSignal) => Promise<T>) {
	let cancel!: () => void;
	const aborted = new Promise<never>((_, reject) => {
		cancel = () => reject(signal.reason);
		if (signal.aborted) cancel();
		else signal.addEventListener('abort', cancel, { once: true });
	});
	const pending = (async () => {
		signal.throwIfAborted();
		return work(signal);
	})();
	return Promise.race([pending, aborted]).finally(() =>
		signal.removeEventListener('abort', cancel)
	);
}

export const dispatchHeartbeatGrace = 3 * 60_000;

/** The heartbeat timer runs independently of each generation's poll and sleep. */
export async function runDispatchWorker(
	worker: TrackerDispatchWorker,
	signal: AbortSignal,
	intervalMs: number
): Promise<void> {
	let recovering = false;
	while (!signal.aborted) {
		await runDispatchGeneration(worker, signal, { intervalMs, recovering });
		if (!signal.aborted) {
			worker.restarting();
			recovering = true;
		}
	}
}

async function runDispatchGeneration(
	worker: TrackerDispatchWorker,
	signal: AbortSignal,
	{ intervalMs, recovering }: { intervalMs: number; recovering: boolean }
) {
	const controller = new AbortController();
	const lifetime = AbortSignal.any([signal, controller.signal]);
	let timer: ReturnType<typeof setTimeout> | undefined;
	const arm = () => {
		clearTimeout(timer);
		if (worker.enabled) timer = setTimeout(() => controller.abort(), dispatchHeartbeatGrace);
	};
	arm();
	try {
		while (!lifetime.aborted) {
			const previous = worker.completed();
			await untilDispatchAbort(lifetime, worker.tick).catch((error) => {
				if (lifetime.aborted) return;
				worker.onError(error);
				if (recovering) worker.recoveryFailed();
			});
			if (lifetime.aborted) break;
			if (worker.completed() !== previous) {
				recovering = false;
				arm();
			}
			await waitForDispatchTick(intervalMs, lifetime);
		}
	} finally {
		clearTimeout(timer);
		if (!signal.aborted && controller.signal.aborted && recovering) worker.recoveryFailed();
	}
}

export function dispatchHeartbeat(now: () => number) {
	let lastTickAt: string | null = null;
	let completed = 0;
	let recoveryStartedAt: string | null = null;
	let recoveryFailedAt: string | null = null;
	return {
		completed: () => completed,
		status: () => ({ last_tick_at: lastTickAt, recovery_failed_at: recoveryFailedAt }),
		beat() {
			lastTickAt = new Date(now()).toISOString();
			completed++;
			recoveryStartedAt = null;
			recoveryFailedAt = null;
		},
		restarting() {
			const at = new Date(now()).toISOString();
			recoveryStartedAt ??= at;
			console.error(
				`tracker: ${at} restarting dispatch worker after three minutes without a completed tick`
			);
		},
		recoveryFailed() {
			recoveryFailedAt = recoveryStartedAt;
		}
	};
}

/** Bind one long-running dispatch worker to the node supervisor's lifetime. */
export function superviseTrackerDispatch(
	scheduler: TrackerDispatchSchedulerService | undefined,
	options: TrackerSupervisorOptions
): TrackerSupervisorOptions {
	if (!scheduler) return options;
	return {
		...options,
		ticks: {
			dispatch: (signal) =>
				runDispatchWorker(
					{
						...scheduler.heartbeat,
						enabled: scheduler.enabled(),
						tick: (lifetime) => scheduler.tick(lifetime),
						onError: (error) => options.onError?.('dispatch', error)
					},
					signal,
					options.intervalMs ?? 5_000
				),
			...options.ticks
		}
	};
}

function waitForDispatchTick(intervalMs: number, signal: AbortSignal) {
	if (signal.aborted) return Promise.resolve();
	return new Promise<void>((resolve) => {
		const timer = setTimeout(finish, intervalMs);
		function finish() {
			clearTimeout(timer);
			signal.removeEventListener('abort', finish);
			resolve();
		}
		signal.addEventListener('abort', finish, { once: true });
	});
}
