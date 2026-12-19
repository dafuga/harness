import type { HomeRun } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import {
	buildCalendarMonth,
	shiftMonth
} from '$reports/lib/projects-sessions/hub-home/hubCalendarModel';
import { scheduleReminders } from '../../components/projects-sessions/builtRemindersView';
import type { BuiltRemindersInput } from '../../components/projects-sessions/builtRemindersView.types';

type ScheduleInput = BuiltRemindersInput & {
	runs: readonly HomeRun[] | null;
	timeZone: string;
	selected?: string;
};

/** Dates come from the selected zone, including DST changes at the month boundary. */
export function scheduleDate(now: number, timeZone: string) {
	const parts = new Intl.DateTimeFormat('en-CA', {
		timeZone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).formatToParts(now);
	return ['year', 'month', 'day'].map((k) => parts.find((p) => p.type === k)?.value).join('-');
}

export function scheduleMonth(selected: string, offset: number) {
	const [year, month] = selected.split('-').map(Number);
	const next = shiftMonth(year, month, offset);
	return next.year + '-' + String(next.month).padStart(2, '0') + '-01';
}

function occurrences(input: ScheduleInput) {
	const reminders = scheduleReminders(input).map((item) => ({
		key: item.key,
		at: item.reminder.at,
		title: item.title,
		area: item.reminder.group ?? 'personal',
		item,
		job: null
	}));
	const jobs = (input.scope === 'personal' ? [] : (input.runs ?? []))
		.filter((job) => job.recurring && Number.isFinite(Date.parse(job.at)))
		.map((job) => ({
			key: 'job-' + job.source + '-' + job.id,
			at: job.at,
			title: job.title,
			area: 'work',
			item: null,
			job
		}));
	return [...reminders, ...jobs].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

export function projectSchedules(input: ScheduleInput) {
	const today = scheduleDate(input.now, input.timeZone);
	const selected = input.selected ?? today;
	const [year, month] = selected.split('-').map(Number);
	const monthView = buildCalendarMonth([], {
		year,
		month,
		selectedIso: selected,
		scope: input.scope,
		nowMs: input.now
	});
	const rows = occurrences(input).map((row) => ({
		...row,
		date: scheduleDate(Date.parse(row.at), input.timeZone)
	}));
	const byDay = new Map<string, typeof rows>();
	for (const row of rows) {
		const day = byDay.get(row.date) ?? [];
		day.push(row);
		byDay.set(row.date, day);
	}
	const reminders = rows.filter((row) => row.item);
	const jobs = rows.filter((row) => row.job);
	const due = reminders.filter((row) => Date.parse(row.at) <= input.now).length;
	const active = jobs.filter((row) => !row.job?.paused).length;
	return {
		today,
		selected,
		reminders,
		jobs,
		due,
		active,
		heading: monthView.title,
		dayHeading: monthView.selectedHeading,
		selectedRows: byDay.get(selected) ?? [],
		todayRows: byDay.get(today) ?? [],
		later: rows.filter((row) => row.date > today),
		cells: monthView.cells.map((cell) => ({
			...cell,
			isToday: cell.iso === today,
			items: byDay.get(cell.iso) ?? []
		}))
	};
}
