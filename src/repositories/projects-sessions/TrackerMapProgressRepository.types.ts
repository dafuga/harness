// @harness-uid u_7jqalmvjl5
/** Ticket counts read from one map's GitHub sub-issues. */
export interface TrackerMapCounts {
	/** Tickets closed as completed. */
	done: number;
	/** Every ticket except those closed as not planned or duplicate. */
	total: number;
	/** Open tickets with an assignee or an open tracker item for them. */
	working: number;
	/** Open tickets with at least one open blocker. */
	blocked: number;
	/** ISO time of the read that produced these counts. */
	checkedAt: string;
}

/** Local poll state joined onto item rows. */
export interface TrackerMapProgressRow {
	map_url: string | null;
	map_counts: string | null;
	map_error: string | null;
	map_failed_at: string | null;
}

/** Public map progress: the last good counts (null before any) and the last read failure. */
export type TrackerMapProgress = {
	[Key in keyof TrackerMapCounts]: TrackerMapCounts[Key] | null;
} & { error: string | null; failedAt: string | null };

export interface TrackerMapFields {
	map: string | null;
	mapProgress: TrackerMapProgress | null;
}

export interface TrackerMapDueItem {
	id: string;
	map: string;
}

export interface TrackerMapClaimRow {
	title: string | null;
	notes: string | null;
}
