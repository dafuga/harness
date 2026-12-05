// @harness-uid u_ksy76trvsj
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import type { TrackerAncestorHold } from '../../../services/agents-providers/tracker-dispatcher-service/ancestorPause.types';
import type { TrackerLaunchIntent } from '../../../services/agents-providers/TrackerDispatcherService.types';
import { trackerClockMilliseconds } from '../../../utils/projects-sessions/nextTrackerClock';
import {
	ancestorLaunchHold,
	trackerAncestorPause,
	trackerAncestorSkipNote
} from '../../../services/agents-providers/tracker-dispatcher-service/ancestorPause';
import type { TrackerAncestorRow } from '../../../services/agents-providers/tracker-dispatcher-service/ancestorPause.types';
import type { TrackerDispatchRow } from '../TrackerDispatchRepository.types';

/** Walk the item's parent chain to the nearest ancestor that stops its automatic launches. */
export function trackerAncestorHold(
	database: SqliteDatabase,
	item: Pick<TrackerDispatchRow, 'id' | 'parent' | 'clocks'>,
	now: number
): TrackerAncestorHold | undefined {
	const seen = new Set([item.id]);
	let ancestor = parentOf(database, item.parent);
	while (ancestor && !seen.has(ancestor.id)) {
		seen.add(ancestor.id);
		const pause = Number(ancestor.deleted) ? null : trackerAncestorPause(ancestor, now);
		if (pause) {
			const reason = `ancestor ${ancestor.id.slice(0, 6)} is ${pause.state}`;
			const requested = (JSON.parse(item.clocks) as { auto?: string }).auto ?? '';
			return {
				reason,
				sinceLaunch: pause.since > trackerClockMilliseconds(requested),
				noted: hasNote(database, item.id, trackerAncestorSkipNote(reason))
			};
		}
		ancestor = parentOf(database, ancestor.parent);
	}
	return undefined;
}

/** A launch skipped for its parent chain is waiting on purpose. */
export function skippedByAncestor(
	database: SqliteDatabase,
	row: Pick<TrackerDispatchRow, 'id' | 'parent' | 'clocks'> & { source: string },
	now: number
): boolean {
	const ancestorHold = trackerAncestorHold(database, row, now);
	return ancestorLaunchHold({ ancestorHold }, row.source as TrackerLaunchIntent['source']) !== null;
}

/** A parent is stored as an item id or a prefix of one. */
function parentOf(database: SqliteDatabase, reference: string | null) {
	if (!reference) return undefined;
	return database
		.prepare(
			`SELECT id, parent, deleted, status, blocked_reason, parked_until, schedule_never, clocks
			FROM items WHERE substr(id, 1, length(?)) = ? ORDER BY (id = ?) DESC, id LIMIT 1`
		)
		.get(reference, reference, reference) as TrackerAncestorRow | undefined;
}

function hasNote(database: SqliteDatabase, itemId: string, text: string): boolean {
	return Boolean(
		database
			.prepare('SELECT 1 FROM item_notes WHERE item_id = ? AND text = ? LIMIT 1')
			.get(itemId, text)
	);
}
