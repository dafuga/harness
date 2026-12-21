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
	lastRunAt: '2026-12-20T09:00:00Z',
	lastRunResult: 'sent'
};
const base = {
	now: Date.parse(at),
	timeZone: 'Europe/Lisbon',
	live: [{ itemId: 'r1', title: 'Call back', at, updatedAt: at, repeats: null }],
	stored: [],
	scope: 'both' as const,
	runs: [job]
};
test('jobs view projects active and paused rows with relative dates and reported last-run result', () => {
	const view = projectSchedulesJobs({
		...base,
		runs: [
			job,
			{ ...job, id: 'j2', title: 'Exam page watch', paused: true, lastRunResult: undefined }
		]
	});
	expect(view.state).toBe('default');
	expect([view.active, view.pausedCount, view.message]).toEqual([1, 1, null]);
	expect(view.rows[0]).toMatchObject({
		title: 'Morning brief',
		line1: 'Ember · Every day at 08:00 · daniel-primary-mbp',
		line2: 'Next: Tomorrow 08:00 · Last: Today 09:00, sent',
		paused: false,
		canRun: true,
		canToggle: true
	});
	expect(view.rows[1]).toMatchObject({
		paused: true,
		canRun: false,
		canToggle: true,
		line2: 'Paused · Last: Today 09:00'
	});
});
test('jobs view formats further dates as weekday day month clock without year in same year', () => {
	const view = projectSchedulesJobs({
		...base,
		runs: [
			{
				...job,
				at: '2026-12-25T14:00:00Z',
				lastRunAt: '2027-01-05T09:00:00Z',
				lastRunResult: '11 of 12 passed'
			}
		]
	});
	expect(view.rows[0].line2).toBe(
		'Next: Fri 25 Dec 14:00 · Last: Tue 5 Jan 2027 09:00, 11 of 12 passed'
	);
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
test('calendar view keeps the grid on missing live reminders and denies invalid zone or clock', () => {
	expect(projectSchedulesCalendar({ ...base, live: [], runs: [] })).toMatchObject({
		state: 'empty',
		message: null
	});
	expect(projectSchedulesCalendar({ ...base, live: [], runs: [] }).model).not.toBeNull();
	expect(projectSchedulesCalendar({ ...base, loading: true })).toMatchObject({
		state: 'loading',
		model: null
	});
	const missingLive = projectSchedulesCalendar({ ...base, live: null });
	expect(missingLive).toMatchObject({
		state: 'error',
		message: 'Live reminders unavailable.'
	});
	expect(missingLive.model?.heading).toBe('December 2026');
	for (const denied of [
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
