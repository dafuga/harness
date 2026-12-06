// @harness-uid u_r4wnlxc2ye
import type {
	HubCalendarArea,
	HubCalendarCell,
	HubCalendarDay,
	HubCalendarEntry,
	HubCalendarItem,
	HubCalendarMonthModel,
	HubCalendarOptions,
	HubCalendarWeekModel,
	HubCalendarWeekOptions,
	HubScope
} from './hubCalendarModel.types';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_LONG = new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' });
const NEXT_LIMIT = 3;
const LISBON_CLOCK = new Intl.DateTimeFormat('en-GB', {
	timeZone: 'Europe/Lisbon',
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	hourCycle: 'h23'
});

/** The Lisbon calendar date (YYYY-MM-DD) and clock time (HH:MM) of an instant. */
export function lisbonParts(ms: number): { iso: string; time: string } {
	const parts = new Map(LISBON_CLOCK.formatToParts(ms).map((part) => [part.type, part.value]));
	return {
		iso: `${parts.get('year')}-${parts.get('month')}-${parts.get('day')}`,
		time: `${parts.get('hour')}:${parts.get('minute')}`
	};
}

export function todayIso(nowMs: number): string {
	return lisbonParts(nowMs).iso;
}

function parseIso(iso: string): [number, number, number] {
	const [year, month, day] = iso.split('-').map(Number);
	return [year, month, day];
}

/** Adds whole days to a YYYY-MM-DD date, using calendar arithmetic only (no clock). */
export function addDays(iso: string, days: number): string {
	const [year, month, day] = parseIso(iso);
	return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** Monday is 0, Sunday is 6. */
function weekdayIndex(iso: string): number {
	const [year, month, day] = parseIso(iso);
	return (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7;
}

export function weekdayLabel(iso: string): string {
	return WEEKDAYS[weekdayIndex(iso)];
}

/** "Tue 1 Dec". */
export function formatDayHeading(iso: string): string {
	const [, month, day] = parseIso(iso);
	return `${weekdayLabel(iso)} ${day} ${MONTHS[month - 1]}`;
}

/** Shows a month or a week of the calendar in one scope; "both" shows every area. */
export function inScope(area: HubCalendarArea, scope: HubScope): boolean {
	return scope === 'both' || area === scope;
}

/** The area a New reminder starts in. Null means the dialog must ask, which is the Both view. */
export function defaultNewReminderArea(scope: HubScope): HubCalendarArea | null {
	return scope === 'both' ? null : scope;
}

/** Moves the visible month by whole months, across year ends. */
export function shiftMonth(
	year: number,
	month: number,
	delta: number
): { year: number; month: number } {
	const shifted = new Date(Date.UTC(year, month - 1 + delta, 1));
	return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1 };
}

export function shiftWeek(iso: string, weeks: number): string {
	return addDays(iso, weeks * 7);
}

function timeLabelFor(
	part: { dueNow: boolean; allDay: boolean; iso: string; time: string },
	today: string
): string {
	if (part.dueNow) return 'Due now';
	if (part.allDay) return weekdayLabel(part.iso);
	return part.iso === today ? part.time : `${weekdayLabel(part.iso)} ${part.time}`;
}

/** One entry on the calendar. Past reminders and whole-day dues up to today read "Due now". */
function describeEntry(entry: HubCalendarEntry, nowMs: number, today: string): HubCalendarItem {
	const instant = Date.parse(entry.at);
	const { iso, time } = lisbonParts(instant);
	const allDay = entry.allDay === true;
	const dueNow = allDay ? iso <= today : instant < nowMs;
	return {
		id: entry.id,
		title: entry.title,
		kind: entry.kind,
		area: entry.area,
		iso,
		timeLabel: timeLabelFor({ dueNow, allDay, iso, time }, today),
		dueNow,
		context: entry.context ?? ''
	};
}

/** The entries in scope, soonest first, as calendar items grouped by Lisbon date. */
function itemsByDay(
	entries: readonly HubCalendarEntry[],
	scope: HubScope,
	nowMs: number
): { items: HubCalendarItem[]; byDay: Map<string, HubCalendarItem[]> } {
	const today = todayIso(nowMs);
	const items = entries
		.filter((entry) => inScope(entry.area, scope))
		.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
		.map((entry) => describeEntry(entry, nowMs, today));
	const byDay = new Map<string, HubCalendarItem[]>();
	for (const item of items) {
		byDay.set(item.iso, [...(byDay.get(item.iso) ?? []), item]);
	}
	return { items, byDay };
}

/** Every date from the Monday on or before the 1st to the Sunday on or after the last day. */
function monthDates(year: number, month: number): string[] {
	const first = `${year}-${String(month).padStart(2, '0')}-01`;
	const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
	const last = addDays(first, daysInMonth - 1);
	const leading = weekdayIndex(first);
	const trailing = 6 - weekdayIndex(last);
	const start = addDays(first, -leading);
	return Array.from({ length: leading + daysInMonth + trailing }, (_, index) =>
		addDays(start, index)
	);
}

function monthCell(
	iso: string,
	options: HubCalendarOptions,
	today: string,
	byDay: Map<string, HubCalendarItem[]>
): HubCalendarCell {
	const [, month, day] = parseIso(iso);
	return {
		iso,
		day,
		inMonth: month === options.month,
		isToday: iso === today,
		isSelected: iso === options.selectedIso,
		items: byDay.get(iso) ?? []
	};
}

/** The month grid, the selected day's items and the Next list, for one scope. */
export function buildCalendarMonth(
	entries: readonly HubCalendarEntry[],
	options: HubCalendarOptions
): HubCalendarMonthModel {
	const today = todayIso(options.nowMs);
	const { items, byDay } = itemsByDay(entries, options.scope, options.nowMs);
	return {
		year: options.year,
		month: options.month,
		title: `${MONTH_LONG.format(new Date(Date.UTC(options.year, options.month - 1, 1)))} ${options.year}`,
		cells: monthDates(options.year, options.month).map((iso) =>
			monthCell(iso, options, today, byDay)
		),
		selectedIso: options.selectedIso,
		selectedHeading: formatDayHeading(options.selectedIso),
		selectedDayItems: byDay.get(options.selectedIso) ?? [],
		nextItems: items.filter((item) => item.iso > today).slice(0, NEXT_LIMIT)
	};
}

/** The Monday-to-Sunday week that contains the selected date, for the iPhone strip. */
export function buildCalendarWeek(
	entries: readonly HubCalendarEntry[],
	options: HubCalendarWeekOptions
): HubCalendarWeekModel {
	const today = todayIso(options.nowMs);
	const { byDay } = itemsByDay(entries, options.scope, options.nowMs);
	const start = addDays(options.selectedIso, -weekdayIndex(options.selectedIso));
	const days: HubCalendarDay[] = WEEKDAYS.map((weekday, index) => {
		const iso = addDays(start, index);
		const dayItems = byDay.get(iso) ?? [];
		return {
			iso,
			weekday,
			dayNumber: parseIso(iso)[2],
			isToday: iso === today,
			isSelected: iso === options.selectedIso,
			count: dayItems.length,
			hasDueNow: dayItems.some((item) => item.dueNow)
		};
	});
	return {
		days,
		selectedIso: options.selectedIso,
		selectedHeading: formatDayHeading(options.selectedIso),
		selectedDayItems: byDay.get(options.selectedIso) ?? []
	};
}
