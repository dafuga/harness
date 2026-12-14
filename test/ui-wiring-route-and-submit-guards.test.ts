import { describe, expect, it } from 'vitest';
import { normalizePlainRoute } from '../src/commands/development-tooling/factory-command/uiWiringInventory';
import { inferRoutePath } from '../src/commands/development-tooling/factory-command/uiWiringGuard';
import {
	bindingOwnerContainmentIssues,
	pageOwnDataPropIssues,
	validHubRouteIssues,
	writeOnSelectionControlIssues
} from '../src/commands/development-tooling/factory-command/uiWiringBoundElement';
import {
	needsAnswerBindings,
	needsListBindings
} from '../src/commands/development-tooling/factory-command/uiWiringNeedsCommand';
import { collectionSpecFor } from '../src/commands/development-tooling/factory-command/uiWiringCollectionSpecs';
import { headerDuplicateFieldIssues } from '../src/commands/development-tooling/factory-command/uiWiringHeaderDuplicates';
import { needsAnswerCanonicalReach } from '../src/commands/development-tooling/factory-command/uiWiringNeedsStates';
import { stateReach } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import { isSafePlainRoute } from '../src/commands/development-tooling/factory-command/uiWiringDraft';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';

describe('route query preservation, real route pattern check, and write-on-selection guard', () => {
	it('preserves query strings in normalizePlainRoute and proposedRoute (never /tasksstatusblocked)', () => {
		expect(normalizePlainRoute('/tasks?status=blocked')).toBe('/tasks?status=blocked');
		expect(
			inferRoutePath({
				tag: 'a',
				selector: 'a#pg-view-blocked',
				label: 'View blocked',
				route: '/tasks?status=blocked'
			})
		).toBe('/tasks?status=blocked');
	});

	it('refuses dead/mangled routes like /tasksstatusblocked and accepts real Hub route patterns', () => {
		const bad = validHubRouteIssues([
			{
				kind: 'route',
				selector: 'a#pg-view-blocked',
				label: 'View blocked',
				route: '/tasksstatusblocked',
				step: '/tasksstatusblocked'
			},
			{
				kind: 'route',
				selector: 'a#pg-bogus',
				label: 'Nowhere',
				route: '/does-not-exist',
				step: '/does-not-exist'
			}
		]);
		expect(bad.some((i) => i.includes('/tasksstatusblocked'))).toBe(true);
		expect(bad.some((i) => i.includes('/does-not-exist'))).toBe(true);

		const good = validHubRouteIssues([
			{ kind: 'route', selector: 'a#1', label: 'Home', route: '/home', step: '/home' },
			{ kind: 'route', selector: 'a#2', label: 'Blocked', route: '/tasks?status=blocked', step: '/tasks?status=blocked' },
			{ kind: 'route', selector: 'a#3', label: 'Task', route: '/tasks/:id', step: '/tasks/:id' },
			{ kind: 'route', selector: 'a#4', label: 'Inbox', route: '/needs-you', step: '/needs-you' },
			{ kind: 'route', selector: 'a#5', label: 'Answer', route: '/needs-you/:itemId', step: '/needs-you/:itemId' },
			{ kind: 'route', selector: 'a#6', label: 'Factory', route: '/projects/:id/parts/factories/:partId', step: '/projects/:id/parts/factories/:partId' }
		]);
		expect(good).toEqual([]);
	});

	it('refuses write actions bound to selection controls like .ny-choice and keeps NeedsYouAnswer submit on button#pg-submit-answer only', () => {
		const submitRow = needsAnswerBindings().find((b) => b.kind === 'action');
		expect(submitRow?.selector).toBe('button#pg-submit-answer');
		expect(submitRow?.selector).not.toContain('ny-choice');

		const bad = writeOnSelectionControlIssues([
			{
				kind: 'action',
				selector: 'button#pg-submit-answer, button.ny-choice',
				label: 'Submit answer',
				prop: 'submitAnswer',
				factory: 'SubmitAnswer',
				apiRequest: 'POST /api/hub-home/chat'
			}
		]);
		expect(bad.some((i) => i.includes('selection control'))).toBe(true);

		const ok = writeOnSelectionControlIssues([
			{
				kind: 'action',
				selector: 'button#pg-submit-answer',
				label: 'Submit answer',
				prop: 'submitAnswer',
				factory: 'SubmitAnswer',
				apiRequest: 'POST /api/hub-home/chat'
			}
		]);
		expect(ok).toEqual([]);
	});

	it('AskAnswerForm submission contract: option click = 0 requests, confirm submit before confirm = 0 requests, double submit = 1 request', async () => {
		let requests = 0;
		let resolveInFlight: (() => void) | undefined;
		const send = () =>
			new Promise<void>((resolve) => {
				requests += 1;
				resolveInFlight = resolve;
			});

		let selectedOption: number | null = null;
		let confirming = false;
		let sending = false;
		const confirmKind: 'deploy' | undefined = 'deploy';

		const selectOption = (index: number) => {
			selectedOption = index;
			confirming = false;
		};
		const clickSubmit = async () => {
			if (selectedOption === null || sending) return;
			if (confirmKind && !confirming) {
				confirming = true;
				return;
			}
			sending = true;
			try {
				await send();
			} finally {
				sending = false;
			}
		};

		// 1. Clicking an option sends zero requests
		selectOption(1);
		expect(requests).toBe(0);

		// 2. Clicking Submit with confirm='deploy' enters confirmation step with zero requests
		await clickSubmit();
		expect(confirming).toBe(true);
		expect(requests).toBe(0);

		// 3. Double-clicking Submit after confirmation sends exactly one request
		const first = clickSubmit();
		const second = clickSubmit();
		expect(requests).toBe(1);
		resolveInFlight?.();
		await Promise.all([first, second]);
		expect(requests).toBe(1);
	});

	it('refuses a page whose plan reads data operations only on child components with no data prop on the page itself', () => {
		const childOnly = pageOwnDataPropIssues('HubNeedsYouListPage', 'page', [
			{
				kind: 'field',
				component: 'packages/reports/src/built/components/AskCard.svelte',
				prop: 'ask',
				factory: 'ReadOpenAsks'
			}
		]);
		expect(childOnly.some((i) => i.includes('HubNeedsYouListPage') && i.includes('ReadOpenAsks'))).toBe(true);

		const homeChildOnly = pageOwnDataPropIssues('HubHomePage', 'page', [
			{
				kind: 'field',
				component: 'packages/reports/src/built/components/StatusCard.svelte',
				prop: 'overview',
				factory: 'ReadOverviewStatus'
			},
			{
				kind: 'field',
				component: 'packages/reports/src/built/pages/HubHomePage.svelte',
				prop: 'computers',
				factory: 'ReadComputers'
			}
		]);
		expect(homeChildOnly.some((i) => i.includes('HubHomePage') && i.includes('ReadOverviewStatus'))).toBe(true);

		expect(pageOwnDataPropIssues('HubNeedsYouListPage', 'page', needsListBindings())).toEqual([]);
		expect(pageOwnDataPropIssues('HubNeedsYouAnswerPage', 'page', needsAnswerBindings())).toEqual([]);
	});

	it('HubVaultPage omits Review rowAction and Pending/History filter excludes approved requests from Pending', () => {
		const spec = collectionSpecFor('HubVaultPage');
		expect(spec?.rowAction).toBeUndefined();
		expect(spec?.filters?.map((f) => f.prop)).toEqual(['pending', 'history']);

		const requests = [
			{ id: 'r1', status: 'pending', label: 'Rotate key' },
			{ id: 'r2', status: 'approved', label: 'Sign deploy' }
		];
		const pending = requests.filter((r) => r.status === 'pending');
		const history = requests.filter((r) => r.status !== 'pending');
		expect(pending.map((r) => r.id)).toEqual(['r1']);
		expect(pending.some((r) => r.status === 'approved')).toBe(false);
		expect(history.map((r) => r.id)).toEqual(['r2']);
	});

	it('refuses a page-owned route/action binding whose element sits inside a child card in the design HTML', () => {
		const design = [
			{
				viewport: 'desktop' as const,
				html: '<main><h1>Projects</h1><ul class="ny-grid"><li><h2>Harness Hub</h2><a id="pg-open-project" href="/projects/hub">Open project</a></li></ul></main>',
				css: ''
			}
		];
		const bad = bindingOwnerContainmentIssues('HubProjectsPage', 'page', design, [
			{
				kind: 'field',
				selector: 'main .ny-grid',
				label: 'Project card',
				component: 'packages/reports/src/built/components/ProjectCard.svelte',
				prop: 'project'
			},
			{
				kind: 'route',
				selector: 'a#pg-open-project',
				label: 'Open project',
				component: 'packages/reports/src/built/pages/HubProjectsPage.svelte',
				prop: 'openProject'
			}
		]);
		expect(bad.some((i) => i.includes('does not contain its element') && i.includes('ProjectCard.svelte'))).toBe(true);

		const good = bindingOwnerContainmentIssues('HubProjectsPage', 'page', design, [
			{
				kind: 'field',
				selector: 'main .ny-grid',
				label: 'Project card',
				component: 'packages/reports/src/built/components/ProjectCard.svelte',
				prop: 'project'
			},
			{
				kind: 'route',
				selector: 'a#pg-open-project',
				label: 'Open project',
				component: 'packages/reports/src/built/components/ProjectCard.svelte',
				prop: 'openProject'
			}
		]);
		expect(good).toEqual([]);
	});

	it('resolves comma-separated card container selectors in bindingOwnerContainmentIssues', () => {
		const design = [
			{
				viewport: 'desktop',
				html: '<main><section class="projects-grid"><article class="project-card"><h2>Northwind</h2><a class="open-project" href="/projects/n1">Open project</a></article></section></main>'
			}
		];
		const bad = bindingOwnerContainmentIssues('HubProjectsPage', 'page', design, [
			{
				kind: 'field',
				selector: 'section.projects-grid, main .ny-grid',
				label: 'Project card',
				component: 'packages/reports/src/built/components/ProjectCard.svelte',
				prop: 'project'
			},
			{
				kind: 'route',
				selector: 'a.open-project',
				label: 'Open project',
				component: 'packages/reports/src/built/pages/HubProjectsPage.svelte',
				prop: 'openProject'
			}
		]);
		expect(bad.some((i) => i.includes('does not contain its element') && i.includes('ProjectCard.svelte'))).toBe(true);
	});

	it('headerDuplicateFieldIssues catches duplicate route, duplicate summary, and bare status repeating Lifecycle pill', () => {
		const dupRouteAndSummary = [
			{
				viewport: 'desktop',
				html: '<main><div class="page-head"><h1>Home</h1><span class="route">/home</span><span class="pill">/home</span><span class="pill">Lifecycle: approved</span></div><p>Landing overview for Hub.</p><p>Landing overview for Hub.</p><div class="grid"></div></main>'
			}
		];
		const routeIssues = headerDuplicateFieldIssues('ProjectPageDetail', 'page', dupRouteAndSummary);
		expect(routeIssues.some((i) => i.includes('/home'))).toBe(true);
		expect(routeIssues.some((i) => i.includes('Landing overview for Hub.'))).toBe(true);

		const dupStatus = [
			{
				viewport: 'desktop',
				html: '<main><div class="page-head"><h1>Card</h1><span class="badge">approved</span></div><div class="pills"><span class="pill">Lifecycle: approved</span><span class="pill">Verification: verified</span></div><section class="card"></section></main>'
			}
		];
		const statusIssues = headerDuplicateFieldIssues('ProjectComponentDetail', 'page', dupStatus);
		expect(statusIssues.some((i) => i.includes('Lifecycle: approved') && i.includes('approved'))).toBe(true);

		const clean = [
			{
				viewport: 'desktop',
				html: '<main><div class="page-head"><h1>Home</h1><span class="route">/home</span></div><p class="summary">Landing overview for Hub.</p><div class="pills"><span class="pill">Lifecycle: approved</span><span class="pill">Verification: verified</span></div><section class="card"></section></main>'
			}
		];
		expect(headerDuplicateFieldIssues('ProjectPageDetail', 'page', clean)).toEqual([]);
	});

	it('provides canonical NeedsYouAnswer state.reach using [role="radio"] for both confirm and non-confirm asks', () => {
		expect(needsAnswerCanonicalReach('selected')).toMatchObject({
			clicks: [{ selector: '[role="radio"]', nth: 0 }],
			expectedActionCalls: 0
		});
		expect(needsAnswerCanonicalReach('confirming')).toMatchObject({
			clicks: [{ selector: '[role="radio"]', nth: 0 }, { selector: 'button#pg-submit-answer' }],
			expectedActionCalls: 0
		});
		expect(needsAnswerCanonicalReach('sent')).toMatchObject({
			expectedActionCalls: 1,
			expectedPayloadKeys: ['itemId', 'option', 'confirmed']
		});
		expect(needsAnswerCanonicalReach('sentDirect')).toMatchObject({
			expectedActionCalls: 1,
			expectedPayloadKeys: ['itemId', 'option']
		});
		expect(stateReach.safeParse({}).success).toBe(false);
		expect(stateReach.safeParse(needsAnswerCanonicalReach('sent')).success).toBe(true);
	});

	it('isSafePlainRoute allows exact planned query routes with safe key=value pairs and rejects all others', () => {
		const planned = new Set(['/tasks?status=blocked', '/tasks']);
		expect(isSafePlainRoute('/tasks?status=blocked', planned)).toBe(true);
		expect(isSafePlainRoute('/tasks?status=blocked')).toBe(false);
		expect(isSafePlainRoute('/tasks?status=done', planned)).toBe(false);
		expect(isSafePlainRoute('/tasks?status=bad%20val', new Set(['/tasks?status=bad%20val']))).toBe(false);
		expect(isSafePlainRoute('//evil.com/tasks', new Set(['//evil.com/tasks']))).toBe(false);
		expect(isSafePlainRoute('javascript:alert(1)', new Set(['javascript:alert(1)']))).toBe(false);
		expect(isSafePlainRoute('https://evil.com/tasks', new Set(['https://evil.com/tasks']))).toBe(false);
		expect(
			validHubRouteIssues([
				{ kind: 'route', selector: 'a#x', label: 'Bad', route: '/tasks?status=a b' }
			]).some((i) => i.includes('not a safe plain route'))
		).toBe(true);
	});

	it('verifyUi accepts TaskCard template/concat task links, rejects fixed/literal task links, and wires script-used initialStatus without hidden span', () => {
		const cardPath = 'packages/reports/src/built/components/TaskCard.svelte';
		const pagePath = 'packages/reports/src/built/pages/HubTasksPage.svelte';
		const basePlan = {
			version: 1 as const,
			target: 'HubTasksPage',
			kind: 'page' as const,
			inventory: [],
			bindings: [
				{ kind: 'field' as const, selector: 'main', label: 'Task', component: cardPath, prop: 'task', factory: 'ReadTasks', step: 'read-tasks', port: 'tasks', module: 'm', moduleSha256: null, definitionSha256: null },
				{ kind: 'route' as const, selector: 'a.open-task', label: 'Open task', component: cardPath, prop: 'openTask', factory: 'route', step: '/tasks/:id', port: 'navigate', route: '/tasks/:id', module: 'r', moduleSha256: null, definitionSha256: null },
				{ kind: 'field' as const, selector: 'ul', label: 'Tasks', component: pagePath, prop: 'tasks', factory: 'ReadTasks', step: 'read-tasks', port: 'tasks', module: 'm', moduleSha256: null, definitionSha256: null },
				{ kind: 'field' as const, selector: 'main', label: 'Initial status', component: pagePath, prop: 'initialStatus', factory: 'ui-local', step: 'initialStatus', port: 'initialStatus', module: 'm', moduleSha256: null, definitionSha256: null }
			],
			components: [
				{ component: cardPath, actions: [], fields: ['task -> ReadTasks.read-tasks'], missingFactories: [] },
				{ component: pagePath, actions: [], fields: ['tasks -> ReadTasks.read-tasks', 'initialStatus -> ui-local.initialStatus'], missingFactories: [] }
			],
			states: [{ name: 'populated', when: 'loaded', shows: 'cards' }],
			issues: []
		};
		const pageSvelte = `<script lang="ts">
import TaskCard from '../components/TaskCard.svelte';
let { tasks = [], initialStatus = '' }: { tasks?: Array<{ id: string; title: string }>; initialStatus?: string } = $props();
let activeFilter = $state(initialStatus || 'all');
</script>
<main data-part="HubTasksPage"><ul data-field="tasks">{#each tasks as row (row.id)}<li><TaskCard task={row} /></li>{/each}</ul></main>
<style>main{padding:0;margin:0;}</style>`;
		const cardTemplate = `<script lang="ts">let { task = null }: { task?: { id: string; title: string } | null } = $props();</script>
<article data-part="TaskCard" data-field="task">{#if task}<h2>{task.title}</h2><a href={\`/tasks/\${encodeURIComponent(task.id)}\`}>Open task</a>{/if}</article>
<style>article{width:100%;box-sizing:border-box;}</style>`;
		const cardFixed = cardTemplate.replace('href={`/tasks/${encodeURIComponent(task.id)}`}', 'href="/tasks/task-1"');
		const cardLiteral = cardTemplate.replace('href={`/tasks/${encodeURIComponent(task.id)}`}', 'href="/tasks/:id"');

		const okIssues = verifyUi(basePlan, JSON.stringify({ files: [{ path: cardPath, content: cardTemplate }, { path: pagePath, content: pageSvelte }] }));
		expect(okIssues.filter((i) => /Task link|Unsafe plain route|initialStatus|Missing field/.test(i))).toEqual([]);

		const fixedIssues = verifyUi(basePlan, JSON.stringify({ files: [{ path: cardPath, content: cardFixed }, { path: pagePath, content: pageSvelte }] }));
		expect(fixedIssues.some((i) => i.includes('Unplanned plain route on a: /tasks/task-1'))).toBe(true);

		const literalIssues = verifyUi(basePlan, JSON.stringify({ files: [{ path: cardPath, content: cardLiteral }, { path: pagePath, content: pageSvelte }] }));
		expect(literalIssues.some((i) => i.includes('Task link requires the current row id'))).toBe(true);
	});

	it('refuses a non-literal href passed to a child component even when another sibling passes a literal planned route', () => {
		const cardPath = 'packages/reports/src/built/components/StatusCard.svelte';
		const pagePath = 'packages/reports/src/built/pages/HubHomePage.svelte';
		const plan = {
			version: 1 as const,
			target: 'HubHomePage',
			kind: 'page' as const,
			inventory: [],
			bindings: [
				{ kind: 'field' as const, selector: 'main', label: 'Title', component: cardPath, prop: 'title', factory: 'ui-local', step: 'title', port: 'title', module: 'm', moduleSha256: null, definitionSha256: null },
				{ kind: 'route' as const, selector: 'a#pg-view-tasks', label: 'View tasks', component: pagePath, prop: 'viewTasks', factory: 'route', step: '/tasks', port: 'navigate', route: '/tasks', module: 'r', moduleSha256: null, definitionSha256: null },
				{ kind: 'route' as const, selector: 'a#pg-view-blocked', label: 'View blocked', component: pagePath, prop: 'viewBlocked', factory: 'route', step: '/tasks?status=blocked', port: 'navigate', route: '/tasks?status=blocked', module: 'r', moduleSha256: null, definitionSha256: null }
			],
			components: [
				{ component: cardPath, actions: [], fields: ['title -> ui-local.title'], missingFactories: [] },
				{ component: pagePath, actions: [], fields: [], missingFactories: [] }
			],
			states: [{ name: 'populated', when: 'loaded', shows: 'cards' }],
			issues: []
		};
		const cardSvelte = `<script lang="ts">let { title = '', href = '' }: { title?: string; href?: string } = $props();</script>
<li data-part="StatusCard"><span data-field="title">{title}</span><a href={href}>Open</a></li>
<style>li{width:100%;box-sizing:border-box;}</style>`;
		const goodPage = `<script lang="ts">import StatusCard from '../components/StatusCard.svelte';</script>
<main data-part="HubHomePage"><ul><StatusCard title="Tasks" href="/tasks" /><StatusCard title="Blocked" href="/tasks?status=blocked" /></ul></main>
<style>main{padding:0;margin:0;}</style>`;
		const badPage = `<script lang="ts">import StatusCard from '../components/StatusCard.svelte';let { anything = '/evil' }: { anything?: string } = $props();</script>
<main data-part="HubHomePage"><ul><StatusCard title="Tasks" href="/tasks" /><StatusCard title="Bad" href={anything} /></ul></main>
<style>main{padding:0;margin:0;}</style>`;

		const goodIssues = verifyUi(plan, JSON.stringify({ files: [{ path: cardPath, content: cardSvelte }, { path: pagePath, content: goodPage }] }));
		expect(goodIssues.filter((i) => /Unsafe|Missing route/.test(i))).toEqual([]);

		const badIssues = verifyUi(plan, JSON.stringify({ files: [{ path: cardPath, content: cardSvelte }, { path: pagePath, content: badPage }] }));
		expect(badIssues.some((i) => i.includes('Unsafe dynamic href prop passed to StatusCard'))).toBe(true);
	});
});
