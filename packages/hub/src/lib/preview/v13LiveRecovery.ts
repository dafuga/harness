// Automatic live-read recovery controller for Hub preview pages.
// Retries every non-ready state with exponential backoff (5s -> 10s -> 20s -> 40s -> 60s),
// enforces a 20s per-read timeout (above LinkedComputersService's 15s readMs), catches throws/rejections,
// ignores late settlements, isolates onState errors, pauses while hidden, and never touches drafts or sends answers.
import { formatStaleAsOfNotice, type SessionReadOutcome } from './v13LinkedSession';

export const RECOVERY_INITIAL_BACKOFF_MS = 5_000;
export const RECOVERY_MAX_BACKOFF_MS = 60_000;
/** Safely above LinkedComputersService.ts `readMs = 15_000`. */
export const RECOVERY_READ_TIMEOUT_MS = 20_000;

const NO_ANSWER_ERROR = {
	state: 'no-answer' as const,
	message: 'No linked Mac answered. Try again.',
	retryable: true
};

export interface LiveRecoveryOptions<T> {
	read: () => Promise<SessionReadOutcome<T>>;
	normalIntervalMs: number;
	readTimeoutMs?: number;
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

export interface LivePageWrapperFields<T> {
	loading: boolean;
	liveProps: T | null;
	loadError: string | null;
	staleNotice: string | null;
	notConnectedMessage: string | null;
}

export function computeNextRetryDelayMs(consecutiveFailures: number, normalIntervalMs: number): number {
	if (consecutiveFailures <= 0) return normalIntervalMs;
	const doubled = RECOVERY_INITIAL_BACKOFF_MS * Math.pow(2, consecutiveFailures - 1);
	return Math.min(doubled, RECOVERY_MAX_BACKOFF_MS);
}

/** Pure state transition shared by the generated Hub preview page wrapper and tests. */
export function applyLiveRecoverySnapshot<T>(
	prev: LivePageWrapperFields<T>,
	snap: LiveRecoverySnapshot<T>
): LivePageWrapperFields<T> {
	if (snap.loading && prev.liveProps === null) {
		return { ...prev, loading: true, loadError: null };
	}
	if (!snap.outcome) return { ...prev, loading: snap.loading };
	if (snap.outcome.status === 'ready') {
		return { loading: false, liveProps: snap.outcome.value, loadError: null, staleNotice: null, notConnectedMessage: null };
	}
	if (snap.outcome.status === 'stale') {
		return { loading: false, liveProps: snap.outcome.value, loadError: null, staleNotice: snap.outcome.staleNotice, notConnectedMessage: null };
	}
	if (prev.liveProps !== null) {
		return { ...prev, loading: false, loadError: null, staleNotice: prev.staleNotice ?? 'Your Mac did not answer just now.' };
	}
	return { loading: false, liveProps: null, loadError: snap.outcome.error.message, staleNotice: null, notConnectedMessage: null };
}

function buildFailureOutcome<T>(lastGood: { value: T; readAt: string } | null): SessionReadOutcome<T> {
	if (lastGood) {
		return { status: 'stale', value: lastGood.value, staleNotice: formatStaleAsOfNotice(lastGood.readAt), error: NO_ANSWER_ERROR };
	}
	return { status: 'error', value: null, staleNotice: null, error: NO_ANSWER_ERROR };
}

function safeNotify<T>(onState: (s: LiveRecoverySnapshot<T>) => void, snap: LiveRecoverySnapshot<T>): void {
	try {
		onState(snap);
	} catch {
		// Isolate subscriber exceptions so scheduled retries never stop.
	}
}

function invokeReadWithTimeout<T>(read: () => Promise<SessionReadOutcome<T>>, timeoutMs: number): Promise<SessionReadOutcome<T>> {
	return new Promise<SessionReadOutcome<T>>((resolve, reject) => {
		let settled = false;
		const timer = setTimeout(() => {
			if (settled) return;
			settled = true;
			reject(new Error('recovery-read-timeout'));
		}, timeoutMs);
		const finish = (fn: () => void) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			fn();
		};
		try {
			Promise.resolve(read()).then(
				(val) => finish(() => resolve(val)),
				(err) => finish(() => reject(err))
			);
		} catch (err) {
			finish(() => reject(err));
		}
	});
}

export function createLiveReadRecovery<T>(opts: LiveRecoveryOptions<T>): LiveRecoveryController {
	const timeoutMs = opts.readTimeoutMs ?? RECOVERY_READ_TIMEOUT_MS;
	let timer: ReturnType<typeof setTimeout> | null = null;
	let inFlight = false;
	let stopped = false;
	let readSeq = 0;
	let consecutiveFailures = 0;
	let lastOutcome: SessionReadOutcome<T> | null = null;
	let lastGood: { value: T; readAt: string } | null = null;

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
		const mySeq = ++readSeq;
		clearTimer();
		safeNotify(opts.onState, { loading: lastOutcome === null, outcome: lastOutcome, consecutiveFailures, nextDelayMs: null });
		let outcome: SessionReadOutcome<T>;
		try {
			outcome = await invokeReadWithTimeout(opts.read, timeoutMs);
		} catch {
			outcome = buildFailureOutcome(lastGood);
		}
		if (stopped || mySeq !== readSeq) return;
		inFlight = false;
		if (outcome.status === 'ready') {
			const maybeReadAt = (outcome.value as { readAt?: unknown } | null)?.readAt;
			lastGood = { value: outcome.value, readAt: typeof maybeReadAt === 'string' ? maybeReadAt : new Date().toISOString() };
			consecutiveFailures = 0;
		} else {
			consecutiveFailures += 1;
		}
		lastOutcome = outcome;
		const nextDelayMs = scheduleNext();
		safeNotify(opts.onState, { loading: false, outcome, consecutiveFailures, nextDelayMs });
	}

	return {
		start: () => runRead(false),
		retryNow: () => runRead(false),
		onVisible: () => (opts.isVisible() ? runRead(false) : Promise.resolve()),
		onOnline: () => (opts.isVisible() ? runRead(false) : Promise.resolve()),
		stop: () => {
			stopped = true;
			readSeq += 1;
			inFlight = false;
			clearTimer();
		}
	};
}
