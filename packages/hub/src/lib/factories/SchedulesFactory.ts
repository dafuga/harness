import type { HomeReminder, HomeRun } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import {
	buildCalendarMonth,
	shiftMonth
} from '$reports/lib/projects-sessions/hub-home/hubCalendarModel';
import { scheduleReminders } from '../../components/projects-sessions/builtRemindersView';
import type {
	ScheduleActionError,
	ScheduleInput,
	ScheduleInputReceipt,
	ScheduleIntentRequest
} from './SchedulesFactory.types';
export type * from './SchedulesFactory.types';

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
	for (const row of rows) byDay.set(row.date, [...(byDay.get(row.date) ?? []), row]);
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

export function jobSummary(job: HomeRun, timeZone: string) {
	const local = (date: string) =>
		new Date(date).toLocaleString('en-GB', { timeZone, dateStyle: 'medium', timeStyle: 'short' });
	return [
		job.agent,
		job.scheduleText,
		job.machine,
		job.paused ? 'Paused' : 'Next: ' + local(job.at),
		'Last: ' +
			(job.lastRunAt && Number.isFinite(Date.parse(job.lastRunAt))
				? local(job.lastRunAt)
				: 'Not reported')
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

export function validScheduleZone(timeZone: string): boolean {
	try {
		return Boolean(timeZone.trim() && new Intl.DateTimeFormat('en-CA', { timeZone }));
	} catch {
		return false;
	}
}

const reject = (error: ScheduleActionError) => ({ status: 'rejected', error }) as const;
const matchReceipt = (r: ScheduleInputReceipt, kind: 'reminder' | 'job', id: string, occ: string) =>
	r.targetKind === kind && r.targetId === id && r.occurrenceId === occ;

/** @pure Refreshes reminders already handled elsewhere for the matching occurrence. */
export function refreshHandledReminders(
	reminders: readonly HomeReminder[],
	receipts: readonly ScheduleInputReceipt[]
): (HomeReminder & { handledElsewhere?: boolean })[] {
	return reminders.map((r) => {
		const hit = receipts.find(
			(x) => x.handledElsewhere && matchReceipt(x, 'reminder', r.itemId, r.at)
		);
		return hit ? { ...r, updatedAt: hit.updatedAt ?? r.updatedAt, handledElsewhere: true } : r;
	});
}

function jobIntent(input: ScheduleIntentRequest, base: Record<string, unknown>) {
	const job = input.jobs.find(
		(j) => j.id === input.targetId && j.jobVersion === input.occurrenceId
	);
	const cmd =
		job && !(input.action === 'pause' && job.paused)
			? jobCommand(job, input.action === 'run-now' ? 0 : 1, input.idempotencyKey)
			: null;
	return job && cmd
		? ({
				status: 'intent-emitted',
				intent: { ...base, kind: input.action, targetKind: 'job' as const, command: cmd }
			} as const)
		: reject('STALE_OCCURRENCE');
}

function reminderIntent(input: ScheduleIntentRequest, base: Record<string, unknown>) {
	const rem = input.reminders.find(
		(r) => r.itemId === input.targetId && r.at === input.occurrenceId
	);
	const badSnooze =
		input.action === 'snooze' && (!input.until || !Number.isFinite(Date.parse(input.until)));
	if (!rem || badSnooze) return reject('STALE_OCCURRENCE');
	return {
		status: 'intent-emitted',
		intent: {
			...base,
			kind: input.action,
			targetKind: 'reminder' as const,
			...(input.until ? { until: input.until } : {})
		}
	} as const;
}

/** @pure Validates explicit zone, current occurrence and receipts before emitting a typed intent. */
export function reconcileScheduleAction(input: ScheduleIntentRequest) {
	if (!Number.isFinite(input.now) || !validScheduleZone(input.timeZone))
		return reject('MISSING_TIME_ZONE');
	const isJob = input.action === 'pause' || input.action === 'run-now';
	const dup = input.receipts.find(
		(r) =>
			matchReceipt(r, isJob ? 'job' : 'reminder', input.targetId, input.occurrenceId) &&
			(r.handledElsewhere || r.idempotencyKey === input.idempotencyKey)
	);
	if (dup)
		return dup.handledElsewhere
			? ({
					status: 'refreshed',
					reminders: refreshHandledReminders(input.reminders, input.receipts)
				} as const)
			: reject('DUPLICATE_OCCURRENCE');
	const base = {
		targetId: input.targetId,
		occurrenceId: input.occurrenceId,
		timeZone: input.timeZone,
		idempotencyKey: input.idempotencyKey
	};
	return isJob ? jobIntent(input, base) : reminderIntent(input, base);
}
