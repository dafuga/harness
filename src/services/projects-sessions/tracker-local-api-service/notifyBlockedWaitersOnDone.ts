// @harness-uid u_g7kdpz7bel
import { resolveUpstreamId } from '../tracker-native-runtime-service/trackerDependencyWaits';
import { recordWatchdogAlert } from '../tracker-native-runtime-service/trackerHostWatchdogAlerts';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { BlockedWaiterRow } from './notifyBlockedWaitersOnDone.types';

const shortIdLength = 6;

/** Match a 6-char item ID prefix as a word boundary in free-text blocker reasons. */
export function mentionsItemId(reason: string | null | undefined, itemId: string): boolean {
	const shortId = itemId.slice(0, shortIdLength);
	if (!reason || shortId.length < shortIdLength) return false;
	const escaped = shortId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	return new RegExp(`\\b${escaped}`, 'i').test(reason);
}

/**
 * When an item finishes, alert Chief of Staff for every blocked item whose block reason names it.
 * An item waiting for approval is skipped: finishing the artifact is not the decision.
 * Uses persistent watchdog alerts so busy or offline CoS sessions cannot miss the unblock signal.
 */
export function notifyBlockedWaitersOnDone(
	store: TrackerPersistenceService,
	done: { itemId: string; action: string | undefined; title?: string | null },
	now: number
): number {
	if (done.action !== 'done') return 0;
	const rows = store.database
		.prepare(
			`SELECT id, title, blocked_reason, blocked_on, blocked_owner, blocked_recheck_at, owner FROM items
		WHERE deleted = 0 AND status = 'blocked' AND blocked_reason IS NOT NULL
		AND blocked_approval IS NULL AND id <> ?`
		)
		.all(done.itemId) as BlockedWaiterRow[];
	const shortDone = done.itemId.slice(0, shortIdLength);
	const doneLabel = done.title ? `${shortDone} (${done.title})` : shortDone;
	let alerted = 0;
	for (const waiter of rows) {
		// A structured blocked_on is authoritative: a superseded upstream named only in the
		// reason text must not wake the waiter. Legacy waits keep the free-text mention match.
		const matches = waiter.blocked_on
			? resolveUpstreamId(store.database, waiter.blocked_on.trim().toLowerCase()) === done.itemId
			: mentionsItemId(waiter.blocked_reason, done.itemId);
		if (!matches) continue;
		const shortWaiter = waiter.id.slice(0, shortIdLength);
		const owner = waiter.blocked_owner ?? waiter.owner;
		const waitDetail = [
			owner && `owner ${owner}`,
			waiter.blocked_recheck_at && `recheck ${waiter.blocked_recheck_at}`
		].filter(Boolean);
		recordWatchdogAlert(
			store,
			{
				itemId: waiter.id,
				kind: 'blocker-done',
				reason: `Blocker ${doneLabel} is done; [${shortWaiter}] was blocked with "${waiter.blocked_reason}"${waitDetail.length ? ` (${waitDetail.join(', ')})` : ''}. Unblock/relaunch or update its blocker.`,
				identity: `${done.itemId}:${waiter.id}`,
				localOnly: true
			},
			now
		);
		alerted += 1;
	}
	return alerted;
}
