// @harness-uid u_5arlsrziks
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import { trackerHiddenItems } from '../../../utils/projects-sessions/trackerHiddenItems';
import type {
	TrackerHiddenItem,
	TrackerHiddenRow
} from '../../../utils/projects-sessions/trackerHiddenItems.types';

/**
 * The ids and titles of the items that no Hub page may show or name, deleted ones included, which
 * no other Tracker list returns. For this computer only: it is what its answers are checked with.
 */
export function readHiddenTrackerItems(database: SqliteDatabase): TrackerHiddenItem[] {
	const rows = database
		.prepare('SELECT id, title, status, agent, project, parent, deleted, sensitive FROM items')
		.all() as TrackerHiddenRow[];
	return trackerHiddenItems(rows);
}
