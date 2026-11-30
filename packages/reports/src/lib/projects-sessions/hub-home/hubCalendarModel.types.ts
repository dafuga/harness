// @harness-uid u_kq3mzbt7ua
/** Which area the Hub shows: Work, Personal or both. Mirrors the Work/Personal switch's scope type. */
export type HubScope = 'work' | 'personal' | 'both';

/** The area a reminder or task belongs to. Items are never tagged "both". */
export type HubCalendarArea = 'work' | 'personal';

/** A reminder has a time; a task due date is a whole day. */
export type HubCalendarKind = 'reminder' | 'task';

/** One reminder or task due date, placed on the calendar by its instant. */
export interface HubCalendarEntry {
	id: string;
	title: string;
	kind: HubCalendarKind;
	area: HubCalendarArea;
	/** ISO instant. A whole-day task uses the Lisbon midnight of its due date. */
	at: string;
	allDay?: boolean;
	/** Muted context line, such as "Chores · every year". */
	context?: string;
}

/** One entry as the calendar shows it, with its Lisbon date and a plain-language time label. */
export interface HubCalendarItem {
	id: string;
	title: string;
	kind: HubCalendarKind;
	area: HubCalendarArea;
	/** Lisbon calendar date, YYYY-MM-DD. */
	iso: string;
	/** "Due now", "10:00", "Wed 09:00" or "Thu". Never "overdue" with a count of hours. */
	timeLabel: string;
	dueNow: boolean;
	context: string;
}

export interface HubCalendarCell {
	iso: string;
	day: number;
	inMonth: boolean;
	isToday: boolean;
	isSelected: boolean;
	items: HubCalendarItem[];
}

export interface HubCalendarMonthModel {
	year: number;
	/** 1-based month. */
	month: number;
	/** "December 2026". */
	title: string;
	/** Whole Monday-Sunday weeks; the length is always a multiple of 7. */
	cells: HubCalendarCell[];
	selectedIso: string;
	/** "Tue 1 Dec". */
	selectedHeading: string;
	selectedDayItems: HubCalendarItem[];
	/** The next upcoming items after today, soonest first. */
	nextItems: HubCalendarItem[];
}

export interface HubCalendarDay {
	iso: string;
	/** "Mon". */
	weekday: string;
	dayNumber: number;
	isToday: boolean;
	isSelected: boolean;
	count: number;
	hasDueNow: boolean;
}

export interface HubCalendarWeekModel {
	/** Seven days, Monday to Sunday, containing the selected date. */
	days: HubCalendarDay[];
	selectedIso: string;
	selectedHeading: string;
	selectedDayItems: HubCalendarItem[];
}

export interface HubCalendarOptions {
	year: number;
	/** 1-based month. */
	month: number;
	selectedIso: string;
	scope: HubScope;
	nowMs: number;
}

export interface HubCalendarWeekOptions {
	selectedIso: string;
	scope: HubScope;
	nowMs: number;
}

/** What the New reminder dialog sends when it is submitted. */
export interface NewReminderInput {
	title: string;
	area: HubCalendarArea;
	/** Lisbon date, YYYY-MM-DD. */
	date: string;
	/** Lisbon time, HH:MM, or null for a whole-day reminder. */
	time: string | null;
}
