import { test, expect } from 'vitest';
import { dirname, join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { withTempRepo } from './support/temporary';
import {
	inventoryItems,
	planningInventory
} from '../src/commands/development-tooling/factory-command/uiWiringInventory';
import { proposeUiWiring } from '../src/commands/development-tooling/factory-command/uiWiringPropose';
import {
	missingFactories,
	planUi,
	uiStates
} from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import {
	wiringSheet,
	wiringText
} from '../src/commands/development-tooling/factory-command/uiWiringSheet';

function write(root: string, file: string, content: string) {
	const full = join(root, file);
	mkdirSync(dirname(full), { recursive: true });
	writeFileSync(full, content);
}

function writeFactory(
	root: string,
	name: string,
	step: { id: string; inputs: string[]; outputs: string[] },
	fnName: string
) {
	write(root, `designs/factories/${name}/factory.json`, JSON.stringify({ name, steps: [step] }));
	write(
		root,
		`output/built-factories/${name}/steps/${step.id}/${step.id}.ts`,
		`export async function ${fnName}(){return {}}`
	);
}

test('deduplicates DOM element inventory and domElements by element id so one element produces one binding', () => {
	const inv = planningInventory({
		'DOM element inventory': [
			{ tag: 'button', id: 'nav-tasks', selector: 'button#nav-tasks.nav-item' },
			{ tag: 'button', id: 'account-btn', selector: 'button#account-btn.acct-btn' }
		],
		domElements: [
			{ tag: 'button', selector: '#nav-tasks', label: 'Tasks' },
			{ tag: 'button', selector: '#account-btn', label: 'Account' }
		]
	});
	const items = inventoryItems(inv);
	expect(items).toHaveLength(2);
	expect(items.find((i) => i.selector === '#nav-tasks')).toMatchObject({
		kind: 'route',
		label: 'Tasks',
		route: '/tasks'
	});
	expect(items.find((i) => i.selector === '#account-btn')).toMatchObject({
		kind: 'action',
		label: 'Account'
	});
});

const shellNavDom = [
	{ tag: 'button', selector: '#nav-tasks', label: 'Tasks' },
	{ tag: 'button', selector: '#nav-agents', label: 'Agents' },
	{ tag: 'button', selector: '#nav-plans', label: 'Plans' },
	{ tag: 'button', selector: '#nav-vault', label: 'Vault' },
	{ tag: 'button', selector: '#scope-work', label: 'Work scope' },
	{ tag: 'button', selector: '#account-btn', label: 'Account' },
	{ tag: 'button', selector: '#nav-more', label: 'More' }
];

function seedHazardFactories(root: string) {
	writeFactory(
		root,
		'PlanFactory',
		{ id: 'save-plan', inputs: ['plans'], outputs: ['plan'] },
		'executeSavePlan'
	);
	writeFactory(
		root,
		'UIDesignFactory',
		{ id: 'run-self-check', inputs: ['more'], outputs: ['ok'] },
		'executeRunSelfCheck'
	);
	writeFactory(
		root,
		'HubhomeFactory',
		{ id: 'delete-agents', inputs: ['agents'], outputs: ['deleted'] },
		'executeDeleteAgents'
	);
	writeFactory(
		root,
		'RemindersFactory',
		{ id: 'select-scope', inputs: ['scope'], outputs: ['scope'] },
		'executeSelectScope'
	);
}

test('maps plain nav links to route /path without Missing, excludes meta-factories, and refuses destructive steps', () =>
	withTempRepo(({ root }) => {
		seedHazardFactories(root);
		const proposed = proposeUiWiring(root, {
			kind: 'component',
			'target name': 'HubPagesShell',
			domElements: shellNavDom
		});
		const plan = planUi(root, 'HubPagesShell', shellNavDom, proposed);
		expect(plan.issues).toEqual([]);
		const bySel = Object.fromEntries(plan.bindings.map((b) => [b.selector, b]));
		expect(bySel['#nav-tasks']).toMatchObject({ kind: 'route', factory: 'route', step: '/tasks' });
		expect(bySel['#nav-agents']).toMatchObject({
			kind: 'route',
			factory: 'route',
			step: '/agents'
		});
		expect(bySel['#nav-plans']).toMatchObject({ kind: 'route', factory: 'route', step: '/plans' });
		expect(bySel['#nav-vault']).toMatchObject({ kind: 'route', factory: 'route', step: '/vault' });
		expect(bySel['#scope-work'].factory).not.toBe('RemindersFactory');
		expect(bySel['#nav-more'].factory).not.toBe('UIDesignFactory');
		expect(bySel['#nav-more'].apiRequest).toBe('local only');
		expect(bySel['#account-btn'].factory).toBe('HubPagesShellFactory');
		expect(missingFactories(plan)).toEqual(['HubPagesShellFactory']);
		expect(wiringText(plan)).toContain('route /tasks');
		expect(wiringSheet(plan)).toContain('API requests by factory');
	}));

test('planUi guard refuses destructive step bindings on non-destructive elements while allowing real delete buttons', () =>
	withTempRepo(({ root }) => {
		writeFactory(
			root,
			'AgentsFactory',
			{ id: 'delete-agents', inputs: ['agents'], outputs: ['ok'] },
			'executeDeleteAgents'
		);
		const states = uiStates.map((name) => ({ name, when: `when ${name}`, shows: `show ${name}` }));
		const bad = planUi(
			root,
			'Agents',
			[{ tag: 'button', selector: '#open-agents', label: 'Open agents' }],
			{
				bindings: [
					{
						kind: 'action',
						selector: '#open-agents',
						label: 'Open agents',
						component: 'src/components/Shell.svelte',
						prop: 'onOpenAgents',
						factory: 'AgentsFactory',
						step: 'delete-agents',
						port: 'agents'
					}
				],
				states
			}
		);
		expect(bad.bindings).toHaveLength(0);
		expect(bad.issues.join(' ')).toContain('Destructive step AgentsFactory.delete-agents');

		const ok = planUi(
			root,
			'Agents',
			[{ tag: 'button', selector: '#delete-agents', label: 'Delete agents' }],
			{
				bindings: [
					{
						kind: 'action',
						selector: '#delete-agents',
						label: 'Delete agents',
						component: 'src/components/Shell.svelte',
						prop: 'onDeleteAgents',
						factory: 'AgentsFactory',
						step: 'delete-agents',
						port: 'agents'
					}
				],
				states
			}
		);
		expect(ok.issues).toEqual([]);
		expect(ok.bindings).toHaveLength(1);
	}));

test('planningInventory excludes shell context-frame chrome for framed pages while keeping page controls and component shell', () => {
	const dom = [
		{ tag: 'a', selector: 'a#brand-logo.brand', label: 'Harness logo' },
		{ tag: 'button', selector: 'button#scope-work.scope-btn', label: 'Work' },
		{ tag: 'button', selector: 'button#nav-tasks.nav-item', label: 'Tasks' },
		{ tag: 'button', selector: 'button#account-btn.acct-btn', label: 'Account' },
		{ tag: 'button', selector: 'button#chief-btn.chief-btn', label: 'Chief of Staff' },
		{ tag: 'button', selector: 'button#open-inbox.ny-review', label: 'Open inbox' }
	];
	const pageInv = inventoryItems(
		planningInventory({
			kind: 'page',
			manifest: { contextFrame: 'designs/pages/HubPagesShell.json' },
			'DOM element inventory': dom
		})
	);
	expect(pageInv).toHaveLength(1);
	expect(pageInv[0]).toMatchObject({
		selector: 'button#open-inbox.ny-review',
		label: 'Open inbox'
	});

	const shellInv = inventoryItems(
		planningInventory({
			kind: 'component',
			manifest: { contextFrame: 'designs/pages/HubPagesShell.json' },
			'DOM element inventory': dom
		})
	);
	expect(shellInv).toHaveLength(6);
});

test('weak work label overlap cannot steal the shell Work scope binding', () =>
	withTempRepo(({ root }) => {
		writeFactory(
			root,
			'HubScheduledPageFactory',
			{ id: 'load-review-work', inputs: ['OwnerHomeSnapshot'], outputs: ['reviewWork'] },
			'executeLoadReviewWork'
		);
		const dom = [
			{ tag: 'button', selector: '#scope-work', label: 'Work scope' },
			{ tag: 'button', selector: '#nav-tasks', label: 'Tasks' }
		];
		const input = { kind: 'component', 'target name': 'HubPagesShell', domElements: dom };
		const unpinned = planUi(root, 'HubPagesShell', dom, proposeUiWiring(root, input));
		const bySelector = Object.fromEntries(unpinned.bindings.map((b) => [b.selector, b]));
		expect(bySelector['#scope-work']).toMatchObject({
			factory: 'HubPagesShellFactory',
			step: 'handle-work-scope',
			port: 'workScope',
			moduleSha256: null
		});
		expect(bySelector['#nav-tasks']).toMatchObject({
			kind: 'route',
			factory: 'route',
			step: '/tasks'
		});
		writeFactory(
			root,
			'HubPagesShellFactory',
			{ id: 'handle-work-scope', inputs: ['workScopeRequest'], outputs: ['workScopeResponse'] },
			'executeHandleWorkScope'
		);
		const pinned = planUi(root, 'HubPagesShell', dom, proposeUiWiring(root, input));
		expect(
			Object.fromEntries(pinned.bindings.map((b) => [b.selector, b]))['#scope-work']
		).toMatchObject({
			factory: 'HubPagesShellFactory',
			step: 'handle-work-scope',
			port: 'workScopeRequest'
		});
	}));

test('weak count label overlap cannot steal the projects count field', () =>
	withTempRepo(({ root }) => {
		writeFactory(
			root,
			'HubScheduledPageFactory',
			{ id: 'load-count4', inputs: ['count4Request'], outputs: ['count4Result'] },
			'executeLoadCount4'
		);
		const dom = [{ tag: 'span', selector: 'main .ny-head .hx-pill', field: 'Count 4' }];
		const input = {
			kind: 'page',
			'validated target name': 'HubProjectsPage',
			'plan-shared output': [{ name: 'Pill', kind: 'component' }],
			domElements: dom
		};
		const unpinned = planUi(
			root,
			'HubProjectsPage',
			planningInventory(input),
			proposeUiWiring(root, input)
		);
		expect(unpinned.bindings).toHaveLength(1);
		expect(unpinned.bindings[0]).toMatchObject({
			component: 'src/components/Pill.svelte',
			factory: 'HubProjectsPageFactory',
			step: 'load-count4',
			port: 'count4',
			moduleSha256: null
		});
		writeFactory(
			root,
			'HubProjectsPageFactory',
			{ id: 'load-count4', inputs: ['projects'], outputs: ['count'] },
			'executeLoadCount4'
		);
		const pinned = planUi(
			root,
			'HubProjectsPage',
			planningInventory(input),
			proposeUiWiring(root, input)
		);
		expect(pinned.bindings[0]).toMatchObject({
			factory: 'HubProjectsPageFactory',
			step: 'load-count4',
			port: 'count'
		});
	}));

test('exact open-chat port on an unrelated factory cannot steal the TaskDetail binding', () =>
	withTempRepo(({ root }) => {
		writeFactory(
			root,
			'AgentsFactory',
			{ id: 'handle-open-chat', inputs: ['openChat'], outputs: ['openChatRequest'] },
			'executeHandleOpenChat'
		);
		writeFactory(
			root,
			'TaskDetailFactory',
			{
				id: 'open-chat',
				inputs: ['onOpenChat', 'id', 'title', 'chatAvailable', 'chatTarget'],
				outputs: ['chatOpened', 'openedTarget']
			},
			'executeOpenChat'
		);
		const dom = [{ tag: 'button', selector: 'button#pg-open-chat', label: 'Open chat' }];
		const input = {
			kind: 'page',
			'validated target name': 'TaskDetail',
			'plan-shared output': [{ name: 'OpenChatAction', kind: 'component' }],
			domElements: dom
		};
		const plan = planUi(root, 'TaskDetail', planningInventory(input), proposeUiWiring(root, input));
		expect(plan.issues).toEqual([]);
		expect(plan.bindings[0]).toMatchObject({
			factory: 'TasksFactory',
			step: 'open-task-chat',
			apiRequest: 'POST /api/hub-home/chat',
			port: 'chat',
			prop: 'openChat'
		});
	}));
