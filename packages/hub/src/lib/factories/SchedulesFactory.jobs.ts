import type { HomeRun } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { jobCommand, projectSchedules, validScheduleZone } from './SchedulesFactory';
import type { ScheduleInput, ScheduleViewState } from './SchedulesFactory.types';

/** One repeating job as the Schedules jobs list shows it. */
export interface SchedulesJobRow {
	key: string;
	job: HomeRun;
	title: string;
	/** Agent, schedule and machine, as one quiet line. */
	line1: string;
	/** Next or Paused, plus the last run, as the second quiet line. */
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

const local = (date: string, timeZone: string) =>
	new Date(date).toLocaleString('en-GB', {
		timeZone,
		dateStyle: 'medium',
		timeStyle: 'short'
	});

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
		const last =
			job.lastRunAt && Number.isFinite(Date.parse(job.lastRunAt))
				? local(job.lastRunAt, input.timeZone)
				: 'Not reported';
		return [
			{
				key: row.key,
				job,
				title: job.title,
				line1: [job.agent, job.scheduleText, job.machine].filter(Boolean).join(' · '),
				line2: `${job.paused ? 'Paused' : 'Next: ' + local(job.at, input.timeZone)} · Last: ${last}`,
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
