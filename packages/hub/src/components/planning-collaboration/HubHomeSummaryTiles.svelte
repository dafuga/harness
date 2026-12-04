<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		tiles: [
			{
				label: 'Needs you',
				value: '3',
				caption: 'Oldest waiting 40 min',
				status: false,
				alert: true
			},
			{
				label: 'Blocked',
				value: '4',
				caption: '2 waiting on you',
				status: true,
				alert: false,
				tone: 'warning'
			},
			{
				label: 'In progress',
				value: '7',
				caption: '5 projects',
				status: true,
				alert: false,
				tone: 'success'
			},
			{
				label: 'Running sessions',
				value: '9',
				caption: 'On 3 computers',
				status: false,
				alert: false
			},
			{
				label: 'Computers',
				value: '3',
				caption: '1 overloaded',
				status: true,
				alert: false,
				tone: 'primary'
			},
			{ label: 'Quota', value: '95%', caption: 'Resets 21:00', status: false, alert: false }
		]
	};
</script>

<script lang="ts">
	import StatCard from '../shared-primitives/StatCard.svelte';

	type StatusDotTone = 'default' | 'error' | 'warning' | 'primary' | 'success' | 'info';

	type SummaryTile = {
		label: string;
		value: string | number;
		caption: string;
		status: boolean;
		alert: boolean;
		tone?: StatusDotTone;
	};

	let { tiles }: { tiles: SummaryTile[] } = $props();
</script>

<hx-section class="summary-tiles" data-harness-component="hub-home-summary-tiles">
	{#each tiles as tile}
		<hx-div class="summary-tile" class:summary-tile--alert={tile.alert}>
			<StatCard
				statusLabel={tile.status ? tile.label : undefined}
				tone={tile.tone}
				label={tile.status ? '' : tile.label}
				value={tile.value}
				caption={tile.caption}
			/>
		</hx-div>
	{/each}
</hx-section>

<style>
	.summary-tiles {
		box-sizing: border-box;
		display: grid;
		grid-template-columns: repeat(6, minmax(0, 1fr));
		gap: 12px;
		min-width: 0;
	}

	.summary-tile {
		box-sizing: border-box;
		min-width: 0;
	}

	.summary-tile :global(.stat-card) {
		width: 100%;
	}

	.summary-tile--alert :global(.card-frame) {
		border-color: var(--hx-color-error-line);
	}

	@media (max-width: 600px) {
		.summary-tiles {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			column-gap: var(--hx-space-14);
			row-gap: var(--hx-space-4);
		}

		.summary-tile :global(.stat-card) {
			height: auto;
		}

		.summary-tile :global(.card-frame) {
			padding: var(--hx-space-16) var(--hx-space-16) var(--hx-space-24);
		}

		.summary-tile :global(.status-dot-label),
		.summary-tile :global(.label-value-pair-label) {
			font-size: var(--hx-type-size-compact);
		}

		.summary-tile :global(.label-value-pair-value) {
			font-size: var(--hx-type-size-stat);
		}

		.summary-tile :global(.stat-card-caption) {
			font-size: var(--hx-type-size-xs);
		}
	}
</style>
