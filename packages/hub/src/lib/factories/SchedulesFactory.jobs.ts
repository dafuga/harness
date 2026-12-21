import { jobCommand, projectSchedules, validScheduleZone } from './SchedulesFactory';
import { formatLastRun, formatScheduleTime } from './SchedulesFactory.format';
import type { SchedulesJobsInput, SchedulesJobsView } from './SchedulesFactory.jobs.types';
export type * from './SchedulesFactory.jobs.types';

/** @pure Projects repeating jobs for the list; invalid or missing data is denied, never sampled. */
export function projectSchedulesJobs(input: SchedulesJobsInput): SchedulesJobsView {
	const denied = !Number.isFinite(input.now) || !validScheduleZone(input.timeZone);
	if (input.loading && !denied)
		return { state: 'loading', rows: [], active: 0, pausedCount: 0, message: 'Loading…' };
	if (denied || input.runs === null)
		return {
			state: 'error',
			rows: [],
			active: 0,
			pausedCount: 0,
			message: 'Repeating jobs unavailable.'
		};
	const rows = projectSchedules(input).jobs.flatMap((row) => {
		const job = row.job;
		if (!job) return [];
		const next = job.paused
			? 'Paused'
			: 'Next: ' + formatScheduleTime(job.at, input.now, input.timeZone);
		return [
			{
				key: row.key,
				job,
				title: job.title,
				line1: [job.agent, job.scheduleText, job.machine].filter(Boolean).join(' · '),
				line2: `${next} · Last: ${formatLastRun(job, input.now, input.timeZone)}`,
				paused: job.paused,
				canRun: jobCommand(job, 0, row.key) !== null,
				canToggle: jobCommand(job, 1, row.key) !== null
			}
		];
	});
	const active = rows.filter((row) => !row.paused).length;
	return {
		state: rows.length ? 'default' : 'empty',
		rows,
		active,
		pausedCount: rows.length - active,
		message: rows.length ? null : 'No repeating jobs here.'
	};
}
