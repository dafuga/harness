import { expect, test } from 'vitest';
import {
	HOME_COUNT_SPECS,
	HOME_QUIET_STATUS_SPECS,
	homeBindings,
	homeInventory,
	type HomeInventoryItem
} from '../src/commands/development-tooling/factory-command/uiHomeOperationBindings';
import {
	coverage,
	uiStates
} from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import type { PlanRow } from '../src/commands/development-tooling/factory-command/uiWiringPlanPorts';

const homeComponent = 'packages/reports/src/built/pages/HubHomePage.svelte';
const catalogComponent =
	'packages/reports/src/built/components/shared-primitives/SectionHeading.svelte';

function routeRow(selector: string, label: string, prop: string, route: string): PlanRow {
	return {
		kind: 'route',
		selector,
		label,
		component: homeComponent,
		prop,
		factory: 'route',
		step: route,
		port: 'navigate',
		route,
		apiRequest: 'local only'
	};
}

function allStates() {
	return uiStates.map((name) =>
		name === 'populated'
			? { name, when: 'loaded', shows: 'Home summary counts and quiet status' }
			: { name, notApplicable: 'unit test fixture' }
	);
}

test('non-Home targets pass through unchanged for homeBindings and homeInventory', () => {
	const rows: PlanRow[] = [
		{
			kind: 'field',
			selector: 'ul.ny-grid',
			label: 'Tasks',
			component: 'packages/reports/src/built/pages/HubTasksPage.svelte',
			prop: 'tasks',
			factory: 'ReadTasks',
			step: 'read-tasks',
			port: 'tasks',
			apiRequest: 'GET /api/tasks'
		}
	];
	const items: HomeInventoryItem[] = [{ kind: 'field', selector: 'ul.ny-grid', label: 'Tasks' }];
	for (const target of ['HubTasksPage', 'HubSettingsPage', 'HubHomeChoices', 'HubPagesShell']) {
		expect(homeBindings(target, rows)).toEqual(rows);
		expect(homeInventory(target, items, rows)).toEqual(items);
	}
});

test('maps four counts and three quiet-status reads for HubHomePage and Home without HubHomePageFactory', () => {
	const legacyRows: PlanRow[] = [
		routeRow('button#pg-open-inbox', 'Open inbox', 'openInbox', '/needs-you'),
		routeRow('button#pg-view-task', 'View task', 'viewTask', '/tasks'),
		routeRow('button#pg-view-tasks', 'View tasks', 'viewTasks', '/tasks'),
		routeRow('button#pg-view-agents', 'View agents', 'viewAgents', '/agents'),
		{
			kind: 'field',
			selector: 'main .ny-grid > li:nth-of-type(1) .ny-q',
			label: 'Needs you 4',
			component: homeComponent,
			prop: 'needsYou4',
			factory: 'HubHomePageFactory',
			step: 'load-needs-you4',
			port: 'needsYou4',
			apiRequest: 'local only'
		},
		{
			kind: 'field',
			selector: 'main p.ny-quiet-line',
			label: '3 linked computers · 72% quota remaining',
			component: homeComponent,
			prop: 'value',
			factory: 'ReadComputers',
			step: 'read-computers',
			port: 'computers',
			apiRequest: 'local only'
		}
	];

	for (const target of ['HubHomePage', 'Home']) {
		const bound = homeBindings(target, legacyRows);
		expect(bound.some((r) => r.factory === 'HubHomePageFactory')).toBe(false);
		expect(bound.filter((r) => r.kind === 'route')).toHaveLength(4);

		const bySelector = new Map(bound.map((r) => [r.selector, r]));
		const expectedCounts: Array<[string, string, string, string, string]> = [
			[
				'main .ny-grid > li:nth-of-type(1) .ny-q',
				'ReadOpenAsks',
				'read-open-asks',
				'asks',
				'GET /api/needs-you'
			],
			[
				'main .ny-grid > li:nth-of-type(2) .ny-q',
				'ReadTasks',
				'read-tasks',
				'tasks',
				'GET /api/tasks'
			],
			[
				'main .ny-grid > li:nth-of-type(3) .ny-q',
				'ReadTasks',
				'read-tasks',
				'tasks',
				'GET /api/tasks'
			],
			[
				'main .ny-grid > li:nth-of-type(4) .ny-q',
				'ReadAgents',
				'read-agents',
				'agents',
				'GET /api/agents'
			]
		];
		for (const [selector, factory, step, port, apiRequest] of expectedCounts)
			expect(bySelector.get(selector)).toMatchObject({
				kind: 'field',
				factory,
				step,
				port,
				apiRequest
			});

		expect(bySelector.has('main p.ny-quiet-line')).toBe(false);
		const quietSelectors = HOME_QUIET_STATUS_SPECS.map((s) => s.selector);
		expect(new Set(quietSelectors).size).toBe(3);
		const expectedQuiet: Array<[string, string, string, string, string]> = [
			[
				quietSelectors[0],
				'ReadOverviewStatus',
				'read-overview-status',
				'status',
				'GET /api/status/overview'
			],
			[quietSelectors[1], 'ReadQuota', 'read-quota', 'quota', 'GET /api/status/quota'],
			[quietSelectors[2], 'ReadComputers', 'read-computers', 'computers', 'GET /api/remote/hosts']
		];
		for (const [selector, factory, step, port, apiRequest] of expectedQuiet)
			expect(bySelector.get(selector)).toMatchObject({
				kind: 'field',
				factory,
				step,
				port,
				apiRequest
			});

		expect(homeBindings(target, bound)).toEqual(bound);
	}
});

test('preserves catalog components, routes, unknown actions and unrelated fields', () => {
	const catalogRow: PlanRow = {
		kind: 'field',
		selector: 'h1#ny-title',
		label: 'Home',
		component: catalogComponent,
		prop: 'title',
		factory: 'ui-local',
		step: 'title',
		port: 'title',
		apiRequest: 'local only'
	};
	const unknownAction: PlanRow = {
		kind: 'action',
		selector: 'button#refresh-home',
		label: 'Refresh',
		component: homeComponent,
		prop: 'refreshHome',
		factory: 'ui-local',
		step: 'refresh-home',
		port: 'refresh',
		apiRequest: 'local only'
	};
	const unrelatedField: PlanRow = {
		kind: 'field',
		selector: 'aside.ny-banner',
		label: 'Banner',
		component: homeComponent,
		prop: 'bannerText',
		factory: 'ReadBanner',
		step: 'read-banner',
		port: 'banner',
		apiRequest: 'GET /api/banner'
	};
	const openInbox = routeRow('button#pg-open-inbox', 'Open inbox', 'openInbox', '/needs-you');

	const bound = homeBindings('HubHomePage', [openInbox, catalogRow, unknownAction, unrelatedField]);
	expect(bound).toContainEqual(openInbox);
	expect(bound).toContainEqual(catalogRow);
	expect(bound).toContainEqual(unknownAction);
	expect(bound).toContainEqual(unrelatedField);
	expect(bound).toHaveLength(4 + HOME_COUNT_SPECS.length + HOME_QUIET_STATUS_SPECS.length);
});

test('homeInventory reconciles counts and quiet status when rows are missing without losing actions or unrelated fields', () => {
	const items: HomeInventoryItem[] = [
		{ kind: 'route', selector: 'button#pg-open-inbox', label: 'Open inbox' },
		{ kind: 'action', selector: 'button#refresh-home', label: 'Refresh' },
		{ kind: 'field', selector: 'aside.ny-banner', label: 'Banner' },
		{
			kind: 'field',
			selector: 'main p.ny-quiet-line',
			label: '3 linked computers · 72% quota remaining'
		}
	];

	const reconciled = homeInventory('Home', items, []);
	const keys = new Set(reconciled.map((i) => `${i.kind} ${i.selector}`));

	expect(keys.has('route button#pg-open-inbox')).toBe(true);
	expect(keys.has('action button#refresh-home')).toBe(true);
	expect(keys.has('field aside.ny-banner')).toBe(true);
	expect(keys.has('field main p.ny-quiet-line')).toBe(false);
	for (const spec of [...HOME_COUNT_SPECS, ...HOME_QUIET_STATUS_SPECS])
		expect(keys.has(`field ${spec.selector}`), spec.selector).toBe(true);
	expect(homeInventory('Home', reconciled, homeBindings('Home', []))).toEqual(reconciled);
});

test('reconciles Home counts, quiet status and route inventory', () => {
	const raw = {
		target: 'HubHomePage',
		inventory: [
			...HOME_COUNT_SPECS.map(({ selector, label }) => ({
				kind: 'field' as const,
				selector,
				label
			})),
			{ kind: 'field' as const, selector: 'main p.ny-quiet-line', label: 'Status' },
			{ kind: 'route' as const, selector: 'button#pg-view-task', label: 'View task' }
		],
		bindings: []
	};
	const withAllRoutes: PlanRow[] = [
		...raw.bindings,
		routeRow('button#pg-view-task', 'View task', 'viewTask', '/tasks')
	];
	const bound = homeBindings(raw.target, withAllRoutes);
	const inv = homeInventory(raw.target, raw.inventory, withAllRoutes);
	const issues: string[] = [];
	coverage(inv, { bindings: bound, states: allStates() }, issues);

	expect(issues).toEqual([]);
	expect(bound.some((r) => r.factory === 'HubHomePageFactory')).toBe(false);
	expect(bound.filter((r) => r.kind === 'field')).toHaveLength(7);
});
