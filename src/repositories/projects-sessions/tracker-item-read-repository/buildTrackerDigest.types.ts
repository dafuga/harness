// @harness-uid u_xba7ieg4je
import type { TrackerDigestItem, TrackerProjectStatus } from '../TrackerItemReadRepository.types';
import type { TrackerRunReadRepository } from '../TrackerRunReadRepository';

export type StoredRecurringResult = { occurrence: string; status: string; note?: string | null };
export type TrackerDigestSources = {
	runs: TrackerRunReadRepository;
	projects: TrackerProjectStatus[];
	doneIds?: readonly string[];
};

export type TrackerRecurringProblem = TrackerDigestItem & {
	every: string;
	every_tz: string;
	missed: string | null;
	missed_local: string | null;
	failed: { occurrence: string; note: string | null } | null;
	failed_local: string | null;
};
