import { test, expect } from 'vitest';
import { dirname, join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { withTempRepo } from './support/temporary';
import { planningInventory } from '../src/commands/development-tooling/factory-command/uiWiringInventory';
import { proposeUiWiring } from '../src/commands/development-tooling/factory-command/uiWiringPropose';
import { planUi } from '../src/commands/development-tooling/factory-command/uiWiringPlan';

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
			factory: 'SetScope',
			step: 'set-scope',
			port: 'scope',
			moduleSha256: null
		});
		expect(bySelector['#nav-tasks']).toMatchObject({
			kind: 'route',
			factory: 'route',
			step: '/tasks'
		});
		writeFactory(
			root,
			'SetScope',
			{ id: 'set-scope', inputs: ['scope'], outputs: ['workScopeResponse'] },
			'executeSetScope'
		);
		const pinned = planUi(root, 'HubPagesShell', dom, proposeUiWiring(root, input));
		expect(
			Object.fromEntries(pinned.bindings.map((b) => [b.selector, b]))['#scope-work']
		).toMatchObject({
			factory: 'SetScope',
			step: 'set-scope',
			port: 'scope'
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
		const unpinnedFields = unpinned.bindings.filter((b) => b.kind === 'field');
		expect(unpinnedFields).toHaveLength(1);
		expect(unpinnedFields[0]).toMatchObject({
			component: 'packages/reports/src/built/pages/HubProjectsPage.svelte',
			factory: 'ListProjects',
			step: 'list-projects',
			port: 'projects',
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
		const pinnedFields = pinned.bindings.filter((b) => b.kind === 'field');
		expect(pinnedFields).toHaveLength(1);
		expect(pinnedFields[0]).toMatchObject({
			factory: 'ListProjects',
			step: 'list-projects',
			port: 'projects'
		});
		expect(JSON.stringify(pinned.bindings)).not.toContain('count4');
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
		writeFactory(
			root,
			'OpenTaskChat',
			{ id: 'open-task-chat', inputs: ['taskId', 'message', 'requestId'], outputs: ['receipt'] },
			'executeOpenTaskChat'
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
			factory: 'OpenTaskChat',
			step: 'open-task-chat',
			apiRequest: 'POST /api/tasks/:id/chat',
			port: 'message',
			prop: 'openChat'
		});
	}));
