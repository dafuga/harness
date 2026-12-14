import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/** Growing backoff delays totaling 120s (2 minutes) for transient tracker outages. */
export const TRACKER_RETRY_DELAYS_MS: readonly number[] = [
	1_000, 2_000, 4_000, 8_000, 15_000, 20_000, 30_000, 40_000
];

const TRANSIENT_TRACKER_RE =
	/native service unavailable|service unavailable|check the configured supervisor|ECONNREFUSED|ECONNRESET|ETIMEDOUT|timed out|timeout|socket hang up|temporarily unavailable/i;

export function isTrackerTransientError(text: string): boolean {
	return TRANSIENT_TRACKER_RE.test(text);
}

export function trackerErrorText(error: unknown): string {
	if (!error || typeof error !== 'object') return String(error ?? '');
	const rec = error as {
		stderr?: unknown;
		stdout?: unknown;
		message?: unknown;
		code?: unknown;
		killed?: unknown;
		signal?: unknown;
	};
	const parts = [rec.stderr, rec.stdout].filter(
		(v): v is string => typeof v === 'string' && v.trim().length > 0
	);
	if (rec.killed && rec.signal === 'SIGTERM') parts.push('timeout');
	if (typeof rec.code === 'string' && rec.code) parts.push(rec.code);
	if (typeof rec.message === 'string' && rec.message.trim()) parts.push(rec.message.trim());
	return parts.join(' ').trim();
}

function unavailableError(detail: string): Error {
	const suffix = detail ? `: ${detail.slice(0, 240)}` : '';
	return Object.assign(new Error(`TRACKER_UNAVAILABLE: tracker unavailable after retries${suffix}`), {
		code: 'TRACKER_UNAVAILABLE'
	});
}

let pendingTrackerUnavailable: Error | undefined;

export function clearPendingTrackerUnavailable(): void {
	pendingTrackerUnavailable = undefined;
}

export function consumePendingTrackerUnavailable(): Error | undefined {
	const err = pendingTrackerUnavailable;
	pendingTrackerUnavailable = undefined;
	return err;
}

export type TrackerCommandExec = (
	args: string[],
	cwd: string
) => Promise<{ stdout: string; stderr?: string }>;

export interface TrackerRetryOptions {
	exec?: TrackerCommandExec;
	delaysMs?: readonly number[];
	sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const defaultTrackerExec: TrackerCommandExec = async (args, cwd) => {
	const { stdout, stderr } = await execFileAsync('tracker', args, {
		cwd,
		encoding: 'utf8',
		timeout: 30_000,
		maxBuffer: 4 * 1024 * 1024
	});
	return { stdout: String(stdout ?? ''), stderr: String(stderr ?? '') };
};

/**
 * Run a tracker CLI command with growing backoff up to 2 minutes on transient
 * 'native service unavailable' / timeout errors. Truly missing items fail
 * immediately on attempt 1 with zero retries.
 */
export async function runTrackerCommandWithRetry(
	args: string[],
	cwd: string,
	options: TrackerRetryOptions = {}
): Promise<string> {
	const exec = options.exec ?? defaultTrackerExec;
	const delays = options.delaysMs ?? TRACKER_RETRY_DELAYS_MS;
	const sleep = options.sleep ?? defaultSleep;

	let lastDetail = '';
	for (let attempt = 0; attempt <= delays.length; attempt += 1) {
		try {
			const res = await exec(args, cwd);
			return res.stdout.trim();
		} catch (error) {
			const detail = trackerErrorText(error);
			if (!isTrackerTransientError(detail)) {
				throw error;
			}
			lastDetail = detail;
			if (attempt < delays.length) {
				await sleep(delays[attempt]);
			}
		}
	}
	const err = unavailableError(lastDetail);
	pendingTrackerUnavailable = err;
	throw err;
}

export interface HostWorkResult {
	code: number;
	stdout: Buffer;
	stderr: string;
}

/**
 * Retry a `tracker host-work` lease command on transient tracker unavailability
 * or timeout with growing waits up to 2 minutes. Non-transient remote failures
 * return immediately on attempt 1.
 */
export async function runTrackerHostWorkWithRetry(
	exec: () => Promise<HostWorkResult>,
	options: { delaysMs?: readonly number[]; sleep?: (ms: number) => Promise<void> } = {}
): Promise<HostWorkResult> {
	const delays = options.delaysMs ?? TRACKER_RETRY_DELAYS_MS;
	const sleep = options.sleep ?? defaultSleep;

	let lastDetail = '';
	for (let attempt = 0; attempt <= delays.length; attempt += 1) {
		try {
			const res = await exec();
			if (res.code === 0) return res;
			const combined = `${res.stderr ?? ''} ${res.stdout.toString('utf8')}`.trim();
			if (!isTrackerTransientError(combined)) return res;
			lastDetail = combined;
		} catch (error) {
			const detail = trackerErrorText(error);
			if (!isTrackerTransientError(detail)) throw error;
			lastDetail = detail;
		}
		if (attempt < delays.length) {
			await sleep(delays[attempt]);
		}
	}
	const err = unavailableError(lastDetail);
	pendingTrackerUnavailable = err;
	throw err;
}
