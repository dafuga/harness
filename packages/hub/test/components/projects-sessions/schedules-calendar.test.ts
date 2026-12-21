import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import SchedulesCalendar from '../../../src/components/projects-sessions/SchedulesCalendar.svelte';
import { projectSchedulesCalendar } from '../../../src/lib/factories/SchedulesFactory.calendar';
const at = '2026-12-20T12:00:00Z';
const base = {
	now: Date.parse(at),
	timeZone: 'Europe/Lisbon',
	live: [
		{
			itemId: 'w1',
			title: 'Follow up on the access application',
			at,
			updatedAt: at,
			group: 'work' as const,
			repeats: null
		}
	],
	stored: [],
	scope: 'both' as const,
	runs: [
		{
			id: 'j1',
			title: 'Morning brief',
			at,
			agent: 'Ember',
			machine: null,
			source: 'tracker' as const,
			paused: false,
			recurring: true,
			jobVersion: at,
			scheduleText: 'Every day at 08:00'
		}
	]
};
const renderCalendar = (view: ReturnType<typeof projectSchedulesCalendar>) =>
	render(SchedulesCalendar, {
		props: {
			view,
			onDayPicked: () => {},
			onMonthChanged: () => {},
			open: () => {},
			done: () => {},
			actionable: () => true,
			interactiveJobs: true,
			onJobChoose: () => {}
		}
	}).body;
test('default calendar shows the month grid and the chosen day list', () => {
	const body = renderCalendar(projectSchedulesCalendar(base));
	expect(body).toContain('data-part="SchedulesCalendar"');
	expect(body).toContain('December 2026');
	expect(body).toContain('2026-12-20, 2 scheduled');
	expect(body).toContain('Follow up on the access application');
	expect(body).toContain('Morning brief');
	expect(body).toContain('data-kind="job"');
	expect(body).toContain('>Run now</button>');
	expect(body).toContain('role="switch"');
	expect(body).not.toContain('Nothing on this day.');
});
test('empty calendar shows a plain month and an empty chosen day', () => {
	const body = renderCalendar(projectSchedulesCalendar({ ...base, live: [], runs: [] }));
	expect(body).toContain('December 2026');
	expect(body).toContain('2026-12-20, 0 scheduled');
	expect(body).toContain('Nothing on this day.');
});
test('loading hides the grid, missing live keeps the grid with unavailable status, invalid zone denies it', () => {
	const loading = renderCalendar(projectSchedulesCalendar({ ...base, loading: true }));
	expect(loading).toContain('Loading…');
	expect(loading).toContain('role="status"');
	expect(loading).not.toContain('December 2026');
	const missingLive = renderCalendar(projectSchedulesCalendar({ ...base, live: null }));
	expect(missingLive).toContain('Live reminders unavailable.');
	expect(missingLive).toContain('December 2026');
	const denied = renderCalendar(projectSchedulesCalendar({ ...base, timeZone: 'Not/AZone' }));
	expect(denied).toContain('Live reminders unavailable.');
	expect(denied).not.toContain('December 2026');
});
