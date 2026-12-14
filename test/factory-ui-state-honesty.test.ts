import { expect, test } from 'vitest';
import { stateFixtureIssues } from '../src/commands/development-tooling/factory-command/uiWiringStateFixtures';
import { normalizePlanStates } from '../src/commands/development-tooling/factory-command/uiWiringStateHonesty';

function basePagePlan(states: unknown[], extraFields: string[] = []) {
	return {
		kind: 'page',
		components: [
			{
				component: 'packages/reports/src/built/pages/HubRemindersPage.svelte',
				fields: ['liveReminders -> ReadReminders.read-reminders', ...extraFields],
				actions: []
			},
			{
				component: 'packages/reports/src/built/components/PageHeading.svelte',
				fields: ['title -> ui-local.title'],
				actions: []
			}
		],
		bindings: [
			{
				kind: 'field',
				component: 'packages/reports/src/built/pages/HubRemindersPage.svelte',
				prop: 'liveReminders'
			},
			{
				kind: 'field',
				component: 'packages/reports/src/built/components/PageHeading.svelte',
				prop: 'title'
			}
		],
		states
	};
}

test('rejects varying PageHeading title across states', () => {
	const plan = basePagePlan([
		{
			name: 'populated',
			fixtureProps: {
				'packages/reports/src/built/pages/HubRemindersPage.svelte': {
					liveReminders: [{ id: 'rem-1', title: 'Review checklist' }]
				},
				'packages/reports/src/built/components/PageHeading.svelte': { title: 'Reminders' }
			}
		},
		{
			name: 'empty',
			fixtureProps: {
				'packages/reports/src/built/pages/HubRemindersPage.svelte': { liveReminders: [] },
				'packages/reports/src/built/components/PageHeading.svelte': {
					title: 'Reminders (Empty)'
				}
			}
		}
	]);
	const issues = stateFixtureIssues(plan);
	expect(issues.some((i) => i.includes('page title cannot change between states'))).toBe(true);
});

test('rejects applicable loading/error/offline states when page has no status input prop', () => {
	const plan = basePagePlan([
		{
			name: 'populated',
			fixtureProps: {
				'packages/reports/src/built/pages/HubRemindersPage.svelte': {
					liveReminders: [{ id: 'rem-1', title: 'Review checklist' }]
				},
				'packages/reports/src/built/components/PageHeading.svelte': { title: 'Reminders' }
			}
		},
		{
			name: 'loading',
			fixtureProps: {
				'packages/reports/src/built/pages/HubRemindersPage.svelte': { liveReminders: null },
				'packages/reports/src/built/components/PageHeading.svelte': { title: 'Reminders' }
			}
		},
		{
			name: 'error',
			fixtureProps: {
				'packages/reports/src/built/pages/HubRemindersPage.svelte': { liveReminders: [] },
				'packages/reports/src/built/components/PageHeading.svelte': { title: 'Reminders' }
			}
		}
	]);
	const issues = stateFixtureIssues(plan);
	expect(issues.some((i) => i.includes('State "loading"') && i.includes('notApplicable'))).toBe(
		true
	);
	expect(issues.some((i) => i.includes('State "error"') && i.includes('notApplicable'))).toBe(true);
});

test('accepts populated + empty with constant title and route-owned notApplicable failure states', () => {
	const plan = basePagePlan([
		{
			name: 'populated',
			fixtureProps: {
				'packages/reports/src/built/pages/HubRemindersPage.svelte': {
					liveReminders: [{ id: 'rem-1', title: 'Review checklist' }]
				},
				'packages/reports/src/built/components/PageHeading.svelte': { title: 'Reminders' }
			}
		},
		{
			name: 'empty',
			fixtureProps: {
				'packages/reports/src/built/pages/HubRemindersPage.svelte': { liveReminders: [] },
				'packages/reports/src/built/components/PageHeading.svelte': { title: 'Reminders' }
			}
		},
		{
			name: 'loading',
			notApplicable: 'owned by the preview route, which shows loading, or error with Retry'
		},
		{
			name: 'error',
			notApplicable: 'owned by the preview route, which shows loading, or error with Retry'
		},
		{
			name: 'offline',
			notApplicable: 'owned by the preview route, which shows loading, or error with Retry'
		}
	]);
	expect(stateFixtureIssues(plan)).toEqual([]);
});

test('allows loading/error states when the page declares a status input prop', () => {
	const plan = basePagePlan(
		[
			{
				name: 'populated',
				fixtureProps: {
					'packages/reports/src/built/pages/HubRemindersPage.svelte': {
						liveReminders: [{ id: 'rem-1', title: 'Review checklist' }],
						status: 'ready'
					},
					'packages/reports/src/built/components/PageHeading.svelte': { title: 'Reminders' }
				}
			},
			{
				name: 'loading',
				fixtureProps: {
					'packages/reports/src/built/pages/HubRemindersPage.svelte': {
						liveReminders: [],
						status: 'loading'
					},
					'packages/reports/src/built/components/PageHeading.svelte': { title: 'Reminders' }
				}
			}
		],
		['status -> ui-local.status']
	);
	expect(stateFixtureIssues(plan)).toEqual([]);
});

test('rejects failure state that reuses identical fixtureProps as populated even with status prop', () => {
	const sameProps = {
		'packages/reports/src/built/pages/HubRemindersPage.svelte': {
			liveReminders: [{ id: 'rem-1', title: 'Review checklist' }],
			status: 'ready'
		},
		'packages/reports/src/built/components/PageHeading.svelte': { title: 'Reminders' }
	};
	const plan = basePagePlan(
		[
			{ name: 'populated', fixtureProps: sameProps },
			{ name: 'error', fixtureProps: sameProps }
		],
		['status -> ui-local.status']
	);
	const issues = stateFixtureIssues(plan);
	expect(issues.some((i) => i.includes('State "error"') && i.includes('reuses the same fixtureProps'))).toBe(
		true
	);
});

test('normalizePlanStates deterministically fixes titles, route-owned failure states, and empty card fixtures', () => {
	const plan = {
		kind: 'page',
		components: [
			{
				component: 'packages/reports/src/built/pages/HubRemindersPage.svelte',
				fields: ['liveReminders -> ReadReminders.read-reminders'],
				actions: []
			},
			{
				component: 'packages/reports/src/built/components/ReminderCard.svelte',
				fields: ['reminder -> ReadReminders.read-reminders'],
				actions: []
			},
			{
				component: 'packages/reports/src/built/components/PageHeading.svelte',
				fields: ['title -> ui-local.title'],
				actions: []
			}
		],
		bindings: [],
		states: [
			{
				name: 'populated',
				fixtureProps: {
					'packages/reports/src/built/pages/HubRemindersPage.svelte': {
						liveReminders: [{ id: 'rem-1' }]
					},
					'packages/reports/src/built/components/ReminderCard.svelte': { reminder: { id: 'rem-1' } },
					'packages/reports/src/built/components/PageHeading.svelte': { title: 'Reminders' }
				}
			},
			{
				name: 'empty',
				fixtureProps: {
					'packages/reports/src/built/pages/HubRemindersPage.svelte': { liveReminders: [{ id: 'rem-1' }] },
					'packages/reports/src/built/components/ReminderCard.svelte': { reminder: { id: 'rem-1' } },
					'packages/reports/src/built/components/PageHeading.svelte': { title: 'Reminders (Empty)' }
				}
			},
			{
				name: 'loading',
				fixtureProps: {
					'packages/reports/src/built/pages/HubRemindersPage.svelte': { liveReminders: [] },
					'packages/reports/src/built/components/ReminderCard.svelte': { reminder: { id: 'rem-1' } },
					'packages/reports/src/built/components/PageHeading.svelte': { title: 'Reminders (Loading)' }
				}
			},
			{
				name: 'error',
				fixtureProps: {
					'packages/reports/src/built/pages/HubRemindersPage.svelte': { liveReminders: [] },
					'packages/reports/src/built/components/ReminderCard.svelte': { reminder: { id: 'rem-1' } },
					'packages/reports/src/built/components/PageHeading.svelte': { title: 'Reminders (Error)' }
				}
			}
		]
	};
	const { plan: normalized, changes } = normalizePlanStates(plan);
	expect(changes.length).toBeGreaterThan(0);
	expect(stateFixtureIssues(normalized)).toEqual([]);
	const emptyState = normalized.states.find((s) => s.name === 'empty') as {
		fixtureProps: Record<string, Record<string, unknown>>;
	};
	expect(emptyState.fixtureProps['packages/reports/src/built/pages/HubRemindersPage.svelte'].liveReminders).toEqual([]);
	expect(emptyState.fixtureProps['packages/reports/src/built/components/ReminderCard.svelte'].reminder).toBeNull();
	expect(emptyState.fixtureProps['packages/reports/src/built/components/PageHeading.svelte'].title).toBe('Reminders');
	const { plan: overridden } = normalizePlanStates(plan, { canonicalTitle: 'Vault' });
	const overriddenPop = overridden.states.find((s) => s.name === 'populated') as {
		fixtureProps: Record<string, Record<string, unknown>>;
	};
	expect(overriddenPop.fixtureProps['packages/reports/src/built/components/PageHeading.svelte'].title).toBe('Vault');
	const shortNamePlan = {
		kind: 'page',
		components: [{ component: 'packages/reports/src/built/pages/HubAgentsPage.svelte', fields: ['agents -> ReadAgents'] }],
		states: [
			{
				name: 'populated',
				fixtureProps: {
					'packages/reports/src/built/pages/HubAgentsPage.svelte': {
						agents: [{ id: 'a1', name: 'S', assignedAgent: 'S' }]
					}
				}
			}
		]
	};
	const { plan: fixedNames } = normalizePlanStates(shortNamePlan);
	const agents = (fixedNames.states[0] as any).fixtureProps['packages/reports/src/built/pages/HubAgentsPage.svelte'].agents;
	expect(agents[0].name).toBe('Sam Example');
	expect(agents[0].assignedAgent).toBe('Sam Example');
});
