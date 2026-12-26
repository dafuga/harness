import type { ScheduleInput } from './SchedulesFactory.types';
import type { scheduleTabs } from './SchedulesFactory.prepare';

export type ScheduleTab = (typeof scheduleTabs)[number];

/** Which body the reminders tab draws. */
export type ScheduleListState =
	| 'default'
	| 'empty'
	| 'loading'
	| 'unavailable'
	| 'compact-empty'
	| 'compact-loading'
	| 'compact-unavailable';

export type SchedulePrepareInput = ScheduleInput & { loading?: boolean };
