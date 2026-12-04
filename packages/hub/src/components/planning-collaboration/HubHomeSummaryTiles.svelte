<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		tiles: [
			{ label: 'Needs you', value: '3', caption: 'Oldest waiting 40 min', alert: true },
			{ label: 'Blocked', dot: true, value: '4', caption: '2 waiting on you' },
			{ label: 'In progress', dot: true, value: '7', caption: '5 projects' },
			{ label: 'Running sessions', value: '9', caption: 'On 3 computers' },
			{ label: 'Computers', dot: true, value: '3', caption: '1 overloaded' },
			{ label: 'Quota', value: '95%', caption: 'Resets 21:00' }
		]
	};
</script>

<script lang="ts">
	import StatCard from '../shared-primitives/StatCard.svelte';

	let {
		tiles
	}: {
		tiles: {
			label: string;
			dot?: boolean;
			alert?: boolean;
			value: string | number;
			caption: string;
		}[];
	} = $props();
</script>

<hx-section class="tiles" data-harness-component="hub-home-summary-tiles" aria-label="Summary">
	{#each tiles as tile (tile.label)}
		<hx-div class="tile" class:tile-alert={tile.alert}>
			<StatCard
				status={tile.dot ? tile.label : undefined}
				label={tile.dot ? undefined : tile.label}
				value={tile.value}
				caption={tile.caption}
			/>
		</hx-div>
	{/each}
</hx-section>

<style>
	/* Desktop: six 182 x 110 tiles in one row, as the design draws them. */
	.tiles {
		display: grid;
		grid-template-columns: repeat(6, minmax(0, 182px));
		gap: 12px;
	}

	.tile {
		min-width: 0;
	}

	.tile > :global([data-harness-component='stat-card']) {
		width: 100%;
	}

	.tile-alert :global([data-harness-component='card-frame']) {
		border-color: var(--hx-color-error-line);
	}

	/* Phone: the design's own two-column layout, not the desktop row stacked. */
	@media (max-width: 600px) {
		.tiles {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			column-gap: 14px;
			row-gap: 4px;
		}

		.tile > :global([data-harness-component='stat-card']) {
			height: auto;
		}
	}
</style>
