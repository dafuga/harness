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

test('SchedulesPage places primary New reminder above list and guards dialog actions', () => {
	const pageSource = readFileSync('src/components/projects-sessions/SchedulesPage.svelte', 'utf8');
	const builtSource = readFileSync(
		'src/components/projects-sessions/HubBuiltReminders.svelte',
		'utf8'
	);
	const at = '2026-12-20T12:00:00Z';
	const { body } = render(SchedulesPage, {
		props: {
			input: {
				live: [{ itemId: '1', at, updatedAt: at, title: 'Read-only item', repeats: null }],
				scope: 'both',
				now: Date.parse(at) + 1000,
				stored: []
			},
			runs: [],
			open: () => {},
			done: () => {},
			onNewReminder: () => {},
			actionable: () => false
		}
	});
	expect(body).toContain('class="btn sm pri"');
	expect(body.indexOf('New reminder')).toBeLessThan(body.indexOf('Read-only item'));
	expect(body).not.toContain('Snooze');
	expect(body).not.toContain('Done');
	expect(body).toContain('1 due now');
	expect(pageSource).not.toContain('<dialog ');
	expect(pageSource).not.toContain('btn primary');
	expect(pageSource).toContain('Repeating jobs unavailable');
	expect(pageSource).toMatch(
		/function choose[\s\S]*jobDisabled\?\.\(job\)[\s\S]*jobCommand\(job,\s*index/
	);
	expect(pageSource).toMatch(
		/function accept[\s\S]*jobDisabled\?\.\(choice\.job\)[\s\S]*jobCommand\(choice\.job,\s*choice\.index/
	);
	expect(pageSource).toContain(
		'onNewReminder?.(event, tab === tabs[2] ? model.selected : undefined, scope)'
	);
	expect(builtSource).toContain(
		"const jobKey = (job: HomeRun) => 'job-' + job.source + '-' + job.id"
	);
	expect(builtSource).toContain('result.id === id');
	expect(builtSource).toContain('scheduleReminders({ live: reminders, stored, scope, now })');
	expect(builtSource).toContain('if (!draft) acted.set(item.key, item.reminder.at)');
	expect(builtSource).toContain('scope={selectedScope ?? scope}');
});
test('Hub URLs cannot switch Tasks or Schedules to the retired page implementations', () => {
	for (const [bridge, current, obsolete] of [
		['HubBuiltTasksDuet', 'TasksPage', 'HubTasksDuetPage'],
		['HubBuiltReminders', 'SchedulesPage', 'HubRemindersPage']
	]) {
		const source = readFileSync(`src/components/projects-sessions/${bridge}.svelte`, 'utf8');
		expect(source).toContain(`<${current}`);
		expect(source).not.toContain(`${obsolete}.svelte`);
		expect(source).not.toContain("get('hub')");
	}
});
