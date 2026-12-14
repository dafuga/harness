import { expect, test } from 'vitest';
import { parse } from 'svelte/compiler';
import {
	checkExplorerSource,
	ensureExplorerPlanClean,
	explorerPlanIssues
} from '../src/commands/development-tooling/factory-command/uiWiringExplorerChecks';
import type { RouteParamPlan } from '../src/commands/development-tooling/factory-command/uiWiringRouteParams';

test('bad case ProjectParts 014029: catches wrong active Factories tab, bare sections, and hardcoded Harness crumb', () => {
	const badSrc = `<script lang="ts">let { overview } = $props();</script>
<main>
  <nav class="ex-crumb" aria-label="Breadcrumb">
    <a href="/projects">Projects</a>
    <a href={\`/projects/\${encodeURIComponent(overview.projectId)}\`}>Harness</a>
    <a href={\`/projects/\${encodeURIComponent(overview.projectId)}/parts\`} aria-current="page">Parts</a>
  </nav>
  <nav class="ex-tabs" aria-label="Explorer sections">
    <a href={\`/projects/\${encodeURIComponent(overview.projectId)}/parts/pages\`}>Pages</a>
    <a href={\`/projects/\${encodeURIComponent(overview.projectId)}/parts/components\`}>Components</a>
    <a class="active" aria-current="page" href={\`/projects/\${encodeURIComponent(overview.projectId)}/parts/factories\`}>Factories</a>
  </nav>
  <section id="pages"><h2>Pages</h2><p>No pages yet</p></section>
  <section id="components"><h2>Components</h2></section>
  <section id="factories"><h2>Factories</h2></section>
</main>`;
	const issues: string[] = [];
	checkExplorerSource({
		target: 'ProjectParts',
		fragment: parse(badSrc, { modern: true }).fragment,
		dynamicRoutes: new Map(),
		issues
	});
	expect(issues.some((i) => i.includes('must not mark any tab') && i.includes('Factories'))).toBe(true);
	expect(issues.some((i) => i.includes('Section "#components"') && i.includes('No components yet'))).toBe(true);
	expect(issues.some((i) => i.includes('Section "#factories"') && i.includes('No factories yet'))).toBe(true);
	expect(issues.some((i) => i.includes('hardcoded sample text ("Harness")'))).toBe(true);
});

test('good ProjectParts source: no active tab, all 3 empty sentences, dynamic projectName crumb', () => {
	const goodSrc = `<script lang="ts">let { overview } = $props();</script>
<main>
  <nav class="ex-crumb" aria-label="Breadcrumb">
    <a href="/projects">Projects</a>
    <a href={\`/projects/\${encodeURIComponent(overview.projectId)}\`}>{overview?.projectName || 'Project'}</a>
    <a href={\`/projects/\${encodeURIComponent(overview.projectId)}/parts\`} aria-current="page">Parts</a>
  </nav>
  <nav class="ex-tabs" aria-label="Explorer sections">
    <a href={\`/projects/\${encodeURIComponent(overview.projectId)}/parts/pages\`}>Pages</a>
    <a href={\`/projects/\${encodeURIComponent(overview.projectId)}/parts/components\`}>Components</a>
    <a href={\`/projects/\${encodeURIComponent(overview.projectId)}/parts/factories\`}>Factories</a>
  </nav>
  <section id="pages"><h2>Pages</h2><p>No pages yet</p></section>
  <section id="components"><h2>Components</h2><p>No components yet</p></section>
  <section id="factories"><h2>Factories</h2><p>No factories yet</p></section>
</main>`;
	const issues: string[] = [];
	checkExplorerSource({
		target: 'ProjectParts',
		fragment: parse(goodSrc, { modern: true }).fragment,
		dynamicRoutes: new Map(),
		issues
	});
	expect(issues).toEqual([]);
});

test('plan check catches wrong active tab, missing populated kinds, and Harness/Card crumb labels; ensureExplorerPlanClean fixes all 3', () => {
	const badPlan: RouteParamPlan & { design: Array<{ viewport: string; html: string; css: string }> } = {
		target: 'ProjectParts',
		kind: 'page',
		bindings: [
			{ kind: 'route', selector: 'nav.ex-crumb a:nth-of-type(2)', label: 'Harness', component: 'src/pages/ProjectParts.svelte', prop: 'harness', factory: 'route', step: '/projects/:id', port: 'navigate', route: '/projects/:id' },
			{ kind: 'field', selector: 'section#pages, section#components, section#factories', label: 'overview', component: 'src/pages/ProjectParts.svelte', prop: 'overview', factory: 'ReadPartsOverview', step: 'read-parts-overview', port: 'overview' }
		],
		states: [
			{ name: 'populated', fixtureProps: { 'src/pages/ProjectParts.svelte': { overview: { schema: 1, projectId: 'p1', commit: 'abc', status: 'ready', counts: { pages: 1, components: 0, factories: 0, changed: 1, planned: 1, withPlan: 1 }, changedParts: [{ id: 'p1', title: 'Home', kind: 'page', category: 'pages' }] } } } },
			{ name: 'empty', shows: 'No parts yet', fixtureProps: { 'src/pages/ProjectParts.svelte': { overview: { schema: 1, projectId: 'p1', commit: 'abc', status: 'empty', counts: { pages: 0, components: 0, factories: 0, changed: 0, planned: 0, withPlan: 0 }, changedParts: [] } } } }
		],
		design: [{ viewport: 'desktop', html: `<nav class='ex-tabs'><a href='#factories' class='active' aria-current='page'>Factories</a></nav>`, css: '' }]
	};

	const before = explorerPlanIssues(badPlan);
	expect(before.some((i) => i.includes('hardcoded sample label "Harness"'))).toBe(true);
	expect(before.some((i) => i.includes('must not mark any tab active'))).toBe(true);
	expect(before.some((i) => i.includes('at least 2 "component" items'))).toBe(true);
	expect(before.some((i) => i.includes('at least 2 "factory" items'))).toBe(true);

	const { plan: cleaned, changed } = ensureExplorerPlanClean(badPlan);
	expect(changed).toBe(true);
	expect(explorerPlanIssues(cleaned)).toEqual([]);
});
