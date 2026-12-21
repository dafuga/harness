import type { projectSchedules } from './SchedulesFactory';
import type { ScheduleInput, ScheduleViewState } from './SchedulesFactory.types';

export type SchedulesModel = ReturnType<typeof projectSchedules>;

export interface SchedulesCalendarView {
	state: ScheduleViewState;
	/** Message for the loading and error states; null when the month grid shows normally. */
	message: string | null;
	/** Projected month model; kept on live-reminders unavailable so the grid still renders. */
	model: SchedulesModel | null;
	/** Explicit clock used for relative job timestamps on the chosen day. */
	now: number | null;
}

export type SchedulesCalendarInput = ScheduleInput & { loading?: boolean };
