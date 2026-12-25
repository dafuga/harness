// @harness-uid u_4pgfvaopdt
import { trackerIsoTime } from './normalizeTrackerDue';
import type { TrackerBlockedWait } from './trackerBlockedWait.types';

/** How long a Chief of Staff PR review may hold an item before Tracker asks about it. */
export const cosReviewRecheckMs = 2 * 60 * 60_000;
const cosReviewPattern = /^\s*(?:CoS|Chief of Staff)\s*:\s*review\s+(?:by|in)\s+(cos-[a-z0-9]{6,10})\b/i;

/**
 * The reviewer tmux session named by a Chief of Staff PR review handoff, such as
 * `CoS: review by cos-0e5b5r, then CoS merges`; undefined for any other reason.
 * @pure
 */
export function cosReviewSession(reason: string | null | undefined): string | undefined {
	return reason ? cosReviewPattern.exec(reason)?.[1]?.toLowerCase() : undefined;
}

/**
 * A review handoff always carries an owner and a checkpoint, so a missing or late review is
 * asked about instead of filed as a stall. Explicit owner and recheck values win.
 * @pure
 */
export function withCosReviewWait(
	wait: TrackerBlockedWait,
	reason: string,
	now: number
): TrackerBlockedWait {
	if (!cosReviewSession(reason)) return wait;
	return {
		...wait,
		blocked_owner: wait.blocked_owner ?? 'Chief of Staff',
		blocked_recheck_at: wait.blocked_recheck_at ?? trackerIsoTime(now + cosReviewRecheckMs)
	};
}
