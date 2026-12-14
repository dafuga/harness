import { expect, test } from 'vitest';
import { checkPageBoundary } from '../src/commands/development-tooling/factory-command/uiLayoutBoundary';
import { verifyUi, walk } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import type { z } from 'zod';
import type { wiring } from '../src/commands/development-tooling/factory-command/uiWiringPlan';

test('allows planned breadcrumb/tabs <nav> with aria-label, refuses unplanned nav, sidebar, topbar', () => {
	const allowed = [
		'nav.ex-crumb a:nth-of-type(1)',
		'nav.ex-tabs a:nth-of-type(1)'
	];
	const good = `<main>
  <nav class="ex-crumb" aria-label="Breadcrumb"><a href="/projects">Projects</a></nav>
  <nav class="ex-tabs" aria-label="Explorer sections"><a href="/projects/1/parts/pages">Pages</a></nav>
</main>`;
	expect(checkPageBoundary(good, walk, allowed)).toEqual([]);

	const badMainNav = `<main><nav class="main-nav" aria-label="Main navigation"><a href="/home">Home</a></nav></main>`;
	expect(checkPageBoundary(badMainNav, walk, allowed).some((i) => i.includes('nav belongs to HubPagesShell'))).toBe(true);

	const badNoAria = `<main><nav class="ex-crumb"><a href="/projects">Projects</a></nav></main>`;
	expect(checkPageBoundary(badNoAria, walk, allowed).some((i) => i.includes('nav belongs to HubPagesShell'))).toBe(true);

	const badSidebar = `<main><aside class="sidebar"><a href="/home">Home</a></aside><header class="top-bar">Hub</header></main>`;
	expect(checkPageBoundary(badSidebar, walk, allowed)).toHaveLength(2);
});

test('accepts dotted nested data-field="part.summary" when rendering {part.summary}, refuses static text', () => {
	const plan: z.infer<typeof wiring> = {
		version: 1,
		target: 'CustomComponentDetail',
		kind: 'page',
		inventory: [],
		bindings: [
			{
				kind: 'field',
				selector: 'main',
				label: 'part',
				component: 'src/pages/CustomComponentDetail.svelte',
				prop: 'part',
				factory: 'ReadPartDetail',
				step: 'read-part-detail',
				port: 'part',
				apiRequest: 'GET /api/projects/:projectId/parts/components/:partId',
				module: 'src/factories/ReadPartDetail.ts',
				moduleSha256: null,
				definitionSha256: null
			}
		],
		components: [
			{
				component: 'src/pages/CustomComponentDetail.svelte',
				actions: [],
				fields: ['part -> ReadPartDetail.read-part-detail'],
				missingFactories: []
			}
		],
		states: [{ name: 'populated', when: 'Loaded', shows: 'Component detail' }],
		issues: []
	};

	const good = `<script lang="ts">let { part }: { part: { summary: string } | null } = $props();</script>
<main>{#if part}<p class="summary" data-field="part.summary">{part.summary}</p>{/if}</main>`;
	expect(verifyUi(plan, JSON.stringify({ files: [{ path: 'src/pages/CustomComponentDetail.svelte', content: good }] }))).toEqual([]);

	const bad = `<script lang="ts">let { part }: { part: { summary: string } | null } = $props();</script>
<main>{#if part}<p class="summary" data-field="part.summary">Hardcoded summary</p>{/if}</main>`;
	expect(
		verifyUi(plan, JSON.stringify({ files: [{ path: 'src/pages/CustomComponentDetail.svelte', content: bad }] }))
			.some((i) => i.includes('Unwired field part.summary'))
	).toBe(true);
});
