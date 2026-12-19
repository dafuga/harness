// @harness-uid u_bl6xl2h4a3
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { isTrackerAwaitingAnswer } from '../../../utils/projects-sessions/isTrackerAwaitingAnswer';
import { isTrackerBlockedOnDaniel } from '../../../utils/projects-sessions/isTrackerBlockedOnDaniel';
import { heldBlockReason } from '../../agents-providers/tracker-dispatcher-service/runBlocked';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { TrackerStallEvent } from './trackerStallRetros.types';

export function expectedWait(
	store: Pick<TrackerPersistenceService, 'database'>,
	item: TrackerItem,
	event: TrackerStallEvent
): boolean {
	const { kind, reason } = event;
	// The dispatcher saw the hold; the answer may have arrived before the hub reads this.
	if (reason === heldBlockReason) return true;
	if (acknowledgedExpectedWait(store, item)) return true;
	const awaiting = isTrackerAwaitingAnswer(item);
	const directQuestion =
		reason === item.question || /unanswered question|without a reason$/i.test(reason);
	if (awaiting && (directQuestion || kind === 'idle' || kind === 'overdue')) return true;
	return isTrackerBlockedOnDaniel(reason) || namedExternalWait(reason);
}

/**
 * An expected wait accepted after the block was recorded: the item stays blocked on a
 * settled answer that names the expected wait. Journal clocks scope the answer to the
 * current block, so an older episode's acknowledgement cannot quiet a fresh stall.
 */
function acknowledgedExpectedWait(
	store: Pick<TrackerPersistenceService, 'database'>,
	item: TrackerItem
): boolean {
	if (item.status !== 'blocked') return false;
	const clocks = expectedWaitAnswerClocks(store, item);
	if (!clocks?.answer) return false;
	// The answer re-stamps the blocked status in its own operation, so they share a clock.
	return clocks.answer >= (clocks.status ?? '') && clocks.answer > (clocks.blocked_reason ?? '');
}

function expectedWaitAnswerClocks(
	store: Pick<TrackerPersistenceService, 'database'>,
	item: TrackerItem
): Record<string, string> | undefined {
	const row = store.database
		.prepare('SELECT answer, answered_at, resolved, needs_daniel, clocks FROM items WHERE id = ?')
		.get(item.id) as
		| {
				answer: string | null;
				answered_at: string | null;
				resolved: number;
				needs_daniel: number;
				clocks: string;
		  }
		| undefined;
	if (!row?.answered_at || !row.answer) return undefined;
	if (Number(row.resolved) !== 1 || Number(row.needs_daniel) !== 0) return undefined;
	return /expected wait/i.test(row.answer) ? JSON.parse(row.clocks) : undefined;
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
