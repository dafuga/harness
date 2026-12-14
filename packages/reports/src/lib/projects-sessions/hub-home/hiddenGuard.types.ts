// @harness-uid u_p4n4j72hbz
import type {
	TrackerItemRecord,
	TrackerRunRecord,
	TrackerSources
} from '../project-overview/projectOverviewTracker.types';

/** What may leave this computer, by the items that may not. */
export interface HiddenGuard {
	/** Items without hidden ones and their steps, and without text that names one. */
	clean: (items: TrackerItemRecord[]) => TrackerItemRecord[];
	/** Sessions of other items only, without a reason that names a hidden one. */
	cleanRuns: (runs: TrackerRunRecord[]) => TrackerRunRecord[];
	/** The same for one full Tracker read. */
	cleanSources: (all: TrackerSources, now: number) => TrackerSources;
}

export interface HiddenNames {
	ids: string[];
	/** Titles as words, found by their first two words. */
	titles: Map<string, string[][]>;
}

/** Says whether a text names a hidden item by title or id. */
export type QuoteTest = (text?: string | null) => boolean;
