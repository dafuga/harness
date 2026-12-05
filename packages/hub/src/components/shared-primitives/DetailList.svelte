<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_ucwqqq7wtc -->
<script module lang="ts">
	export const example = {
		rows: [
			{ label: 'Broker', value: 'Atlas-Mac', note: '' },
			{ label: 'Service', value: 'github.com', note: '' },
			{ label: 'Action', value: 'Sign in', note: '' },
			{
				label: 'Account',
				value: 'daniel@github',
				note: "Comes from the vault item 'GitHub'."
			},
			{ label: 'Tracker item', value: 'TRK-2041', note: '' },
			{ label: 'Session', value: 's-7f3a', note: '' }
		]
	};
</script>

<script lang="ts">
	import DetailListRow from './DetailListRow.svelte';

	type DetailRowInput = { label: string; value: string; note: string };

	let { rows }: { rows: DetailRowInput[] } = $props();
</script>

<hx-div class="detail-list" data-harness-component="detail-list">
	{#each rows as row (row.label)}
		<DetailListRow label={row.label} value={row.value} note={row.note} />
	{/each}
</hx-div>

<style>
	.detail-list {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		column-gap: var(--hx-space-24);
		row-gap: var(--hx-space-12);
		width: 100%;
		box-sizing: border-box;
	}
</style>
