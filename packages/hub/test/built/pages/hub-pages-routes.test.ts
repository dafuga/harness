import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import {
	deriveHubRoutePatterns,
	hubPageForRoute,
	hubPageRoutes
} from '$reports/built/hubPagesRoutes';
import type {
	HubCommandBindingsManifest,
	HubWiringPlan
} from '$reports/built/hubPagesRoutes.types';

// The route table is derived from the durable binding manifest exported
// from the live command plans. This test reads only that manifest and the
// tracked built-factory steps, so it runs standalone on a clean clone.
const manifestPath = fileURLToPath(
	new URL('../../../../reports/specification/hub-pages-command-bindings.json', import.meta.url)
);
const repoRoot = fileURLToPath(new URL('../../../../../', import.meta.url));
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as HubCommandBindingsManifest;

const localPlans = [
	'HubPagesShell-2',
	'Vault-2',
	'Projects',
	'ProjectDetail',
	'Scheduled',
	'Settings',
	'Reminders',
	'Tasks',
	'Plans'
];
const siblingPlans = ['Agents', 'Home', 'NeedsYouAnswer', 'TaskDetail'];

function plansOf(names: readonly string[]): HubWiringPlan[] {
	return manifest.plans
		.filter((plan) => names.includes(plan.plan))
		.map((plan) => ({ target: plan.target, bindings: plan.bindings }));
}

const allPlans = plansOf([...localPlans, ...siblingPlans]);

describe('hub command binding manifest', () => {
	test('exports the 13 source plans in order with provenance hashes', () => {
		expect(manifest.plans.map((plan) => plan.plan)).toEqual([...localPlans, ...siblingPlans]);
		for (const plan of manifest.plans) {
			expect(plan.sha256, plan.plan).toMatch(/^[0-9a-f]{64}$/);
			expect(plan.sourcePath.endsWith('/ui-wiring.json'), plan.plan).toBe(true);
			expect(plan.target, plan.plan).toBeTruthy();
		}
	});

	test('binding count matches the exported rows with no exclusions', () => {
		const exported = manifest.plans.reduce((sum, plan) => sum + plan.bindings.length, 0);
		expect(manifest.bindingCount).toBe(exported);
		expect(manifest.bindingCount).toBe(109);
		expect(manifest.excluded).toEqual([]);
	});

	test('every binding names its installed component path with a unique prop', () => {
		const seen = new Set<string>();
		for (const plan of manifest.plans) {
			for (const binding of plan.bindings) {
				const key = `${plan.plan}:${binding.prop}`;
				expect(binding.component, key).toMatch(/^packages\/reports\/src\/built\/.+\.svelte$/);
				expect(existsSync(join(repoRoot, binding.component ?? '')), key).toBe(true);
				const owner = `${binding.component}:${binding.prop}`;
				expect(seen.has(owner), owner).toBe(false);
				seen.add(owner);
			}
		}
		expect(seen.size).toBe(109);
	});

	test('TaskDetail binds its two read-card outputs under distinct props', () => {
		const taskDetail = manifest.plans.find((plan) => plan.plan === 'TaskDetail');
		expect(taskDetail).toBeDefined();
		const readCard = (taskDetail?.bindings ?? []).filter((binding) => binding.step === 'read-card');
		expect(readCard.map((binding) => binding.port).sort()).toEqual(['currentWork', 'latestNote']);
		const props = readCard.map((binding) => binding.prop);
		expect(new Set(props).size).toBe(2);
		expect(props).not.toContain('allNineLabelsAreVisibleNextILlCheckTheSpacingAroundEachOne');
		expect(readCard.find((binding) => binding.port === 'currentWork')?.prop).toBe(
			'allNineLabelsAreVisibleNextILlCheckTheSpacingAroundEachOneCurrentWork'
		);
		expect(readCard.find((binding) => binding.port === 'latestNote')?.prop).toBe(
			'allNineLabelsAreVisibleNextILlCheckTheSpacingAroundEachOneLatestNote'
		);
	});

	test('every nonroute binding hash recomputes from its built module and factory definition', () => {
		const digest = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
		for (const plan of manifest.plans) {
			for (const binding of plan.bindings) {
				const key = `${plan.plan}:${binding.prop}`;
				if (binding.kind === 'route') {
					expect(binding.module, key).toBe(`route ${binding.route ?? binding.step}`);
					expect(binding.moduleSha256, key).toBeNull();
					expect(binding.definitionSha256, key).toBeNull();
					continue;
				}
				expect(binding.moduleSha256, key).toMatch(/^[0-9a-f]{64}$/);
				expect(binding.definitionSha256, key).toMatch(/^[0-9a-f]{64}$/);
				expect(digest(join(repoRoot, binding.module ?? '')), key).toBe(binding.moduleSha256);
				expect(
					digest(join(repoRoot, 'designs/factories', binding.factory ?? '', 'factory.json')),
					key
				).toBe(binding.definitionSha256);
			}
		}
	});

	test('every nonroute design step exists in its built factory', () => {
		const missing: string[] = [];
		for (const plan of manifest.plans) {
			for (const binding of plan.bindings) {
				if (binding.kind === 'route') continue;
				const stepFile = join(
					repoRoot,
					'output/built-factories',
					binding.factory ?? '',
					'steps',
					binding.step ?? '',
					`${binding.step ?? ''}.ts`
				);
				if (!binding.factory || !binding.step || !existsSync(stepFile)) {
					missing.push(`${plan.plan}:${binding.prop} -> ${binding.factory}/${binding.step}`);
				}
			}
		}
		expect(missing).toEqual([]);
	});
});

describe('hub page routes are derived from the command bindings', () => {
	test('every shipped page route is a route binding in the manifest', () => {
		const derived = new Set(deriveHubRoutePatterns(allPlans));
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
		const shell = plansOf(['HubPagesShell-2'])[0];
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
		expect(deriveHubRoutePatterns(plansOf(siblingPlans))).toEqual([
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
