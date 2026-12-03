// @harness-uid u_g7kdpz7bel
import { recordWatchdogAlert } from '../tracker-native-runtime-service/trackerHostWatchdogAlerts';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';

const shortIdLength = 6;

type BlockedWaiterRow = {
	id: string;
	title: string | null;
	blocked_reason: string;
};

/** Match a 6-char item ID prefix as a word boundary in free-text blocker reasons. */
export function mentionsItemId(reason: string | null | undefined, itemId: string): boolean {
	const shortId = itemId.slice(0, shortIdLength);
	if (!reason || shortId.length < shortIdLength) return false;
	const escaped = shortId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	return new RegExp(`\\b${escaped}`, 'i').test(reason);
}

/**
 * When an item finishes, alert Chief of Staff for every blocked item whose block reason names it.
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
			`SELECT id, title, blocked_reason FROM items
		WHERE deleted = 0 AND status = 'blocked' AND blocked_reason IS NOT NULL AND id <> ?`
		)
		.all(done.itemId) as BlockedWaiterRow[];
	const shortDone = done.itemId.slice(0, shortIdLength);
	const doneLabel = done.title ? `${shortDone} (${done.title})` : shortDone;
	let alerted = 0;
	for (const waiter of rows) {
		if (!mentionsItemId(waiter.blocked_reason, done.itemId)) continue;
		const shortWaiter = waiter.id.slice(0, shortIdLength);
		recordWatchdogAlert(
			store,
			{
				itemId: waiter.id,
				kind: 'blocker-done',
				reason: `Blocker ${doneLabel} is done; [${shortWaiter}] was blocked with "${waiter.blocked_reason}". Unblock/relaunch or update its blocker.`,
				identity: `${done.itemId}:${waiter.id}`,
				localOnly: true
			},
			now
		);
		alerted += 1;
	}
	return alerted;
}
