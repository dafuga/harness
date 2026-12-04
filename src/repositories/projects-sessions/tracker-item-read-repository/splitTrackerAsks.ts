// @harness-uid u_ha3divi7yk
// @harness-uid u_ptjz1dsplt
import { isTrackerBlockedOnDaniel } from '../../../utils/projects-sessions/isTrackerBlockedOnDaniel';
import { trackerFlagKind } from '../../../utils/projects-sessions/trackerStructuredAsk';
import type {
	TrackerDigestGroups,
	TrackerDigestItem,
	TrackerItemRow
} from '../TrackerItemReadRepository.types';

/** A decision waiting this long is listed as stale on every digest. */
export const trackerStaleDecisionMinutes = 24 * 60;

export function isStaleDecision(item: TrackerDigestItem): boolean {
	return (item.waiting_minutes ?? 0) >= trackerStaleDecisionMinutes;
}

/**
 * Split open flags, each oldest first: structured asks are Daniel's decisions; automated pings and
 * flags that offer no choices are for Chief of Staff and are never shown to Daniel.
 */
export function splitTrackerAsks(groups: TrackerDigestGroups): void {
	const oldestFirst = (a: TrackerDigestItem, b: TrackerDigestItem) =>
		(b.waiting_minutes ?? 0) - (a.waiting_minutes ?? 0);
	const lists = {
		ask: groups.daniel_decisions,
		ping: groups.pings,
		'needs-options': groups.needs_options
	};
	for (const item of groups.needs_daniel) {
		const kind = trackerFlagKind(item);
		if (kind) lists[kind].push(item);
	}
	for (const list of Object.values(lists)) list.sort(oldestFirst);
}

/** An answer newer than the blocker replaces it until someone writes the blocker again. */
export function isBlockerOlderThanAnswer(row: TrackerItemRow): boolean {
	if (!row.blocked_reason || !row.answered_at) return false;
	const clocks = JSON.parse(row.clocks) as { blocked_reason?: string; answered_at?: string };
	return (clocks.answered_at ?? '') > (clocks.blocked_reason ?? '');
}

/** Flagged decisions first (oldest first), then unflagged items whose blocker is Daniel. */
export function listTrackerUnblocks(groups: TrackerDigestGroups): TrackerDigestItem[] {
	return [
		...groups.daniel_decisions,
		...groups.blocked.filter(
			// A block Chief of Staff answered keeps its reason, but no longer waits on Daniel.
			(item) =>
				!item.needs_daniel &&
				!item.blocker_superseded &&
				!item.chief_answered &&
				isTrackerBlockedOnDaniel(item.blocked_reason)
		)
	];
}
