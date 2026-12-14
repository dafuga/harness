import { expect, test } from 'vitest';
import {
	ensureRouteParamBindings,
	missingRouteParamIssues,
	type RouteParamPlan
} from '../src/commands/development-tooling/factory-command/uiWiringRouteParams';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import type { z } from 'zod';
import type { wiring } from '../src/commands/development-tooling/factory-command/uiWiringPlan';

function explorerPlan(pageName: string, dataProp: string, route: string): RouteParamPlan {
	const comp = `src/pages/${pageName}.svelte`;
	return {
		target: pageName,
		kind: 'page',
		bindings: [
			{
				kind: 'field',
				selector: 'main',
				label: dataProp,
				component: comp,
				prop: dataProp,
				factory: dataProp === 'part' ? 'ReadPartDetail' : 'ReadPartsList',
				step: dataProp === 'part' ? 'read-part-detail' : 'read-parts-list',
				port: dataProp === 'part' ? 'part' : 'parts',
				apiRequest: 'GET /api/projects/:projectId/parts/pages'
			},
			{
				kind: 'route',
				selector: 'nav.ex-crumb a:nth-of-type(2)',
				label: 'Harness',
				component: comp,
				prop: 'harness',
				factory: 'route',
				step: route,
				port: 'navigate',
				route,
				apiRequest: 'local only'
			}
		],
		components: [{ component: comp, actions: [], fields: [`${dataProp} -> ReadPartsList.read-parts-list`], missingFactories: [] }],
		states: [
			{ name: 'populated', fixtureProps: { [comp]: { [dataProp]: [] } } },
			{ name: 'empty', fixtureProps: { [comp]: { [dataProp]: [] } } },
			{ name: 'loading', notApplicable: 'owned by the preview route' }
		]
	};
}

test('six Explorer pages fail missingRouteParamIssues before, pass with projectId in populated+empty after', () => {
	const cases: Array<[string, string, string]> = [
		['ProjectPages', 'parts2', '/projects/:id/parts/pages/:partid'],
		['ProjectComponents', 'parts2', '/projects/:id/parts/components/:partid'],
		['ProjectFactories', 'parts2', '/projects/:id/parts/factories/:partid'],
		['ProjectPageDetail', 'part', '/projects/:id/parts/pages'],
		['ProjectComponentDetail', 'part', '/projects/:id/parts/components'],
		['ProjectFactoryDetail', 'part', '/projects/:id/parts/factories']
	];
	for (const [name, prop, route] of cases) {
		const before = explorerPlan(name, prop, route);
		expect(missingRouteParamIssues(before).some((i) => i.includes('has no source')), name).toBe(true);
		const { plan: after, changed } = ensureRouteParamBindings(before);
		expect(changed, name).toBe(true);
		expect(missingRouteParamIssues(after), name).toEqual([]);
		expect(after.bindings.some((b) => b.prop === 'projectId' && b.step === 'route-param')).toBe(true);
		const comp = `src/pages/${name}.svelte`;
		for (const stateName of ['populated', 'empty']) {
			const st = after.states.find((s) => s.name === stateName) as { fixtureProps: Record<string, Record<string, unknown>> };
			expect(typeof st.fixtureProps[comp].projectId).toBe('string');
		}
	}
});

test('Projects, ProjectDetail, and ProjectParts already have a project id source and stay unchanged', () => {
	const unchangedCases: Array<[string, string, string]> = [
		['HubProjectsPage', 'projects', '/projects/:id'],
		['HubProjectDetailPage', 'project', '/projects/:id/parts'],
		['ProjectParts', 'overview', '/projects/:id/parts/pages']
	];
	for (const [name, prop, route] of unchangedCases) {
		const plan = explorerPlan(name, prop, route);
		expect(missingRouteParamIssues(plan), name).toEqual([]);
		const { changed } = ensureRouteParamBindings(plan);
		expect(changed, name).toBe(false);
	}
});

test('link rule accepts encodeURIComponent(projectId) in /projects/:id and refuses encodeURIComponent(row.id) in project position', () => {
	const path = 'src/pages/CustomExplorerPages.svelte';
	const plan: z.infer<typeof wiring> = {
		version: 1,
		target: 'CustomExplorerPages',
		kind: 'page',
		inventory: [],
		bindings: [
			{ kind: 'field', selector: 'main', label: 'Project ID', component: path, prop: 'projectId', factory: 'route', step: 'route-param', port: 'projectId', apiRequest: 'local only', module: 'route-param', moduleSha256: null, definitionSha256: null },
			{ kind: 'field', selector: 'main ul', label: 'parts', component: path, prop: 'parts', factory: 'ReadPartsList', step: 'read-parts-list', port: 'parts', apiRequest: 'GET /api/projects/:projectId/parts/pages', module: 'src/f.ts', moduleSha256: null, definitionSha256: null },
			{ kind: 'route', selector: 'a.card', label: 'Open page', component: path, prop: 'openPage', factory: 'route', step: '/projects/:id/parts/pages/:partid', port: 'navigate', route: '/projects/:id/parts/pages/:partid', apiRequest: 'local only', module: 'route', moduleSha256: null, definitionSha256: null }
		],
		components: [{ component: path, actions: [], fields: [], missingFactories: [] }],
		states: [{ name: 'populated', when: 'Loaded', shows: 'Pages' }],
		issues: []
	};

	const good = `<script lang="ts">let { projectId = '', parts = [] }: { projectId: string; parts: { id: string; title: string }[] } = $props();</script>
<main><ul data-field="parts">{#each parts as row (row.id)}<li><a class="card" href={\`/projects/\${encodeURIComponent(projectId)}/parts/pages/\${encodeURIComponent(row.id)}\`}>{row.title}</a></li>{/each}</ul></main>`;
	expect(verifyUi(plan, JSON.stringify({ files: [{ path, content: good }] }))).toEqual([]);

	const badRowInProjectPos = `<script lang="ts">let { projectId = '', parts = [] }: { projectId: string; parts: { id: string; title: string }[] } = $props();</script>
<main><ul data-field="parts">{#each parts as row (row.id)}<li><a class="card" href={\`/projects/\${encodeURIComponent(row.id)}/parts/pages/\${encodeURIComponent(row.id)}\`}>{row.title}</a></li>{/each}</ul></main>`;
	const issues = verifyUi(plan, JSON.stringify({ files: [{ path, content: badRowInProjectPos }] }));
	expect(issues.some((i) => i.includes('Unsafe plain route'))).toBe(true);
});
