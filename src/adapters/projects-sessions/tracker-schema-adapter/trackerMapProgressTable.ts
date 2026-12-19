// @harness-uid u_numvdskikm
/**
 * Local map ticket counts, written by the node that polls GitHub. They are not journalled:
 * a poll every two minutes would otherwise replicate an operation per linked item.
 */
export const trackerMapProgressTable = `
CREATE TABLE IF NOT EXISTS tracker_item_map_progress(
	map_item_id TEXT PRIMARY KEY, map_url TEXT NOT NULL, map_counts TEXT, map_error TEXT,
	map_failed_at TEXT, map_attempted_at INTEGER NOT NULL
);
`;
