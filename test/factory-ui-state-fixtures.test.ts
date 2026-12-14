import { describe, expect, test } from 'vitest';
import {
	stateFixtureIssues,
	stateFixturePrompt
} from '../src/commands/development-tooling/factory-command/uiWiringStateFixtures';
import {
	rawFixtureDiagnostics,
	withStaticRouteFixtures
} from '../src/commands/development-tooling/factory-command/uiWiringStateFixturesValue';
import {
	inferWithFixtures,
	instruction
} from '../src/commands/development-tooling/factory-command/uiWiringRunPrompts';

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

describe('planned component enforcement and exact provider errors', () => {
	test('rejects invented components even when no components are registered and rejects empty states', () => {
		expect(stateFixtureIssues({ components: [], bindings: [], states: [] })).toEqual([
			'Plan must define at least one state in plan.states'
		]);
		const issues = stateFixtureIssues({
			components: [],
			bindings: [],
			states: [
				{
					name: 'populated',
					when: 'Loaded',
					shows: 'Content',
					fixtureProps: { 'src/components/Invented.svelte': { title: 'Nope' } }
				}
			]
		});
		expect(issues).toHaveLength(1);
		expect(issues[0]).toContain('unregistered component "src/components/Invented.svelte"');
		expect(issues[0]).toContain('no planned components registered');
	});

	test('includes exact planned component paths and required fields in fixture errors', () => {
		const plan = validPlan();
		delete (plan.states[1] as Record<string, unknown>).fixtureProps;
		(plan.states[0].fixtureProps as Record<string, unknown>)['src/components/Invented.svelte'] = {
			x: 1
		};
		delete (plan.states[2].fixtureProps as Record<string, unknown>)[CARD_COMP];
		const issues = stateFixtureIssues(plan);
		expect(
			issues.some(
				(i) => i.includes('loading') && i.includes(PAGE_COMP) && i.includes(CARD_COMP)
			)
		).toBe(true);
		expect(
			issues.some(
				(i) =>
					i.includes('Invented.svelte') && i.includes('planned components:') && i.includes(PAGE_COMP)
			)
		).toBe(true);
		expect(
			issues.some(
				(i) => i.includes('empty') && i.includes(CARD_COMP) && i.includes('required fields:')
			)
		).toBe(true);
	});

	test('stateFixturePrompt enforces actual planned components from bindings for every applicable state', () => {
		const prompt = stateFixturePrompt();
		expect(prompt).toContain('uiWiring.bindings');
		expect(prompt).toContain('every actual planned component path');
		expect(prompt).toContain('never invent or include unregistered component paths');
	});

	test('rawFixtureDiagnostics surfaces exact schema/parse errors hidden by fallback states', () => {
		const inferKey = 'infer-data output: non-visual data and behaviour needs';
		expect(rawFixtureDiagnostics({ [inferKey]: '{bad json' })[0]).toContain('not valid JSON');
		expect(rawFixtureDiagnostics({ [inferKey]: JSON.stringify({ needs: 'x' }) })[0]).toContain(
			'missing uiWiring'
		);
		const badPropsIssues = rawFixtureDiagnostics({
			[inferKey]: JSON.stringify({
				needs: 'home',
				uiWiring: {
					bindings: [],
					states: [
						{
							name: 'loading',
							when: 'Loading',
							shows: 'Skeleton',
							fixtureProps: {
								HubHomePage: { 'needsYou -> HomeFactory.load': 4 }
							}
						}
					]
				}
			})
		});
		expect(badPropsIssues.some((i) => i.includes('HubHomePage') && i.includes('full Svelte'))).toBe(
			true
		);
		expect(
			badPropsIssues.some(
				(i) => i.includes('needsYou -> HomeFactory.load') && i.includes('invalid Svelte prop name')
			)
		).toBe(true);
	});

	test('inferWithFixtures passes exact raw + plan errors and planned components on retry (Home/Reminders/Tasks)', async () => {
		const inferKey = 'infer-data output: non-visual data and behaviour needs';
		const prompts: string[] = [];
		const responses = [
			{
				[inferKey]: JSON.stringify({
					needs: 'Home',
					uiWiring: {
						bindings: [],
						states: [
							{
								name: 'loading',
								when: 'Loading',
								shows: 'Skeleton',
								fixtureProps: { HubHomePage: { 'count -> HomeFactory.load': 1 } }
							}
						]
					}
				})
			},
			{
				[inferKey]: JSON.stringify({ needs: 'Home fixed', uiWiring: { bindings: [], states: [] } })
			}
		];
		let call = 0;
		await inferWithFixtures(
			'BASE',
			async (prompt) => {
				prompts.push(prompt);
				return responses[call++] ?? responses[1];
			},
			(res) => {
				if (res === responses[0]) {
					return {
						components: [
							{
								component: CARD_COMP,
								fields: ['tasks -> HubTasksPageFactory.load-tasks'],
								actions: ['openTask -> route /tasks/:id'],
								missingFactories: []
							}
						],
						bindings: [],
						states: [
							{
								name: 'loading',
								when: 'Loading',
								shows: 'Skeleton',
								fixtureProps: {
									[PAGE_COMP]: { heading: 'Tasks' }
								}
							}
						]
					};
				}
				return {
					components: [
						{
							component: CARD_COMP,
							fields: ['tasks -> HubTasksPageFactory.load-tasks'],
							actions: ['openTask -> route /tasks/:id'],
							missingFactories: []
						}
					],
					bindings: [],
					states: [
						{
							name: 'empty',
							when: 'No tasks',
							shows: 'Empty state',
							fixtureProps: { [CARD_COMP]: { tasks: [] } }
						}
					]
				};
			},
			2
		);
		expect(prompts).toHaveLength(2);
		const payload = JSON.parse(prompts[1].split('\n').at(-1) ?? '{}') as {
			paths: { path: string; fields: string[]; actions: string[] }[];
			states: string[];
			issues: string[];
		};
		expect(payload.paths).toEqual([
			{ path: CARD_COMP, fields: ['tasks'], actions: ['openTask'] }
		]);
		expect(payload.states).toEqual(['loading']);
		expect(payload.issues.some((i) => i.includes('HubHomePage'))).toBe(true);
		expect(payload.issues.some((i) => i.includes('count -> HomeFactory.load'))).toBe(true);
		expect(payload.issues.some((i) => i.includes(`unregistered component "${PAGE_COMP}"`))).toBe(
			true
		);
		expect(payload.issues.some((i) => i.includes(`registered component "${CARD_COMP}"`))).toBe(
			true
		);
	});

	test('inferWithFixtures retries and relays exact composition and binding plan issues even when fixtureProps is valid', async () => {
		const inferKey = 'infer-data output: non-visual data and behaviour needs';
		const compIssue =
			'Hub page HubAgentsPage must compose catalog component SectionHeading (packages/reports/src/built/components/shared-primitives/SectionHeading.svelte); monolith page bindings are rejected';
		const bindIssue =
			'List page HubAgentsPage is missing the agents collection field from AgentsFactory.load-agents';
		const prompts: string[] = [];
		const responses = [
			{
				[inferKey]: JSON.stringify({
					needs: 'Agents',
					uiWiring: { bindings: [], states: [] }
				})
			},
			{
				[inferKey]: JSON.stringify({
					needs: 'Agents fixed',
					uiWiring: { bindings: [], states: [] }
				})
			}
		];
		let call = 0;
		await inferWithFixtures(
			'BASE',
			async (prompt) => {
				prompts.push(prompt);
				return responses[call++] ?? responses[1];
			},
			(res) => ({
				target: 'HubAgentsPage',
				components: [
					{
						component: CARD_COMP,
						fields: ['agents -> AgentsFactory.load-agents'],
						actions: [],
						missingFactories: []
					}
				],
				bindings: [
					{
						kind: 'field',
						selector: 'ul.ny-grid',
						label: 'Agents',
						component: CARD_COMP,
						prop: 'agents',
						factory: 'AgentsFactory',
						step: 'load-agents',
						port: 'agents',
						module: 'output/built-factories/AgentsFactory/steps/load-agents/load-agents.ts',
						moduleSha256: null,
						definitionSha256: null
					}
				],
				states: [
					{
						name: 'populated',
						when: 'Loaded',
						shows: 'Agent cards',
						fixtureProps: { [CARD_COMP]: { agents: [] } }
					}
				],
				issues: res === responses[0] ? [compIssue, bindIssue] : []
			}),
			2
		);
		expect(prompts).toHaveLength(2);
		const payload = JSON.parse(prompts[1].split('\n').at(-1) ?? '{}') as {
			issues: string[];
			bindings?: { component: string; prop: string }[];
		};
		expect(payload.issues).toContain(compIssue);
		expect(payload.issues).toContain(bindIssue);
		expect(payload.bindings).toEqual(
			expect.arrayContaining([expect.objectContaining({ component: CARD_COMP, prop: 'agents' })])
		);
	});

	test('inferWithFixtures resolves real final component paths and pinned bindings when dropped bindings leave components empty', async () => {
		const inferKey = 'infer-data output: non-visual data and behaviour needs';
		const sectionHeading =
			'packages/reports/src/built/components/shared-primitives/SectionHeading.svelte';
		const agentCard = 'packages/reports/src/components/projects-sessions/hub-home/HubAgentCard.svelte';
		const prompts: string[] = [];
		let call = 0;
		await inferWithFixtures(
			'BASE',
			async (prompt) => {
				prompts.push(prompt);
				call += 1;
				return { [inferKey]: JSON.stringify({ needs: 'Agents', uiWiring: { bindings: [], states: [] } }) };
			},
			() => {
				if (call === 1) {
					return {
						target: 'HubAgentsPage',
						components: [],
						bindings: [],
						states: [
							{
								name: 'populated',
								when: 'Loaded',
								shows: 'Cards',
								fixtureProps: { [sectionHeading]: { title: 'Agents' } }
							}
						],
						issues: ['Unverified field Agents → AgentsFactory / load-agents / agents'],
						allowedPaths: [sectionHeading, agentCard],
						pinnedTargets: [{ path: agentCard, fields: ['agents'], actions: ['openChat'] }],
						pinnedBindings: [
							{
								kind: 'field',
								selector: 'ul.ny-grid',
								label: 'Agents',
								component: agentCard,
								prop: 'agents',
								factory: 'AgentsFactory',
								step: 'load-agents',
								port: 'agents',
								module: 'output/built-factories/AgentsFactory/steps/load-agents/load-agents.ts',
								moduleSha256: null,
								definitionSha256: null
							}
						]
					} as never;
				}
				return {
					target: 'HubAgentsPage',
					components: [{ component: agentCard, fields: ['agents'], actions: [], missingFactories: [] }],
					bindings: [],
					states: [
						{
							name: 'populated',
							when: 'Loaded',
							shows: 'Cards',
							fixtureProps: { [agentCard]: { agents: [] } }
						}
					],
					issues: []
				} as never;
			},
			2
		);
		expect(prompts).toHaveLength(2);
		const payload = JSON.parse(prompts[1].split('\n').at(-1) ?? '{}') as {
			paths: { path: string; fields: string[]; actions: string[] }[];
			allowedPaths?: string[];
			bindings?: { component: string; prop: string }[];
			issues: string[];
		};
		expect(payload.paths).toEqual([{ path: agentCard, fields: ['agents'], actions: ['openChat'] }]);
		expect(payload.allowedPaths).toEqual([sectionHeading, agentCard]);
		expect(payload.bindings).toEqual(
			expect.arrayContaining([expect.objectContaining({ component: agentCard, prop: 'agents' })])
		);
		expect(payload.issues.some((i) => i.includes('Unverified field Agents'))).toBe(true);
	});

	test('instruction includes pinned binding table and resolved real final component paths for Hub pages', () => {
		const prompt = instruction(process.cwd(), {
			'validated target name': 'HubTasksPage',
			kind: 'page',
			domElements: [{ tag: 'button', selector: '#pg-open-task', label: 'Open task' }]
		});
		expect(prompt).toContain('Pinned binding table');
		expect(prompt).toContain('packages/reports/src/built/pages/HubTasksPage.svelte');
		expect(prompt).toContain(
			'packages/reports/src/built/components/PageHeading.svelte'
		);
		expect(prompt).toContain(
			'packages/reports/src/built/components/TaskCard.svelte'
		);
	});

	test('empty state requires required title prop to keep a non-empty value while optional fields are empty', () => {
		const headingPath = 'packages/reports/src/built/components/PageHeading.svelte';
		const base = {
			bindings: [
				{ kind: 'field', component: headingPath, prop: 'title' },
				{ kind: 'field', component: headingPath, prop: 'subtitle' },
				{ kind: 'field', component: headingPath, prop: 'countLabel' }
			]
		};
		const bad = stateFixtureIssues({
			...base,
			states: [
				{
					name: 'empty',
					when: 'Optional fields absent',
					shows: 'Heading title without subtitle or pill',
					fixtureProps: { [headingPath]: { title: '', subtitle: '', countLabel: '' } }
				}
			]
		});
		expect(bad.some((i) => /empty/i.test(i) && /title/.test(i))).toBe(true);

		const good = stateFixtureIssues({
			...base,
			states: [
				{
					name: 'empty',
					when: 'Optional fields absent',
					shows: 'Heading title without subtitle or pill',
					fixtureProps: { [headingPath]: { title: 'Tasks', subtitle: '', countLabel: '' } }
				}
			]
		});
		expect(good).toEqual([]);
	});

	test('rejects number words, dates, and weekdays in ui-local fixture texts', () => {
		const headingPath = 'packages/reports/src/built/components/PageHeading.svelte';
		const plan = (subtitle: string) => ({
			bindings: [
				{ kind: 'field', component: headingPath, prop: 'title', factory: 'ui-local' },
				{ kind: 'field', component: headingPath, prop: 'subtitle', factory: 'ui-local' }
			],
			states: [
				{
					name: 'populated',
					when: 'Loaded',
					shows: 'Heading',
					fixtureProps: { [headingPath]: { title: 'Tasks', subtitle } }
				}
			]
		});
		expect(stateFixtureIssues(plan('Four tasks across your workspaces.')).some((i) => /ui-local/i.test(i))).toBe(true);
		expect(stateFixtureIssues(plan('Lisbon · Fri 11 Dec')).some((i) => /ui-local/i.test(i))).toBe(true);
		expect(stateFixtureIssues(plan('Tasks across your workspaces.'))).toEqual([]);
		expect(stateFixtureIssues(plan('Upcoming runs, Lisbon time.'))).toEqual([]);
	});

	test('rejects single-letter sample names like "S" in agent/person name fields', () => {
		const cardPath = 'packages/reports/src/built/components/AgentCard.svelte';
		const bad = stateFixtureIssues({
			bindings: [{ kind: 'field', component: cardPath, prop: 'agent', factory: 'ReadAgents' }],
			states: [
				{
					name: 'populated',
					when: 'Loaded',
					shows: 'Agent card',
					fixtureProps: { [cardPath]: { agent: { id: 'a1', name: 'S', state: 'idle' } } }
				}
			]
		});
		expect(bad.some((i) => /single-letter|full made-up name/i.test(i))).toBe(true);
	});
});
