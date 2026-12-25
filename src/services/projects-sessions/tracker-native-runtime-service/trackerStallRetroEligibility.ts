import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { dependencyWaitFor, dependencyWaitHandlesReport } from './trackerDependencyWaits';
import { detachedCheckHandlesReport } from './trackerDetachedCheckAlerts';
import { expectedWait, hasActiveLiveTmuxOwner } from './trackerExpectedWait';
import { stallDigest } from './trackerStallEvents';
import type { TrackerStallEvent } from './trackerStallRetros.types';

const day = 24 * 60 * 60_000;
const sharedCauseMetaPrefix = 'stall_cause_retro:';
const plannedHoldReasonPattern =
	/^(?:planned hold|held on purpose|(?:paused|held|deferred) by (?:daniel|chief of staff|operator)|folded into\b|part of [a-z0-9]{6,10}\b)\b/i;

/**
 * Linking an existing prerequisite to an already-reported stall is bookkeeping, not a new
 * stall: a pending wait without a recheck checkpoint still escapes the gate above, so the
 * duplicate report is suppressed here instead of appending a second cause to the retro.
 */
export function linksExistingPrerequisite(
	store: TrackerPersistenceService,
	parent: TrackerItem,
	retro: TrackerItem | undefined,
	event: TrackerStallEvent
): boolean {
	return Boolean(
		retro &&
		retro.status !== 'done' &&
		retro.status !== 'ignored' &&
		event.kind === 'blocked' &&
		dependencyWaitFor(store.database, parent)?.upstreamId
	);
}

export function eligibleParent(
	store: TrackerPersistenceService,
	item: TrackerItem,
	event: TrackerStallEvent
): boolean {
	if (!item.title || item.title.startsWith('Retro: ') || item.deleted || item.status === 'ignored')
		return false;
	// A verified dependency wait owns both the block and the run-exit report (see the waits
	// module). A closed item (done) never retros, duplicate or canonical.
	if (dependencyWaitHandlesReport(store, item, store.now(), event.reason)) return false;
	// A detached-verification handoff (shared check + GitHub checks, then merge owner) is an
	// expected wait while active; failed or superseded handoffs alert once via the monitor.
	if (detachedCheckHandlesReport(store, item, store.now())) return false;
	if (item.status === 'done' || isQuietHold(item, event.reason, store.now())) return false;
	if (event.kind === 'failed') return true;
	return !expectedWait(item, event);
}

function isQuietHold(item: TrackerItem, reason: string, now: number): boolean {
	return (
		hasActiveLiveTmuxOwner(item) || Boolean(item.schedule_hold) || isPlannedHold(item, reason, now)
	);
}

/** True when a block is a planned hold (future recheck date or explicit CoS/Daniel pause). */
export function isPlannedHold(item: TrackerItem, reason: string | undefined, now: number): boolean {
	if (item.status === 'blocked' && item.blocked_recheck_at) {
		const recheck = Date.parse(item.blocked_recheck_at);
		if (Number.isFinite(recheck) && recheck > now) return true;
	}
	const candidates = [reason, item.status === 'blocked' ? item.blocked_reason : undefined];
	return candidates.some((text) => Boolean(text && plannedHoldReasonPattern.test(text.trim())));
}

export function matchingRetro(retros: readonly TrackerItem[], cause: string, now: number) {
	const active = retros.find(
		({ status, notes_log }) =>
			status !== 'done' &&
			status !== 'ignored' &&
			notes_log.some(({ text }) => text.includes(`\nStall cause ${cause}, report `))
	);
	return active ?? retros.find(({ created_at }) => now - Date.parse(created_at ?? '') < day);
}

/**
 * Cross-item cause key for sharing one retro across parents. Idle-session stalls belong to
 * individual sessions (e.g. idle after check-in vs idle after unblocking) and stay per-parent.
 */
export function sharedStallCause(
	kind: TrackerStallEvent['kind'],
	reason: string
): string | undefined {
	if (kind === 'idle' || /idle at (?:the|its) composer/i.test(reason)) return undefined;
	return stallDigest(
		reason
			.toLowerCase()
			.replace(/\brun #\d+\b/g, 'run')
			.replace(/\bauto-[a-z0-9]{6,10}(?:-r\d+)?\b/g, 'session')
			.replace(/\btracker (?:stop|launch) [a-z0-9]{6,10}\b/g, 'tracker cmd')
			.replace(/\bitem [a-z0-9]{6,10}\b/g, 'item')
			.replace(/\s+/g, ' ')
	);
}

/** Find an existing open retro anywhere in the store for the same shared stall cause. */
export function matchingSharedCauseRetro(
	store: TrackerPersistenceService,
	items: TrackerItemReadRepository,
	sharedCause: string,
	fallbackCause: string
): TrackerItem | undefined {
	const cachedId = store.getMeta(`${sharedCauseMetaPrefix}${sharedCause}`);
	if (cachedId) {
		const cached = items.getStored(cachedId);
		if (isOpenRetro(cached)) return cached;
	}
	const row = store.database
		.prepare(
			`SELECT id FROM items
			WHERE deleted = 0 AND status NOT IN ('done', 'ignored') AND title LIKE 'Retro: %'
			AND EXISTS (SELECT 1 FROM item_notes n WHERE n.item_id = items.id AND n.text LIKE ?)
			ORDER BY created_at ASC, id ASC LIMIT 1`
		)
		.get(`%\nStall cause ${fallbackCause}, report %`) as { id: string } | undefined;
	return row ? items.getStored(row.id) : undefined;
}

export function rememberSharedCauseRetro(
	store: TrackerPersistenceService,
	cause: string,
	itemId: string
): void {
	store.writeMeta({ [`${sharedCauseMetaPrefix}${cause}`]: itemId });
}

function isOpenRetro(item: TrackerItem | undefined): item is TrackerItem {
	return Boolean(
		item?.title?.startsWith('Retro: ') &&
		!item.deleted &&
		item.status !== 'done' &&
		item.status !== 'ignored'
	);
}
