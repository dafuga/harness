import { expect, test } from 'vitest';
import { projectSchedulesCalendar } from '../../src/lib/factories/SchedulesFactory.calendar';
import { projectSchedulesJobs } from '../../src/lib/factories/SchedulesFactory.jobs';
const at = '2026-12-20T12:00:00Z';
const job = {
	id: 'j1',
	title: 'Morning brief',
	at: '2026-12-21T08:00:00Z',
	agent: 'Ember',
	machine: 'daniel-primary-mbp',
	source: 'tracker' as const,
	paused: false,
	recurring: true,
	jobVersion: '2026-12-19T08:00:00Z',
	scheduleText: 'Every day at 08:00',
	lastRunAt: '2026-12-20T09:00:00Z'
};
const base = {
	now: Date.parse(at),
	timeZone: 'Europe/Lisbon',
	live: [{ itemId: 'r1', title: 'Call back', at, updatedAt: at, repeats: null }],
	stored: [],
	scope: 'both' as const,
	runs: [job]
};
test('jobs view projects active and paused rows with two quiet lines', () => {
	const view = projectSchedulesJobs({
		...base,
		runs: [job, { ...job, id: 'j2', title: 'Exam page watch', paused: true }]
	});
	expect(view.state).toBe('default');
	expect([view.active, view.pausedCount, view.message]).toEqual([1, 1, null]);
	expect(view.rows[0]).toMatchObject({
		title: 'Morning brief',
		line1: 'Ember · Every day at 08:00 · daniel-primary-mbp',
		paused: false,
		canRun: true,
		canToggle: true
	});
	expect(view.rows[0].line2).toContain('Next:');
	expect(view.rows[0].line2).toContain('20 Dec');
	expect(view.rows[0].line2).toContain('Last:');
	expect(view.rows[1]).toMatchObject({ paused: true, canRun: false, canToggle: true });
	expect(view.rows[1].line2).toContain('Paused · Last:');
});
test('jobs view denies jobs without a current tracker command but still lists them', () => {
	const view = projectSchedulesJobs({
		...base,
		runs: [{ ...job, source: 'claude' as const }]
	});
	expect(view.state).toBe('default');
	expect(view.rows[0]).toMatchObject({ canRun: false, canToggle: false });
	expect(projectSchedulesJobs({ ...base, runs: [{ ...job, recurring: false }] }).state).toBe(
		'empty'
	);
	expect(projectSchedulesJobs({ ...base, scope: 'personal' }).state).toBe('empty');
});
test('jobs view empty, loading and denied states never invent rows', () => {
	expect(projectSchedulesJobs({ ...base, runs: [] })).toMatchObject({
		state: 'empty',
		message: 'No repeating jobs here.'
	});
	expect(projectSchedulesJobs({ ...base, loading: true })).toMatchObject({
		state: 'loading',
		rows: []
	});
	for (const denied of [
		{ ...base, runs: null },
		{ ...base, timeZone: '' },
		{ ...base, timeZone: 'Not/AZone' },
		{ ...base, now: Number.NaN }
	])
		expect(projectSchedulesJobs(denied)).toMatchObject({
			state: 'error',
			message: 'Repeating jobs unavailable.',
			rows: []
		});
});
test('calendar view projects the month and its filled chosen day', () => {
	const view = projectSchedulesCalendar(base);
	expect(view.state).toBe('default');
	expect(view.model?.heading).toBe('December 2026');
	expect(view.model?.selectedRows.map((row) => row.key)).toEqual(['live-r1']);
});
test('calendar view empty, loading and denied states never invent a month', () => {
	expect(projectSchedulesCalendar({ ...base, live: [], runs: [] })).toMatchObject({
		state: 'empty',
		message: null
	});
	expect(projectSchedulesCalendar({ ...base, live: [], runs: [] }).model).not.toBeNull();
	expect(projectSchedulesCalendar({ ...base, loading: true })).toMatchObject({
		state: 'loading',
		model: null
	});
	for (const denied of [
		{ ...base, live: null },
		{ ...base, timeZone: '' },
		{ ...base, timeZone: 'Not/AZone' },
		{ ...base, now: Number.NaN }
	])
		expect(projectSchedulesCalendar(denied)).toMatchObject({
			state: 'error',
			message: 'Live reminders unavailable.',
			model: null
		});
});
