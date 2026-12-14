import { expect, test } from 'vitest';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import type { z } from 'zod';
import type { wiring } from '../src/commands/development-tooling/factory-command/uiWiringPlan';

const basePlan: z.infer<typeof wiring> = {
	version: 1,
	target: 'CustomFactoryDetail',
	kind: 'page',
	inventory: [],
	bindings: [
		{
			kind: 'field',
			selector: 'main',
			label: 'part',
			component: 'src/pages/ProjectFactoryDetail.svelte',
			prop: 'part',
			factory: 'ReadPartDetail',
			step: 'read-part-detail',
			port: 'part',
			apiRequest: 'GET /api/projects/:projectId/parts/factories/:partId',
			module: 'src/factories/ReadPartDetail.ts',
			moduleSha256: null,
			definitionSha256: null
		}
	],
	components: [
		{
			component: 'src/pages/ProjectFactoryDetail.svelte',
			actions: [],
			fields: ['part -> ReadPartDetail.read-part-detail'],
			missingFactories: []
		}
	],
	states: [{ name: 'populated', when: 'Loaded', shows: 'Factory detail' }],
	issues: []
};

test('accepts nested data-field sections rendering fields of a bound record (part.steps, part.mockModes)', () => {
	const svelte = `<script lang="ts">
  let { part }: { part: { steps: { id: string }[]; mockModes: string[]; consumers: { title: string }[]; tests: { testId: string }[] } | null } = $props();
</script>
<main>
  {#if part}
    <section data-field="steps">{#each part.steps as s (s.id)}<p>{s.id}</p>{/each}</section>
    <section data-field="mockModes">{#each part.mockModes as m (m)}<span>{m}</span>{/each}</section>
    <section data-field="consumers">{#each part.consumers as c (c.title)}<p>{c.title}</p>{/each}</section>
    <section data-field="tests">{#each part.tests as t (t.testId)}<p>{t.testId}</p>{/each}</section>
  {/if}
</main>`;
	const issues = verifyUi(basePlan, JSON.stringify({ files: [{ path: 'src/pages/ProjectFactoryDetail.svelte', content: svelte }] }));
	expect(issues).toEqual([]);
});

test('still refuses data-field section that does not render the nested field of the bound record', () => {
	const svelte = `<script lang="ts">
  let { part }: { part: { steps: { id: string }[] } | null } = $props();
</script>
<main>
  {#if part}
    <section data-field="steps">{#each part.steps as s (s.id)}<p>{s.id}</p>{/each}</section>
    <section data-field="tests"><p>Hardcoded static tests</p></section>
  {/if}
</main>`;
	const issues = verifyUi(basePlan, JSON.stringify({ files: [{ path: 'src/pages/ProjectFactoryDetail.svelte', content: svelte }] }));
	expect(issues.some((i) => i.includes('Unwired field tests'))).toBe(true);
});
