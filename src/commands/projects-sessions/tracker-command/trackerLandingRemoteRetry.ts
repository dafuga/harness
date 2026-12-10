// @harness-uid u_r7qgepnoax
import { setTimeout as delay } from 'node:timers/promises';
import type { ReconnectOptions, RemoteResult } from './trackerLandingRemote.types';

/** A refused login or unknown host key never heals, so those are not reconnected. */
export function isConnectionLost(error: object | null | undefined): boolean {
	if (!error || !('code' in error) || error.code !== 255) return false;
	const stderr = 'stderr' in error ? String(error.stderr) : '';
	return !/Permission denied|Host key verification failed/i.test(stderr);
}

/**
 * Runs the remote watcher again after a timeout or a lost connection. Reconnects are counted
 * per outage: a connection that lasted a minute starts the count over.
 */
export async function runRemoteCheck<T extends RemoteResult>(
	run: () => Promise<T>,
	signal: AbortSignal,
	options: ReconnectOptions = {}
): Promise<T> {
	const { reconnectDelayMs = 30_000 } = options;
	const retry = retryBudget(options);
	for (;;) {
		const started = Date.now();
		const result = await run();
		if (result.ok || signal.aborted) return result;
		const next = retry(result, Date.now() - started);
		if (next === 'stop') return result;
		if (next === 'now') continue;
		console.error('Lost the connection to the shared check host; reconnecting.');
		await delay(reconnectDelayMs, undefined, { signal });
	}
}

function retryBudget({ maxAttempts = 6, maxReconnects = 20 }: ReconnectOptions) {
	let attempts = 1;
	let drops = 0;
	return (result: RemoteResult, lastedMs: number): 'now' | 'later' | 'stop' => {
		if (result.timedOut) return attempts++ < maxAttempts ? 'now' : 'stop';
		if (!result.disconnected) return 'stop';
		if (lastedMs > 60_000) drops = 0;
		return drops++ < maxReconnects ? 'later' : 'stop';
	};
}
