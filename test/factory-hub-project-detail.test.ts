import { test, expect, vi } from 'vitest';
import {
	missingFactories,
	planUi,
	uiStates
} from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import {
	bindUi,
	bindingModule
} from '../src/commands/development-tooling/factory-command/uiWiringBinding';
import { executeSelectProject } from '../output/built-factories/ProjectDetailFactory/steps/select-project/select-project';
import { executePresentProject } from '../output/built-factories/ProjectDetailFactory/steps/present-project/present-project';
import { executeReadApps } from '../output/built-factories/ProjectDetailFactory/steps/read-apps/read-apps';
import { executeResolveAccess } from '../output/built-factories/ProjectDetailFactory/steps/resolve-access/resolve-access';
import { executePresentApp } from '../output/built-factories/ProjectDetailFactory/steps/present-app/present-app';
import { executeReadHistory } from '../output/built-factories/ProjectDetailFactory/steps/read-history/read-history';
import { executeSelectTab } from '../output/built-factories/ProjectDetailFactory/steps/select-tab/select-tab';
import { executeOpenProject } from '../output/built-factories/ProjectDetailFactory/steps/open-project/open-project';
import { executeOpenApp } from '../output/built-factories/ProjectDetailFactory/steps/open-app/open-app';
import { executeCloseDetail } from '../output/built-factories/ProjectDetailFactory/steps/close-detail/close-detail';

const page = 'packages/hub/src/built/pages/HubProjectDetailPage.svelte';
const tile = 'packages/hub/src/components/projects-sessions/ProjectAppTile.svelte';

const specs: Array<['action' | 'field', string, string, string, string, string]> = [
	['action', 'onBack', 'Back to Projects', page, 'HubProjectDetailPage.onBack', 'close-detail'],
	[
		'action',
		'onOpenProject',
		'Open project',
		page,
		'HubProjectDetailPage.onOpenProject',
		'open-project'
	],
	['action', 'onApps', 'Apps tab', page, 'HubProjectDetailPage.onApps', 'select-tab'],
	['action', 'onHistory', 'History tab', page, 'HubProjectDetailPage.onHistory', 'select-tab'],
	['action', 'onOpenApp', 'Open app', tile, 'ProjectAppTile.onOpenApp', 'open-app'],
	['field', 'selectedTab', 'Selected tab', page, 'HubProjectDetailPage.selectedTab', 'select-tab'],
	['field', 'projectId', 'Project ID', page, 'HubProjectDetailPage.projectId', 'select-project'],
	['field', 'name', 'Project name', page, 'HubProjectDetailPage.name', 'select-project'],
	['field', 'mark', 'Project mark', page, 'HubProjectDetailPage.mark', 'present-project'],
	[
		'field',
		'description',
		'Description',
		page,
		'HubProjectDetailPage.description',
		'present-project'
	],
	[
		'field',
		'historyAvailable',
		'History available',
		page,
		'HubProjectDetailPage.historyAvailable',
		'read-history'
	],
	['field', 'commitHash', 'Commit hash', page, 'HubProjectDetailPage.commitHash', 'read-history'],
	['field', 'subject', 'Commit subject', page, 'HubProjectDetailPage.subject', 'read-history'],
	['field', 'authoredAt', 'Authored time', page, 'HubProjectDetailPage.authoredAt', 'read-history'],
	[
		'field',
		'canOpenProject',
		'Can open project',
		page,
		'HubProjectDetailPage.canOpenProject',
		'resolve-access'
	],
	['field', 'available', 'App available', tile, 'ProjectAppTile.available', 'resolve-access'],
	['field', 'apps', 'App list', page, 'HubProjectDetailPage.apps', 'read-apps'],
	['field', 'id', 'App id', tile, 'ProjectAppTile.id', 'read-apps'],
	['field', 'name', 'App name', tile, 'ProjectAppTile.name', 'read-apps'],
	['field', 'platform', 'App platform', tile, 'ProjectAppTile.platform', 'read-apps'],
	['field', 'iconKind', 'App icon', tile, 'ProjectAppTile.iconKind', 'present-app'],
	['field', 'actionLabel', 'App action label', tile, 'ProjectAppTile.actionLabel', 'present-app']
];

const acceptedBindings = specs.map(([kind, prop, label, component, selector, step]) => ({
	kind,
	prop,
	label,
	component,
	selector,
	factory: 'ProjectDetailFactory',
	step,
	port: prop
}));

const states = uiStates.map((name) =>
	name === 'pending approval'
		? { name, notApplicable: 'No approval workflow on ProjectDetail.' }
		: { name, when: `ProjectDetail ${name}`, shows: `Render ${name} state` }
);

test('legacy umbrella ProjectDetailFactory bindings without apiRequest fail closed while ReadProject resolves cleanly', () => {
	const inventory = acceptedBindings.map((b) =>
		b.kind === 'action'
			? { selector: b.selector, action: b.label }
			: { selector: b.selector, field: b.prop }
	);
	const legacy = planUi(process.cwd(), 'ProjectDetail', inventory, {
		bindings: acceptedBindings,
		states
	});
	expect(legacy.issues.some((i) => /missing apiRequest/i.test(i))).toBe(true);

	const opBindings = [
		{
			kind: 'field' as const,
			prop: 'project',
			label: 'Project detail',
			component: 'packages/reports/src/built/pages/HubProjectDetailPage.svelte',
			selector: 'main .ny-card',
			factory: 'ReadProject',
			step: 'read-project',
			port: 'project',
			apiRequest: 'GET /api/projects/:projectId'
		}
	];
	const plan = planUi(
		process.cwd(),
		'ProjectDetail',
		[{ selector: 'main .ny-card', field: 'project' }],
		{ bindings: opBindings, states }
	);
	expect(plan.issues).toEqual([]);
	expect(missingFactories(plan)).toEqual([]);
	expect(bindingModule(plan)).toContain('ReadProject');
});

test('ProjectDetailFactory selects authorized project, groups apps without guessing platform, and formats history', async () => {
	const selected = await executeSelectProject({
		projects: [{ id: 'proj-1', name: 'Harness', repository: 'example-org/example-repo', active: true }],
		selectedProjectId: 'proj-1',
		authorized: true
	});
	expect(selected).toMatchObject({
		projectId: 'proj-1',
		name: 'Harness',
		repositoryLabel: 'example-org/example-repo'
	});
	await expect(
		executeSelectProject({
			projects: [{ id: 'proj-1', name: 'Harness' }],
			selectedProjectId: 'proj-1',
			authorized: false
		})
	).rejects.toMatchObject({ code: 'PROJECT_NOT_FOUND' });
	expect(
		await executePresentProject({ name: 'Harness', repositoryLabel: 'example-org/example-repo' })
	).toEqual({
		mark: 'checkerboard',
		description: 'example-org/example-repo'
	});
	const apps = await executeReadApps({
		projectId: 'proj-1',
		authorized: true,
		entities: [
			{ id: 'hub/Home', kind: 'page' },
			{ id: 'hub/Card', kind: 'component' }
		]
	});
	expect(apps).toMatchObject({ id: 'hub', name: 'hub', platform: '' });
	expect(
		await executeReadHistory({
			projectId: 'proj-1',
			authorized: true,
			commits: [
				{ hash: 'abcdef123456', subject: 'feat: test', authoredAt: '2026-12-12T20:00:00.000Z' }
			]
		})
	).toMatchObject({ historyAvailable: true, commitHash: 'abcdef1', subject: 'feat: test' });
});

test('ProjectDetailFactory resolves access, resets tabs on project change, and guards open actions', async () => {
	expect(
		await executeResolveAccess({
			projectId: 'proj-1',
			active: true,
			authorized: true,
			appDestination: ''
		})
	).toEqual({ canOpenProject: true, available: false });
	expect(await executePresentApp({ id: 'hub', name: 'hub', available: false })).toEqual({
		iconKind: 'neutral',
		actionLabel: 'Unavailable'
	});
	expect(
		await executeSelectTab({
			projectId: 'proj-2',
			previousProjectId: 'proj-1',
			currentTab: 'History'
		})
	).toEqual({ selectedTab: 'Apps' });
	const nav = vi.fn();
	expect(
		await executeOpenProject({ onOpenProject: nav, projectId: 'proj-1', canOpenProject: true })
	).toEqual({ route: '/projects/proj-1/harness/pages', opened: true });
	await expect(
		executeOpenApp({ onOpenApp: nav, id: 'hub', available: false, appDestination: '' })
	).rejects.toMatchObject({ code: 'DESTINATION_UNAVAILABLE' });
	expect(await executeCloseDetail({ onBack: nav })).toEqual({
		selectedProjectId: null,
		returnView: 'projects'
	});
});
