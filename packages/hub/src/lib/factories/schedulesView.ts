import type { HomeRun } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { shiftMonth } from '$reports/lib/projects-sessions/hub-home/hubCalendarModel';
import { formatLastRun, formatScheduleTime } from './SchedulesFactory.format';

export function scheduleMonth(selected: string, offset: number) {
	const [year, month] = selected.split('-').map(Number);
	const next = shiftMonth(year, month, offset);
	return next.year + '-' + String(next.month).padStart(2, '0') + '-01';
}

export function jobSummary(job: HomeRun, timeZone: string, now?: number) {
	return [
		job.agent,
		job.scheduleText,
		job.machine,
		job.paused ? 'Paused' : 'Next: ' + formatScheduleTime(job.at, now, timeZone),
		'Last: ' + formatLastRun(job, now, timeZone)
	]
		.filter(Boolean)
		.join(' · ');
}

export function jobCommand(job: HomeRun, index: number, id: string) {
	if (
		job.source !== 'tracker' ||
		!job.recurring ||
		!job.jobVersion ||
		!Number.isFinite(Date.parse(job.jobVersion))
	)
		return null;
	if (index !== 1 && (index !== 0 || job.paused)) return null;
	const change = job.paused
		? ({ kind: 'job-resume', text: 'Resume' } as const)
		: ({ kind: 'job-pause', text: 'Pause' } as const);
	const action = index === 0 ? ({ kind: 'job-run', text: 'Run now' } as const) : change;
	return {
		id,
		itemId: job.id,
		agentId: 'cos',
		question: null,
		jobVersion: job.jobVersion,
		...action
	};
}
