<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_f7k2455xrg -->
<script module lang="ts">
	export const example = {
		groupLabel: 'Blocker type',
		filters: [
			{ label: 'All', selected: true },
			{ label: 'Decision', selected: false },
			{ label: 'Cost', selected: false },
			{ label: 'Access', selected: false },
			{ label: 'Waiting', selected: false },
			{ label: 'Person', selected: false },
			{ label: 'Technical', selected: false }
		]
	};
</script>

<script lang="ts">
	import FilterOptionButton from '../shared-primitives/FilterOptionButton.svelte';

	let {
		groupLabel,
		filters
	}: { groupLabel: string; filters: { label: string; selected: boolean }[] } = $props();
</script>

<hx-section class="blocker-type-filter" data-harness-component="hub-blockers-blocker-type-filter">
	<hx-div class="filters" role="group" aria-label={groupLabel}>
		<hx-svg
			class="filter-icon"
			width="16"
			height="16"
			viewBox="0 0 16 16"
			aria-hidden="true"
			focusable="false"
		>
			<hx-svg-path d="M2 3h12l-4.5 5.5V13l-3-1.5V8.5z" fill="currentColor"></hx-svg-path>
		</hx-svg>
		{#each filters as filter, index (index)}
			<FilterOptionButton label={filter.label} selected={filter.selected} />
		{/each}
	</hx-div>
</hx-section>

<style>
	.blocker-type-filter {
		margin: 0;
		padding: 0;
	}

	.filters {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		margin-top: 24px;
	}

	.filter-icon {
		display: block;
		flex: none;
		margin-right: 4px;
		color: var(--hx-color-text-muted);
	}

	.filters :global(.filter-option) {
		font-weight: 400;
		background: var(--hx-color-surface);
		border-color: var(--hx-color-surface-card-line);
		color: var(--hx-color-chip-grey-text);
	}

	.filters :global(.filter-option[aria-pressed='true']) {
		background: var(--hx-color-surface-raised);
		border-color: var(--hx-color-info-line);
		color: var(--hx-color-text);
		font-weight: 600;
	}

	@media (max-width: 600px) {
		.filters {
			margin-top: 0;
			padding: 0 16px;
		}

		.filter-icon {
			display: none;
		}

		.filters :global(.filter-option) {
			height: 44px;
			padding: 0 16px;
			font-size: 14px;
			font-weight: 600;
		}
	}
</style>
