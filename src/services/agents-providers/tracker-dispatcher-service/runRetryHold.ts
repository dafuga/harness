// @harness-uid u_rzpjc6wqqy
import type {
	TrackerDispatchItem,
	TrackerDispatchPolicy,
	TrackerDispatchWrites,
	TrackerRunReceipt
} from '../TrackerDispatcherService.types';
import {
	automaticRequestHold,
	inactive,
	matchesRequest,
	schedulingHold
} from './launchEligibility';

export function retryHeld(
	item: TrackerDispatchItem,
	run: TrackerRunReceipt,
	{ reopen, mapped }: { reopen?: TrackerDispatchWrites['item']; mapped: boolean },
	{ policy, now }: { policy: TrackerDispatchPolicy; now: number }
) {
	// The watchdog owns retries across recovery tokens except for the bounded map fallback.
	if (run.launch_source === 'recovery' && !mapped) return true;
	if (!matchesRequest(item, run, policy) || unavailableRetry(item, reopen?.status === 'open'))
		return true;
	return retryLaunchHold({ ...item, ...reopen }, run, mapped, { policy, now });
}

function retryLaunchHold(
	item: TrackerDispatchItem,
	run: TrackerRunReceipt,
	mapped: boolean,
	{ policy, now }: { policy: TrackerDispatchPolicy; now: number }
) {
	if (mapped && run.launch_source === 'manual') return Boolean(schedulingHold(item, now));
	const continuing = run.started_at === null && item.status === 'open';
	return Boolean(automaticRequestHold(item, policy, now, continuing || mapped));
}

function unavailableRetry(item: TrackerDispatchItem, reopen?: boolean) {
	return inactive(item) && !reopen;
}
