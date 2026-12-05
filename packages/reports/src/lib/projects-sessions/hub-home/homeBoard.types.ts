// @harness-uid u_ycw5btyp23
import type { IncludedTrackerItem } from '../project-overview/projectOverviewTracker.types';
import type { HomeWorkRow } from './homeLive.types';
import type { HubArea } from './hubScope.types';

export type HomeBoardColumn = 'todo' | 'progress' | 'blocked' | 'done';

export interface HomeBoardNote {
	at: string;
	text: string;
}

/** The newest pull request a task's notes link, and whether a note says it merged. */
export interface HomeBoardPr {
	number: number;
	url: string;
	merged?: true;
}

/** One Tracker item on the board. */
export interface HomeBoardCard {
	column: HomeBoardColumn;
	project: string;
	area?: HubArea;
	row: HomeWorkRow;
	priority?: 'urgent' | 'normal' | 'low';
	/** The item's due time, which is the ETA of running work. */
	due?: string | null;
	pr?: HomeBoardPr;
	notes?: HomeBoardNote[];
}

/** What a card is ordered by, on the Mac and in the board's own columns. */
export type HomeBoardRanked = Pick<HomeBoardCard, 'priority' | 'row'> & { column: string };

/** Every item of one project by column, counted before the card limit. */
export type HomeBoardCount = { project: string; area?: HubArea } & Record<HomeBoardColumn, number>;

export interface HomeBoard {
	cards: HomeBoardCard[];
	counts: HomeBoardCount[];
}

export interface HomeBoardWork {
	item: IncludedTrackerItem;
	row: HomeWorkRow;
}
