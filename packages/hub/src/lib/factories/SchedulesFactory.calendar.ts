import { projectSchedules, validScheduleZone } from './SchedulesFactory';
import type {
	SchedulesCalendarInput,
	SchedulesCalendarView
} from './SchedulesFactory.calendar.types';
export type * from './SchedulesFactory.calendar.types';

/** @pure Projects the calendar month; invalid zone/clock is denied, missing live keeps the grid. */
export function projectSchedulesCalendar(input: SchedulesCalendarInput): SchedulesCalendarView {
	const denied = !Number.isFinite(input.now) || !validScheduleZone(input.timeZone);
	if (input.loading && !denied)
		return { state: 'loading', message: 'Loading…', model: null, now: input.now };
	if (denied)
		return { state: 'error', message: 'Live reminders unavailable.', model: null, now: null };
	const model = projectSchedules(input);
	if (input.live === null)
		return { state: 'error', message: 'Live reminders unavailable.', model, now: input.now };
	const total = model.cells.reduce((sum, cell) => sum + cell.items.length, 0);
	return { state: total ? 'default' : 'empty', message: null, model, now: input.now };
}
