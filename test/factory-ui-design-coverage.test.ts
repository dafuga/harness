import { expect, test } from 'vitest';
import { designCoverageIssues, type CoverageBinding } from '../src/commands/development-tooling/factory-command/uiWiringDesignCoverage';
import { planUi } from '../src/commands/development-tooling/factory-command/uiWiringPlan';

const vp = (html: string) => [{ viewport: 'desktop' as const, html, css: '' }];

test('flags unbound tabs, breadcrumbs, buttons, and multi-section blocks', () => {
	const html = `<main>
		<nav class="crumbs"><a href="#projects">Projects</a><a href="#parts">Parts</a></nav>
		<nav class="tabs"><a href="#pages">Pages</a><a href="#components">Components</a><a href="#factories" class="active">Factories</a></nav>
		<button id="refresh">Refresh</button>
		<section id="pages"><h2>Pages</h2></section>
		<section id="components"><h2>Components</h2></section>
		<section id="factories"><h2>Factories</h2></section>
	</main>`;
	const bindings: CoverageBinding[] = [
		{ kind: 'route', selector: 'a.active', label: 'Factories', component: 'src/pages/ProjectParts.svelte', prop: 'factories' },
		{ kind: 'field', selector: 'section#pages', label: 'Pages', component: 'src/pages/ProjectParts.svelte', prop: 'pages' }
	];
	const issues = designCoverageIssues('ProjectParts', 'page', vp(html), bindings);
	expect(issues.some((i) => i.includes('<a> "Projects"'))).toBe(true);
	expect(issues.some((i) => i.includes('<a> "Pages"'))).toBe(true);
	expect(issues.some((i) => i.includes('<a> "Components"'))).toBe(true);
	expect(issues.some((i) => i.includes('<button> "Refresh"'))).toBe(true);
	expect(issues.some((i) => i.includes('<section> "Components"'))).toBe(true);
	expect(issues.some((i) => i.includes('<section> "Factories"'))).toBe(true);
	expect(issues.some((i) => i.includes('<section> "Pages"'))).toBe(false);
});

test('passes when every link, button, and section is bound or marked data-static', () => {
	const html = `<main>
		<nav class="crumbs"><a href="/projects">Projects</a><a href="/projects/1/parts" data-static>Parts</a></nav>
		<nav class="tabs"><a href="/projects/1/parts/pages">Pages</a><a href="/projects/1/parts/components">Components</a></nav>
		<section id="pages"><h2>Pages</h2><a class="card" href="/p/1">Home</a><a class="card" href="/p/2">Tasks</a></section>
		<section id="components" data-wiring="static"><h2>Components</h2></section>
	</main>`;
	const bindings: CoverageBinding[] = [
		{ kind: 'route', selector: 'a[href="/projects"]', label: 'Projects', component: 'src/pages/ProjectParts.svelte', prop: 'projects' },
		{ kind: 'route', selector: 'a[href="/projects/1/parts/pages"]', label: 'Pages', component: 'src/pages/ProjectParts.svelte', prop: 'pagesTab' },
		{ kind: 'route', selector: 'a[href="/projects/1/parts/components"]', label: 'Components', component: 'src/pages/ProjectParts.svelte', prop: 'componentsTab' },
		{ kind: 'route', selector: 'a.card', label: 'Open page', component: 'src/pages/ProjectParts.svelte', prop: 'openPage' },
		{ kind: 'field', selector: 'section#pages', label: 'Pages', component: 'src/pages/ProjectParts.svelte', prop: 'pages' }
	];
	expect(designCoverageIssues('ProjectParts', 'page', vp(html), bindings)).toEqual([]);
});

test('allows single-section pages like Reminders and Projects with repeating card links', () => {
	const html = `<main>
		<h1>Projects</h1>
		<section class="projects-grid">
			<a class="open-project" href="/projects/1">Open project</a>
			<a class="open-project" href="/projects/2">Open project</a>
		</section>
	</main>`;
	const bindings: CoverageBinding[] = [
		{ kind: 'route', selector: 'a.open-project', label: 'Open project', component: 'packages/reports/src/built/pages/HubProjectsPage.svelte', prop: 'openProject' },
		{ kind: 'field', selector: 'ul.ny-grid', label: 'Projects', component: 'packages/reports/src/built/pages/HubProjectsPage.svelte', prop: 'projects' }
	];
	expect(designCoverageIssues('HubProjectsPage', 'page', vp(html), bindings)).toEqual([]);
});

test('skips component targets', () => {
	const html = `<header><a href="/home">Home</a><button>Menu</button></header>`;
	expect(designCoverageIssues('HubPagesShell', 'component', vp(html), [])).toEqual([]);
});

test('refuses phantom bindings absent from design HTML and ui-local title on detail pages', () => {
	const html = `<main><a id="pg-projects" href="/projects">Projects</a><h1>Harbor Console</h1><section class="card"></section></main>`;
	const bindings: CoverageBinding[] = [
		{ kind: 'route', selector: 'a#pg-projects', label: 'Projects', component: 'packages/reports/src/built/pages/HubProjectDetailPage.svelte', prop: 'projects', factory: 'route' },
		{ kind: 'field', selector: 'main .ny-project', label: 'Project', component: 'packages/reports/src/built/pages/HubProjectDetailPage.svelte', prop: 'project', factory: 'ReadProject' },
		{ kind: 'field', selector: 'main h1, h1#ny-title, h1', label: 'PageHeading', component: 'packages/reports/src/built/components/PageHeading.svelte', prop: 'title', factory: 'ui-local' },
		{ kind: 'action', selector: 'button#pg-change-history', label: 'Change history', component: 'packages/reports/src/built/pages/HubProjectDetailPage.svelte', prop: 'changeHistory', factory: 'ui-local' }
	];
	const issues = designCoverageIssues('HubProjectDetailPage', 'page', vp(html), bindings);
	expect(issues.some((i) => i.includes('Phantom binding action "button#pg-change-history"'))).toBe(true);
	expect(issues.some((i) => i.includes('Detail page HubProjectDetailPage PageHeading.title'))).toBe(true);
});

test('HubProjectDetailPage omits phantom changeHistory and binds PageHeading.title to ReadProject', () => {
	const plan = planUi(
		process.cwd(),
		'HubProjectDetailPage',
		{ domElements: [], artboardDataFields: [{ selector: 'main .ny-project', field: 'project', label: 'Project' }] },
		{
			bindings: [
				{ kind: 'field', selector: 'main .ny-project', label: 'Project', component: 'packages/reports/src/built/pages/HubProjectDetailPage.svelte', prop: 'project', factory: 'ReadProject', step: 'read-project', port: 'project', apiRequest: 'GET /api/projects/:projectId' },
				{ kind: 'field', selector: 'main h1, h1#ny-title, h1', label: 'Title', component: 'packages/reports/src/built/components/PageHeading.svelte', prop: 'title', factory: 'ui-local', step: 'title', port: 'title', apiRequest: 'local only' }
			],
			states: [
				{ name: 'populated', when: 'Loaded', shows: 'Project', fixtureProps: { 'packages/reports/src/built/pages/HubProjectDetailPage.svelte': { project: { id: 'p1', name: 'Harbor Console' } }, 'packages/reports/src/built/components/PageHeading.svelte': { title: 'Harbor Console' } } }
			]
		}
	);
	expect(plan.bindings.some((b) => b.selector.includes('pg-change-history'))).toBe(false);
	const titleBinding = plan.bindings.find((b) => b.component.endsWith('PageHeading.svelte') && b.prop === 'title');
	expect(titleBinding?.factory).toBe('ReadProject');
	expect(titleBinding?.apiRequest).toBe('GET /api/projects/:projectId');
});
