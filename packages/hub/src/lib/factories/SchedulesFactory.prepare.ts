import { projectSchedules } from './SchedulesFactory';
import { projectSchedulesCalendar } from './SchedulesFactory.calendar';
import { projectSchedulesJobs } from './SchedulesFactory.jobs';
import type { ScheduleInput } from './SchedulesFactory.types';
import type {
	ScheduleListState,
	SchedulePrepareInput,
	ScheduleTab
} from './SchedulesFactory.prepare.types';
export type * from './SchedulesFactory.prepare.types';

export const scheduleTabs = ['Reminders', 'Repeating jobs', 'Calendar'] as const;

function listState(
	input: SchedulePrepareInput,
	compact: boolean,
	count: number
): ScheduleListState {
	const { loading, live } = input;
	if (compact && loading) return 'compact-loading';
	if (compact) return live === null ? 'compact-unavailable' : 'compact-empty';
	if (count) return 'default';
	if (loading) return 'loading';
	return live === null ? 'unavailable' : 'empty';
}

function jobSummary(jobs: ReturnType<typeof projectSchedulesJobs>): string {
	if (jobs.state === 'error') return 'Repeating jobs unavailable';
	if (jobs.state === 'loading') return 'Loading…';
	return jobs.active + ' repeating jobs on · ' + jobs.pausedCount + ' paused';
}

function isQuietOverview(
	input: SchedulePrepareInput,
	tab: ScheduleTab,
	scope: ScheduleInput['scope'],
	reminderCount: number
): boolean {
	if (tab !== 'Reminders' || reminderCount > 0) return false;
	return input.scope === 'both' && scope === 'both' && !input.runs?.length && !input.stored.length;
}

/** @pure Everything the Schedules page draws for one tab and scope. */
export function prepareSchedule(
	input: SchedulePrepareInput,
	tab: ScheduleTab,
	chosen?: ScheduleInput['scope']
) {
	const scope = chosen ?? input.scope;
	const scoped = { ...input, scope };
	const model = projectSchedules(scoped);
	const jobs = projectSchedulesJobs(scoped);
	// A quiet page: nothing at all to show in either area, so the header gives way to two links.
	const compact = isQuietOverview(input, tab, scope, model.reminders.length);
	const areas = (scope === 'both' ? (['work', 'personal'] as const) : [scope]).map((area) => ({
		title: area === 'work' ? 'Work' : 'Personal',
		rows: model.reminders.filter((row) => row.area === area)
	}));
	return {
		scope,
		compact,
		summary:
			tab === 'Repeating jobs'
				? jobSummary(jobs)
				: model.due + ' due now · ' + (model.reminders.length - model.due) + ' coming up',
		list: listState(input, compact, model.reminders.length),
		areas,
		model,
		jobs,
		calendar: projectSchedulesCalendar(scoped)
	};
}
