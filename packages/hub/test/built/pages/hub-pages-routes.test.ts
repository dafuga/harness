import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import {
	deriveHubRoutePatterns,
	hubPageForRoute,
	hubPageRoutes
} from '../../../src/built/hubPagesRoutes';
import type { HubWiringPlan } from '../../../src/built/hubPagesRoutes.types';

// Command plans the route table is derived from (see hubPagesRoutes.ts).
// Main set: output/ember/<name>/ui-wiring.json with Vault-2 for Vault.
// Fixed set: the sibling plans checkout named in the assembly brief.
const root = fileURLToPath(new URL('../../../../../', import.meta.url));
const mainPlans = [
	'Agents',
	'Home',
	'Plans',
	'ProjectDetail',
	'Projects',
	'Reminders',
	'Scheduled',
	'Settings',
	'TaskDetail',
	'Tasks',
	'Vault-2',
	'HubPagesShell-2'
];
const siblingPlans = ['Agents', 'Home', 'TaskDetail', 'NeedsYouAnswer'];

function readPlan(path: string): HubWiringPlan {
	return JSON.parse(readFileSync(path, 'utf8')) as HubWiringPlan;
}

const main = mainPlans.map((name) => readPlan(join(root, 'output/ember', name, 'ui-wiring.json')));
const sibling = siblingPlans.map((name) =>
	readPlan(join(root, '..', 'harness-hub-ember-plans/output/ember', name, 'ui-wiring.json'))
);

describe('hub page routes are derived from the command plans', () => {
	test('every shipped page route is a route binding in the main plans', () => {
		const derived = new Set(deriveHubRoutePatterns(main));
		for (const entry of hubPageRoutes) {
			expect(derived.has(entry.route), entry.route).toBe(true);
		}
	});

	test('the table covers the 12 pages exactly once as a primary or detail route', () => {
		const pages = hubPageRoutes.map((entry) => entry.page).sort();
		expect(pages).toEqual(
			[
				'agents',
				'home',
				'needsYouAnswer',
				'plans',
				'projectDetail',
				'projects',
				'reminders',
				'scheduled',
				'settings',
				'taskDetail',
				'tasks',
				'vault'
			].sort()
		);
	});

	test('the shell plan binds the nine primary nav routes', () => {
		const shell = main.find((plan) => plan.target === 'HubPagesShell');
		expect(shell).toBeDefined();
		expect(deriveHubRoutePatterns([shell as HubWiringPlan])).toEqual(
			[
				'/agents',
				'/home',
				'/plans',
				'/projects',
				'/reminders',
				'/scheduled',
				'/settings',
				'/tasks',
				'/vault'
			].sort()
		);
	});

	test('the sibling fixed plans bind only their four route patterns', () => {
		expect(deriveHubRoutePatterns(sibling)).toEqual([
			'/agents',
			'/needs-you',
			'/tasks',
			'/tasks/:id'
		]);
	});
});

describe('hubPageForRoute', () => {
	test.each([
		['/', 'home'],
		['/home', 'home'],
		['/home/', 'home'],
		['/tasks', 'tasks'],
		['/tasks/', 'tasks'],
		['/tasks/check-tablet-layout', 'taskDetail'],
		['/reminders', 'reminders'],
		['/agents', 'agents'],
		['/projects', 'projects'],
		['/projects/harness', 'projectDetail'],
		['/scheduled', 'scheduled'],
		['/plans', 'plans'],
		['/settings', 'settings'],
		['/vault', 'vault'],
		['/needs-you', 'needsYouAnswer'],
		['/tasks?scope=work', 'tasks']
	])('resolves %s to %s', (pathname, page) => {
		expect(hubPageForRoute(pathname)).toBe(page);
	});

	test.each(['/nope', '/tasks/a/b', '/plans/some-plan', '/agents/extra'])(
		'returns null for unbound route %s',
		(pathname) => {
			expect(hubPageForRoute(pathname)).toBeNull();
		}
	);
});
