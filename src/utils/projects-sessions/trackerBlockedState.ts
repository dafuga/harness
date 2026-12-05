// @harness-uid u_dpdhywsyox
// @harness-uid u_blkstate01
import type { TrackerBlockedState } from './trackerBlockedState.types';

/** A 6-10 char Tracker item ID (letters + digits) outside URLs and file paths. */
const itemIdPattern = /(?<![\w/#.-])(?=[a-z]{0,9}\d)(?=\d{0,9}[a-z])[a-z0-9]{6,10}(?![\w-]|\.\w)/gi;
const nonItemTokens = new Set(['sha256', 'sha512', 'base32', 'base64', 'oauth2']);
const workDependencyPattern =
	/\b(?:(?:wait(?:ing|s)?\s+(?:(?:only|just)\s+)?(?:on|for)|blocked\s+(?:on|by)|depends?\s+on|pending)\s+(?:the\s+)?(?:box|grok-box|harbor|nuc|mbp|mac|computer|machine|host|server|infra|ci|build|deploy|release|pr|item|vendor|registrar|dns|upstream|external|third[- ]party|outside\s+party|support|client)|(?:grok-box|daniel-primary-mbp|harbor-mbp|offline\s+(?:computer|machine|box|host))|once\s+[\w.-]+\s+is\s+(?:back|online|reachable|up))\b/i;
const prRefPattern = /\b(?:pr|pull|issue)\s*#\d+\b/i;

/** @pure True when an item is parked until a future instant. */
export function isTrackerParked(
	parkedUntil: string | null | undefined,
	now: number = Date.now()
): boolean {
	if (!parkedUntil) return false;
	const until = Date.parse(parkedUntil);
	return Number.isFinite(until) && until > now;
}

/** @pure The timestamp of the newest `blocked:` note, or null if none was recorded. */
export function latestBlockedAt(
	notes?: readonly { at: string; text: string }[] | null
): string | null {
	if (!notes?.length) return null;
	let best: { at: string; ms: number } | null = null;
	for (const note of notes) {
		if (!/^blocked:/i.test(note.text.trim())) continue;
		const ms = Date.parse(note.at);
		if (Number.isFinite(ms) && (best === null || ms > best.ms)) best = { at: note.at, ms };
	}
	return best?.at ?? null;
}

/** @pure True when Daniel answered at or after the latest block timestamp. */
export function isAnsweredAfterBlock(
	item: Pick<TrackerBlockedState, 'answered_at' | 'asked_at' | 'notes_log'>,
	blockedAt?: string | null
): boolean {
	if (!item.answered_at) return false;
	const answeredMs = Date.parse(item.answered_at);
	if (!Number.isFinite(answeredMs)) return false;
	const ref = blockedAt ?? latestBlockedAt(item.notes_log) ?? item.asked_at ?? null;
	if (!ref) return true;
	const refMs = Date.parse(ref);
	return !Number.isFinite(refMs) || answeredMs >= refMs;
}

/** @pure True when a blocked reason names another item, PR, computer, or outside party. */
export function isBlockedOnWorkReason(reason: string | null | undefined): boolean {
	if (!reason?.trim()) return false;
	if (workDependencyPattern.test(reason) || prRefPattern.test(reason)) return true;
	for (const match of reason.matchAll(itemIdPattern)) {
		if (!nonItemTokens.has(match[0].toLowerCase())) return true;
	}
	return false;
}

/**
 * @pure True only when a blocked item actually waits on Daniel: unresolved `needs_daniel`,
 * not parked, not answered since the block, and not waiting on another item/computer/external party.
 */
export function isBlockedOnDaniel(
	item: TrackerBlockedState,
	now: number = Date.now(),
	blockedAt?: string | null
): boolean {
	if (item.status !== 'blocked') return false;
	if (isTrackerParked(item.parked_until, now)) return false;
	if (!item.needs_daniel || item.resolved) return false;
	if (isAnsweredAfterBlock(item, blockedAt)) return false;
	return !isBlockedOnWorkReason(item.blocked_reason);
}
