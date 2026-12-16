import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { loadChromium } from '../src/services/planning-collaboration/design-canvas-service/loadChromium';
import { pathToFileURL } from 'node:url';
import inputs from '../output/built-factories/UIPlanFactory/plan-ui-mock.inputs.json';
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from 'vitest';
import { withTempRepo } from './support/temporary';
import {
	extractHtmlDataFields,
	extractShellDataFields
} from '../src/commands/development-tooling/factory-command/uiWiringDataFields';
import { mergeInferredProposal } from '../src/commands/development-tooling/factory-command/uiWiringManifest';
import { planningInventory } from '../src/commands/development-tooling/factory-command/uiWiringInventory';
import { placeBadge } from '../src/commands/development-tooling/factory-command/uiWiringPlacement';
import { planUi } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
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

const tasksHtml = `<main><button id="add">New task</button>
<ul class="ny-grid" data-list="tasks" data-component="TaskList">
<li><h2 class="ny-q">First title</h2><div class="ny-state">Ready</div><button id="open-1">Open</button></li>
<li><h2 class="ny-q">Second title</h2><div class="ny-state">Done</div><button id="open-2">Open</button></li>
</ul></main>`;
const owner = 'packages/hub/src/components/TaskList.svelte';
const tasks = {
	kind: 'page',
	'target name': 'Tasks',
	'shared library index': [{ name: 'TaskList', path: owner }],
	'plan-shared output': [{ name: 'TaskList' }],
	domElements: ['add', 'open-1', 'open-2'].map((id) => ({
		tag: 'button',
		selector: 'button#' + id
	})),
	artboardDataFields: extractHtmlDataFields(tasksHtml)
};

test('repeated records use a collection prop and one action per row operation', () =>
	withTempRepo(({ root }) => {
		const plan = planUi(root, 'Tasks', planningInventory(tasks), proposeUiWiring(root, tasks));
		expect(plan.issues).toEqual([]);
		expect(plan.bindings).toHaveLength(3);
		expect(plan.bindings.filter((b) => b.component === owner)).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					kind: 'field',
					prop: 'tasks',
					list: { itemFields: ['title', 'state'] }
				}),
				expect.objectContaining({ kind: 'action', label: 'Open' })
			])
		);
		expect(wiringSheet(plan)).not.toContain('Second title');
		const open = plan.bindings.find((b) => b.label === 'Open');
		const merged = mergeInferredProposal(root, tasks, {
			bindings: [{ ...open, selector: '#open-2', prop: 'openSecond' }]
		});
		expect(merged.bindings.map((b) => b.selector).sort()).toEqual(
			plan.bindings.map((b) => b.selector).sort()
		);
		expect(wiringSheet(plan)).toContain('tasks[]');
	}));

test('implicit repeated grids group records without merging distinct overview destinations', () => {
	const grid = tasksHtml.replace(' data-list="tasks" data-component="TaskList"', '');
	expect(extractHtmlDataFields(grid)).toMatchObject([
		{ selector: 'main .ny-grid', list: { itemFields: ['title', 'state'] } }
	]);
	expect(extractHtmlDataFields(homeHtml)).toHaveLength(5);
});

async function planTasks(root: string) {
	mkdirSync(root + '/specification/units', { recursive: true });
	writeFileSync(
		root + '/specification/units/hub.component.task-list.json',
		JSON.stringify({
			kind: 'component',
			status: 'active',
			owns: { source: [owner] }
		})
	);
	const run = await runFactory('UIPlanFactory', {
		uiProjectRoot: root,
		inputs: {
			...inputs,
			...tasks,
			designArtboards: [{ name: 'Tasks desktop', html: tasksHtml }]
		},
		flow: 'plan-ui-mock',
		mock: true,
		env: {},
		outDir: root + '/artifacts',
		sleep: async () => {}
	});
	expect(run.status).toBe('passed');
	return run;
}
test(
	'mock page plan links to a standalone catalog component with scoped views and actions',
	async () =>
		withTempRepo(async ({ root }) => {
			const run = await planTasks(root);
			const browser = await (await loadChromium(process.cwd())).launch();
			try {
				const page = await browser.newPage();
				const errors: string[] = [];
				page.on('pageerror', (e) => errors.push(e.message));
				page.on('console', (msg) => {
					if (msg.type() === 'error') errors.push(msg.text());
				});
				await page.goto(pathToFileURL(run.uiWiring!.sheet).href);
				expect(await page.locator('main > small mark').innerText()).toBe('MOCK');
				expect(await page.locator('[data-wiring-review]').innerText()).toContain('Components: 1');
				expect(await page.locator('[data-view-scope="component"]').count()).toBe(3);
				expect(await page.locator('[data-list-bindings]').innerText()).toContain('tasks[]');
				const links = page.locator('[data-component-sheets] a');
				expect(await links.allTextContents()).toEqual([owner]);
				await links.click();
				await page.waitForURL('**/components/*.html');
				expect(await page.locator('h1').textContent()).toBe('TaskList');
				expect(await page.locator('[data-view-scope="component"]').count()).toBe(3);
				expect(await page.locator('[data-view-scope="page"]').count()).toBe(0);
				const panel = await page.locator('[data-wiring-panel]').innerText();
				expect(panel).toContain('tasks[]');
				expect(panel).toContain('Open');
				expect(panel).not.toContain('#add');
				expect(await page.locator('section:not([data-ui-states]) article').count()).toBe(2);
				for (const width of [1440, 768, 390]) {
					await page.setViewportSize({ width, height: 900 });
					expect(await page.locator('html').evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(
						width
					);
				}
				expect(errors).toEqual([]);
			} finally {
				await browser.close();
			}
		}),
	30000
);
