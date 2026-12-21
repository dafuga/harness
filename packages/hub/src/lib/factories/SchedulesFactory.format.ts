import type { HomeRun } from '$reports/lib/projects-sessions/hub-home/hubHome.types';

function dateParts(ms: number, timeZone: string) {
	const parts = new Intl.DateTimeFormat('en-CA', {
		timeZone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).formatToParts(ms);
	const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
	return { year: Number(pick('year')), month: Number(pick('month')), day: Number(pick('day')) };
}

function calendarDayKey(year: number, month: number, day: number) {
	return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function addCalendarDay(parts: { year: number; month: number; day: number }, offset: number) {
	const next = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + offset));
	return calendarDayKey(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
}

/** @pure Formats a timestamp like the prototype ("Tomorrow 08:00" / "Mon 21 Dec 14:00"). */
export function formatScheduleTime(iso: string, now: number | undefined, timeZone: string): string {
	const ms = Date.parse(iso);
	const clock = new Intl.DateTimeFormat('en-GB', {
		timeZone,
		hour: '2-digit',
		minute: '2-digit',
		hour12: false
	}).format(ms);
	const target = dateParts(ms, timeZone);
	const targetKey = calendarDayKey(target.year, target.month, target.day);
	const withYear = !Number.isFinite(now) || dateParts(now!, timeZone).year !== target.year;
	if (Number.isFinite(now)) {
		const today = dateParts(now!, timeZone);
		if (targetKey === calendarDayKey(today.year, today.month, today.day)) return `Today ${clock}`;
		if (targetKey === addCalendarDay(today, 1)) return `Tomorrow ${clock}`;
	}
	const day = new Intl.DateTimeFormat('en-GB', {
		timeZone,
		weekday: 'short',
		day: 'numeric',
		month: 'short',
		...(withYear && { year: 'numeric' })
	})
		.format(ms)
		.replace(/,/g, '');
	return `${day} ${clock}`;
}

/** @pure Formats a job's last run timestamp and optional reported result, never inventing one. */
export function formatLastRun(
	job: Pick<HomeRun, 'lastRunAt' | 'lastRunResult'>,
	now: number | undefined,
	timeZone: string
): string {
	if (!job.lastRunAt || !Number.isFinite(Date.parse(job.lastRunAt))) return 'Not reported';
	const time = formatScheduleTime(job.lastRunAt, now, timeZone);
	const result = job.lastRunResult?.trim();
	return result ? `${time}, ${result}` : time;
}
