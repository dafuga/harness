<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	import type { PlanStepRowProps } from './PlanStepRow.types';

	export const example: { rows: PlanStepRowProps[] } = {
		rows: [
			{ text: 'Agree the five sections', done: true },
			{ text: 'Mockups at four widths', done: false },
			{ text: 'Design review', done: false }
		]
	};
</script>

<script lang="ts">
	import PlanStepRow from './PlanStepRow.svelte';

	let { rows }: { rows: PlanStepRowProps[] } = $props();
</script>

<hx-ul class="plan-step-list" data-harness-component="plan-step-list">
	{#each rows as row, index (index)}
		<PlanStepRow text={row.text} done={row.done} />
	{/each}
</hx-ul>

<style>
	.plan-step-list {
		display: flex;
		flex-direction: column;
		gap: 5px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
</style>
