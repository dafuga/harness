import { expect, test } from 'vitest';
import { prepareSchedule } from '../../src/lib/factories/SchedulesFactory.prepare';

const instant = '2026-12-31T17:15:00Z';
const input = {
	now: Date.parse(instant),
	timeZone: 'Asia/Manila',
	scope: 'both' as const,
	stored: [],
	live: [
		{ itemId: '1', title: 'A live reminder', at: instant, updatedAt: instant, repeats: null },
		{
			itemId: '2',
			title: 'Next month',
			at: '2027-02-01T01:00:00Z',
			updatedAt: instant,
			repeats: null
		}
	],
	runs: [
		{
			id: '1',
			title: 'Nightly',
			at: instant,
			agent: 'harness',
			machine: null,
			source: 'tracker' as const,
			paused: true,
			recurring: true
		}
	]
};

test('one call prepares what the Schedules page draws for a tab and scope', () => {
	const view = prepareSchedule(input, 'Reminders');
	expect(view.summary).toBe('1 due now · 1 coming up');
	expect(view.areas.map((area) => [area.title, area.rows.length])).toEqual([
		['Work', 0],
		['Personal', 2]
	]);
	expect([view.scope, view.compact, view.list]).toEqual(['both', false, 'default']);
	expect(prepareSchedule(input, 'Repeating jobs').summary).toBe('0 repeating jobs on · 1 paused');
	expect(prepareSchedule({ ...input, runs: null }, 'Repeating jobs').summary).toBe(
		'Repeating jobs unavailable'
	);
	expect(prepareSchedule({ ...input, runs: null, loading: true }, 'Repeating jobs').summary).toBe(
		'Loading…'
	);
	expect(prepareSchedule(input, 'Reminders', 'work').list).toBe('empty');
	const quiet = { ...input, live: [], runs: [] };
	expect(prepareSchedule(quiet, 'Reminders').list).toBe('compact-empty');
	expect(prepareSchedule({ ...quiet, loading: true }, 'Reminders').list).toBe('compact-loading');
	expect(prepareSchedule({ ...quiet, live: null }, 'Reminders').list).toBe('compact-unavailable');
	expect(prepareSchedule({ ...input, live: null }, 'Reminders').list).toBe('unavailable');
});
