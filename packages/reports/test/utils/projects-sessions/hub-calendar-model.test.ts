// @harness-uid u_b6tsd3hq5m
import { describe, expect, test } from 'vitest';
import {
	addDays,
	buildCalendarMonth,
	buildCalendarWeek,
	defaultNewReminderArea,
	formatDayHeading,
	shiftMonth,
	shiftWeek
} from '$reports/lib/projects-sessions/hub-home/hubCalendarModel';
import type { HubCalendarEntry } from '$reports/lib/projects-sessions/hub-home/hubCalendarModel.types';

// Tuesday 1 Dec 2026, 10:00 in Lisbon (UTC in winter).
const NOW = Date.parse('2026-12-01T10:00:00Z');

const ENTRIES: HubCalendarEntry[] = [
	{
		id: 'invoice',
		title: 'Send the Delta invoice',
		kind: 'task',
		area: 'work',
		at: '2026-12-01T00:00:00Z',
		allDay: true,
		context: 'Delta · every month'
	},
	{
		id: 'parking',
		title: 'Renew the parking permit',
		kind: 'reminder',
		area: 'personal',
		at: '2026-12-01T05:00:00Z',
		context: 'Chores · every year'
	},
	{
		id: 'atlas',
		title: 'Atlas release review',
		kind: 'reminder',
		area: 'work',
		at: '2026-12-01T10:00:00Z',
		context: 'Atlas · 10:00'
	},
	{
		id: 'bins',
		title: 'Bins out',
		kind: 'reminder',
		area: 'personal',
		at: '2026-12-01T19:00:00Z',
		context: 'Chores · every Tuesday'
	},
	{
		id: 'car',
		title: 'Car service',
		kind: 'reminder',
		area: 'personal',
		at: '2026-12-15T08:30:00Z',
		context: 'Chores'
	},
	{
		id: 'birch',
		title: 'Birch beta name is due',
		kind: 'task',
		area: 'work',
		at: '2026-12-03T00:00:00Z',
		allDay: true,
		context: 'Birch'
	}
];

const monthOptions = {
	year: 2026,
	month: 12,
	selectedIso: '2026-12-01',
	scope: 'both' as const,
	nowMs: NOW
};

function cell(model: ReturnType<typeof buildCalendarMonth>, iso: string) {
	const found = model.cells.find((candidate) => candidate.iso === iso);
	if (!found) throw new Error(`no cell ${iso}`);
	return found;
}

describe('buildCalendarMonth', () => {
	test('builds Monday-start weeks with reminders and task due dates on their Lisbon dates', () => {
		const model = buildCalendarMonth(ENTRIES, monthOptions);
		expect(model.cells[0].iso).toBe('2026-11-30');
		expect(formatDayHeading(model.cells[0].iso)).toBe('Mon 30 Nov');
		expect(model.cells.length % 7).toBe(0);
		expect(model.title).toBe('December 2026');
		const tuesday = cell(model, '2026-12-01');
		expect(tuesday.isToday).toBe(true);
		expect(tuesday.isSelected).toBe(true);
		expect(tuesday.items.map((item) => item.id)).toEqual(['invoice', 'parking', 'atlas', 'bins']);
		expect(cell(model, '2026-12-03').items.map((item) => item.id)).toEqual(['birch']);
		expect(cell(model, '2026-12-15').inMonth).toBe(true);
	});

	test('keeps a reminder on its Lisbon date when UTC is still the day before (summer time)', () => {
		// 23:30 UTC on 1 Jul is 00:30 on 2 Jul in Lisbon (UTC+1).
		const model = buildCalendarMonth(
			[
				{
					id: 'late',
					title: 'Late',
					kind: 'reminder',
					area: 'personal',
					at: '2026-07-01T23:30:00Z'
				}
			],
			{
				year: 2026,
				month: 7,
				selectedIso: '2026-07-02',
				scope: 'both',
				nowMs: Date.parse('2026-07-01T12:00:00Z')
			}
		);
		expect(cell(model, '2026-07-01').items).toEqual([]);
		expect(cell(model, '2026-07-02').items.map((item) => item.id)).toEqual(['late']);
	});

	test('filters cells, the selected day and the Next list by personal scope', () => {
		const model = buildCalendarMonth(ENTRIES, { ...monthOptions, scope: 'personal' });
		const allItems = [
			...model.cells.flatMap((day) => day.items),
			...model.selectedDayItems,
			...model.nextItems
		];
		expect(allItems.length).toBeGreaterThan(0);
		expect(allItems.every((item) => item.area === 'personal')).toBe(true);
	});
});

describe('buildCalendarMonth lists', () => {
	test('lists the next upcoming items after today, soonest first, at most three', () => {
		const model = buildCalendarMonth(ENTRIES, monthOptions);
		expect(model.nextItems.map((item) => item.id)).toEqual(['birch', 'car']);
		expect(model.nextItems[0].timeLabel).toBe('Thu');
		expect(model.nextItems[1].timeLabel).toBe('Tue 08:30');
	});

	test('uses Due now for past reminders and whole-day dues, never an overdue count', () => {
		const model = buildCalendarMonth(ENTRIES, monthOptions);
		const parking = cell(model, '2026-12-01').items.find((item) => item.id === 'parking');
		expect(parking?.timeLabel).toBe('Due now');
		expect(parking?.dueNow).toBe(true);
		expect(parking?.timeLabel).not.toMatch(/overdue/i);
		expect(cell(model, '2026-12-01').items.find((item) => item.id === 'invoice')?.timeLabel).toBe(
			'Due now'
		);
	});

	test('shows a later time today as the clock time', () => {
		const model = buildCalendarMonth(ENTRIES, monthOptions);
		expect(cell(model, '2026-12-01').items.find((item) => item.id === 'bins')?.timeLabel).toBe(
			'19:00'
		);
	});

	test('keeps the selected day list to the selected date', () => {
		const model = buildCalendarMonth(ENTRIES, { ...monthOptions, selectedIso: '2026-12-15' });
		expect(model.selectedHeading).toBe('Tue 15 Dec');
		expect(model.selectedDayItems.map((item) => item.title)).toEqual(['Car service']);
	});
});

describe('buildCalendarWeek', () => {
	test('returns the seven Monday-to-Sunday days around the selected date', () => {
		const week = buildCalendarWeek(ENTRIES, {
			selectedIso: '2026-12-01',
			scope: 'both',
			nowMs: NOW
		});
		expect(week.days.map((day) => day.iso)).toEqual([
			'2026-11-30',
			'2026-12-01',
			'2026-12-02',
			'2026-12-03',
			'2026-12-04',
			'2026-12-05',
			'2026-12-06'
		]);
		expect(week.days.map((day) => day.weekday)[0]).toBe('Mon');
		const selected = week.days.find((day) => day.isSelected);
		expect(selected?.iso).toBe('2026-12-01');
		expect(selected?.count).toBe(4);
		expect(selected?.hasDueNow).toBe(true);
		expect(week.selectedDayItems).toHaveLength(4);
	});

	test('filters the week by scope', () => {
		const week = buildCalendarWeek(ENTRIES, {
			selectedIso: '2026-12-01',
			scope: 'work',
			nowMs: NOW
		});
		expect(week.days.find((day) => day.isSelected)?.count).toBe(2);
		expect(week.selectedDayItems.every((item) => item.area === 'work')).toBe(true);
	});
});

describe('helpers', () => {
	test('shifts months across the year end and weeks across the month end', () => {
		expect(shiftMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
		expect(shiftMonth(2027, 1, -1)).toEqual({ year: 2026, month: 12 });
		expect(shiftWeek('2026-12-01', 1)).toBe('2026-12-08');
		expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
	});

	test('a New reminder starts in the scoped area, and asks in Both', () => {
		expect(defaultNewReminderArea('personal')).toBe('personal');
		expect(defaultNewReminderArea('work')).toBe('work');
		expect(defaultNewReminderArea('both')).toBeNull();
	});
});
