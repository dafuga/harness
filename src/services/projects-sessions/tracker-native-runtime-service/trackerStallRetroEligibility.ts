import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { dependencyWaitFor, dependencyWaitHandlesReport } from './trackerDependencyWaits';
import { detachedCheckHandlesReport } from './trackerDetachedCheckAlerts';
import { expectedWait, hasActiveLiveTmuxOwner } from './trackerExpectedWait';
import type { TrackerStallEvent } from './trackerStallRetros.types';

const day = 24 * 60 * 60_000;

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
	if (item.status === 'done' || hasActiveLiveTmuxOwner(item)) return false;
	if (event.kind === 'failed') return true;
	return !expectedWait(item, event);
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
