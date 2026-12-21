import type { HomeRun } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { ScheduleInput, ScheduleViewState } from './SchedulesFactory.types';

/** One repeating job as the Schedules jobs list shows it. */
export interface SchedulesJobRow {
	key: string;
	job: HomeRun;
	title: string;
	/** Agent, schedule and machine, as one quiet line. */
	line1: string;
	/** Next or Paused, plus the last run and optional reported result, as the second quiet line. */
	line2: string;
	paused: boolean;
	/** A tracker Run now command exists for the current job version. */
	canRun: boolean;
	/** A tracker Pause or Resume command exists for the current job version. */
	canToggle: boolean;
}

export interface SchedulesJobsView {
	state: ScheduleViewState;
	rows: SchedulesJobRow[];
	active: number;
	pausedCount: number;
	/** Message for the empty, loading and error states; null when rows show. */
	message: string | null;
}

export type SchedulesJobsInput = ScheduleInput & { loading?: boolean };
