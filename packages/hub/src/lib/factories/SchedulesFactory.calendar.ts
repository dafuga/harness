import { projectSchedules, validScheduleZone } from './SchedulesFactory';
import type { ScheduleInput, ScheduleViewState } from './SchedulesFactory.types';

export type SchedulesModel = ReturnType<typeof projectSchedules>;

export interface SchedulesCalendarView {
	state: ScheduleViewState;
	/** Message for the loading and error states; null when the month grid shows. */
	message: string | null;
	/** Projected month model for the default and empty states; null otherwise. */
	model: SchedulesModel | null;
}

export type SchedulesCalendarInput = ScheduleInput & { loading?: boolean };

/** @pure Projects the calendar month; invalid or missing data is denied, never sampled. */
export function projectSchedulesCalendar(input: SchedulesCalendarInput): SchedulesCalendarView {
	const denied = !Number.isFinite(input.now) || !validScheduleZone(input.timeZone);
	if (input.loading && !denied) return { state: 'loading', message: 'Loading…', model: null };
	if (denied || input.live === null)
		return { state: 'error', message: 'Live reminders unavailable.', model: null };
	const model = projectSchedules(input);
	const total = model.cells.reduce((sum, cell) => sum + cell.items.length, 0);
	return { state: total ? 'default' : 'empty', message: null, model };
}
