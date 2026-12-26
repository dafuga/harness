// @harness-uid u_rzpjc6wqqy
import { productionWait } from '../../projects-sessions/tracker-native-runtime-service/trackerProductionHandoff';
import type {
	TrackerDispatchEvent,
	TrackerDispatchItem,
	TrackerDispatchPolicy,
	TrackerDispatchSnapshot,
	TrackerLaunchPick,
	TrackerRunReceipt
} from '../TrackerDispatcherService.types';
import { skip } from './launchEligibility';
import { failRun, finishRun, recordRun } from './runReceipt';

/** A held ask keeps its reason private; the receipt records the wait without its text. */
export const heldBlockReason = 'held for an answer';

export function monitorBlocked(
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	event: Extract<TrackerDispatchEvent, { type: 'monitor' }>,
	clock: { policy: TrackerDispatchPolicy; now: number }
) {
	const item = snapshot.item!;
	const { policy, now } = clock;
	const failure = {
		outcome: 'blocked' as const,
		reason: item.blockedReason ?? (item.awaitingAnswer ? heldBlockReason : 'run blocked'),
		usage: event.usage
	};
	const finished = finishRun(run, { ...failure, now });
	// An explicit question holds the item for an answer. Never replace a live worker.
	if (productionWait(item.blockedReason)) return recordRun(finished);
	if (item.awaitingAnswer || !policy.mapFallback?.(item, finished)) return recordRun(finished);
	if (event.session !== 'exited' && event.session !== 'lost' && event.exitCode == null)
		return skip('held', 'waiting for the blocked worker to exit before fallback');
	return failRun(snapshot, run, failure, clock);
}

/** A lost session still ends blocked when a fallback route or a held ask explains it. */
export function lostWhileBlocked(
	item: TrackerDispatchItem | null,
	route: TrackerLaunchPick | null | undefined
): boolean {
	if (item?.status !== 'blocked') return false;
	if (route || productionWait(item.blockedReason)) return true;
	return Boolean(item.awaitingAnswer) && !item.blockedReason;
}
