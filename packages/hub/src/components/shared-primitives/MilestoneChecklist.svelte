<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_gvnjxiglg2 -->
<script module lang="ts">
	export const example = {
		items: [
			{ text: 'Agree the five sections — Done', done: true },
			{ text: 'Mockups at four widths — Not done', done: false },
			{ text: 'Design review — Not done', done: false }
		]
	};
</script>

<script lang="ts">
	import MilestoneItem from './MilestoneItem.svelte';

	let { items }: { items: { text: string; done: boolean }[] } = $props();
</script>

<hx-ul data-harness-component="milestone-checklist" class="milestone-checklist">
	{#each items as item, index (index)}
		<hx-li class="milestone-checklist-entry">
			<MilestoneItem text={item.text} done={item.done} />
		</hx-li>
	{/each}
</hx-ul>

<style>
	.milestone-checklist {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--hx-space-15);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.milestone-checklist-entry {
		display: block;
		min-width: 0;
		margin: 0;
		padding: 0;
	}
</style>
