// @harness-uid u_46eur7qage
import type { TrackerScheduleFields } from '../../../utils/projects-sessions/trackerScheduleHold.types';

export interface TrackerDependencyBlock extends TrackerScheduleFields {
	id: string;
	blocked_reason: string;
	blocked_on: string | null;
	blocked_gates?: string | null;
	blocked_parked?: number | string | null;
	parked_until?: string | null;
	kind: string | null;
	every: string | null;
	auto: string | null;
	launch_target: string | null;
	computer: string | null;
}

export interface TrackerDependencyMatch {
	id: string;
	status: string;
}
