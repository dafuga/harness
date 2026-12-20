import { readFileSync } from 'node:fs';
import { test, expect } from 'vitest';
import { render } from 'svelte/server';
import HubBuiltReminders from '../../../src/components/projects-sessions/HubBuiltReminders.svelte';
import SchedulesPage from '../../../src/components/projects-sessions/SchedulesPage.svelte';
const styles = readFileSync('src/components/shared-primitives/schedules.css', 'utf8');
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
	expect(body).toMatch(/class="seg ics".*aria-label="Schedule view"/s);
	expect(styles).toMatch(/\.row > \.seg button\s*\{[^}]*white-space:\s*normal/);
	expect(styles).not.toMatch(/(?:^|})\s*\.seg button\s*\{/m);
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

test('default reminder screen exposes Schedules and keeps the creation action', () => {
	const { body } = render(HubBuiltReminders, {
		props: {
			reminders: [],
			stored: [],
			scope: 'both',
			now: Date.now(),
			send: async () => {
				throw Error();
			},
			receipt: async () => {
				throw Error();
			},
			createReminder: async () => {}
		}
	});
	expect(body).toContain('schedules-page');
	expect(body).toContain('New reminder');
});

test('a disconnected native shell offers no creation button without a writer or chat', () => {
	const { body } = render(HubBuiltReminders, {
		props: {
			reminders: null,
			stored: [],
			scope: 'both',
			now: Date.now(),
			send: async () => {
				throw Error();
			},
			receipt: async () => {
				throw Error();
			}
		}
	});
	expect(body).toContain('Live reminders unavailable.');
	expect(body).not.toContain('New reminder');
});
