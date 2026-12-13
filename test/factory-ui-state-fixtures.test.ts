import { describe, expect, test } from 'vitest';
import {
	stateFixtureIssues,
	stateFixturePrompt
} from '../src/commands/development-tooling/factory-command/uiWiringStateFixtures';

const PAGE_COMP = 'packages/hub/src/built/pages/HubTasksPage.svelte';
const CARD_COMP =
	'packages/reports/src/components/projects-sessions/hub-home/HubHomeBoardCards.svelte';

function validPlanStates() {
	return [
		{
			name: 'populated',
			when: 'Tasks loaded',
			shows: 'Task cards',
			fixtureProps: {
				[PAGE_COMP]: { heading: 'Tasks', isLoading: false },
				[CARD_COMP]: {
					tasks: [{ id: 't1', title: 'Review PR', priority: 1 }],
					emptyMessage: null
				}
			}
		},
		{
			name: 'loading',
			when: 'Tasks loading',
			shows: 'Skeleton rows',
			fixtureProps: {
				[PAGE_COMP]: { heading: 'Tasks', isLoading: true },
				[CARD_COMP]: { tasks: [], emptyMessage: null }
			}
		},
		{
			name: 'empty',
			when: 'No tasks',
			shows: 'Empty state',
			fixtureProps: {
				[PAGE_COMP]: { heading: 'Tasks', isLoading: false },
				[CARD_COMP]: { tasks: [], emptyMessage: 'No tasks yet' }
			}
		},
		{
			name: 'offline',
			notApplicable: 'Handled by shell banner'
		}
	];
}

function validPlan() {
	return {
		version: 1,
		target: 'HubTasksPage',
		components: [
			{
				component: PAGE_COMP,
				actions: ['refreshTasks'],
				fields: ['heading', 'isLoading'],
				missingFactories: []
			},
			{
				component: CARD_COMP,
				actions: ['openTask'],
				fields: ['tasks', 'emptyMessage'],
				missingFactories: []
			}
		],
		bindings: [
			{
				kind: 'field',
				selector: 'h1',
				label: 'Heading',
				component: PAGE_COMP,
				prop: 'heading',
				factory: 'TaskFactory',
				step: 'list-tasks',
				port: 'title'
			},
			{
				kind: 'action',
				selector: 'button#refresh',
				label: 'Refresh',
				component: PAGE_COMP,
				prop: 'refreshTasks',
				factory: 'TaskFactory',
				step: 'list-tasks',
				port: 'refresh'
			}
		],
		states: validPlanStates()
	};
}

describe('stateFixturePrompt', () => {
	test('instructs UIPlanFactory to emit typed state.fixtureProps without functions, secrets, or synthetic screenshots', () => {
		const prompt = stateFixturePrompt();
		expect(prompt).toContain('state.fixtureProps');
		expect(prompt).toContain('full Svelte target path');
		expect(prompt).toContain('exact Svelte prop name');
		expect(prompt).toContain('JSON');
		expect(prompt).toMatch(/no|never/i);
		expect(prompt).toContain('functions');
		expect(prompt).toContain('secrets');
		expect(prompt).toContain('synthetic screenshot');
		expect(prompt).toContain('distinct');
	});
});

describe('stateFixtureIssues', () => {
	test('accepts a valid plan with distinct JSON fixtureProps per applicable state and component', () => {
		expect(stateFixtureIssues(validPlan())).toEqual([]);
	});

	test('rejects non-object plans or missing states array', () => {
		expect(stateFixtureIssues(null)).toEqual(['Plan must be an object with a states array']);
		expect(stateFixtureIssues({ target: 'X' })).toEqual([
			'Plan must be an object with a states array'
		]);
	});

	test('flags missing fixtureProps on applicable states while allowing notApplicable states', () => {
		const plan = validPlan();
		delete (plan.states[1] as Record<string, unknown>).fixtureProps;
		const issues = stateFixtureIssues(plan);
		expect(issues).toHaveLength(1);
		expect(issues[0]).toContain('loading');
		expect(issues[0]).toContain('fixtureProps');
	});

	test('flags missing registered component paths and missing field props', () => {
		const plan = validPlan();
		const loadingProps = plan.states[1].fixtureProps as Record<string, Record<string, unknown>>;
		delete loadingProps[CARD_COMP];
		delete loadingProps[PAGE_COMP].isLoading;
		const issues = stateFixtureIssues(plan);
		expect(issues.some((i) => i.includes('loading') && i.includes(CARD_COMP))).toBe(true);
		expect(issues.some((i) => i.includes('loading') && i.includes('isLoading'))).toBe(true);
	});

	test('flags non-Svelte keys, unregistered components, invalid prop names, and action handlers', () => {
		const plan = validPlan();
		const populatedProps = plan.states[0].fixtureProps as Record<string, Record<string, unknown>>;
		populatedProps['HubTasksPage'] = { heading: 'Bad' };
		populatedProps[PAGE_COMP]['refreshTasks'] = 'handler';
		populatedProps[PAGE_COMP]['123invalid'] = 'bad';
		const issues = stateFixtureIssues(plan);
		expect(issues.some((i) => i.includes('HubTasksPage') && i.includes('Svelte target path'))).toBe(
			true
		);
		expect(issues.some((i) => i.includes('unregistered component'))).toBe(true);
		expect(issues.some((i) => i.includes('refreshTasks'))).toBe(true);
		expect(issues.some((i) => i.includes('123invalid'))).toBe(true);
	});
});

describe('stateFixtureIssues - invalid values and duplicates', () => {
	test('rejects functions, function-like strings, and non-JSON values', () => {
		const plan = validPlan();
		const populatedProps = plan.states[0].fixtureProps as Record<string, Record<string, unknown>>;
		populatedProps[PAGE_COMP].onHover = () => {};
		populatedProps[CARD_COMP].tasks = [{ id: '1', formatter: '(x) => x' }];
		populatedProps[PAGE_COMP].count = Number.NaN;
		populatedProps[PAGE_COMP].createdAt = new Date();
		const issues = stateFixtureIssues(plan);
		expect(issues.some((i) => i.includes('not a function'))).toBe(true);
		expect(issues.some((i) => i.includes('function expression'))).toBe(true);
		expect(issues.some((i) => i.includes('finite number'))).toBe(true);
		expect(issues.some((i) => i.includes('plain JSON object'))).toBe(true);
	});

	test('rejects secrets in keys or values', () => {
		const plan = validPlan();
		const populatedProps = plan.states[0].fixtureProps as Record<string, Record<string, unknown>>;
		populatedProps[PAGE_COMP].apiKey = 'test-key-value';
		populatedProps[CARD_COMP].note = 'ghp_1234567890abcdefghij1234567890';
		const issues = stateFixtureIssues(plan);
		expect(issues.filter((i) => i.includes('secret or credential'))).toHaveLength(2);
	});

	test('rejects reusing identical fixtureProps across states regardless of key order', () => {
		const plan = validPlan();
		plan.states[2].fixtureProps = {
			[CARD_COMP]: { emptyMessage: null, tasks: [{ priority: 1, title: 'Review PR', id: 't1' }] },
			[PAGE_COMP]: { isLoading: false, heading: 'Tasks' }
		};
		const issues = stateFixtureIssues(plan);
		expect(issues.some((i) => i.includes('empty') && i.includes('populated'))).toBe(true);
	});

	test('rejects synthetic screenshots on states or inside fixtureProps', () => {
		const plan = validPlan();
		(plan.states[0] as Record<string, unknown>).imageDataUri = 'data:image/png;base64,AAAA';
		(plan.states[1].fixtureProps as Record<string, Record<string, unknown>>)[CARD_COMP].preview =
			'data:image/png;base64,BBBB';
		const issues = stateFixtureIssues(plan);
		expect(issues.some((i) => i.includes('synthetic screenshot field'))).toBe(true);
		expect(issues.some((i) => i.includes('synthetic screenshot data URI'))).toBe(true);
	});
});

test('fixture props use field names, never the display text for a factory binding', () => {
	const plan = {
		components: [
			{
				component: PAGE_COMP,
				fields: ['title -> ReadTaskDetail.task'],
				actions: ['open -> route /tasks']
			}
		],
		states: [{ name: 'populated', fixtureProps: { [PAGE_COMP]: { title: 'Example' } } }]
	};
	expect(stateFixtureIssues(plan)).toEqual([]);
	expect(
		stateFixtureIssues({
			...plan,
			states: [{ name: 'populated', fixtureProps: { [PAGE_COMP]: { open: 'wrong' } } }]
		}).join(' ')
	).toContain('handler');
});

import { withStaticRouteFixtures } from '../src/commands/development-tooling/factory-command/uiWiringStateFixturesValue';
test('route-only links use an empty prop bag without inventing state for data components', () => {
	const state = { name: 'loaded', fixtureProps: { [PAGE_COMP]: { title: 'Detail' } } };
	const routes = [{ kind: 'route', component: CARD_COMP }];
	expect(withStaticRouteFixtures([state], routes)[0].fixtureProps).toEqual({
		...state.fixtureProps,
		[CARD_COMP]: {}
	});
	expect(
		withStaticRouteFixtures([state], [...routes, { kind: 'field', component: CARD_COMP }])
	).toEqual([state]);
});
