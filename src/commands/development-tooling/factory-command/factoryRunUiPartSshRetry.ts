import type { HostWorkResult } from './factoryRunTrackerRetry';

/** Growing backoff delays totaling 190s (~3 minutes) for transient SSH tunnel drops to MB2. */
export const SSH_TUNNEL_RETRY_DELAYS_MS: readonly number[] = [
	10_000, 20_000, 40_000, 60_000, 60_000
];

const NON_CONNECTION_REMOTE_RE =
	/UI part remote failed|Command commit mismatch|Remote stage dir already exists|HARNESS_PLAN_COMMIT_MISSING=1|Returned tar (?:entry|absolute path|traversal path) refused/i;

const SSH_CONNECTION_DROP_RE =
	/connection closed(?: by)?|connection reset|broken pipe|connection refused|connection timed out|operation timed out|kex_exchange_identification|ssh_exchange_identification|no route to host|network is unreachable|banner exchange|could not resolve hostname/i;

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** True ONLY for SSH/tunnel connection drops (exit 255 or network/connection error); never for remote app/test/command failures. */
export function isSshConnectionError(exitCode: number, text: string): boolean {
	if (NON_CONNECTION_REMOTE_RE.test(text)) return false;
	if (exitCode === 255) return true;
	return SSH_CONNECTION_DROP_RE.test(text);
}

export function hostUnreachableError(detail: string, exitCode = 255): Error {
	const clean = detail.trim().replace(/\s+/g, ' ').slice(0, 240);
	const msg = clean ? `MB2 not reachable: ${clean}` : 'MB2 not reachable';
	return Object.assign(new Error(msg), {
		code: 'HOST_UNREACHABLE',
		stage: 'host' as const,
		resumable: true,
		exitCode,
		stderr: clean
	});
}

/**
 * Retry an SSH host-work command ONLY on SSH/tunnel connection drops using
 * 10, 20, 40, 60, 60s backoff (~3 minutes). Non-connection failures return
 * immediately on attempt 1; exhausted connection drops throw HOST_UNREACHABLE
 * ("MB2 not reachable") so the run stops cleanly and stays resumable without
 * triggering a part failure or model repair.
 */
export async function runSshWithConnectionRetry(
	exec: () => Promise<HostWorkResult>,
	options: { delaysMs?: readonly number[]; sleep?: (ms: number) => Promise<void> } = {}
): Promise<HostWorkResult> {
	const delays = options.delaysMs ?? SSH_TUNNEL_RETRY_DELAYS_MS;
	const sleep = options.sleep ?? defaultSleep;

	let lastDetail = '';
	let lastCode = 255;
	for (let attempt = 0; attempt <= delays.length; attempt += 1) {
		const res = await exec();
		if (res.code === 0) return res;
		const combined = `${res.stderr ?? ''} ${res.stdout.toString('utf8')}`.trim();
		if (!isSshConnectionError(res.code, combined)) return res;
		lastDetail = combined || `ssh exit ${res.code}`;
		lastCode = res.code;
		if (attempt < delays.length) {
			await sleep(delays[attempt]);
		}
	}
	throw hostUnreachableError(lastDetail, lastCode);
}
