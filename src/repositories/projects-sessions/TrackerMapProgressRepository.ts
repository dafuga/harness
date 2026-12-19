// @harness-uid u_7jqalmvjl5
import type { SqliteDatabase } from '../../core/development-tooling/sqliteTypes';
import type { TrackerMapLink } from '../../utils/projects-sessions/trackerMapLink.types';
import type {
	TrackerMapClaimRow,
	TrackerMapCounts,
	TrackerMapDueItem
} from './TrackerMapProgressRepository.types';

const openItems = "i.deleted = 0 AND i.title IS NOT NULL AND i.status NOT IN ('done', 'ignored')";

/** Read open map-linked items and keep each one's last ticket counts in the local table. */
export class TrackerMapProgressRepository {
	constructor(private readonly database: SqliteDatabase) {}

	/** Open linked items whose last attempt is older than the interval, or whose map changed. */
	due(now: number, intervalMs: number): TrackerMapDueItem[] {
		return this.database
			.prepare(
				`SELECT i.id AS id, i.map AS map FROM items i
				LEFT JOIN tracker_item_map_progress p ON p.map_item_id = i.id
				WHERE ${openItems} AND i.map IS NOT NULL AND i.map <> ''
				AND (p.map_item_id IS NULL OR p.map_url <> i.map OR p.map_attempted_at <= ?)
				ORDER BY i.id`
			)
			.all(now - intervalMs) as TrackerMapDueItem[];
	}

	/** Open items that may name a ticket of this repository by title or notes. */
	claimRows(link: TrackerMapLink): TrackerMapClaimRow[] {
		return this.database
			.prepare(
				`SELECT i.title AS title, i.notes AS notes FROM items i WHERE ${openItems}
				AND (i.title LIKE ? OR i.notes LIKE ?)`
			)
			.all(
				`%${link.repo}#%`,
				`%github.com/${link.owner}/${link.repo}/issues/%`
			) as TrackerMapClaimRow[];
	}

	saveCounts(itemId: string, url: string, counts: TrackerMapCounts, now: number): void {
		this.database
			.prepare(
				`INSERT INTO tracker_item_map_progress(map_item_id, map_url, map_counts, map_attempted_at)
				VALUES (?, ?, ?, ?) ON CONFLICT(map_item_id) DO UPDATE SET map_url = excluded.map_url,
				map_counts = excluded.map_counts, map_error = NULL, map_failed_at = NULL,
				map_attempted_at = excluded.map_attempted_at`
			)
			.run(itemId, url, JSON.stringify(counts), now);
	}

	/** Keep the last counts for the same map; a changed map starts without counts. */
	saveFailure(itemId: string, url: string, error: string, now: number): void {
		this.database
			.prepare(
				`INSERT INTO tracker_item_map_progress(map_item_id, map_url, map_error, map_failed_at, map_attempted_at)
				VALUES (?, ?, ?, ?, ?) ON CONFLICT(map_item_id) DO UPDATE SET
				map_counts = CASE WHEN map_url = excluded.map_url THEN map_counts END,
				map_url = excluded.map_url, map_error = excluded.map_error,
				map_failed_at = excluded.map_failed_at, map_attempted_at = excluded.map_attempted_at`
			)
			.run(itemId, url, error, new Date(now).toISOString(), now);
	}
}
