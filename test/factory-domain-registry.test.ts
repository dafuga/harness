import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import {
	correctDomainBindings,
	domainCommandIssues,
	isDomainProp,
	isSampleLabelStep,
	legacyFactories,
	legacyFactoryDomains,
	planFactoryRetirement
} from '../src/commands/development-tooling/factory-command/domainRegistry';
import type { DomainBindingRow } from '../src/commands/development-tooling/factory-command/domainRegistry.types';
import { domainFactoryInputs } from '../src/commands/development-tooling/factory-command/domainFactoryInputs';
import { correctCollectionBindings } from '../src/commands/development-tooling/factory-command/uiWiringCollections';
import {
	compositionIssues,
	compositionSourceIssues
} from '../src/commands/development-tooling/factory-command/uiWiringComposition';
import { planUi, uiStates } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import { withTempRepo } from './support/temporary';

const root = process.cwd();
const page = (name: string) => `packages/reports/src/built/pages/${name}.svelte`;
const row = (patch: Partial<DomainBindingRow>): DomainBindingRow => ({
	kind: 'field',
	selector: 'ul.ny-grid',
	label: 'Tasks',
	component: page('HubTasksPage'),
	prop: 'tasks',
	factory: 'HubTasksPageFactory',
	step: 'load-tasks',
	port: 'tasks',
	apiRequest: 'GET /api/hub-home',
	...patch
});

it('maps every legacy factory to its canonical domain(s), including splits', () => {
	expect(legacyFactoryDomains('HubTasksPageFactory')).toEqual(['Tasks']);
	expect(legacyFactoryDomains('TaskDetailFactory')).toEqual(['Tasks']);
	expect(legacyFactoryDomains('HubhomeFactory')).toEqual(['Status']);
	expect(legacyFactoryDomains('HomeFactory')).toEqual(['Status']);
	expect(legacyFactoryDomains('HubpersonalFactory')).toEqual(['Settings']);
	expect(legacyFactoryDomains('VaultRequestsFactory')).toEqual(['Vault']);
	expect(legacyFactoryDomains('ProjectDetailFactory')).toEqual(['Explorer', 'Projects']);
	expect(legacyFactoryDomains('SyncFactory')).toEqual(['Reminders', 'Scheduled', 'Status']);
	expect(legacyFactoryDomains('AgentsFactory')).toEqual(['Agents']);
	expect(legacyFactoryDomains('NoSuchFactory')).toEqual([]);
	const inventory = legacyFactories();
	expect(inventory).toContain('HubTasksPageFactory');
	expect(inventory).toContain('HubhomeFactory');
	expect(inventory).not.toContain('TasksFactory');
});

it('rewrites legacy page bindings to canonical domain steps backed by existing APIs', () => {
	const rows = [
		row({}),
		row({ factory: 'VaultRequestsFactory', step: 'read-summaries', port: 'requests', prop: 'requests', apiRequest: 'local only', component: page('HubVaultPage') }),
		row({ factory: 'PlansFactory', step: 'load-count4', port: 'count4', prop: 'count', apiRequest: 'local only', component: page('HubPlansPage') }),
		row({ factory: 'HubScheduledPageFactory', step: 'load-count4', port: 'count4', prop: 'count', apiRequest: 'local only', component: page('HubScheduledPage') }),
		row({ factory: 'TaskDetailFactory', step: 'read-card', port: 'currentWork', prop: 'currentWork', apiRequest: 'local only', component: page('HubTaskDetailPage') })
	];
	const out = correctDomainBindings('HubTasksPage', rows);
	expect(out[0]).toMatchObject({ factory: 'TasksFactory', step: 'read-tasks', port: 'tasks', apiRequest: 'GET /api/hub-home' });
	expect(out[1]).toMatchObject({ factory: 'VaultFactory', step: 'read-requests', apiRequest: 'GET /api/tracker-overview' });
	expect(out[2]).toMatchObject({ factory: 'PlansFactory', step: 'count-plan-steps', port: 'count', apiRequest: 'local only' });
	expect(out[3]).toMatchObject({ factory: 'ScheduledFactory', step: 'count-runs', port: 'count', apiRequest: 'local only' });
	expect(out[4]).toMatchObject({ factory: 'TasksFactory', step: 'read-task-detail' });
});

it('leaves route, Needs-you, Home counts and canonical rows untouched', () => {
	const rows = [
		row({ kind: 'route', factory: 'route', step: '/tasks/:id', port: 'navigate', apiRequest: undefined }),
		row({ factory: 'NeedsYouAnswerFactory', step: 'submit-answer', port: 'option', apiRequest: 'POST /api/hub-home/chat', component: page('HubNeedsYouAnswerPage') }),
		row({ factory: 'HomeFactory', step: 'load-needs-you4', port: 'needsYou4', prop: 'needsYou4', component: page('HubHomePage') }),
		row({ factory: 'TasksFactory', step: 'read-tasks', port: 'tasks' })
	];
	expect(correctDomainBindings('HubNeedsYouAnswerPage', rows)).toEqual(rows);
	expect(correctDomainBindings('HubHomePage', rows)).toEqual(rows);
});

it('flags legacy factories, sample-label steps and numbered sample steps fail-closed', () => {
	const rows = [
		row({ step: 'load-check-tablet-layout', port: 'tabletLayout', prop: 'checkTabletLayout' }),
		row({ factory: 'AgentsFactory', step: 'handle-open-chat2', port: 'openChat2', prop: 'openChat2' }),
		row({ factory: 'HubSettingsPageFactory', step: 'load-value2', port: 'projectsValue', prop: 'projectsValue' })
	];
	const issues = domainCommandIssues('HubTasksPage', rows);
	expect(issues.some((i) => i.includes('load-check-tablet-layout'))).toBe(true);
	expect(issues.some((i) => i.includes('handle-open-chat2'))).toBe(true);
	expect(issues.some((i) => i.includes('HubSettingsPageFactory'))).toBe(true);
	expect(domainCommandIssues('HubTasksPage', [row({ factory: 'TasksFactory', step: 'read-tasks' })])).toEqual([]);
	expect(domainCommandIssues('HubHomePage', [row({ factory: 'HomeFactory', step: 'load-needs-you4', port: 'needsYou4' })])).toEqual([]);
});

it('classifies only evidenced sample-label steps, never real steps', () => {
	expect(isSampleLabelStep('HubTasksPageFactory', 'load-check-tablet-layout')).toBe(true);
	expect(isSampleLabelStep('HubTasksPageFactory', 'load-set-reminder-time')).toBe(true);
	expect(isSampleLabelStep('HubRemindersPageFactory', 'load-review-release-notes')).toBe(true);
	expect(isSampleLabelStep('HubScheduledPageFactory', 'load-afternoon-check')).toBe(true);
	expect(isSampleLabelStep('AgentsFactory', 'handle-open-chat3')).toBe(true);
	expect(isSampleLabelStep('TasksFactory', 'read-tasks')).toBe(false);
	expect(isSampleLabelStep('NeedsYouAnswerFactory', 'submit-answer')).toBe(false);
	expect(isSampleLabelStep('HomeFactory', 'load-needs-you4')).toBe(false);
	expect(isSampleLabelStep('RemindersFactory', 'read-reminders')).toBe(false);
});

it('marks corrected canonical props so the planner can skip stale pinned types', () => {
	expect(isDomainProp('HubTasksPage', 'tasks')).toBe(true);
	expect(isDomainProp('HubVaultPage', 'requests')).toBe(true);
	expect(isDomainProp('HubTasksPage', 'taskId')).toBe(false);
	expect(isDomainProp('HubHomePage', 'needsYou4')).toBe(false);
});

it('plans retirement dry-run only: blocked by consumers or missing canonical contracts', () => {
	const plan = planFactoryRetirement({
		legacyFactories: ['HubTasksPageFactory', 'VaultRequestsFactory', 'AgentsFactory', 'ProjectDetailFactory'],
		canonicalReady: new Set(['VaultFactory']),
		consumers: {
			HubTasksPageFactory: ['uiWiringCollectionSpecs.ts'],
			VaultRequestsFactory: [],
			AgentsFactory: ['uiWiringCollectionSpecs.ts'],
			ProjectDetailFactory: ['uiWiringApi.ts']
		}
	});
	const byName = new Map(plan.map((p) => [p.factory, p]));
	expect(byName.get('HubTasksPageFactory')?.action).toBe('keep');
	expect(byName.get('HubTasksPageFactory')?.blockers.join(' ')).toContain('TasksFactory');
	expect(byName.get('HubTasksPageFactory')?.blockers.join(' ')).toContain('uiWiringCollectionSpecs.ts');
	expect(byName.get('VaultRequestsFactory')).toMatchObject({ action: 'retire-when-ready', dryRun: true });
	expect(byName.get('AgentsFactory')?.action).toBe('keep');
	expect(byName.get('AgentsFactory')?.blockers.join(' ')).toContain('step');
	expect(byName.get('ProjectDetailFactory')?.blockers.join(' ')).toContain('Explorer');
	expect(plan.every((p) => p.dryRun)).toBe(true);
});

it('blocks every real legacy factory today and deletes nothing in dry run', () => {
	const designs = join(root, 'designs/factories');
	const before = readdirSync(designs).sort().join(',');
	// Ready means every canonical step has a built entry (the resolveOwner
	// standard), not merely a factory.json: PlansFactory today builds only
	// the sample load-count4 step, so it does not make its legacy retire-ready.
	const ready = new Set(
		domainFactoryInputs
			.filter((input) =>
				input.steps.every((step) =>
					existsSync(
						join(root, 'output/built-factories', input.factory, 'steps', step.id, `${step.id}.ts`)
					)
				)
			)
			.map((input) => input.factory)
	);
	const bindings = readFileSync(join(root, 'packages/reports/specification/hub-pages-command-bindings.json'), 'utf8');
	const specs = readFileSync(join(root, 'src/commands/development-tooling/factory-command/uiWiringCollectionSpecs.ts'), 'utf8');
	const consumers: Record<string, string[]> = {};
	for (const legacy of legacyFactories()) {
		const found: string[] = [];
		if (bindings.includes(legacy)) found.push('hub-pages-command-bindings.json');
		if (specs.includes(legacy)) found.push('uiWiringCollectionSpecs.ts');
		consumers[legacy] = found;
	}
	const plan = planFactoryRetirement({ legacyFactories: legacyFactories(), canonicalReady: ready, consumers });
	for (const entry of plan) expect(entry.action, entry.factory).toBe('keep');
	expect(readdirSync(designs).sort().join(',')).toBe(before);
});

const allStates = uiStates.map((name) => ({ name, when: `when ${name}`, shows: `shows ${name}` }));

function writeFixture(base: string, rel: string, text: string) {
	const dest = join(base, rel);
	mkdirSync(dirname(dest), { recursive: true });
	writeFileSync(dest, text);
}

it('planUi pins ReadTasks even before assembly and resolves the built operation', async () => {
	const legacy = [row({apiRequest:'GET /api/tasks'})];
	const inv = [{ tag: 'ul', selector: 'ul.ny-grid', field: 'tasks' }];
	await withTempRepo((repo) => {
		const unbuilt = planUi(repo.root, 'HubTasksPage', inv, { bindings: legacy, states: allStates });
		expect(unbuilt.issues).toEqual([
			expect.stringContaining('must compose catalog component PageHeading'),
			expect.stringContaining('must compose catalog component TaskCard')
		]);
		expect(unbuilt.bindings[0]).toMatchObject({ factory: 'ReadTasks', step: 'read-tasks', moduleSha256: null });

		writeFixture(
			repo.root,
			'designs/factories/ReadTasks/factory.json',
			JSON.stringify({ name: 'ReadTasks', steps: [{ id: 'read-tasks', inputs: ['query'], outputs: ['tasks'] }] })
		);
		writeFixture(
			repo.root,
			'output/built-factories/ReadTasks/steps/read-tasks/read-tasks.ts',
			'export async function executeReadTasks() { return { tasks: [] }; }'
		);
		const built = planUi(repo.root, 'HubTasksPage', inv, { bindings: legacy, states: allStates });
		expect(built.issues).toEqual([
			expect.stringContaining('must compose catalog component PageHeading'),
			expect.stringContaining('must compose catalog component TaskCard')
		]);
		expect(built.bindings[0]).toMatchObject({ factory: 'ReadTasks', step: 'read-tasks', apiRequest: 'GET /api/tasks' });
		expect(built.bindings[0].moduleSha256).toBeTruthy();
		expect(built.bindings[0].definitionSha256).toBeTruthy();
	});
});

it('planUi preserves proved live endpoints when canonical API is absent and flags sample steps', async () => {
	const projects = correctCollectionBindings('HubProjectsPage', []);
	const projInv = projects.map((b) => ({
		tag: b.kind === 'route' ? 'a' : 'ul',
		selector: b.selector,
		...(b.kind === 'route' ? { href: b.route ?? b.step } : { field: b.prop })
	}));
	const livePlan = planUi(root, 'HubProjectsPage', projInv, { bindings: projects, states: allStates });
	// ProjectCard is already composed via correctCollectionBindings (c2d8601b75b); only PageHeading is missing here.
	expect(livePlan.issues).toEqual([
		expect.stringContaining('must compose catalog component PageHeading')
	]);
	// Monolith guards still fire for ProjectCard whenever a plan or emitted bundle omits ProjectCard.
	const pageOnlyProjects = projects.filter((b) => !b.component.endsWith('/ProjectCard.svelte'));
	expect(compositionIssues('HubProjectsPage', pageOnlyProjects)).toEqual(
		expect.arrayContaining([
			expect.stringContaining('must compose catalog component PageHeading'),
			expect.stringContaining('must compose catalog component ProjectCard')
		])
	);
	expect(
		compositionSourceIssues('HubProjectsPage', ['packages/reports/src/built/pages/HubProjectsPage.svelte'])
	).toEqual(
		expect.arrayContaining([
			expect.stringContaining('missing catalog component file ProjectCard')
		])
	);
	expect(livePlan.bindings.find((b) => b.prop === 'projects')).toMatchObject({
		factory: 'ListProjects',
		apiRequest: 'GET /api/projects'
	});

	await withTempRepo((repo) => {
		const bad = [
			row({ factory: 'HubSettingsPageFactory', step: 'load-value2', port: 'projectsValue', prop: 'projectsValue', component: page('HubSettingsPage') })
		];
		const badPlan = planUi(repo.root, 'HubSettingsPage', [{ tag: 'div', selector: 'ul.ny-grid', field: 'projectsValue' }], {
			bindings: bad,
			states: allStates
		});
		expect(badPlan.issues.some((i) => i.includes('HubSettingsPageFactory.load-value2'))).toBe(true);
	});
});

it('rejects page-shaped Hub/Explorer factories and umbrella RemindersFactory fail-closed', () => {
	const cases: Array<[string, string, string]> = [
		['HubProjectDetailPage', 'HubProjectDetailPageFactory', 'load-count3-apps'],
		['ProjectParts', 'ProjectPartsFactory', 'load-parts'],
		['ProjectPages', 'ProjectPagesFactory', 'load-pages'],
		['ProjectPageDetail', 'ProjectPageDetailFactory', 'load-detail'],
		['ProjectComponents', 'ProjectComponentsFactory', 'load-components'],
		['ProjectComponentDetail', 'ProjectComponentDetailFactory', 'load-detail'],
		['ProjectFactories', 'ProjectFactoriesFactory', 'load-factories'],
		['ProjectFactoryDetail', 'ProjectFactoryDetailFactory', 'load-detail'],
		['HubRemindersPage', 'RemindersFactory', 'read-reminders'],
		['HubRemindersPage', 'HubRemindersPageFactory', 'handle-new-reminder']
	];
	for (const [target, factory, step] of cases) {
		const issues = domainCommandIssues(target, [row({ factory, step })]);
		expect(issues.length, `${target} ${factory}.${step}`).toBeGreaterThan(0);
	}
});
