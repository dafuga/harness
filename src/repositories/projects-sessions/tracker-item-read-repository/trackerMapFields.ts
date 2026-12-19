// @harness-uid u_ok2d6w4afd
import type { TrackerItemRow } from '../TrackerItemReadRepository.types';
import type { TrackerMapCounts, TrackerMapFields } from '../TrackerMapProgressRepository.types';

const noCounts = { done: null, total: null, working: null, blocked: null, checkedAt: null };

/** The item's map link and the counts last read for that same map; a replaced map reads as none. */
export function trackerMapFields(row: TrackerItemRow): TrackerMapFields {
	const map = row.map ?? null;
	if (!map || row.map_url !== map) return { map, mapProgress: null };
	const counts = row.map_counts ? (JSON.parse(row.map_counts) as TrackerMapCounts) : noCounts;
	if (!row.map_counts && !row.map_error) return { map, mapProgress: null };
	return {
		map,
		mapProgress: {
			...noCounts,
			...counts,
			error: row.map_error ?? null,
			failedAt: row.map_failed_at ?? null
		}
	};
}
