// @harness-uid u_gegpvyeolm
import type { TrackerArtifact } from '../../../utils/projects-sessions/trackerPlanning.types';
import type { TrackerBuildJob } from './trackerBuildJobs.types';

export type TrackerBuildJobDecision = Omit<TrackerBuildJob, 'token' | 'attempt' | 'kind'> & {
	kind: TrackerBuildJob['kind'] | 'return-design';
	stage: 'detail' | 'design';
	vote: string;
	designArtifact: TrackerArtifact;
};
