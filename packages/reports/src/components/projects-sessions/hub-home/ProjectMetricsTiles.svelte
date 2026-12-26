<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { ExplorerProjectSummary } from '$reports/lib/projects-sessions/hub-home/ProjectsFactory.types';

	let { summary }: { summary?: ExplorerProjectSummary } = $props();

	const tiles = $derived([
		{ value: summary?.totalModules, label: 'modules in total' },
		{ value: summary?.components, label: 'components' },
		{ value: summary?.usedOnMultiplePages, label: 'used on 2+ pages' },
		{ value: summary?.sharedModules, label: 'modules shared or being confirmed' },
		{ value: summary?.stepsUsingShared, label: 'steps that use one' },
		{ value: summary?.ownSteps, label: 'own steps' }
	]);

	function formatValue(value: number | null | undefined): string {
		return typeof value === 'number' && Number.isFinite(value) ? String(value) : 'Unknown';
	}
</script>

<hx-section
	class="pm-grid"
	data-part="ProjectMetricsTiles"
	data-harness-component="project-metrics-tiles"
	aria-label="Project counts"
>
	{#each tiles as tile (tile.label)}
		{@const text = formatValue(tile.value)}
		<hx-div class="oh-group pm-tile">
			<hx-p class="pm-value" class:pm-unknown={text === 'Unknown'}>{text}</hx-p>
			<hx-p class="pm-label">{tile.label}</hx-p>
		</hx-div>
	{/each}
</hx-section>

<style>
	.pm-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(105px, 1fr));
		gap: var(--hx-space-8);
		margin: 0 0 var(--hx-space-12);
	}
	.pm-tile {
		margin: 0;
		padding: var(--hx-space-10);
		display: grid;
		gap: var(--hx-space-4);
		align-content: start;
	}
	.pm-value {
		margin: 0;
		font-size: var(--hx-type-size-lg);
		font-weight: var(--hx-style-weight-semibold);
		line-height: 1.2;
		color: var(--hx-color-text);
	}
	.pm-value.pm-unknown {
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-medium);
		color: var(--hx-color-text-muted);
	}
	.pm-label {
		margin: 0;
		font-size: var(--hx-type-size-xs);
		color: var(--hx-color-text-muted);
		line-height: 1.3;
	}
</style>
