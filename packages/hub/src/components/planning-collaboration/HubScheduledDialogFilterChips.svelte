<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		chips: [
			{ label: 'All', count: '6', selected: true },
			{ label: 'Routines', count: '5', selected: false },
			{ label: 'One-off', count: '1', selected: false },
			{ label: 'Paused', count: '1', selected: false }
		]
	};
</script>

<script lang="ts">
	import FilterChip from '../shared-primitives/FilterChip.svelte';

	let { chips }: { chips: { label: string; count: string; selected?: boolean }[] } = $props();
</script>

<hx-div class="filter-chips" data-harness-component="hub-scheduled-dialog-filter-chips">
	{#each chips as chip}
		<hx-div class={chip.selected ? 'filter-chip-slot is-selected' : 'filter-chip-slot is-idle'}>
			<FilterChip label={chip.label} count={chip.count} />
		</hx-div>
	{/each}
</hx-div>

<style>
	.filter-chips {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		box-sizing: border-box;
		margin: 0;
		padding: 16px 24px;
		border-bottom: 1px solid var(--hx-color-border);
		border-radius: 0;
		background: var(--hx-color-surface);
	}

	.filter-chip-slot {
		display: flex;
		margin: 0;
		padding: 0;
	}

	.filter-chip-slot.is-idle :global(.filter-chip) {
		border-color: var(--hx-color-surface-card-line);
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text-muted);
		font-weight: 400;
	}

	.filter-chip-slot.is-idle :global(.filter-chip-label) {
		color: var(--hx-color-text-muted);
		font-weight: 400;
	}

	.filter-chip-slot.is-idle :global(.filter-chip-count) {
		background: var(--hx-color-chip-grey);
		color: var(--hx-color-chip-grey-text);
		font-weight: 400;
	}

	@media (max-width: 600px) {
		.filter-chips {
			gap: 6px;
			padding: 11px 16px;
		}

		.filter-chip-slot :global(.filter-chip) {
			gap: 3px;
			height: 44px;
			padding: 0 7px 0 10px;
		}

		.filter-chip-slot :global(.filter-chip-count) {
			padding: 0 3px;
		}
	}
</style>
