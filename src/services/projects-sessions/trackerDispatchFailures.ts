// @harness-uid u_4rnjtzp6cn
import { trackerFailureCause } from '../../utils/projects-sessions/trackerFailureCause';
import type { TrackerDispatchAttempt } from './trackerDispatchFailures.types';

/** Keeps one launch that throws or hangs from stopping every launch queued behind it. */
export class TrackerDispatchFailures {
	/** Items whose last attempt timed out give healthy work priority. */
	private readonly hung = new Set<string>();
	private readonly logged = new Map<string, string>();
	private inFlight?: string;

	constructor(
		private readonly log: (line: string) => void,
		private readonly closeInterruptedWrite?: () => void
	) {}

	async isolate<Result>(
		{ id, token, waits, signal }: TrackerDispatchAttempt,
		work: (lifetime: AbortSignal) => Promise<Result>
	): Promise<Result | false> {
		signal.throwIfAborted();
		this.inFlight = id;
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
			if (signal.aborted) throw error;
			if (attempt.timedOut()) this.hung.add(id);
			const cause = trackerFailureCause(error);
			waits.set(id, { token, reason: `launch failed: ${cause}` });
			this.report(id, cause);
			return false;
		} finally {
			if (!signal.aborted) this.inFlight = undefined;
			this.closeInterruptedWrite?.();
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
	// Ignore a post-timeout rejection once abort has already settled the race.
	pending.catch(() => undefined);
	return Promise.race([pending, aborted]).finally(() =>
		signal.removeEventListener('abort', cancel)
	);
}
