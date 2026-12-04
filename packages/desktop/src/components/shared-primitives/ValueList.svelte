<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { values: ['x, y, choice'] };
</script>

<script lang="ts">
	import ValueListItem from './ValueListItem.svelte';

	let { values }: { values: string[] } = $props();
</script>

<hx-ul class="value-list" role="list">
	{#each values as value, index (index)}
		<ValueListItem {value} />
	{/each}
</hx-ul>

<style>
	.value-list {
		display: flex;
		flex-wrap: wrap;
		gap: var(--hx-space-4);
		box-sizing: border-box;
		margin: 0;
		padding: 0;
		list-style: none;
	}
</style>
