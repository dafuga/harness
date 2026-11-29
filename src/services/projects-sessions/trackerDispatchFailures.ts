// @harness-uid u_4rnjtzp6cn
import { trackerFailureCause } from '../../utils/projects-sessions/trackerFailureCause';
import type { TrackerDispatchAttempt } from './trackerDispatchFailures.types';

/** Keeps one launch that throws or hangs from stopping every launch queued behind it. */
export class TrackerDispatchFailures {
	/** Items whose work was still in flight when a tick timed out. */
	private readonly hung = new Set<string>();
	private readonly logged = new Map<string, string>();
	private inFlight?: string;

	constructor(private readonly log: (line: string) => void) {}

	async isolate<Result>(
		{ id, token, waits, signal }: TrackerDispatchAttempt,
		work: () => Promise<Result>
	): Promise<Result | false> {
		this.inFlight = id;
		try {
			const result = await work();
			signal.throwIfAborted();
			this.hung.delete(id);
			this.logged.delete(id);
			return result;
		} catch (error) {
			if (signal.aborted) throw error;
			const cause = trackerFailureCause(error);
			waits.set(id, { token, reason: `launch failed: ${cause}` });
			this.report(id, cause);
			return false;
		} finally {
			if (!signal.aborted) this.inFlight = undefined;
		}
	}

	/** Name the item that was in flight, so the next tick tries it after everything else. */
	timedOut(): string | undefined {
		const id = this.inFlight;
		if (id) this.hung.add(id);
		this.inFlight = undefined;
		return id;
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

export function superviseTrackerDispatch(
	_scheduler: import('./TrackerDispatchSchedulerService').TrackerDispatchSchedulerService | undefined,
	options: import('./TrackerSupervisorService.types').TrackerSupervisorOptions
) {
	return options;
}
