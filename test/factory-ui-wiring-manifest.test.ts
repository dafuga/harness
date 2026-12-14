import { test, expect } from 'vitest';
import { dirname, join } from 'node:path';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { withTempRepo } from './support/temporary';
import {
	hydrateManifestObject,
	mergeInferredProposal
} from '../src/commands/development-tooling/factory-command/uiWiringManifest';
import {
	HUB_FEEDBACK_DEFAULT_NOTE,
	feedbackNoteOrDefault,
	missingFactories,
	planUi,
	uiStates
} from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import {
	digest,
	resolveOwner
} from '../src/commands/development-tooling/factory-command/uiWiringRegistry';
import { executeSubmitFeedback } from '../output/built-factories/SubmitFeedback/steps/submit-feedback/submit-feedback';
import { stateFixtureIssues } from '../src/commands/development-tooling/factory-command/uiWiringStateFixtures';
import {
	assertUiTargetApis,
	readUiTargetApis
} from '../src/commands/development-tooling/factory-command/factoryRunUiTargetApis';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import inputs from '../output/built-factories/UIPlanFactory/plan-ui-mock.inputs.json';

function write(root: string, file: string, content: string) {
	const full = join(root, file);
	mkdirSync(dirname(full), { recursive: true });
	writeFileSync(full, content);
}

test('hydrateManifestObject populates artboards[].html and viewport sizes from artboards[].path', () => {
	const raw = JSON.parse(readFileSync('designs/pages/HubTaskDetailPage.json', 'utf8'));
	const hydrated = hydrateManifestObject(process.cwd(), raw) as {
		version: number;
		artboards: Array<{
			name: string;
			viewport: string;
			width: number;
			height: number;
			html: string;
		}>;
	};
	expect(hydrated.version).toBe(2);
	expect(hydrated.artboards.map((a) => a.viewport)).toEqual(['desktop', 'tablet', 'phone']);
	for (const board of hydrated.artboards) {
		expect(board.html).toContain('Check tablet layout');
		expect(board.html).not.toContain('Ship the Delta importer');
		expect(board.width).toBeGreaterThan(0);
		expect(board.height).toBeGreaterThan(0);
	}
});

test('mergeInferredProposal preserves valid bindings and falls back to proposeUiWiring instead of wiping unresolved LLM output', () =>
	withTempRepo(({ root }) => {
		write(
			root,
			'designs/factories/TaskDetailFactory/factory.json',
			JSON.stringify({
				name: 'TaskDetailFactory',
				steps: [{ id: 'open-chat', inputs: ['openChat'], outputs: ['title'] }]
			})
		);
		write(
			root,
			'output/built-factories/TaskDetailFactory/steps/open-chat/open-chat.ts',
			'export async function executeOpenChat(){return {}}'
		);
		const domElements = [
			{ tag: 'button', selector: '.ny-open-chat', label: 'Open chat' },
			{ tag: 'h1', selector: '#ny-title', field: 'title' }
		];
		const unresolvedFromLlm = {
			bindings: [
				{
					kind: 'action',
					selector: '.ny-open-chat',
					label: 'Open chat',
					component: 'unresolved',
					prop: 'unresolved',
					factory: 'unresolved',
					step: 'unresolved',
					port: 'unresolved'
				}
			],
			states: [{ name: 'populated', when: 'Task loaded', shows: 'Task details card' }]
		};
		const merged = mergeInferredProposal(
			root,
			{ kind: 'page', 'target name': 'TaskDetail', domElements },
			unresolvedFromLlm
		);
		const plan = planUi(root, 'TaskDetail', domElements, merged);
		expect(plan.issues).toEqual([]);
		expect(plan.bindings).toHaveLength(2);
		expect(plan.bindings.find((b) => b.selector === '.ny-open-chat')).toMatchObject({
			factory: 'OpenTaskChat',
			step: 'open-task-chat',
			apiRequest: 'POST /api/tasks/:id/chat'
		});
		expect(plan.states.map((s) => s.name)).toEqual(expect.arrayContaining(uiStates));
	}));

const unresolvedInferFixture = {
	'infer-data': {
		reply: {
			'infer-data output: non-visual data and behaviour needs': JSON.stringify({
				dataNeeds: {
					uiWiring: {
						bindings: [
							{
								kind: 'action',
								selector: '#snooze',
								label: 'Snooze',
								component: 'unresolved',
								prop: 'unresolved',
								factory: 'unresolved',
								step: 'unresolved',
								port: 'unresolved'
							}
						],
						states: []
					}
				}
			})
		}
	}
};

test('UIPlanFactory save-plan recovers when infer-data returns unresolved bindings inside dataNeeds', async () =>
	withTempRepo(async ({ root }) => {
		write(
			root,
			'designs/factories/NudgeFactory/factory.json',
			JSON.stringify({
				name: 'NudgeFactory',
				steps: [{ id: 'snooze', inputs: ['snooze'], outputs: ['nextFireAt'] }]
			})
		);
		write(
			root,
			'output/built-factories/NudgeFactory/steps/snooze/snooze.ts',
			'export async function executeSnooze(){return {}}'
		);
		const run = await runFactory('UIPlanFactory', {
			uiProjectRoot: root,
			model: 'gemini-4-hydrogen:medium',
			inputs: {
				...inputs,
				kind: 'component',
				'target name': 'NudgeCard',
				domElements: [
					{ tag: 'button', selector: '#snooze', label: 'Snooze' },
					{ tag: 'span', selector: '#next-fire', field: 'nextFireAt' }
				]
			},
			fixture: unresolvedInferFixture,
			flow: 'plan-ui-mock',
			mock: true,
			env: {},
			outDir: join(root, 'artifacts'),
			sleep: async () => {}
		});
		expect(run.status).toBe('passed');
		expect(run.uiWiring?.issues).toEqual([]);
		const saved = JSON.parse(readFileSync(run.uiWiring!.path, 'utf8'));
		expect(saved.bindings).toHaveLength(2);
		expect(saved.model).toBe('gemini-4-hydrogen:medium');
	}));

test('mergeInferredProposal strips extra state keys so strictObject never wipes bindings, and preserves route bindings', () =>
	withTempRepo(({ root }) => {
		const domElements = [
			{ tag: 'button', selector: 'button#nav-tasks.nav-item', label: 'Tasks' },
			{ tag: 'button', selector: 'button#account-btn.acct-btn', label: 'Account' }
		];
		const noisyLlm = {
			bindings: [
				{
					kind: 'action',
					selector: 'button#nav-tasks.nav-item',
					label: 'Tasks',
					component: 'src/components/HubPagesShell.svelte',
					prop: 'onTasks',
					factory: 'TasksFactory',
					step: 'open-tasks',
					port: 'open'
				}
			],
			states: [
				{
					name: 'populated',
					when: 'Shell rendered',
					shows: 'Nav and topbar visible',
					notApplicable: '',
					notes: 'extra key that strictObject would reject'
				}
			]
		};
		const merged = mergeInferredProposal(
			root,
			{ kind: 'component', 'target name': 'HubPagesShell', domElements },
			noisyLlm
		);
		const plan = planUi(root, 'HubPagesShell', domElements, merged);
		expect(plan.issues).toEqual([]);
		expect(plan.bindings).toHaveLength(2);
		expect(plan.bindings.find((b) => b.selector.includes('#nav-tasks'))).toMatchObject({
			kind: 'route',
			factory: 'route',
			step: '/tasks'
		});
	}));

test('mergeInferredProposal rebinds old built paths to installed reports tree and rejects hallucinated paths', () =>
	withTempRepo(({ root }) => {
		write(root, 'packages/reports/src/built/pages/HubSettingsPage.svelte', '<main></main>');
		write(
			root,
			'packages/reports/src/built/components/PageHeading.svelte',
			'<h1></h1>'
		);
		const domElements = [
			{ tag: 'h1', selector: '#ny-title', field: 'title' },
			{ tag: 'button', selector: '#pg-filter', label: 'Filter settings' },
			{ tag: 'button', selector: '#pg-ghost', label: 'Ghost action' }
		];
		const merged = mergeInferredProposal(
			root,
			{ kind: 'page', 'target name': 'HubSettingsPage', domElements },
			{
				bindings: [
					{
						kind: 'field',
						selector: '#ny-title',
						label: 'Title',
						component: 'src/components/PageHeading.svelte',
						prop: 'title',
						factory: 'ui-local',
						step: 'title',
						port: 'title'
					},
					{
						kind: 'action',
						selector: '#pg-filter',
						label: 'Filter settings',
						component: 'packages/hub/src/built/pages/HubSettingsPage.svelte',
						prop: 'onFilter',
						factory: 'SettingsOps',
						step: 'filter-settings',
						port: 'filter'
					},
					{
						kind: 'action',
						selector: '#pg-ghost',
						label: 'Ghost action',
						component: 'packages/hub/src/built/components/GhostWidget.svelte',
						prop: 'onGhost',
						factory: 'SettingsOps',
						step: 'ghost',
						port: 'ghost'
					}
				],
				states: []
			}
		);
		const bySel = Object.fromEntries(merged.bindings.map((b) => [b.selector, b]));
		expect(bySel['#ny-title'].component).toBe(
			'packages/reports/src/built/components/PageHeading.svelte'
		);
		expect(bySel['#pg-filter'].component).toBe(
			'packages/reports/src/built/pages/HubSettingsPage.svelte'
		);
		expect(bySel['#pg-ghost'].component).toBe(
			'packages/reports/src/built/pages/HubSettingsPage.svelte'
		);
		expect(merged.bindings.some((b) => b.component.includes('GhostWidget'))).toBe(false);
	}));

test('mergeInferredProposal binds repeated items once and keeps plain preview mount routes', () =>
	withTempRepo(({ root }) => {
		write(root, 'packages/reports/src/built/pages/HubTasksPage.svelte', '<main></main>');
		write(
			root,
			'packages/reports/src/built/hubPagesRoutes.ts',
			"export const hubPageRoutes = [{ route: '/home' }, { route: '/tasks' }, { route: '/tasks/:id' }, { route: '/plans' }];"
		);
		const input = {
			kind: 'page',
			'target name': 'HubTasksPage',
			domElements: [
				{ tag: 'button', selector: 'button#pg-open-task', label: 'Open task' },
				{ tag: 'button', selector: 'button#pg-open-task-2', label: 'Open task' },
				{ tag: 'a', selector: 'a#pg-open-steps', label: 'Open steps' },
				{
					tag: 'a',
					selector: 'a#pg-mounted-tasks',
					href: '/harness/tasks?tab=open',
					label: 'All tasks'
				}
			],
			artboardDataFields: [
				{
					tag: 'h2',
					selector: 'main .ny-grid > li:nth-of-type(1) .ny-q',
					field: 'First',
					label: 'First'
				},
				{
					tag: 'h2',
					selector: 'main .ny-grid > li:nth-of-type(2) .ny-q',
					field: 'Second',
					label: 'Second'
				}
			]
		};
		const merged = mergeInferredProposal(root, input, {
			bindings: [
				{
					kind: 'route',
					selector: 'button#pg-open-task-2',
					label: 'Open task',
					component: 'packages/hub/src/built/pages/HubTasksPage.svelte',
					prop: 'openTask2',
					factory: 'route',
					step: '/tasks/2',
					port: 'navigate',
					route: '/tasks/2'
				},
				{
					kind: 'field',
					selector: 'main .ny-grid > li:nth-of-type(1) .ny-q',
					label: 'First',
					component: 'packages/hub/src/built/pages/HubTasksPage.svelte',
					prop: 'firstTitle',
					factory: 'TasksFactory',
					step: 'read-tasks',
					port: 'title'
				},
				{
					kind: 'route',
					selector: 'a#pg-evil',
					label: 'Evil',
					component: 'packages/reports/src/built/pages/HubTasksPage.svelte',
					prop: 'goEvil',
					factory: 'route',
					step: '/nonexistent-route',
					port: 'navigate',
					route: '/nonexistent-route'
				}
			],
			states: []
		});
		expect(merged.bindings.filter((b) => b.selector.includes('pg-open-task'))).toHaveLength(1);
		expect(merged.bindings.filter((b) => b.selector === 'ul.ny-grid')).toHaveLength(1);
		expect(merged.bindings.some((b) => b.selector === 'a#pg-evil')).toBe(false);
		expect(merged.bindings.find((b) => b.selector === 'a#pg-mounted-tasks')).toMatchObject({
			kind: 'route',
			step: '/tasks?tab=open',
			route: '/tasks?tab=open'
		});
	}));

const realBrowserAuthFiles = [
	'packages/hub/src/utils/accounts-access/browserAuth.ts',
	'packages/hub/src/utils/accounts-access/browserAuth.types.ts',
	'packages/hub/src/utils/browserApi.ts',
	'packages/desktop/src/models/development-tooling/BrowserApi.types.ts',
	'packages/hub/src/models/accounts-access/HubAuth.types.ts',
	'packages/hub/src/models/accounts-access/HubAuthStore.types.ts',
	'packages/hub/src/models/accounts-access/HubAuthValues.ts',
	'packages/collaboration/src/models/planning-collaboration/Collaboration.types.ts'
];

function seedRealBrowserAuth(root: string) {
	for (const rel of realBrowserAuthFiles) {
		write(root, rel, readFileSync(rel, 'utf8'));
	}
	write(
		root,
		'node_modules/collaboration/index.d.ts',
		"export type { Actor, RepositoryIdentity } from '../../packages/collaboration/src/models/planning-collaboration/Collaboration.types';\n"
	);
}

function hubSignInStates(compPath: string) {
	return uiStates.map((name, i) => ({
		name,
		when: `HubSignIn ${name} state`,
		shows: `Visible ${name} view`,
		fixtureProps: {
			[compPath]: {
				heading: `Sign in (${name})`,
				line: `Continue with Google #${i}`,
				buttonLabel: 'Continue with Google',
				note: 'You will return to Harness.',
				pendingMessage: name === 'pending approval' ? 'Waiting for approval...' : null,
				errorMessage: name === 'error' ? 'Sign-in failed.' : null,
				loading: name === 'loading',
				disabled: name === 'disabled' || name === 'offline' || name === 'pending approval',
				offline: name === 'offline',
				pendingApproval: name === 'pending approval'
			}
		}
	}));
}

test('HubSignIn plan synthesis replaces HubSignInFactory with verified SignInGoogle.sign-in-google and rebinds component and fixtures', () =>
	withTempRepo(({ root, git }) => {
		seedRealBrowserAuth(root);
		write(
			root,
			'designs/factories/SignInGoogle/factory.json',
			JSON.stringify({
				name: 'SignInGoogle',
				steps: [{ id: 'sign-in-google', inputs: ['credential', 'csrf'], outputs: ['session'] }]
			})
		);
		write(
			root,
			'output/built-factories/SignInGoogle/steps/sign-in-google/sign-in-google.ts',
			'export async function executeSignInGoogle(input: { credential: string; csrf: string }) { return { session: { method: "POST", path: "/api/auth/google", body: input } }; }'
		);
		const compPath = 'packages/reports/src/built/components/HubSignIn.svelte';
		const signInSource =
			'<script lang="ts">let { heading = "", signInGoogle }: { heading?: string; signInGoogle?: (credential: string, csrf: string) => void } = $props();</script><button class="hub-signin-google">{heading}</button>';
		write(root, compPath, signInSource);
		git('add', '--', compPath);
		git('commit', '-qm', 'pin HubSignIn');
		const commit = git('rev-parse', 'HEAD');

		const domElements = [
			{ tag: 'button', selector: 'button.hub-signin-google', label: 'button.hub-signin-google' }
		];
		const staleShowProposal = {
			bindings: [
				{
					kind: 'action',
					selector: 'button.hub-signin-google',
					label: 'button.hub-signin-google',
					component: 'src/components/HubSignIn.svelte',
					prop: 'buttonHubSigninGoogle',
					factory: 'HubSignInFactory',
					step: 'handle-button-hub-signin-google',
					port: 'buttonHubSigninGoogle',
					apiRequest: 'local only'
				}
			],
			states: hubSignInStates('src/components/HubSignIn.svelte')
		};
		const merged = mergeInferredProposal(
			root,
			{ kind: 'component', 'target name': 'HubSignIn', domElements },
			staleShowProposal
		);
		const plan = planUi(root, 'HubSignIn', domElements, merged);
		expect(plan.issues).toEqual([]);
		expect(plan.bindings).toHaveLength(1);
		expect(plan.bindings[0]).toMatchObject({
			kind: 'action',
			selector: 'button.hub-signin-google',
			component: compPath,
			prop: 'signInGoogle',
			factory: 'SignInGoogle',
			step: 'sign-in-google',
			port: 'credential',
			apiRequest: 'POST /api/auth/google',
			module: 'output/built-factories/SignInGoogle/steps/sign-in-google/sign-in-google.ts'
		});
		expect(plan.bindings[0].moduleSha256).toMatch(/^[a-f0-9]{64}$/);
		expect(plan.bindings[0].definitionSha256).toMatch(/^[a-f0-9]{64}$/);
		expect(plan.components).toEqual([
			{
				component: compPath,
				actions: ['signInGoogle -> SignInGoogle.sign-in-google'],
				fields: [],
				missingFactories: []
			}
		]);
		for (const s of plan.states) {
			if ('fixtureProps' in s && s.fixtureProps) {
				expect(Object.keys(s.fixtureProps)).toEqual([compPath]);
			}
		}
		expect(stateFixtureIssues(plan)).toEqual([]);

		const prepared = [
			{
				part: 'signin',
				path: compPath,
				target: compPath,
				componentName: 'HubSignIn',
				content: 'design',
				sharedDependencies: [],
				planSha256: 'a'.repeat(64)
			}
		];
		const facts = readUiTargetApis(root, commit, prepared);
		expect(facts[0]?.props).toContainEqual({
			name: 'signInGoogle',
			type: '(string, string) => void',
			optional: true
		});
		expect(() =>
			assertUiTargetApis(
				root,
				commit,
				prepared,
				JSON.stringify({ files: [{ path: compPath, content: signInSource }] })
			)
		).not.toThrow();
		expect(() =>
			assertUiTargetApis(
				root,
				commit,
				prepared,
				JSON.stringify({
					files: [
						{
							path: compPath,
							content: signInSource.replace(
								'(credential: string, csrf: string)',
								'(credential: string)'
							)
						}
					]
				})
			)
		).toThrow();
	}));

test('HubSignIn plan fails closed when BrowserAuth POST /api/auth/google or SignInGoogle omits csrf', () =>
	withTempRepo(({ root }) => {
		seedRealBrowserAuth(root);
		const brokenAuth = readFileSync(
			'packages/hub/src/utils/accounts-access/browserAuth.ts',
			'utf8'
		).replace('{ credential, csrf }', '{ credential }');
		write(root, 'packages/hub/src/utils/accounts-access/browserAuth.ts', brokenAuth);
		write(
			root,
			'designs/factories/SignInGoogle/factory.json',
			JSON.stringify({
				name: 'SignInGoogle',
				steps: [{ id: 'sign-in-google', inputs: ['credential'], outputs: ['session'] }]
			})
		);
		write(
			root,
			'output/built-factories/SignInGoogle/steps/sign-in-google/sign-in-google.ts',
			'export async function executeSignInGoogle() { return {}; }'
		);
		const domElements = [
			{ tag: 'button', selector: 'button.hub-signin-google', label: 'Continue with Google' }
		];
		const merged = mergeInferredProposal(
			root,
			{ kind: 'component', 'target name': 'HubSignIn', domElements },
			{ bindings: [], states: hubSignInStates('src/components/HubSignIn.svelte') }
		);
		const plan = planUi(root, 'HubSignIn', domElements, merged);
		expect(plan.issues).toContain(
			'SignInGoogle.sign-in-google must declare both credential and csrf inputs'
		);
		expect(plan.issues).toContain(
			'HubSignIn BrowserAuth POST /api/auth/google must type required credential and csrf strings'
		);
	}));

function inventoryToDomElements(
	inventory: Array<{ kind: string; selector: string; label: string }>
) {
	return inventory.map((item) => ({
		tag: item.selector.split(/[.#]/)[0],
		selector: item.selector,
		label: item.label,
		...(item.kind === 'field' ? { field: item.label } : {})
	}));
}

function legacyComponentPlan(name: string, selectors: string[]) {
	const component = 'src/components/' + name + '.svelte';
	const bindings = selectors.map((selector, i) => ({
		kind: name === 'HubFeedback' && i < 2 ? 'field' : 'action',
		selector,
		label: selector,
		prop: 'control' + i,
		component,
		factory: name + 'Factory',
		step: 'placeholder',
		port: 'control' + i,
		apiRequest: 'local only'
	}));
	const states = uiStates.map((state) => ({
		name: state,
		when: state,
		shows: state,
		fixtureProps: {
			[component]:
				name === 'HubFeedback' ? { control0: 'Chief', control1: state } : { panelState: state }
		}
	}));
	return { inventory: bindings, bindings, states };
}
test('HubChiefOfStaff plan binds only button.send to verified SendChiefMessage and keeps other interactions UI-local', () => {
	const root = process.cwd();
	const stale = legacyComponentPlan('HubChiefOfStaff', [
		'button.btn',
		'button.btn.secondary',
		'button.fab',
		'button.icon-btn',
		'button.send',
		'button.unread-row'
	]);
	const domElements = inventoryToDomElements(stale.inventory);
	const merged = mergeInferredProposal(
		root,
		{ kind: 'component', 'target name': 'HubChiefOfStaff', domElements },
		stale
	);
	const plan = planUi(root, 'HubChiefOfStaff', domElements, merged);
	const compPath = 'packages/reports/src/built/components/HubChiefOfStaff.svelte';
	const modPath =
		'output/built-factories/SendChiefMessage/steps/send-chief-message/send-chief-message.ts';
	const defPath = 'designs/factories/SendChiefMessage/factory.json';

	expect(plan.issues).toEqual([]);
	expect(missingFactories(plan)).toEqual([]);
	const honestPlan = {
		...plan,
		states: plan.states.map((s) =>
			['loading', 'error', 'offline'].includes(s.name)
				? { name: s.name, notApplicable: 'owned by the preview route, which shows loading, or error with Retry' }
				: s
		)
	};
	expect(stateFixtureIssues(honestPlan)).toEqual([]);
	expect(plan.bindings).toHaveLength(6);
	expect(plan.bindings.some((b) => b.factory === 'HubChiefOfStaffFactory')).toBe(false);

	const send = plan.bindings.find((b) => b.selector === 'button.send');
	expect(send).toMatchObject({
		kind: 'action',
		selector: 'button.send',
		component: compPath,
		prop: 'sendChiefMessage',
		factory: 'SendChiefMessage',
		step: 'send-chief-message',
		port: 'text',
		apiRequest: 'POST /api/hub-home/chat',
		module: modPath,
		moduleSha256: digest(readFileSync(modPath, 'utf8')),
		definitionSha256: digest(readFileSync(defPath, 'utf8'))
	});

	const local = plan.bindings.filter((b) => b.selector !== 'button.send');
	expect(local.map((b) => b.selector).sort()).toEqual([
		'button.btn',
		'button.btn.secondary',
		'button.fab',
		'button.icon-btn',
		'button.unread-row'
	]);
	for (const row of local) {
		expect(row).toMatchObject({
			component: compPath,
			factory: 'ui-local',
			apiRequest: 'local only',
			moduleSha256: null,
			definitionSha256: null
		});
	}
	for (const row of plan.bindings) {
		expect(resolveOwner(root, row)).toEqual({
			module: row.module,
			moduleSha256: row.moduleSha256,
			definitionSha256: row.definitionSha256
		});
	}
	expect(plan.components?.[0]?.missingFactories).toEqual([]);
});

test('HubFeedback plan binds only button.primary to verified SubmitFeedback, defaults empty note, and keeps other interactions UI-local', async () => {
	const root = process.cwd();
	const stale = legacyComponentPlan('HubFeedback', [
		'select#dest',
		'textarea#note',
		'button',
		'button.ghost-amber',
		'button.primary',
		'select#dest',
		'textarea#note'
	]);
	const domElements = inventoryToDomElements(stale.inventory);
	const merged = mergeInferredProposal(
		root,
		{ kind: 'component', 'target name': 'HubFeedback', domElements },
		stale
	);
	const plan = planUi(root, 'HubFeedback', domElements, merged);
	const compPath = 'packages/reports/src/built/components/HubFeedback.svelte';
	const modPath = 'output/built-factories/SubmitFeedback/steps/submit-feedback/submit-feedback.ts';
	const defPath = 'designs/factories/SubmitFeedback/factory.json';

	expect(plan.issues).toEqual([]);
	expect(missingFactories(plan)).toEqual([]);
	const honestPlan = {
		...plan,
		states: plan.states.map((s) =>
			['loading', 'error', 'offline'].includes(s.name)
				? { name: s.name, notApplicable: 'owned by the preview route, which shows loading, or error with Retry' }
				: s
		)
	};
	expect(stateFixtureIssues(honestPlan)).toEqual([]);
	expect(plan.bindings).toHaveLength(7);
	expect(plan.bindings.some((b) => b.factory === 'HubFeedbackFactory')).toBe(false);

	const submit = plan.bindings.find((b) => b.selector === 'button.primary');
	expect(submit).toMatchObject({
		kind: 'action',
		selector: 'button.primary',
		component: compPath,
		prop: 'submitFeedback',
		factory: 'SubmitFeedback',
		step: 'submit-feedback',
		port: 'screenshot',
		apiRequest: 'POST /api/feedback',
		module: modPath,
		moduleSha256: digest(readFileSync(modPath, 'utf8')),
		definitionSha256: digest(readFileSync(defPath, 'utf8'))
	});

	const local = plan.bindings.filter((b) => b.selector !== 'button.primary');
	expect(local).toHaveLength(6);
	for (const row of local) {
		expect(row).toMatchObject({
			component: compPath,
			factory: 'ui-local',
			apiRequest: 'local only',
			moduleSha256: null,
			definitionSha256: null
		});
	}
	for (const row of plan.bindings) {
		expect(resolveOwner(root, row)).toEqual({
			module: row.module,
			moduleSha256: row.moduleSha256,
			definitionSha256: row.definitionSha256
		});
	}
	expect(plan.components?.[0]?.missingFactories).toEqual([]);

	expect(HUB_FEEDBACK_DEFAULT_NOTE).toBe('Screenshot feedback');
	expect(feedbackNoteOrDefault('')).toBe('Screenshot feedback');
	expect(feedbackNoteOrDefault('   ')).toBe('Screenshot feedback');
	expect(feedbackNoteOrDefault(undefined)).toBe('Screenshot feedback');
	expect(feedbackNoteOrDefault('  Button moved  ')).toBe('Button moved');

	const screenshot =
		'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
	const result = await executeSubmitFeedback({
		screenshot,
		path: '/tasks',
		note: feedbackNoteOrDefault('   ')
	});
	expect(result).toEqual({
		request: {
			method: 'POST',
			path: '/api/feedback',
			body: { screenshot, note: 'Screenshot feedback', path: '/tasks' }
		}
	});
});

test('HubChiefOfStaff and HubFeedback plans fail closed when promoted step inputs are incomplete', () =>
	withTempRepo(({ root }) => {
		write(
			root,
			'designs/factories/SendChiefMessage/factory.json',
			JSON.stringify({
				name: 'SendChiefMessage',
				steps: [{ id: 'send-chief-message', inputs: ['text'], outputs: ['request'] }]
			})
		);
		write(
			root,
			'output/built-factories/SendChiefMessage/steps/send-chief-message/send-chief-message.ts',
			'export async function executeSendChiefMessage() { return {}; }'
		);
		const chiefDom = [{ tag: 'button', selector: 'button.send', label: 'button.send' }];
		const chiefMerged = mergeInferredProposal(
			root,
			{ kind: 'component', 'target name': 'HubChiefOfStaff', domElements: chiefDom },
			{ bindings: [], states: [] }
		);
		const chiefPlan = planUi(root, 'HubChiefOfStaff', chiefDom, chiefMerged);
		expect(chiefPlan.issues).toContain(
			'SendChiefMessage.send-chief-message must declare both id and text inputs'
		);

		write(
			root,
			'designs/factories/SubmitFeedback/factory.json',
			JSON.stringify({
				name: 'SubmitFeedback',
				steps: [{ id: 'submit-feedback', inputs: ['screenshot', 'note'], outputs: ['request'] }]
			})
		);
		write(
			root,
			'output/built-factories/SubmitFeedback/steps/submit-feedback/submit-feedback.ts',
			'export async function executeSubmitFeedback() { return {}; }'
		);
		const fbDom = [{ tag: 'button', selector: 'button.primary', label: 'button.primary' }];
		const fbMerged = mergeInferredProposal(
			root,
			{ kind: 'component', 'target name': 'HubFeedback', domElements: fbDom },
			{ bindings: [], states: [] }
		);
		const fbPlan = planUi(root, 'HubFeedback', fbDom, fbMerged);
		expect(fbPlan.issues).toContain(
			'SubmitFeedback.submit-feedback must declare screenshot, note and path inputs'
		);
	}));
test('TaskDetail brings real approved catalog paths into the shared planning step', () => {
	const manifest = hydrateManifestObject(process.cwd(), {
		page: 'HubTaskDetailPage',
		artboards: [],
		sharedLibrary: [{ name: 'Card', path: 'src/Card.svelte' }]
	});
	expect(manifest).toMatchObject({
		sharedLibrary: expect.arrayContaining([
			expect.objectContaining({ name: 'PageHeading', path: expect.stringContaining('PageHeading.svelte') })
		])
	});
});

test('Agents inference pins both PageHeading and AgentCard before fixture planning', () => {
	const inferred = mergeInferredProposal(process.cwd(), {kind:'page','target name':'HubAgentsPage',domElements:[]},{});
	const paths = inferred.bindings.map(b=>b.component);
	expect(paths.some(p=>p.endsWith('/AgentCard.svelte'))).toBe(true);
	expect(paths.some(p=>p.endsWith('/PageHeading.svelte'))).toBe(true);
	const headingBinding = inferred.bindings.find((b) => b.component.endsWith('/PageHeading.svelte'));
	expect(headingBinding?.selector).toBe('main h1, h1#ny-title, h1');
});

test('PageHeading title never binds to the account avatar selector on HubAgentsPage', () => {
	const headingPath = 'packages/reports/src/built/components/PageHeading.svelte';
	const inferred = mergeInferredProposal(
		process.cwd(),
		{ kind: 'page', 'target name': 'HubAgentsPage', domElements: [] },
		{
			bindings: [
				{
					kind: 'field',
					selector: '#account-btn .avatar',
					label: 'Agents',
					component: headingPath,
					prop: 'title',
					factory: 'ui-local',
					step: 'title',
					port: 'title',
					apiRequest: 'local only'
				}
			],
			states: []
		}
	);
	const headingBinding = inferred.bindings.find((b) => b.component.endsWith('/PageHeading.svelte'));
	expect(headingBinding?.selector).toBe('main h1, h1#ny-title, h1');
	expect(headingBinding?.selector).not.toContain('avatar');
});

test('all Hub composition pages pin PageHeading and typed cards instead of SectionHeading/CardFrame', () => {
	for (const [target, required] of [
		['HubTasksPage', ['PageHeading.svelte', 'TaskCard.svelte']],
		['HubPlansPage', ['PageHeading.svelte', 'PlanCard.svelte']],
		['HubProjectsPage', ['PageHeading.svelte', 'ProjectCard.svelte']],
		['HubAgentsPage', ['PageHeading.svelte', 'AgentCard.svelte']],
		['HubScheduledPage', ['PageHeading.svelte', 'ScheduledCard.svelte']],
		['HubVaultPage', ['PageHeading.svelte', 'VaultRequestCard.svelte']],
		['HubRemindersPage', ['PageHeading.svelte', 'ReminderCard.svelte']],
		['HubSettingsPage', ['PageHeading.svelte']],
		['HubTaskDetailPage', ['PageHeading.svelte']],
		['HubProjectDetailPage', ['PageHeading.svelte']],
		['ProjectParts', ['PageHeading.svelte']],
		['ProjectPages', ['PageHeading.svelte']],
		['ProjectPageDetail', ['PageHeading.svelte', 'ExplorerCaptureGallery.svelte']],
		['ProjectComponents', ['PageHeading.svelte']],
		['ProjectComponentDetail', ['PageHeading.svelte', 'ExplorerCaptureGallery.svelte']],
		['ProjectFactories', ['PageHeading.svelte']],
		['ProjectFactoryDetail', ['PageHeading.svelte']]
	] as const) {
		const inferred = mergeInferredProposal(process.cwd(), { kind: 'page', 'target name': target, domElements: [] }, {});
		const paths = inferred.bindings.map((b) => b.component);
		for (const file of required) {
			expect(paths.some((p) => p.endsWith('/' + file)), `${target} missing ${file}`).toBe(true);
		}
		expect(paths.some((p) => /\/(?:SectionHeading|CardFrame)\.svelte$/.test(p))).toBe(false);
	}
	const plansInferred = mergeInferredProposal(process.cwd(), { kind: 'page', 'target name': 'HubPlansPage', domElements: [] }, {});
	expect(plansInferred.bindings.find((b) => b.kind === 'field' && b.component.endsWith('/PlanCard.svelte'))).toMatchObject({
		factory: 'ReadPlans',
		step: 'read-plans',
		port: 'plans',
		apiRequest: 'GET /api/plans'
	});
	const tasksInferred = mergeInferredProposal(process.cwd(), { kind: 'page', 'target name': 'HubTasksPage', domElements: [] }, {});
	expect(tasksInferred.bindings.find((b) => b.component.endsWith('/TaskCard.svelte'))).toMatchObject({
		factory: 'ReadTasks',
		step: 'read-tasks',
		port: 'tasks',
		apiRequest: 'GET /api/tasks'
	});
	const projectsInferred = mergeInferredProposal(process.cwd(), { kind: 'page', 'target name': 'HubProjectsPage', domElements: [] }, {});
	expect(projectsInferred.bindings.find((b) => b.component.endsWith('/ProjectCard.svelte') && b.kind === 'field')).toMatchObject({
		factory: 'ListProjects',
		step: 'list-projects',
		port: 'projects',
		apiRequest: 'GET /api/projects'
	});
	const galleryInferred = mergeInferredProposal(process.cwd(), { kind: 'page', 'target name': 'ProjectPageDetail', domElements: [] }, {});
	expect(galleryInferred.bindings.find((b) => b.component.endsWith('/ExplorerCaptureGallery.svelte'))).toMatchObject({
		factory: 'ReadPartDetail',
		step: 'read-part-detail',
		port: 'part',
		apiRequest: 'GET /api/projects/:projectId/parts/pages/:partId'
	});
});

test('PageHeading standalone component binds all fields as ui-local without PageHeadingFactory', () => {
	const inferred = mergeInferredProposal(
		process.cwd(),
		{
			kind: 'component',
			'target name': 'PageHeading',
			domElements: [
				{ tag: 'h1', selector: 'h1#ny-title', field: 'title', label: 'Page title' },
				{ tag: 'p', selector: 'p.ny-summary', field: 'subtitle', label: 'Optional subtitle' },
				{ tag: 'span', selector: 'span.hx-pill', field: 'countLabel', label: 'Optional count pill' }
			]
		},
		{
			bindings: [
				{ kind: 'field', selector: 'h1#ny-title', label: 'title', component: 'packages/reports/src/built/components/PageHeading.svelte', prop: 'title', factory: 'ui-local', step: 'title', port: 'title', apiRequest: 'local only' },
				{ kind: 'field', selector: 'p.ny-summary', label: 'subtitle', component: 'packages/reports/src/built/components/PageHeading.svelte', prop: 'subtitle', factory: 'PageHeadingFactory', step: 'load-subtitle', port: 'subtitle' },
				{ kind: 'field', selector: 'span.hx-pill', label: 'countLabel', component: 'packages/reports/src/built/components/PageHeading.svelte', prop: 'countLabel', factory: 'ui-local', step: 'countLabel', port: 'countLabel', apiRequest: 'local only' }
			],
			states: []
		}
	);
	expect(inferred.bindings.map((b) => b.prop).sort()).toEqual(['countLabel', 'subtitle', 'title']);
	expect(inferred.bindings.every((b) => b.factory === 'ui-local' && b.apiRequest === 'local only')).toBe(true);
	expect(inferred.bindings.every((b) => b.component === 'packages/reports/src/built/components/PageHeading.svelte')).toBe(true);
	// Even when h1#ny-title is omitted from model output, correctHubComponentBindings keeps title mapped
	const partial = mergeInferredProposal(
		process.cwd(),
		{ kind: 'component', 'target name': 'PageHeading', domElements: [{ tag: 'h1', selector: 'h1#ny-title', field: 'title', label: 'Page title' }] },
		{ bindings: [{ kind: 'field', selector: 'p.ny-summary', label: 'subtitle', component: 'packages/reports/src/built/components/PageHeading.svelte', prop: 'subtitle', factory: 'ui-local', step: 'subtitle', port: 'subtitle', apiRequest: 'local only' }], states: [] }
	);
	expect(partial.bindings.some((b) => b.selector === 'h1#ny-title' && b.prop === 'title')).toBe(true);
});

test('Settings preserves distinct nth-of-type field rows and zero-input action SignOut verifies via outputs', async () => {
	const { resolveOwner } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringRegistry'
	);
	expect(
		resolveOwner(process.cwd(), {
			kind: 'action',
			factory: 'SignOut',
			step: 'sign-out',
			port: 'request'
		}).module
	).toContain('SignOut');
	const page = 'packages/reports/src/built/pages/HubSettingsPage.svelte';
	const merged = mergeInferredProposal(
		process.cwd(),
		{ kind: 'page', 'target name': 'HubSettingsPage', domElements: [] },
		{
			bindings: [
				{ kind: 'field', selector: 'main .settings-row:nth-of-type(1)', label: 'Session', component: page, prop: 'session', factory: 'ReadSession', step: 'read-session', port: 'request', apiRequest: 'local only' },
				{ kind: 'field', selector: 'main .settings-row:nth-of-type(2)', label: 'Devices', component: page, prop: 'devices', factory: 'ReadDevices', step: 'read-devices', port: 'request', apiRequest: 'local only' },
				{ kind: 'field', selector: 'main .settings-row:nth-of-type(3)', label: 'Projects', component: page, prop: 'projects', factory: 'ListProjects', step: 'list-projects', port: 'request', apiRequest: 'local only' }
			],
			states: []
		}
	);
	expect(merged.bindings.filter((b) => b.selector.startsWith('main .settings-row:nth-of-type('))).toHaveLength(3);
});
