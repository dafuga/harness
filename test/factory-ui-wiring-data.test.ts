import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { wireStep } from '../src/commands/development-tooling/factory-command/uiWiringRun';
import type { FactoryRunContext } from '../src/commands/development-tooling/factory-command/factoryRunRunner.types';

import { test, expect } from 'vitest';
import { withTempRepo } from './support/temporary';
import {
	extractHtmlDataFields,
	extractShellDataFields
} from '../src/commands/development-tooling/factory-command/uiWiringDataFields';
import { planningInventory } from '../src/commands/development-tooling/factory-command/uiWiringInventory';
import { placeBadge } from '../src/commands/development-tooling/factory-command/uiWiringPlacement';
import { planUi, uiStates } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import { proposeUiWiring } from '../src/commands/development-tooling/factory-command/uiWiringPropose';
import { wiringSheet } from '../src/commands/development-tooling/factory-command/uiWiringSheet';

const homeHtml = `<div class="content design-page"><main class="ny"><ul class="ny-grid">
	<li><article class="hx-card"><h2 class="ny-q">Needs you 4</h2><button id="pg-open-inbox">Open inbox →</button></article></li>
	<li><article class="hx-card"><h2 class="ny-q">Blocked 1</h2><button id="pg-view-task">View task →</button></article></li>
	<li><article class="hx-card"><h2 class="ny-q">In progress 2</h2><button id="pg-view-tasks">View tasks →</button></article></li>
	<li><article class="hx-card"><h2 class="ny-q">Agents 4</h2><button id="pg-view-agents">View agents →</button></article></li>
</ul><p class="ny-quiet-line">3 linked computers · 72% quota remaining</p></main></div>`;

const homeDom = [
	{ tag: 'button', selector: 'button#pg-open-inbox', label: 'Open inbox' },
	{ tag: 'button', selector: 'button#pg-view-task', label: 'View task' },
	{ tag: 'button', selector: 'button#pg-view-tasks', label: 'View tasks' },
	{ tag: 'button', selector: 'button#pg-view-agents', label: 'View agents' }
];

test('maps page-content navigation buttons to destination factory + API and extracts Home data fields as kind=data', () =>
	withTempRepo(({ root }) => {
		const fields = extractHtmlDataFields(homeHtml);
		expect(fields.map((f) => f.label)).toEqual([
			'Needs you 4',
			'Blocked 1',
			'In progress 2',
			'Agents 4',
			'3 linked computers · 72% quota remaining'
		]);
		const input = {
			kind: 'page',
			'target name': 'Home',
			domElements: homeDom,
			artboardDataFields: fields
		};
		const plan = planUi(root, 'Home', planningInventory(input), proposeUiWiring(root, input));
		expect(plan.issues).toEqual([]);
		const byLabel = Object.fromEntries(plan.bindings.map((b) => [b.label, b]));
		expect(byLabel['Open inbox']).toMatchObject({
			kind: 'route',
			factory: 'route',
			step: '/needs-you'
		});
		expect(byLabel['View task']).toMatchObject({
			kind: 'route',
			factory: 'route',
			step: '/tasks/:id'
		});
		expect(byLabel['View tasks']).toMatchObject({
			kind: 'route',
			factory: 'route',
			step: '/tasks'
		});
		expect(byLabel['View agents']).toMatchObject({
			kind: 'route',
			factory: 'route',
			step: '/agents'
		});
		expect(byLabel['Needs you 4']).toMatchObject({
			kind: 'field',
			factory: 'HomeFactory',
			apiRequest: 'GET /api/tracker-overview'
		});
		expect(byLabel['3 linked computers · 72% quota remaining']).toMatchObject({
			kind: 'field',
			apiRequest: 'GET /api/hub-home'
		});
		const sheet = wiringSheet(plan);
		expect(sheet).toContain('<small>data</small>');
		expect(sheet).toContain('API requests by factory');
	}));

test('extractShellDataFields extracts account identity and active scope from shell HTML', () => {
	const shellHtml = `<header><div class="scope"><button id="scope-work">Work</button></div><button id="account-btn"><span class="avatar">A</span>Account</button></header>`;
	const fields = extractShellDataFields(shellHtml);
	expect(fields.map((f) => f.label)).toEqual([
		'Account identity (name & avatar)',
		'Active scope (Work / Personal)'
	]);
});

test('placeBadge avoids text obstacle boxes above a card button', () => {
	const button = { x: 100, y: 200, width: 120, height: 36 };
	const headingAbove = { x: 100, y: 168, width: 140, height: 24 };
	const badge = placeBadge(button, [button, headingAbove], [], { width: 1440, height: 900 });
	const nx = Math.min(Math.max(badge.cx, headingAbove.x), headingAbove.x + headingAbove.width);
	const ny = Math.min(Math.max(badge.cy, headingAbove.y), headingAbove.y + headingAbove.height);
	expect(Math.hypot(badge.cx - nx, badge.cy - ny)).toBeGreaterThanOrEqual(badge.r);
});

function planningStep(root: string, id: string, reply: Record<string, unknown>) {
	const cfg = {
		root,
		mock: false,
		spec: { name: 'UIPlanFactory', steps: [] },
		stepsDir: root,
		outDir: root
	};
	const wrap = wireStep(cfg, { bag: {} } as FactoryRunContext, { outDir: root }, id);
	return wrap({ actions: {}, fn: async () => reply }).fn;
}
test('planning steps merge the project library and built read ports with manifest entries', () =>
	withTempRepo(async ({ root, git }) => {
		const icon = 'packages/reports/src/components/explorer-ui/HarnessIcon.svelte';
		const row = 'packages/reports/src/built/components/ExplorerPartRow.svelte';
		for (const [file, text] of [
			[icon, '<svg/>'],
			[row, '<article/>'],
			[
				'designs/factories/ReadPartsList/factory.json',
				JSON.stringify({
					name: 'ReadPartsList',
					steps: [{ id: 'read-parts-list', outputs: ['items'] }]
				})
			],
			[
				'output/built-factories/ReadPartsList/steps/read-parts-list/read-parts-list.ts',
				'export function executeReadPartsList(){return {items:[]}}'
			]
		]) {
			mkdirSync(dirname(join(root, file)), { recursive: true });
			writeFileSync(join(root, file), text);
		}
		git('add', '.');
		git('commit', '-qm', 'library');
		const result = await planningStep(root, 'load-and-capture', {
			'shared library index': [{ name: 'PageHeading' }],
			'repo modules index': []
		})({}, {});
		expect(result).toMatchObject({
			'shared library index': expect.arrayContaining([
				{ name: 'PageHeading' },
				expect.objectContaining({ path: icon }),
				expect.objectContaining({ path: row })
			])
		});
		expect(JSON.stringify(result)).toContain('ReadPartsList');
		expect(JSON.stringify(result)).toContain('items');
	}));
test.each([[['PageHeading']], [['MissingRow']], [['PageHeading', 'MissingRow']]])(
	'rejects incomplete shared selections %s before crops',
	async (names) => {
		const input = {
			'shared library index': [{ name: 'PageHeading' }, { name: 'ExplorerPartRow' }],
			'plan-sections output': [{ id: 'rows' }]
		};
		const shared = (values: string[]) =>
			planningStep('.', 'plan-shared', {
				'plan-shared output: shared components': values.map((name) => ({
					name,
					usedInSections: ['rows']
				}))
			})(input, {});
		await expect(shared(names)).rejects.toThrow(/header|unresolved/i);
		await expect(shared(['ExplorerPartRow'])).resolves.toBeDefined();
	}
);

test('the live build validation step requires a plan and pins the exact committed plan before work', () =>
	withTempRepo(async ({ root, git }) => {
		const cfg = {
			root,
			mock: false,
			spec: { name: 'UIBuildFactory', steps: [] },
			stepsDir: root,
			outDir: root
		};
		const bag: Record<string, unknown> = {};
		const run = wireStep(
			cfg,
			{ bag } as FactoryRunContext,
			{ outDir: root },
			'validate-build-request'
		)({ actions: {}, fn: async (input) => input }).fn;
		await expect(run({ name: 'Cart' })).rejects.toThrow(/planPath/);
		const planPath = 'plans/Cart/plan.json';
		const states = uiStates.map((name) => ({ name, when: name, shows: name }));
		const approvedPlan = {
			name: 'Cart',
			uiWiring: planUi(root, 'Cart', [], { bindings: [], states })
		};
		mkdirSync(dirname(join(root, planPath)), { recursive: true });
		writeFileSync(join(root, planPath), JSON.stringify(approvedPlan));
		git('add', '.');
		git('commit', '-qm', 'approved plan');
		const planCommit = git('rev-parse', 'HEAD');
		const expected = {
			from: planCommit,
			planCommit,
			approvedPlan,
			planSha256: expect.stringMatching(/^[a-f0-9]{64}$/)
		};
		await expect(run({ name: 'Cart', planPath, from: 'HEAD' })).resolves.toMatchObject(expected);
		expect(bag).toMatchObject(expected);
	}));

test('live planning expands collapsed anchors and pins the module owning a local close action', () =>
	withTempRepo(async ({ root }) => {
		const routes = 'packages/hub/src/utils/projects-sessions/explorerRoutes.ts';
		const module = 'packages/reports/src/built/components/Usage.svelte';
		for (const [path, content] of [
			[
				routes,
				"export const routes = [{pattern:'/projects/:id/parts/pages'}, {pattern:'/projects/:id/parts/components'}]"
			],
			[module, '<script>function close(){}</script><button onclick={close}>Close</button>']
		]) {
			mkdirSync(dirname(join(root, path)), { recursive: true });
			writeFileSync(join(root, path), content);
		}
		const html =
			'<a class="stat" href="#pages">Pages</a><a class="stat" href="#components">Components</a><button class="close">Close</button><details><summary>Info</summary></details>';
		const input = { name: 'Usage', manifest: { page: 'Usage', artboards: [{ html }] } };
		const result = await planningStep(root, 'load-and-capture', {
			'DOM element inventory': [
				{ tag: 'a', selector: 'a.stat' },
				{ tag: 'button', selector: 'button.close' },
				{ tag: 'summary', selector: 'summary' }
			]
		})(input, {});
		const data = { ...input, ...(result as Record<string, unknown>) };
		const plan = planUi(root, 'Usage', planningInventory(data), proposeUiWiring(root, data));
		expect(plan.issues).toEqual([]);
		expect(plan.bindings.map((b) => b.step)).toEqual([
			'/projects/:id/parts/pages',
			'/projects/:id/parts/components',
			'close',
			'toggle'
		]);
		expect(plan.bindings[2]).toMatchObject({ module, moduleSha256: expect.any(String) });
		expect(plan.bindings[3]).toMatchObject({ ownership: 'new' });
		expect(JSON.stringify(result)).toContain('live-route');
	}));

test('a component cannot plan itself as a dependency or publish two paths for one owner', () =>
	withTempRepo(async ({ root }) => {
		const path = 'packages/reports/src/built/components/Usage.svelte';
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), '<script>function close(){}</script>');
		const reply = await planningStep(root, 'load-and-capture', {
			'shared library index': [{ name: 'Usage', path }, { name: 'CloseButton' }]
		})({ manifest: { page: 'Usage' }, kind: 'component', name: 'Usage' }, {});
		expect(reply).toMatchObject({ 'shared library index': [{ name: 'CloseButton' }] });
	}));
