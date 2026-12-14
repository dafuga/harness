// @harness-uid u_xba7ieg4je
import type { TrackerDigest, TrackerItem } from '../TrackerItemReadRepository.types';

export type TrackerBriefInProgressItem = Pick<
	TrackerItem,
	'id' | 'title' | 'kind' | 'priority' | 'stage' | 'owner' | 'agent' | 'model' | 'computer'
>;

export type TrackerBriefDigest = Pick<
	TrackerDigest,
	| 'generated_at'
	| 'local_time'
	| 'today'
	| 'projects'
	| 'daniel_decisions'
	| 'needs_options'
	| 'pings'
	| 'to_unblock'
	| 'blocked_on_cos'
	| 'counts'
> & {
	in_progress: TrackerBriefInProgressItem[];
};
