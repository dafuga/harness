import { test, expect } from 'vitest';
import { withTempRepo } from './support/temporary';
import {
	extractHtmlDataFields,
	extractShellDataFields
} from '../src/commands/development-tooling/factory-command/uiWiringDataFields';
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

test('distinct overview destinations remain separate fields', () => {
	expect(extractHtmlDataFields(homeHtml)).toHaveLength(5);
});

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
