import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { planUi } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import {
	typedBindingIssue,
	typedCatalogue
} from '../src/commands/development-tooling/factory-command/uiWiringTypedBind';
import {
	collectionPageKind,
	collectionSpecFor,
	collectionsCommandIssues,
	collectionsPromptText,
	collectionsStates,
	correctCollectionBindings,
	correctCollectionInventory
} from '../src/commands/development-tooling/factory-command/uiWiringCollections';
import { withTempRepo } from './support/temporary';
import {
	catalogRow,
	catalogSource,
	domInventory,
	headingComponent,
	headingRow,
	headingSource,
	projectsCatalogComponent,
	projectsSource,
	taskSampleRows,
	tasksCatalogComponent,
	waveFiles
} from './support/factoryUiWiringCollectionsFixture';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

test('audit classifies every built Hub page exactly once', () => {
	const pages: Array<[string, string]> = [
		['HubTasksPage', 'list'],
		['HubProjectsPage', 'list'],
		['HubPlansPage', 'list'],
		['HubAgentsPage', 'list'],
		['HubScheduledPage', 'list'],
		['HubVaultPage', 'list'],
		['HubProjectDetailPage', 'merge'],
		['HubRemindersPage', 'passthrough'],
		['HubHomePage', 'passthrough'],
		['HubTaskDetailPage', 'passthrough'],
		['HubSettingsPage', 'passthrough'],
		['HubNeedsYouAnswerPage', 'needs'],
		['HubNeedsYouListPage', 'needs'],
		['HubPagesShell', 'passthrough']
	];
	for (const [page, kind] of pages) expect(collectionPageKind(page), page).toBe(kind);
	expect(collectionSpecFor('HubHomePage')).toBeUndefined();
	expect(collectionSpecFor('HubNeedsYouAnswerPage')).toBeUndefined();
});

test('0, 1 and 9 sample rows all collapse to one typed tasks collection', () => {
	for (const count of [0, 1, 4, 9]) {
		const corrected = correctCollectionBindings('HubTasksPage', taskSampleRows(count));
		const fields = corrected.filter((b) => b.kind === 'field');
		expect(
			fields.map((b) => b.prop),
			`rows=${count}`
		).toEqual(['tasks']);
		expect(fields[0].port).toBe('tasks');
		expect(fields[0].factory).toBe('ReadTasks');
		expect(fields[0].apiRequest).toBe('GET /api/tasks');
		expect(corrected.some((b) => /taskId\d/.test(b.prop))).toBe(false);
		expect(corrected.some((b) => b.kind === 'route' && b.route === '/projects')).toBe(true);
		expect(collectionsCommandIssues('HubTasksPage', corrected)).toEqual([]);
		expect(correctCollectionBindings('Tasks', [...taskSampleRows(count)].reverse())).toEqual(
			corrected
		);
	}
});

test('fail-closed issues name sample-numbered props and wrong requests', () => {
	const issues = collectionsCommandIssues('HubTasksPage', taskSampleRows(4)).join('\n');
	expect(issues).toMatch(/sample-numbered/);
	expect(issues).toMatch(/taskId2/);
	const wrong = correctCollectionBindings('HubTasksPage', taskSampleRows(4)).map((b) =>
		b.kind === 'field' ? { ...b, apiRequest: 'GET /api/invented' } : b
	);
	expect(collectionsCommandIssues('HubTasksPage', wrong).join('\n')).toMatch(/GET \/api\/tasks/);
	const missing = correctCollectionBindings('HubTasksPage', taskSampleRows(4)).filter(
		(b) => b.prop !== 'tasks'
	);
	expect(collectionsCommandIssues('HubTasksPage', missing).join('\n')).toMatch(/tasks/);
});

test('planUi corrects sample rows, retains the collection and explains why', async () => {
	await withTempRepo((repo) => {
		const samples = [
			...taskSampleRows(9),
			headingRow(),
			catalogRow(tasksCatalogComponent, 'cards')
		];
		const plan = planUi(repo.root, 'HubTasksPage', domInventory(samples), {
			bindings: samples,
			states: collectionsStates()
		});
		expect(plan.bindings.map((b) => b.prop)).toContain('tasks');
		expect(plan.bindings.some((b) => /^taskId\d+$/.test(b.prop))).toBe(false);
		expect(plan.issues.join('\n')).toMatch(/sample-numbered/);
		const clean = correctCollectionBindings('HubTasksPage', samples);
		const cleanPlan = planUi(repo.root, 'HubTasksPage', domInventory(clean), {
			bindings: clean,
			states: collectionsStates()
		});
		expect(cleanPlan.issues).toEqual([]);
		expect(cleanPlan.bindings.map((b) => b.prop)).toContain('tasks');
	});
});

test('every spec collection row is proved by the real Hub typed catalogue', () => {
	const typed = typedCatalogue(repoRoot);
	expect(typed).not.toBeNull();
	if (!typed || 'error' in typed) throw new Error('typed catalogue unresolved');
	const targets = [
		'HubTasksPage',
		'HubProjectsPage',
		'HubPlansPage',
		'HubAgentsPage',
		'HubScheduledPage',
		'HubVaultPage',
		'HubProjectDetailPage'
	];
	for (const target of targets) {
		const rows = correctCollectionBindings(target, []);
		expect(rows.length, target).toBeGreaterThan(0);
		for (const row of rows) {
			if (row.kind === 'route') continue;
			expect(typedBindingIssue(typed.catalogue, row), `${target} ${row.prop}`).toBeNull();
		}
	}
});

test('projects plan passes the strict source validator with keyed each and count', async () => {
	await withTempRepo((repo) => {
		const bindings = [
			...correctCollectionBindings('HubProjectsPage', []),
			headingRow(),
			catalogRow(projectsCatalogComponent, 'view')
		];
		const plan = planUi(repo.root, 'HubProjectsPage', domInventory(bindings), {
			bindings,
			states: collectionsStates()
		});
		expect(plan.issues).toEqual([]);
		const pageComponent = 'packages/reports/src/built/pages/HubProjectsPage.svelte';
		expect(
			plan.bindings
				.filter((b) => b.component === pageComponent && b.kind === 'field')
				.map((b) => b.prop)
				.sort()
		).toEqual(['projects']);
		const validProjectsPage = `<script lang="ts">import type { HubProjectsPageProps } from './HubProjectsPage.types';import PageHeading from '../components/PageHeading.svelte';import ProjectCard from '../components/ProjectCard.svelte';let { projects }: HubProjectsPageProps = $props();</script><PageHeading title="Projects" /><section data-field="projects">{#each projects as project (project.id)}<ProjectCard view={project} />{/each}</section>`;
		const validProjectCard = `<script lang="ts">import type { ProjectCardProps } from './ProjectCard.types';let { view }: ProjectCardProps = $props();</script><article data-field="view"><h2>{view.name}</h2><a href={"/projects/" + encodeURIComponent(view.id)}>Open project</a></article>`;
		expect(
			verifyUi(
				plan,
				waveFiles([
					{ path: pageComponent, content: validProjectsPage },
					{ path: headingComponent, content: headingSource },
					{ path: projectsCatalogComponent, content: validProjectCard }
				])
			)
		).toEqual([]);
	});
});

test('prompt pins keyed each of all rows, scroll, counts, filters and no forms in cards', () => {
	const text = collectionsPromptText('HubTasksPage');
	for (const needle of [
		'{#each tasks as row (row.id)}',
		'overflow',
		'role="search"',
		'no form',
		'9+'
	])
		expect(text).toContain(needle);
	expect(text).not.toMatch(/slice\(0,\s*4\)/);
	expect(collectionsPromptText('HubHomePage')).toBe('');
	expect(collectionsPromptText('HubNeedsYouListPage')).toBe('');
	const states = collectionsStates().map((s) => s.name);
	for (const name of ['loading', 'empty', 'error', 'populated', 'disabled', 'offline'])
		expect(states).toContain(name);
	expect(collectionsStates().find((s) => s.name === 'populated')?.shows).toMatch(/9\+/);
});

test('passthrough targets pass through sorted and unchanged', () => {
	const rows = taskSampleRows(2).map((b) => ({
		...b,
		component: 'packages/reports/src/built/pages/HubHomePage.svelte'
	}));
	const corrected = correctCollectionBindings('HubHomePage', rows);
	expect([...corrected.map((b) => b.prop)].sort()).toEqual(rows.map((b) => b.prop).sort());
	expect(corrected[0].kind).toBe('route');
	expect(collectionsCommandIssues('HubHomePage', rows)).toEqual([]);
});
test('Hub collections use dedicated reads and local UI controls without sample factories', () => {
	for (const [target, factory, endpoint] of [
		['Projects', 'ListProjects', 'projects'],
		['Plans', 'ReadPlans', 'plans'],
		['Scheduled', 'ReadScheduled', 'scheduled'],
		['Agents', 'ReadAgents', 'agents'],
		['Vault', 'ReadRequests', 'vault/requests'],
		['ProjectDetail', 'ReadProject', 'projects/:projectId']
	]) {
		const rows = correctCollectionBindings('Hub' + target + 'Page', []);
		expect(rows.filter((r) => r.kind === 'field' && r.factory !== 'ui-local')).toMatchObject([
			{ factory, apiRequest: 'GET /api/' + endpoint }
		]);
		expect(rows.some((r) => r.factory.endsWith('Factory') || r.step.includes('count4'))).toBe(
			false
		);
	}
});

test('Agents opens agent chat and Scheduled filters are inputs to its own read', () => {
	const agents = correctCollectionBindings('HubAgentsPage', []);
	expect(agents.find(r=>r.prop==='openChat')).toMatchObject({
		component: 'packages/reports/src/built/components/AgentCard.svelte',
		factory:'OpenAgentChat',step:'open-agent-chat',apiRequest:'POST /api/hub-home/chat',port:'agentId'
	});
	const rows = correctCollectionBindings('HubScheduledPage', []);
	for (const prop of ['all','tracker','claude','viewWeek','viewMonth','prevRange','today','nextRange','selectRun']) {
		expect(rows.find(r=>r.prop===prop)).toMatchObject({kind:'action',factory:'ui-local',apiRequest:'local only'});
	}
	for (const prop of ['loading','loadError']) {
		expect(rows.find(r=>r.prop===prop)).toMatchObject({kind:'field',factory:'ui-local',apiRequest:'local only'});
	}
});

test('Tasks pins the catalog heading referenced by state fixtures when a sample count is discarded', () => {
	const tasks = correctCollectionBindings('HubTasksPage', []);
	const states = collectionsStates().map(state=>({...state,fixtureProps:{[headingComponent]:{title:'Tasks',groups:[]}}}));
	const plan = planUi(repoRoot,'HubTasksPage',domInventory(tasks),{bindings:tasks,states});
	expect(plan.bindings).toContainEqual(expect.objectContaining({component:headingComponent,prop:'title',factory:'ui-local'}));
});

test('Tasks row navigation uses the collection id instead of a missing openTask callback', () => {
	const route = {kind:'route' as const,prop:'openTask',component:'packages/reports/src/built/pages/HubTasksPage.svelte',
		selector:'button#pg-open-task',label:'Open task',factory:'route',step:'/tasks/:id',route:'/tasks/:id',port:'navigate',apiRequest:'local only'};
	const rows = [...correctCollectionBindings('HubTasksPage',[]),route];
	const plan = planUi(repoRoot,'HubTasksPage',domInventory(rows),{bindings:rows,states:collectionsStates()});
	expect(plan.bindings).toContainEqual(expect.objectContaining({prop:'openTask',route:'/tasks/:id'}));
});

test('only an encoded task id inside the keyed tasks loop implements the task detail route',async()=>{
	await withTempRepo(repo=>{
		const page='packages/reports/src/built/pages/HubTasksPage.svelte';
		const route={kind:'route' as const,label:'Open task',component:page,selector:'#pg-open-task',prop:'openTask',port:'navigate',factory:'route',step:'/tasks/:id',route:'/tasks/:id',apiRequest:'local only'};
		const bindings=[...correctCollectionBindings('HubTasksPage',[]),route,headingRow(),catalogRow(tasksCatalogComponent,'view')];
		const plan=planUi(repo.root,'HubTasksPage',domInventory(bindings),{bindings,states:collectionsStates()});
		const code = `<script lang="ts">import type { HubTasksPageProps } from './HubTasksPage.types';import PageHeading from '../components/PageHeading.svelte';import TaskCard from '../components/TaskCard.svelte';let { tasks, initialStatus, filterAll, filterInProgress, filterBlocked, filterDone }: HubTasksPageProps = $props();let activeFilter = $state('all');</script><PageHeading title="Tasks" /><div data-field="initialStatus">{initialStatus}</div><button type="button" data-action="filterAll" aria-pressed={activeFilter === 'all'} onclick={() => { activeFilter = 'all'; filterAll(); }}>All</button><button type="button" data-action="filterInProgress" aria-pressed={activeFilter === 'in-progress'} onclick={() => { activeFilter = 'in-progress'; filterInProgress(); }}>In progress</button><button type="button" data-action="filterBlocked" aria-pressed={activeFilter === 'blocked'} onclick={() => { activeFilter = 'blocked'; filterBlocked(); }}>Blocked</button><button type="button" data-action="filterDone" aria-pressed={activeFilter === 'done'} onclick={() => { activeFilter = 'done'; filterDone(); }}>Done</button><ul data-field="tasks">{#each tasks as row (row.id)}{#if activeFilter === 'all' || row.status === activeFilter}<li><TaskCard view={row} /><a href={"/tasks/" + encodeURIComponent(row.id)}>Open task</a></li>{/if}{/each}</ul>`;
		const check=(content:string)=>verifyUi(plan,waveFiles([{path:page,content},{path:headingComponent,content:headingSource.replaceAll('SectionHeading','PageHeading')},{path:tasksCatalogComponent,content:catalogSource.replaceAll('HubHomeProjectCard','TaskCard')}]));
		expect(check(code)).toEqual([]);
		for(const bad of ['row.url','row.id','encodeURIComponent(row.url)','other(row.id)']) expect(check(code.replace('encodeURIComponent(row.id)',bad)).length).toBeGreaterThan(0);
	});
});

test('Vault filter and review actions match artboard #pg- selectors and ProjectDetail drops apps3', () => {
	const vaultRows = correctCollectionBindings('HubVaultPage', []);
	expect(vaultRows.find((r) => r.prop === 'pending')?.selector).toBe('button#pg-pending');
	expect(vaultRows.find((r) => r.prop === 'history')?.selector).toBe('button#pg-history');
	expect(vaultRows.find((r) => r.prop === 'review')).toBeUndefined();
	const detailRows = correctCollectionBindings('HubProjectDetailPage', [
		{
			kind: 'field',
			selector: 'main .ny-head .hx-pill',
			label: 'Count 3 apps',
			component: 'packages/reports/src/built/pages/HubProjectDetailPage.svelte',
			prop: 'pillCount',
			factory: 'ReadProjectApps',
			step: 'read-project-apps',
			port: 'apps',
			apiRequest: 'local only'
		}
	]);
	expect(detailRows.some((r) => r.prop === 'pillCount')).toBe(false);
	expect(detailRows.some((r) => r.prop === 'project')).toBe(true);
	expect(detailRows.some((r) => r.prop === 'apps')).toBe(false);
	expect(detailRows.some((r) => r.prop === 'changeHistory')).toBe(false);
	const detailInv = correctCollectionInventory('HubProjectDetailPage', detailRows, [
		{ kind: 'field', selector: 'main .ny-head .hx-pill', label: 'Count 3 apps' },
		{ kind: 'route', selector: 'button#pg-open-project', label: 'Open project' },
		{ kind: 'action', selector: 'button#pg-apps-3', label: 'Apps 3' },
		{ kind: 'action', selector: 'button#pg-open', label: 'Open' }
	]);
	expect(detailInv.some((i) => i.selector === 'main .ny-head .hx-pill')).toBe(false);
	expect(detailInv.some((i) => i.selector === 'button#pg-open-project')).toBe(false);
	expect(detailInv.some((i) => i.selector === 'button#pg-apps-3')).toBe(false);
	expect(detailInv.some((i) => i.selector === 'button#pg-open')).toBe(false);
});
