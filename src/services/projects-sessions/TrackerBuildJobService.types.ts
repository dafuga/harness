// @harness-uid u_y6fc2rd2ni
import type {
	TrackerBuildJob,
	TrackerBuildJobRequest
} from './tracker-build-jobs/trackerBuildJobs.types';

export type TrackerBuildJobFinish = Extract<TrackerBuildJobRequest, { action: 'finish' }>;
export type TrackerBuildJobResponse = { job: TrackerBuildJob | null } | { accepted: boolean };
