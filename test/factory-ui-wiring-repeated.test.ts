import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import {
	inventoryItems,
	normalizePlainRoute,
	planningInventory
} from '../src/commands/development-tooling/factory-command/uiWiringInventory';
import { planUi } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import { proposeUiWiring } from '../src/commands/development-tooling/factory-command/uiWiringPropose';
import { normalizeRepeatedSelector } from '../src/commands/development-tooling/factory-command/uiWiringRepeated';
import { repeatedCollections } from '../src/commands/development-tooling/factory-command/uiWiringRepeatedDom';
import { withTempRepo } from './support/temporary';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const exampleTitles = [
	'Check tablet layout',
	'Set reminder time',
	'Restore workspace',
	'Test new palette'
];

/**
 * Actual Tasks DOM (output/alignment/_framed/Tasks/Tasks-desktop.html),
 * svg artwork trimmed: ul.ny-grid > li x4, per-row article with
 * .ny-project/.ny-kind/.ny-q and button#pg-open-task[-2..4] "Open task".
 */
const tasksHtml = [
	'<main><div class="ny-wrap"><div class="ny-head"><h1 class="ny-title" id="ny-title">Tasks</h1></div>',
	'<ul class="ny-grid" role="list">',
	'<li><article class="hx-card ny-tile ny-tile--first"><div class="ny-tile-head"><div class="ny-meta"><p class="ny-project">Harness</p><p class="ny-kind">Running</p></div></div><h2 class="ny-q">Check tablet layout</h2><button id="pg-open-task" aria-label="Open task" class="ny-review" type="button">Open task</button></article></li>',
	'<li><article class="hx-card ny-tile ny-tile--calm"><div class="ny-tile-head"><div class="ny-meta"><p class="ny-project">Nudge</p><p class="ny-kind">Needs you</p></div></div><h2 class="ny-q">Set reminder time</h2><button id="pg-open-task-2" aria-label="Open task" class="ny-review" type="button">Open task</button></article></li>',
	'<li><article class="hx-card ny-tile"><div class="ny-tile-head"><div class="ny-meta"><p class="ny-project">Harbor</p><p class="ny-kind">Blocked</p></div></div><h2 class="ny-q">Restore workspace</h2><button id="pg-open-task-3" aria-label="Open task" class="ny-review" type="button">Open task</button></article></li>',
	'<li><article class="hx-card ny-tile ny-tile--quiet"><div class="ny-tile-head"><div class="ny-meta"><p class="ny-project">Fluora</p><p class="ny-kind">Running</p></div></div><h2 class="ny-q">Test new palette</h2><button id="pg-open-task-4" aria-label="Open task" class="ny-review" type="button">Open task</button></article></li>',
	'</ul></div></main>'
].join('\n');

/** Actual Agents DOM shape (output/alignment/_framed/Agents), svg trimmed. */
const agentsHtml = [
	'<main><ul class="ny-grid" role="list">',
	'<li><article class="hx-card ny-tile"><div class="ny-tile-head"><div class="ny-meta"><p class="ny-project">Harness</p><p class="ny-kind">Running</p></div></div><h2 class="ny-q">Planner agent</h2><button id="pg-open-chat" aria-label="Open chat" class="ny-review" type="button">Open chat</button></article></li>',
	'<li><article class="hx-card ny-tile"><div class="ny-tile-head"><div class="ny-meta"><p class="ny-project">Nudge</p><p class="ny-kind">Needs you</p></div></div><h2 class="ny-q">Reminder agent</h2><button id="pg-open-chat-2" aria-label="Open chat" class="ny-review" type="button">Open chat</button></article></li>',
	'</ul></main>'
].join('\n');

/** Actual per-example rows from output/alignment/runs/Tasks/ui-wiring.json. */
const taskDomRows = [
	{ tag: 'button', selector: 'button#pg-open-task', label: 'Open task' },
	{ tag: 'button', selector: 'button#pg-open-task-2', label: 'Open task' },
	{ tag: 'button', selector: 'button#pg-open-task-3', label: 'Open task' },
	{ tag: 'button', selector: 'button#pg-open-task-4', label: 'Open task' }
];
const taskFieldRows = exampleTitles.map((label, i) => ({
	tag: 'h2',
	selector: `main .ny-grid > li:nth-of-type(${i + 1}) .ny-q`,
	field: label,
	label
}));

test('normalizeRepeatedSelector strips example numbering only', () => {
	expect(normalizeRepeatedSelector('button#pg-open-task-2')).toBe('button#pg-open-task');
	expect(normalizeRepeatedSelector('button#pg-open-chat-4')).toBe('button#pg-open-chat');
	expect(normalizeRepeatedSelector('main .ny-grid > li:nth-of-type(3) .ny-q')).toBe(
		'main .ny-grid > li .ny-q'
	);
	expect(normalizeRepeatedSelector('#nav-tasks')).toBe('#nav-tasks');
	expect(normalizeRepeatedSelector('#account-btn')).toBe('#account-btn');
	expect(normalizeRepeatedSelector('main p.ny-quiet-line')).toBe('main p.ny-quiet-line');
});

test('actual Tasks inventory rows collapse to ONE collection row and ONE Open route', () => {
	const items = inventoryItems(
		planningInventory({ domElements: taskDomRows, artboardDataFields: taskFieldRows })
	);
	expect(items).toHaveLength(2);
	const route = items.find((i) => i.kind === 'route');
	expect(route).toMatchObject({
		selector: 'button#pg-open-task',
		label: 'Open task',
		route: '/tasks/:id'
	});
	const field = items.find((i) => i.kind === 'field');
	expect(field?.selector).toBe('main .ny-grid > li');
	expect(field?.itemFields?.map((f) => f.selector)).toEqual(['.ny-q']);
	expect(items.some((i) => /nth-of-type|#pg-open-task-\d/.test(i.selector))).toBe(false);
	expect(items.some((i) => exampleTitles.includes(i.label))).toBe(false);
});

test('actual Tasks DOM yields one collection with nested fields and one Open route', () => {
	const collections = repeatedCollections(tasksHtml);
	expect(collections).toHaveLength(1);
	const [collection] = collections;
	expect(collection.containerSelector.endsWith('> li')).toBe(true);
	const fields = collection.itemFields.map((f) => f.selector);
	for (const needle of ['.ny-project', '.ny-kind', '.ny-q']) expect(fields).toContain(needle);
	expect(collection.open).toMatchObject({
		selector: 'button#pg-open-task',
		label: 'Open task',
		route: '/tasks/:id'
	});
});

test('actual Agents DOM yields one collection with one open-chat action', () => {
	const collections = repeatedCollections(agentsHtml);
	expect(collections).toHaveLength(1);
	expect(collections[0].itemFields.map((f) => f.selector)).toContain('.ny-q');
	expect(collections[0].open?.selector).toBe('button#pg-open-chat');
	expect(collections[0].open?.label).toBe('Open chat');
});

test('real framed Tasks artboards in output/alignment collapse the same way when present', () => {
	for (const vp of ['desktop', 'tablet', 'phone']) {
		const file = join(repoRoot, 'output/alignment/_framed/Tasks', `Tasks-${vp}.html`);
		if (!existsSync(file)) continue;
		const collections = repeatedCollections(readFileSync(file, 'utf8'));
		expect(collections.length, vp).toBeGreaterThan(0);
		const task = collections.find((c) => c.open?.route === '/tasks/:id');
		expect(task, vp).toBeDefined();
		expect(task?.open?.selector).toBe('button#pg-open-task');
	}
});

test('non-repeated shell and singleton rows pass through unchanged', () => {
	const shell = [
		{ tag: 'button', selector: '#nav-tasks', label: 'Tasks' },
		{ tag: 'button', selector: '#nav-agents', label: 'Agents' },
		{ tag: 'button', selector: '#nav-plans', label: 'Plans' },
		{ tag: 'button', selector: '#account-btn', label: 'Account' }
	];
	const items = inventoryItems(planningInventory({ domElements: shell }));
	expect(items.map((i) => i.selector).sort()).toEqual(shell.map((s) => s.selector).sort());
	const single = inventoryItems(
		planningInventory({
			artboardDataFields: [
				{ tag: 'p', selector: 'main p.ny-quiet-line', field: 'Summary', label: 'Summary' }
			]
		})
	);
	expect(single).toHaveLength(1);
	expect(single[0].selector).toBe('main p.ny-quiet-line');
	expect(single[0].itemFields).toBeUndefined();
});

test('planner receives no per-example rows for Tasks', () =>
	withTempRepo((repo) => {
		const input = {
			kind: 'page',
			'target name': 'HubTasksPage',
			domElements: taskDomRows,
			artboardDataFields: taskFieldRows
		};
		const plan = planUi(
			repo.root,
			'HubTasksPage',
			planningInventory(input),
			proposeUiWiring(repo.root, input)
		);
		const joined = [...plan.bindings.map((b) => b.selector + b.prop), ...plan.issues].join('\n');
		expect(joined).not.toMatch(/nth-of-type/);
		expect(joined).not.toMatch(/pg-open-task-\d/);
		expect(joined).not.toMatch(/load-check-tablet-layout|checkTabletLayout|openTask\d/);
		const fields = plan.bindings.filter((b) => b.kind === 'field');
		expect(
			fields.filter((b) => b.selector.includes('.ny-q') || b.selector.includes('.ny-grid'))
		).toHaveLength(1);
	}));

/** Actual Home stat tiles: same tile shape, different button+metric per tile. */
const homeHtml = `<div class="content design-page"><main class="ny"><ul class="ny-grid">
<li><article class="hx-card"><h2 class="ny-q">Needs you 4</h2><button id="pg-open-inbox">Open inbox</button></article></li>
<li><article class="hx-card"><h2 class="ny-q">Blocked 1</h2><button id="pg-view-task">View task</button></article></li>
<li><article class="hx-card"><h2 class="ny-q">In progress 2</h2><button id="pg-view-tasks">View tasks</button></article></li>
<li><article class="hx-card"><h2 class="ny-q">Agents 4</h2><button id="pg-view-agents">View agents</button></article></li>
</ul></main></div>`;

test('Home stat tiles are not a collection: distinct actions keep per-tile rows', () => {
	expect(repeatedCollections(homeHtml)).toEqual([]);
	const fields = ['Needs you 4', 'Blocked 1', 'In progress 2', 'Agents 4'].map((label, i) => ({
		tag: 'h2',
		selector: `main .ny-grid > li:nth-of-type(${i + 1}) .ny-q`,
		field: label,
		label
	}));
	const dom = [
		{ tag: 'button', selector: 'button#pg-open-inbox', label: 'Open inbox' },
		{ tag: 'button', selector: 'button#pg-view-task', label: 'View task' },
		{ tag: 'button', selector: 'button#pg-view-tasks', label: 'View tasks' },
		{ tag: 'button', selector: 'button#pg-view-agents', label: 'View agents' }
	];
	const items = inventoryItems(planningInventory({ domElements: dom, artboardDataFields: fields }));
	expect(items).toHaveLength(8);
	expect(
		items
			.filter((i) => i.kind === 'field')
			.map((i) => i.label)
			.sort()
	).toEqual(['Agents 4', 'Blocked 1', 'In progress 2', 'Needs you 4'].sort());
});

test('normalizePlainRoute and inventoryItems keep internal planned links on plain preview mount routes', () => {
	expect(normalizePlainRoute('/harness/tasks?tab=all')).toBe('/tasks?tab=all');
	expect(normalizePlainRoute('#/projects/42')).toBe('/projects/:id');
	expect(normalizePlainRoute('/plans/:id')).toBe('/plans');
	expect(normalizePlainRoute('/')).toBe('/home');
	expect(normalizePlainRoute('javascript:alert(1)')).toBeUndefined();
	expect(normalizePlainRoute('//evil.example/tasks')).toBeUndefined();

	const items = inventoryItems([
		{ tag: 'a', selector: 'a#go-steps', href: '/plans/123', label: 'Open steps' },
		{ tag: 'a', selector: 'a#go-tasks', href: '/harness/tasks?filter=open', label: 'Tasks' },
		{ tag: 'a', selector: 'a#go-home', href: '/', label: 'Home' }
	]);
	expect(items.find((i) => i.selector === 'a#go-steps')?.route).toBe('/plans');
	expect(items.find((i) => i.selector === 'a#go-tasks')?.route).toBe('/tasks?filter=open');
	expect(items.find((i) => i.selector === 'a#go-home')?.route).toBe('/home');
});
