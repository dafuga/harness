import { test, expect } from 'vitest';
import { dirname, join } from 'node:path';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { withTempRepo } from './support/temporary';
import {
	hydrateManifestObject,
	mergeInferredProposal
} from '../src/commands/development-tooling/factory-command/uiWiringManifest';
import { planUi, uiStates } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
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
			factory: 'TasksFactory',
			step: 'open-task-chat',
			apiRequest: 'POST /api/hub-home/chat'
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
