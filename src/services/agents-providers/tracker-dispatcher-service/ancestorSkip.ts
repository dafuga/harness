// @harness-uid u_rzpjc6wqqy
import type {
	TrackerDispatchDecision,
	TrackerDispatchSnapshot
} from '../TrackerDispatcherService.types';
import { trackerAncestorSkipNote } from './ancestorPause';

/** Record on the item, once per reason, that a paused ancestor stopped this launch. */
export function noteAncestorSkip(
	snapshot: TrackerDispatchSnapshot,
	decision: TrackerDispatchDecision
): TrackerDispatchDecision {
	const hold = snapshot.item?.ancestorHold;
	if (!hold || hold.noted || !skippedFor(decision, hold.reason)) return decision;
	const appendNote = trackerAncestorSkipNote(hold.reason);
	return {
		...decision,
		writes: { ...decision.writes, item: { ...decision.writes?.item, appendNote } }
	};
}

function skippedFor({ result, writes }: TrackerDispatchDecision, reason: string): boolean {
	if (result.status === 'held') return result.reason === reason;
	return Boolean(writes?.runs?.some((run) => run.failure_reason === reason));
}
