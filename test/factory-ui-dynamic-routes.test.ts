import { expect, test } from 'vitest';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import { formatDynamicRouteExample } from '../src/commands/development-tooling/factory-command/uiWiringDynamicRoute';
import { buildInstructions } from '../src/commands/development-tooling/factory-command/uiWiringRunPrompts';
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

test('060335 ProjectFactoryDetail & 060546 Tasks regressions: accept plain String(id), refuse empty fallback & literal :param, quote href and accepted form', () => {
	const fdPath = 'src/pages/CustomFactoryDetail.svelte';
	const fdPlan = makePlan('CustomFactoryDetail', fdPath, [
		{ kind: 'field', prop: 'projectId' },
		{ kind: 'field', prop: 'part' },
		{ kind: 'route', prop: 'openConsumer', route: '/projects/:id/parts/pages/:partid' }
	]);
	const fdFixture = {
		projectId: 'proj-1',
		part: {
			name: 'ReadTasks',
			consumers: [{ unitId: 'page-example-dashboard', title: 'Example Dashboard', kind: 'page' }]
		}
	};
	fdPlan.states = [
		{
			name: 'populated',
			when: 'Loaded',
			shows: 'Factory detail',
			fixtureProps: { [fdPath]: fdFixture }
		}
	];

	expect(
		formatDynamicRouteExample('/projects/:id/parts/pages/:partid', fdFixture, 'openConsumer')
	).toBe('href={`/projects/${encodeURIComponent(projectId)}/parts/pages/${encodeURIComponent(consumer.unitId)}`}');
	const fdPrompt = buildInstructions(fdPlan, false);
	expect(fdPrompt).toContain('encodeURIComponent(consumer.unitId)');
	expect(fdPrompt).toContain('no String(), no ?? or || fallback');
	expect(fdPrompt).not.toContain('<a href="/projects/:id/parts/pages/:partid">');

	const fdRejected02 = `<script lang="ts">let { projectId = '', part = null }: { projectId: string; part: { consumers: { unitId: string; title: string }[] } | null } = $props();</script>
<main data-field="part">{#if part}<ul>{#each part.consumers as consumer}<li><a href={\`/projects/\${encodeURIComponent(projectId)}/parts/pages/\${encodeURIComponent(String(consumer.unitId || consumer.id || ''))}\`}>{consumer.title}</a></li>{/each}</ul>{/if}</main>`;
	const fdBadIssues = verifyUi(fdPlan, JSON.stringify({ files: [{ path: fdPath, content: fdRejected02 }] }));
	const fdUnsafe = fdBadIssues.find((i) => i.includes('Unsafe plain route on a:'));
	expect(fdUnsafe).toBeDefined();
	expect(fdUnsafe).toContain("consumer.unitId || consumer.id || ''");
	expect(fdUnsafe).toContain('encodeURIComponent(consumer.unitId)');

	const fdRejected1 = `<script lang="ts">let { projectId = '', part = null }: { projectId: string; part: { consumers: { unitId: string; title: string }[] } | null } = $props();</script>
<main data-field="part">{#if part}<ul>{#each part.consumers as consumer}<li><a href="/projects/:id/parts/pages/:partid">{consumer.title}</a></li>{/each}</ul>{/if}</main>`;
	const fdLitIssues = verifyUi(fdPlan, JSON.stringify({ files: [{ path: fdPath, content: fdRejected1 }] }));
	expect(fdLitIssues.some((i) => i.includes('unexpanded route parameter'))).toBe(true);

	const fdGoodDirect = `<script lang="ts">let { projectId = '', part = null }: { projectId: string; part: { consumers: { unitId: string; title: string }[] } | null } = $props();</script>
<main data-field="part">{#if part}<ul>{#each part.consumers as consumer}<li><a href={\`/projects/\${encodeURIComponent(projectId)}/parts/pages/\${encodeURIComponent(consumer.unitId)}\`}>{consumer.title}</a></li>{/each}</ul>{/if}</main>`;
	expect(verifyUi(fdPlan, JSON.stringify({ files: [{ path: fdPath, content: fdGoodDirect }] }))).toEqual([]);

	const fdGoodString = `<script lang="ts">let { projectId = '', part = null }: { projectId: string; part: { consumers: { unitId: string; title: string }[] } | null } = $props();</script>
<main data-field="part">{#if part}<ul>{#each part.consumers as consumer}<li><a href={\`/projects/\${encodeURIComponent(String(projectId))}/parts/pages/\${encodeURIComponent(String(consumer.unitId))}\`}>{consumer.title}</a></li>{/each}</ul>{/if}</main>`;
	expect(verifyUi(fdPlan, JSON.stringify({ files: [{ path: fdPath, content: fdGoodString }] }))).toEqual([]);

	const tcPath = 'src/components/CustomTaskCard.svelte';
	const tcPlan = makePlan('CustomTaskCard', tcPath, [
		{ kind: 'field', prop: 'task' },
		{ kind: 'route', prop: 'openTask', route: '/tasks/:id' }
	]);
	tcPlan.kind = 'component';
	tcPlan.states = [
		{
			name: 'populated',
			when: 'Loaded',
			shows: 'Task card',
			fixtureProps: { [tcPath]: { task: { id: 'task-42', title: 'Check wiring' } } }
		}
	];
	const tcPrompt = buildInstructions(tcPlan, false);
	expect(tcPrompt).toContain('encodeURIComponent(task.id)');

	for (const badHref of [
		`href={'/tasks/' + encodeURIComponent(String(task.id ?? ''))}`,
		`href={\`/tasks/\${encodeURIComponent(String(task.id ?? ''))}\`}`
	]) {
		const svelte = `<script lang="ts">let { task }: { task: { id: string; title: string } } = $props();</script>
<article data-field="task"><h2>{task.title}</h2><a ${badHref}>Open task</a></article>`;
		const issues = verifyUi(tcPlan, JSON.stringify({ files: [{ path: tcPath, content: svelte }] }));
		const unsafe = issues.find((i) => i.includes('Unsafe plain route on a:'));
		expect(unsafe, badHref).toBeDefined();
		expect(unsafe, badHref).toContain("task.id ?? ''");
		expect(unsafe, badHref).toContain('encodeURIComponent(task.id)');
	}

	const tcGoodPlain = `<script lang="ts">let { task }: { task: { id: string; title: string } } = $props();</script>
<article data-field="task"><h2>{task.title}</h2><a href={'/tasks/' + encodeURIComponent(task.id)}>Open task</a></article>`;
	expect(verifyUi(tcPlan, JSON.stringify({ files: [{ path: tcPath, content: tcGoodPlain }] }))).toEqual([]);

	const tcGoodString = `<script lang="ts">let { task }: { task: { id: string; title: string } } = $props();</script>
<article data-field="task"><h2>{task.title}</h2><a href={\`/tasks/\${encodeURIComponent(String(task.id))}\`}>Open task</a></article>`;
	expect(verifyUi(tcPlan, JSON.stringify({ files: [{ path: tcPath, content: tcGoodString }] }))).toEqual([]);
});
