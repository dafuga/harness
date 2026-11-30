// @harness-uid u_aaigqnbfrv
import type { TrackerRecoveryFailure, TrackerRecoveryStatus } from './recoverTrackerHost.types';

/** A dispatch tick is cut off after two minutes, so three without a completed one is a stall. */
const stallLimit = 180_000;

/** Whether the node's own launch dispatch loop has stopped completing round-trips. */
export function trackerRecoveryFailure(
	status: TrackerRecoveryStatus,
	node: string,
	now: number
): TrackerRecoveryFailure | null {
	const runner = dispatchingRunner(status, node);
	if (!runner) return null;
	// A service that has just started gets the same time to complete its first round-trip.
	const since = Math.max(instant(status.started_at), instant(runner.last_tick_at));
	if (!since || now - since <= stallLimit) return null;
	const cause = (runner.last_error ?? 'no error reported').slice(0, 300);
	const age = Math.round((now - since) / 1000);
	return {
		kind: 'dispatch',
		reason: `launch dispatch has not completed a round-trip for ${age} s (${cause})`
	};
}

/** The node's runner, unless something has deliberately stopped it from dispatching. */
function dispatchingRunner({ autolaunch, native }: TrackerRecoveryStatus, node: string) {
	if (!autolaunch?.enabled || native?.host_effects_held) return undefined;
	const runner = autolaunch.computers?.find(({ computer }) => computer === node);
	return runner?.state === 'disabled' || runner?.state === 'unknown' ? undefined : runner;
}

function instant(value: string | null | undefined): number {
	return Date.parse(value ?? '') || 0;
}
