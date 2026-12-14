export type WeekCalendarView = 'week' | 'month';

export interface WeekCalendarRunInput {
	readonly id: string;
	readonly title: string;
	readonly source: string;
	readonly dueState?: string | null;
	readonly dueAt?: string | number | null;
	readonly agent?: string | null;
	readonly machine?: string | null;
	readonly recurrence?: string | null;
	readonly selected?: boolean;
}

export interface WeekCalendarOptions {
	readonly selectedId?: string | null;
	readonly nowMs?: number;
}

export interface WeekCalendarDay {
	readonly key: string;
	readonly label: string;
	readonly dateLabel: string;
	readonly isToday: boolean;
}

export interface WeekCalendarBlock {
	readonly id: string;
	readonly dayIndex: number;
	readonly topPct: number;
	readonly heightPct: number;
	readonly lane: number;
	readonly lanes: number;
	readonly title: string;
	readonly timeLabel: string;
	readonly source: string;
	readonly sourceLabel: string;
	readonly statusLabel: string;
	readonly selected: boolean;
}

export interface WeekCalendarNow {
	readonly dayIndex: number;
	readonly topPct: number;
}

export interface WeekCalendarAgendaItem {
	readonly id: string;
	readonly title: string;
	readonly timeLabel: string;
	readonly source: string;
	readonly sourceLabel: string;
	readonly statusLabel: string;
	readonly selected: boolean;
}

export interface WeekCalendarAgendaDay {
	readonly dayKey: string;
	readonly dayLabel: string;
	readonly isToday: boolean;
	readonly items: readonly WeekCalendarAgendaItem[];
}

export interface WeekCalendarMonthCell {
	readonly key: string;
	readonly dayNumber: number;
	readonly inMonth: boolean;
	readonly isToday: boolean;
	readonly items: readonly WeekCalendarAgendaItem[];
}

export interface WeekCalendarResult {
	readonly rangeLabel: string;
	readonly days: readonly WeekCalendarDay[];
	readonly blocks: readonly WeekCalendarBlock[];
	readonly now: WeekCalendarNow | null;
	readonly agenda: readonly WeekCalendarAgendaDay[];
	readonly month: readonly WeekCalendarMonthCell[];
}
