// Automatic live-read recovery controller for Hub preview pages.
// Retries every non-ready state with exponential backoff (5s -> 10s -> 20s -> 40s -> 60s),
// resets to normal interval on first success, reads immediately on tab visible / network online / Try again,
// never runs two reads concurrently, never retries while hidden, and never touches drafts or sends answers.
import type { SessionReadOutcome } from './v13LinkedSession';

export const RECOVERY_INITIAL_BACKOFF_MS = 5_000;
export const RECOVERY_MAX_BACKOFF_MS = 60_000;

export interface LiveRecoveryOptions<T> {
	read: () => Promise<SessionReadOutcome<T>>;
	normalIntervalMs: number;
	isVisible: () => boolean;
	onState: (snapshot: LiveRecoverySnapshot<T>) => void;
}

export interface LiveRecoverySnapshot<T> {
	loading: boolean;
	outcome: SessionReadOutcome<T> | null;
	consecutiveFailures: number;
	nextDelayMs: number | null;
}

export interface LiveRecoveryController {
	start: () => Promise<void>;
	retryNow: () => Promise<void>;
	onVisible: () => Promise<void>;
	onOnline: () => Promise<void>;
	stop: () => void;
}

export function computeNextRetryDelayMs(consecutiveFailures: number, normalIntervalMs: number): number {
	if (consecutiveFailures <= 0) return normalIntervalMs;
	const doubled = RECOVERY_INITIAL_BACKOFF_MS * Math.pow(2, consecutiveFailures - 1);
	return Math.min(doubled, RECOVERY_MAX_BACKOFF_MS);
}

export function createLiveReadRecovery<T>(opts: LiveRecoveryOptions<T>): LiveRecoveryController {
	let timer: ReturnType<typeof setTimeout> | null = null;
	let inFlight = false;
	let stopped = false;
	let consecutiveFailures = 0;
	let lastOutcome: SessionReadOutcome<T> | null = null;

	function clearTimer(): void {
		if (timer !== null) {
			clearTimeout(timer);
			timer = null;
		}
	}

	function scheduleNext(): number | null {
		clearTimer();
		if (stopped || !opts.isVisible()) return null;
		const delay = computeNextRetryDelayMs(consecutiveFailures, opts.normalIntervalMs);
		timer = setTimeout(() => {
			timer = null;
			void runRead(true);
		}, delay);
		return delay;
	}

	async function runRead(fromTimer = false): Promise<void> {
		if (stopped || inFlight) return;
		if (fromTimer && !opts.isVisible()) return;
		inFlight = true;
		clearTimer();
		opts.onState({
			loading: lastOutcome === null,
			outcome: lastOutcome,
			consecutiveFailures,
			nextDelayMs: null
		});
		try {
			const outcome = await opts.read();
			if (stopped) return;
			lastOutcome = outcome;
			consecutiveFailures = outcome.status === 'ready' ? 0 : consecutiveFailures + 1;
			const nextDelayMs = scheduleNext();
			opts.onState({ loading: false, outcome, consecutiveFailures, nextDelayMs });
		} finally {
			inFlight = false;
		}
	}

	return {
		start: () => runRead(),
		retryNow: () => runRead(),
		onVisible: () => (opts.isVisible() ? runRead() : Promise.resolve()),
		onOnline: () => (opts.isVisible() ? runRead() : Promise.resolve()),
		stop: () => {
			stopped = true;
			clearTimer();
		}
	};
}
