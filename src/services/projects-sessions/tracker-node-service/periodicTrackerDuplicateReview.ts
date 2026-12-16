// @harness-uid u_gvqtr5mdwv
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { checkTrackerItem } from '../../../utils/projects-sessions/checkTrackerItem';
import { trackerOverloadTitle } from '../tracker-machine-service/trackerOverloadAlerts';
import { recordWatchdogAlert } from '../tracker-native-runtime-service/trackerHostWatchdogAlerts';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';

const reviewIntervalMs = 60 * 60 * 1000;
const itemsPerTick = 20;
const overloadPrefix = trackerOverloadTitle('');

/** Review a bounded batch per tick. Only the hub installs this worker. */
export function periodicTrackerDuplicateReview(
	store: TrackerPersistenceService,
	now: () => number
) {
	const items = new TrackerItemReadRepository(store.database, now);
	let lastSweep = -Infinity;
	let ranked: ReturnType<typeof items.candidates> = [];
	let cursor = 0;
	return async () => {
		const at = now();
		if (cursor === ranked.length) {
			if (at - lastSweep < reviewIntervalMs) return;
			ranked = items
				.candidates(at)
				.filter(({ notes, status }) => status !== 'ignored' && !hasDuplicateOverride(notes))
				// Each overload after recovery is a separate incident on the same computer.
				.filter(
					({ status, agent, title }) =>
						!(status === 'done' && agent === 'tracker' && title?.startsWith(overloadPrefix))
				)
				.sort(completedThenOldest);
			lastSweep = at;
			cursor = 0;
		}
		const end = Math.min(cursor + itemsPerTick, ranked.length);
		while (cursor < end) {
			const item = ranked[cursor];
			if (item.title && item.status !== 'done') {
				const unrelated = ranked
					.slice(0, cursor)
					.filter((candidate) => !linkedItems(item, candidate));
				const { open } = checkTrackerItem(unrelated, item.title, { agent: item.agent, now: at });
				for (const candidate of open)
					proposeTrackerMerge(store, { itemId: item.id, originalId: candidate.id }, at);
			}
			cursor++;
		}
	};
}

export function hasDuplicateOverride(notes: string | null): boolean {
	return /^Tracker add override: /m.test(notes ?? '');
}

export function linkedItems(
	item: { id: string; parent?: string | null },
	candidate: { id: string; parent?: string | null }
): boolean {
	return (
		Boolean(item.parent && candidate.id.startsWith(item.parent)) ||
		Boolean(candidate.parent && item.id.startsWith(candidate.parent))
	);
}

function completedThenOldest(
	left: { id: string; status: string | null; created_at: string | null },
	right: { id: string; status: string | null; created_at: string | null }
): number {
	const byStatus = Number(right.status === 'done') - Number(left.status === 'done');
	if (byStatus !== 0) return byStatus;
	const byCreation = (left.created_at ?? '').localeCompare(right.created_at ?? '');
	return byCreation === 0 ? left.id.localeCompare(right.id) : byCreation;
}

export function proposeTrackerMerge(
	store: TrackerPersistenceService,
	{ itemId, originalId, key }: { itemId: string; originalId: string; key?: string },
	at: number
): void {
	const ids = [itemId, originalId].sort();
	const reason = `Possible duplicate Tracker work: review ${ids[0]} and ${ids[1]} and merge their scope if appropriate.`;
	const existing = store.database.prepare(
		'SELECT 1 FROM item_notes WHERE item_id IN (?, ?) AND text = ? LIMIT 1'
	);
	if (existing.get(...ids, `watchdog cos-message: ${reason}`)) return;
	recordWatchdogAlert(
		store,
		{
			itemId,
			key: key ?? `duplicate-review:${ids.join(':')}`,
			kind: 'cos-message',
			reason,
			identity: originalId
		},
		at
	);
}
