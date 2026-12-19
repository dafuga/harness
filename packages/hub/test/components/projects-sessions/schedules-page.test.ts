import { test, expect } from 'vitest';
import { render } from 'svelte/server';
import SchedulesPage from '../../../src/components/projects-sessions/SchedulesPage.svelte';
test('renders supplied work and personal reminders with separate actions', () => {
	const at = '2026-12-20T12:00:00Z';
	const reminder = { itemId: '1', at, updatedAt: at, title: 'Call back', repeats: null };
	const live = [
		reminder,
		{ ...reminder, itemId: '2', group: 'work' as const, title: 'Inspect build' }
	];
	const { body } = render(SchedulesPage, {
		props: {
			input: { live, scope: 'both', now: Date.parse(at) + 1000, stored: [] },
			runs: [],
			open: () => {},
			done: () => {},
			actionable: () => true
		}
	});
	for (const label of [
		'Schedules',
		'2 due now',
		'Inspect build',
		'Call back',
		'Snooze',
		'Done',
		'Calendar',
		'Repeating jobs'
	])
		expect(body).toContain(label);
});
