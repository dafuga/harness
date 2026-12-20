import { render } from 'svelte/server';
import { test, expect } from 'vitest';
import ScheduleCalendar from '../../../src/components/shared-primitives/ScheduleCalendar.svelte';
import { projectSchedules } from '../../../src/lib/factories/SchedulesFactory';
test('month has a button for each date and a labelled current day', () => {
	const model = projectSchedules({
		now: Date.parse('2026-12-20T12:00:00Z'),
		timeZone: 'Europe/Lisbon',
		live: [],
		runs: [],
		stored: [],
		scope: 'both'
	});
	const { body } = render(ScheduleCalendar, {
		props: { model, onDayPicked: () => {}, onMonthChanged: () => {} }
	});
	expect(body).toContain('December 2026');
	expect(body).toContain('2026-12-20, 0 scheduled');
	expect(body).toContain('aria-current="date"');
	expect(body.match(/<button/g)).toHaveLength(model.cells.length + 3);
});

test('calendar chips distinguish reminders and show overflow past two items', () => {
	const at = '2026-12-20T12:00:00Z';
	const job = {
		id: 'j1',
		title: 'Paused sweep',
		at,
		agent: 'harness',
		machine: null,
		source: 'tracker' as const,
		paused: true,
		recurring: true
	};
	const model = projectSchedules({
		now: Date.parse(at),
		timeZone: 'Europe/Lisbon',
		live: [
			{ itemId: 'p1', title: 'Personal note', at, updatedAt: at, group: 'personal', repeats: null },
			{ itemId: 'w1', title: 'Work reminder', at, updatedAt: at, group: 'work', repeats: null }
		],
		runs: [job],
		stored: [],
		scope: 'both'
	});
	const { body } = render(ScheduleCalendar, {
		props: { model, onDayPicked: () => {}, onMonthChanged: () => {} }
	});
	expect(body).toContain('2026-12-20, 3 scheduled');
	expect(body).toContain('event p');
	expect(body).toContain('data-kind="reminder"');
	expect(body).toContain('data-overflow="true"');
	expect(body).toContain('+1 more');
});

test('calendar chips mark active and paused repeating jobs', () => {
	const at = '2026-12-20T12:00:00Z';
	const base = { at, agent: 'harness', machine: null, source: 'tracker' as const, recurring: true };
	const model = projectSchedules({
		now: Date.parse(at),
		timeZone: 'Europe/Lisbon',
		live: [],
		runs: [
			{ ...base, id: 'j1', title: 'Paused sweep', paused: true },
			{ ...base, id: 'j2', title: 'Active report', paused: false }
		],
		stored: [],
		scope: 'work'
	});
	const { body } = render(ScheduleCalendar, {
		props: { model, onDayPicked: () => {}, onMonthChanged: () => {} }
	});
	expect(body).toContain('data-kind="job"');
	expect(body).toContain('data-paused="true"');
	expect(body).toContain('title="Paused sweep (Paused)"');
	expect(body).toContain('title="Active report"');
});
