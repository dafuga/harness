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
