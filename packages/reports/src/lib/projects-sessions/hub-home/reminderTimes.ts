// @harness-uid u_xh5ezxybkq
import { zonedWallClock } from '../../../../../../src/helpers/attention-timing/zonedWallClock';
import { wallClockToEpochMs } from '../../../../../../src/helpers/attention-timing/wallClockToEpochMs';
import {
	trackerDateFormatter,
	trackerDateParts,
	trackerTimeZone
} from '../../../../../../src/utils/projects-sessions/normalizeTrackerDue';
import type { HomeReminder } from './hubHome.types';

const lisbon = (options: Intl.DateTimeFormatOptions) =>
	new Intl.DateTimeFormat('en-GB', { ...options, timeZone: trackerTimeZone });

const dayLabel = (at: Date) =>
	lisbon({ weekday: 'short', day: 'numeric', month: 'short' }).format(at).replace(',', '');

const clockLabel = (at: Date) => lisbon({ hour: '2-digit', minute: '2-digit' }).format(at);

/** 09:00 in Lisbon, this many Lisbon calendar days later. */
function morning(now: number, days: number): Date {
	const today = trackerDateParts(now, trackerDateFormatter(trackerTimeZone));
	const wall = { ...today, day: today.day + days, hour: 9, minute: 0 };
	return new Date(wallClockToEpochMs(wall, trackerTimeZone));
}

function relativeDay(at: Date, now: number): string {
	const day = dayLabel(at);
	if (day === dayLabel(new Date(now))) return 'Today';
	return day === dayLabel(morning(now, 1)) ? 'Tomorrow' : day;
}

function stamp(at: string, now: number, allDay?: boolean): string {
	const time = new Date(at);
	const day = relativeDay(time, now);
	return allDay ? day : `${day} ${clockLabel(time)}`;
}

/**
 * @pure A reminder's chip in Lisbon time. A passed time reads "Due now" and never counts the delay.
 * `when` keeps the day and time for the detail view. A row listed by its deadline reads "Due …";
 * a row listed by an earlier or later reminder adds the deadline.
 */
export function reminderNextTime(
	reminder: Pick<HomeReminder, 'at' | 'due' | 'allDay'>,
	now: number
): {
	due: boolean;
	label: string;
	tone: 'now' | 'today' | 'later';
	when: string;
	deadline: string | null;
} {
	const { at, due, allDay } = reminder;
	const passed = Date.parse(at) <= now;
	const deadline = due === at;
	const stamped = stamp(at, now, deadline && allDay);
	const when = deadline ? `Due ${stamped}` : stamped;
	const ahead = stamped.startsWith('Today') ? 'today' : 'later';
	return {
		due: passed,
		label: passed ? 'Due now' : when,
		tone: passed ? 'now' : ahead,
		when,
		deadline: due && !deadline ? `Due ${stamp(due, now, allDay)}` : null
	};
}

/** @pure The two snoozes offered: tomorrow morning and a week from today, in Lisbon. */
export function snoozeChoices(now: number): { label: string; until: string }[] {
	return [
		{ label: 'Tomorrow 09:00', until: morning(now, 1).toISOString() },
		{ label: 'Next week', until: morning(now, 7).toISOString() }
	];
}

/** A whole-day reminder expires at 23:59 in Lisbon, like Tracker's date-only deadlines. */
export function reminderAt(date: string, time: string | null) {
	const [year, month, day] = date.split('-').map(Number);
	const [hour, minute] = (time ?? '23:59').split(':').map(Number);
	const wall = { year, month, day, hour, minute };
	const at = wallClockToEpochMs(wall, trackerTimeZone);
	const actual = zonedWallClock(at, trackerTimeZone);
	if (Object.entries(wall).some(([key, value]) => actual[key as keyof typeof wall] !== value))
		throw new Error('Invalid Lisbon time');
	return new Date(at).toISOString();
}

export function reminderDraft(reminder: HomeReminder) {
	const { year, month, day, hour, minute } = zonedWallClock(
		Date.parse(reminder.at),
		trackerTimeZone
	);
	const pad = (n: number) => String(n).padStart(2, '0');
	return {
		title: reminder.title,
		area: reminder.group ?? 'personal',
		date: [year, pad(month), pad(day)].join('-'),
		time: reminder.allDay ? null : pad(hour) + ':' + pad(minute)
	};
}
