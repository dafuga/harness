// @harness-uid u_ycw5btyp23
import type { TrackerMapProgress } from '../../../../../../src/repositories/projects-sessions/TrackerMapProgressRepository.types';
import type { IncludedTrackerItem } from '../project-overview/projectOverviewTracker.types';
import type { HomeWorkRow } from './homeLive.types';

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
	row: HomeWorkRow;
	priority?: 'urgent' | 'normal' | 'low';
	/** The item's due time, which is the ETA of running work. */
	due?: string | null;
	pr?: HomeBoardPr;
	notes?: HomeBoardNote[];
	/** Linked Wayfinder map URL, when this item tracks a map. */
	map?: string;
	/** Ticket progress last read for the linked Wayfinder map. */
	mapProgress?: TrackerMapProgress;
}

/** What a card is ordered by, on the Mac and in the board's own columns. */
export type HomeBoardRanked = Pick<HomeBoardCard, 'priority' | 'row'> & { column: string };

/** Every item of one project by column, counted before the card limit. */
export type HomeBoardCount = { project: string } & Record<HomeBoardColumn, number>;

export interface HomeBoard {
	cards: HomeBoardCard[];
	counts: HomeBoardCount[];
}

export interface HomeBoardWork {
	item: IncludedTrackerItem;
	row: HomeWorkRow;
}
