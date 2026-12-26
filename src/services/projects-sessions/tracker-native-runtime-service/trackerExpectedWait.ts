// @harness-uid u_bl6xl2h4a3
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { isTrackerAwaitingAnswer } from '../../../utils/projects-sessions/isTrackerAwaitingAnswer';
import { isTrackerBlockedOnDaniel } from '../../../utils/projects-sessions/isTrackerBlockedOnDaniel';
import {
	describeTrackerScheduleHold,
	manualIntakeReason
} from '../../../utils/projects-sessions/trackerScheduleHold';
import { heldBlockReason } from '../../agents-providers/tracker-dispatcher-service/runBlocked';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { isPlannedTrackerEnd } from './trackerStallEvents';
import type { TrackerStallEvent } from './trackerStallRetros.types';

const liveTmuxSessionsKey = 'tracker_live_tmux_sessions';
const liveTmuxFreshMs = 5 * 60_000;
const explicitScheduleHoldReasons =
	/^(?:Never auto-launch|Automatic launch paused by operator(?:\s+until\b|$)|Run stopped by operator(?:\s+until\b|$)|Task added with --later(?:\s+until\b|$)|Legacy automatic launch pause(?:\s+until\b|$))/i;
const liveTmuxOwnerPattern = /(?:^|:\s*)(?:running\s+)?hand-started in tmux\s+([\w.:-]+)/i;

/** Record live tmux session names seen by the host watchdog for cross-worker liveness checks. */
export function recordLiveTmuxSessions(
	store: Pick<TrackerPersistenceService, 'writeMeta'>,
	panes: readonly { live: boolean; name: string }[],
	windows: readonly { session: string }[] | undefined,
	now: number
): void {
	const names = [
		...panes.filter(({ live }) => live).map(({ name }) => name),
		...(windows?.map(({ session }) => session) ?? [])
	];
	const unique = [...new Set(names.map((name) => name.trim().toLowerCase()).filter(Boolean))];
	store.writeMeta({ [liveTmuxSessionsKey]: JSON.stringify({ at: now, sessions: unique }) });
}

/** True when the item has a live hand-started tmux session (e.g. `cos-<id>`) or live tmux owner. */
export function hasLiveHandTmuxSession(
	store: Pick<TrackerPersistenceService, 'getMeta'>,
	item: Pick<TrackerItem, 'id' | 'status' | 'blocked_reason'>,
	now: number
): boolean {
	if (item.status === 'blocked' && liveTmuxOwnerSession(item.blocked_reason)) return true;
	const raw = store.getMeta(liveTmuxSessionsKey);
	if (!raw) return false;
	try {
		const parsed = JSON.parse(raw) as { at?: number; sessions?: unknown };
		if (
			typeof parsed.at !== 'number' ||
			now - parsed.at > liveTmuxFreshMs ||
			!Array.isArray(parsed.sessions)
		)
			return false;
		const short = item.id.slice(0, 6).toLowerCase();
		const full = item.id.toLowerCase();
		return parsed.sessions.some(
			(name) => typeof name === 'string' && (name === `cos-${short}` || name === `cos-${full}`)
		);
	} catch {
		return false;
	}
}

/** Returns the tmux session name when a block reason marks a hand-started live tmux owner. */
export function liveTmuxOwnerSession(reason: string | null | undefined): string | undefined {
	return reason ? liveTmuxOwnerPattern.exec(reason)?.[1] : undefined;
}

export function hasActiveLiveTmuxOwner(item: TrackerItem, reason?: string): boolean {
	return Boolean(
		liveTmuxOwnerSession(reason) ??
		(item.status === 'blocked' ? liveTmuxOwnerSession(item.blocked_reason) : undefined)
	);
}

export function expectedWait(item: TrackerItem, event: TrackerStallEvent): boolean {
	const { kind, reason } = event;
	// The dispatcher saw the hold; the answer may have arrived before the hub reads this.
	if (isSuppressedWait(item, reason)) return true;
	const awaiting = isTrackerAwaitingAnswer(item);
	const directQuestion =
		reason === item.question || /unanswered question|without a reason$/i.test(reason);
	if (awaiting && (directQuestion || kind === 'idle' || kind === 'overdue')) return true;
	return isTrackerBlockedOnDaniel(reason) || namedExternalWait(reason);
}

function isSuppressedWait(item: TrackerItem, reason: string): boolean {
	return (
		reason === heldBlockReason ||
		isPlannedTrackerEnd(reason) ||
		isScheduleHoldReason(item, reason) ||
		hasActiveLiveTmuxOwner(item, reason)
	);
}

function isScheduleHoldReason(item: TrackerItem, reason: string): boolean {
	const trimmed = reason.trim();
	if (item.schedule_hold && trimmed === describeTrackerScheduleHold(item.schedule_hold))
		return true;
	return trimmed === manualIntakeReason || explicitScheduleHoldReasons.test(trimmed);
}

export function isPilotReviewWait(reason: string): boolean {
	return /^waiting on Chief of Staff (?:check|review) of (?:the )?(?:first [1-9]\d* items?|pilot batch)[.!]?$/i.test(
		reason.trim()
	);
}

function namedExternalWait(reason: string) {
	if (/^(?:please )?(?:choose|approve|confirm|decide|select)\b/i.test(reason)) return true;
	const wait = /^(?:waiting (?:on|for)|awaiting|pending|blocked on)\s+(.+)/i.exec(
		reason.trim()
	)?.[1];
	if (!wait) return false;
	if (isPilotReviewWait(reason)) return true;
	return (
		/^Chief of Staff to (?:approve|choose|confirm|decide|review)\b/i.test(wait) ||
		/\bapproval(?:\s+(?:from|by)\s+|[.!]?\s*$)/i.test(wait) ||
		/^(?:@[\w.-]+|[A-Z][\w.-]*(?: [A-Z][\w.-]*){0,3})(?:['’]s| (?:to |for |(?:approval|review|response|reply|sign-off)\b)|[.!?](?:\s|$)|$)/.test(
			wait
		)
	);
}
