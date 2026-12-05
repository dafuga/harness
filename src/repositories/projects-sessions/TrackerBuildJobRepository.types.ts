// @harness-uid u_rrdu6jpubv
import type { TrackerItemRow } from './TrackerItemReadRepository.types';

export interface TrackerBuildJobLease {
	item: string;
	vote: string;
	host: string;
	token: string;
	attempt: number;
	expires: number;
	cores: number;
	ramGB: number;
}

export type TrackerBuildJobCandidate = TrackerItemRow & {
	previous_host: string | null;
	attempt: number | null;
};
