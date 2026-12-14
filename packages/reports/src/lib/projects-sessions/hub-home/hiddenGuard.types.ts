// @harness-uid u_p4n4j72hbz
import type {
	TrackerItemRecord,
	TrackerRunRecord,
	TrackerSources
} from '../project-overview/projectOverviewTracker.types';

/** What one full Tracker read says may leave this computer. */
export interface GuardedSources {
	/** The same read without hidden items, their steps and sessions, and text that quotes one. */
	sources: TrackerSources;
	/** Applies the same to items read on their own. */
	clean: (items: TrackerItemRecord[]) => TrackerItemRecord[];
	cleanRuns: (runs: TrackerRunRecord[]) => TrackerRunRecord[];
}

export interface HiddenNames {
	ids: string[];
	/** Titles as words, found by their first two words. */
	titles: Map<string, string[][]>;
}

/** Says whether a text names a hidden item by title or id. */
export type QuoteTest = (text?: string | null) => boolean;
