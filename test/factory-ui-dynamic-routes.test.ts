import { expect, test } from 'vitest';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import type { z } from 'zod';
import type { wiring } from '../src/commands/development-tooling/factory-command/uiWiringPlan';

function makePlan(
	target: string,
	path: string,
	bindings: Array<{ kind: 'field' | 'route'; prop: string; route?: string }>
): z.infer<typeof wiring> {
	return {
		version: 1,
		target,
		kind: 'page',
		inventory: [],
		bindings: bindings.map((b) => ({
			kind: b.kind,
			selector: b.kind === 'route' ? 'a' : 'main',
			label: b.prop,
			component: path,
			prop: b.prop,
			factory: b.kind === 'route' ? 'route' : 'ReadProject',
			step: b.kind === 'route' ? (b.route ?? '/') : 'read-project',
			port: b.kind === 'route' ? 'navigate' : b.prop,
			...(b.route ? { route: b.route } : {}),
			apiRequest: b.kind === 'route' ? 'local only' : 'GET /api/projects/:projectId',
			module: 'src/factories/ReadProject.ts',
			moduleSha256: null,
			definitionSha256: null
		})),
		components: [{ component: path, actions: [], fields: [], missingFactories: [] }],
		states: [{ name: 'populated', when: 'Loaded', shows: 'Content' }],
		issues: []
	};
}

test('good: Projects card link with encodeURIComponent(row.id)', () => {
	const path = 'src/pages/CustomProjectsPage.svelte';
	const plan = makePlan('CustomProjectsPage', path, [
		{ kind: 'field', prop: 'projects' },
		{ kind: 'route', prop: 'openProject', route: '/projects/:id' }
	]);
	const svelte = `<script lang="ts">let { projects = [] }: { projects: { id: string; name: string }[] } = $props();</script>
<main><ul data-field="projects">{#each projects as row (row.id)}<li><span>{row.name}</span><a href={\`/projects/\${encodeURIComponent(row.id)}\`}>Open</a></li>{/each}</ul></main>`;
	expect(verifyUi(plan, JSON.stringify({ files: [{ path, content: svelte }] }))).toEqual([]);
});

test('good: ProjectDetail exploreParts with template literal and string concatenation', () => {
	const path = 'src/pages/CustomProjectDetail.svelte';
	const plan = makePlan('CustomProjectDetail', path, [
		{ kind: 'field', prop: 'project' },
		{ kind: 'route', prop: 'exploreParts', route: '/projects/:id/parts' }
	]);
	const tpl = `<script lang="ts">let { project }: { project: { id: string; name: string } | null } = $props();</script>
<main data-field="project">{#if project}<span>{project.name}</span><a href={\`/projects/\${encodeURIComponent(project.id)}/parts\`}>Explore parts</a>{/if}</main>`;
	expect(verifyUi(plan, JSON.stringify({ files: [{ path, content: tpl }] }))).toEqual([]);

	const concat = `<script lang="ts">let { project }: { project: { id: string; name: string } | null } = $props();</script>
<main data-field="project">{#if project}<span>{project.name}</span><a href={'/projects/' + encodeURIComponent(project.id) + '/parts'}>Explore parts</a>{/if}</main>`;
	expect(verifyUi(plan, JSON.stringify({ files: [{ path, content: concat }] }))).toEqual([]);
});

test('good: two-param route /projects/:id/parts/pages/:partId', () => {
	const path = 'src/pages/CustomProjectPages.svelte';
	const plan = makePlan('CustomProjectPages', path, [
		{ kind: 'field', prop: 'projectId' },
		{ kind: 'field', prop: 'parts' },
		{ kind: 'route', prop: 'openPage', route: '/projects/:id/parts/pages/:partId' }
	]);
	const svelte = `<script lang="ts">let { projectId = '', parts = [] }: { projectId: string; parts: { id: string; title: string }[] } = $props();</script>
<main><span data-field="projectId">{projectId}</span><ul data-field="parts">{#each parts as row (row.id)}<li><a href={\`/projects/\${encodeURIComponent(projectId)}/parts/pages/\${encodeURIComponent(row.id)}\`}>{row.title}</a></li>{/each}</ul></main>`;
	expect(verifyUi(plan, JSON.stringify({ files: [{ path, content: svelte }] }))).toEqual([]);
});

test('bad: refuses javascript:, //host, raw unencoded id, and unknown route', () => {
	const path = 'src/pages/CustomProjectDetail.svelte';
	const plan = makePlan('CustomProjectDetail', path, [
		{ kind: 'field', prop: 'project' },
		{ kind: 'route', prop: 'exploreParts', route: '/projects/:id/parts' }
	]);

	const badCases = [
		`href="javascript:alert(1)"`,
		`href={\`//evil.example/\${encodeURIComponent(project.id)}\`}`,
		`href={\`/projects/\${project.id}/parts\`}`,
		`href={\`/unknown/\${encodeURIComponent(project.id)}/parts\`}`
	];

	for (const hrefExpr of badCases) {
		const svelte = `<script lang="ts">let { project }: { project: { id: string; name: string } | null } = $props();</script>
<main data-field="project">{#if project}<span>{project.name}</span><a ${hrefExpr}>Explore parts</a>{/if}</main>`;
		const issues = verifyUi(plan, JSON.stringify({ files: [{ path, content: svelte }] }));
		expect(issues.some((i) => i.includes('Unsafe plain route')), hrefExpr).toBe(true);
	}
});
