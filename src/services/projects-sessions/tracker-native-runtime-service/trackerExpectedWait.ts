// @harness-uid u_bl6xl2h4a3
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { isTrackerAwaitingAnswer } from '../../../utils/projects-sessions/isTrackerAwaitingAnswer';
import { isTrackerBlockedOnDaniel } from '../../../utils/projects-sessions/isTrackerBlockedOnDaniel';
import { heldBlockReason } from '../../agents-providers/tracker-dispatcher-service/runBlocked';
import type { TrackerStallEvent } from './trackerStallRetros.types';

export function expectedWait(item: TrackerItem, event: TrackerStallEvent): boolean {
	const { kind, reason } = event;
	// The dispatcher saw the hold; the answer may have arrived before the hub reads this.
	if (reason === heldBlockReason) return true;
	const awaiting = isTrackerAwaitingAnswer(item);
	const directQuestion =
		reason === item.question || /unanswered question|without a reason$/i.test(reason);
	if (awaiting && (directQuestion || kind === 'idle' || kind === 'overdue')) return true;
	return isTrackerBlockedOnDaniel(reason) || namedExternalWait(reason);
}

function namedExternalWait(reason: string) {
	if (/^(?:please )?(?:choose|approve|confirm|decide|select)\b/i.test(reason)) return true;
	const wait = /^(?:waiting (?:on|for)|awaiting|pending|blocked on)\s+(.+)/i.exec(
		reason.trim()
	)?.[1];
	if (!wait) return false;
	return (
		/\bapproval(?:\s+(?:from|by)\s+|[.!]?\s*$)/i.test(wait) ||
		/^(?:@[\w.-]+|[A-Z][\w.-]*(?: [A-Z][\w.-]*){0,3})(?:['’]s| (?:to |for |(?:approval|review|response|reply|sign-off)\b)|[.!?](?:\s|$)|$)/.test(
			wait
		)
	);
}
