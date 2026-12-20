<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import DetailList from '../../shared-primitives/DetailList.svelte';
	import Pill from '../../explorer-ui/explorer-kit/Pill.svelte';
	import type { PageMeasurements } from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';

	let { measurements }: { measurements?: PageMeasurements } = $props();
	const devices = ['Mac', 'Web', 'iPhone'] as const;
	function reading(value?: number) {
		return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
	}
	const size = $derived(reading(measurements?.sizeKB));
	const budget = $derived(reading(measurements?.budgetKB));
	const change = $derived(measurements?.changeSeconds);
	const rows = $derived(
		devices.map((device) => ({
			device,
			seconds: reading(measurements?.loadSeconds?.[device])
		}))
	);
	const scale = $derived(Math.max(3, ...rows.map((row) => row.seconds ?? 0)));
</script>

<hx-section data-part="PageSpeed" data-harness-component="page-speed">
	<hx-div class="heading">
		<hx-h3>Size and speed</hx-h3>
		{#if size !== undefined && budget !== undefined}
			<Pill variant="compact" tone={size > budget ? 'warn' : 'ok'}
				>{size > budget ? 'Too big' : 'Good'}</Pill
			>
		{/if}
	</hx-div>
	<hx-p
		>Page size {size === undefined ? 'unavailable' : size + ' KB'}{budget !== undefined &&
		size !== undefined
			? ' of ' + budget + ' KB allowed'
			: ''}</hx-p
	>
	<DetailList {rows} rowKey={(row) => row.device}>
		{#snippet label(row)}{row.device}{/snippet}
		{#snippet children(row)}
			{#if row.seconds !== undefined}
				<hx-span class="bar" aria-hidden="true"
					><hx-span class:slow={row.seconds > 2} style:width={(row.seconds / scale) * 100 + '%'}
					></hx-span></hx-span
				>
				{row.seconds.toFixed(1)} s
			{:else}Unavailable{/if}
		{/snippet}
	</DetailList>
	<hx-p
		>Time until you can use the page.
		{#if change === undefined || !Number.isFinite(change)}
			Comparison with the last release unavailable.
		{:else if change === 0}
			Same as the last release.
		{:else}
			{Math.abs(change).toFixed(1)} s {change > 0 ? 'slower' : 'faster'} than the last release.
		{/if}
	</hx-p>
</hx-section>

<style>
	section {
		display: grid;
		gap: var(--hx-space-inline);
		margin-block: var(--hx-space-control);
	}
	h3,
	p {
		margin: 0;
	}
	.heading,
	section :global(.detail-row),
	section :global(dd) {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--hx-space-inline);
		flex-wrap: wrap;
	}
	section :global(dd) {
		flex: 1;
		justify-content: flex-end;
	}
	.bar {
		flex: 1;
		background: var(--oh-line);
	}
	.bar span {
		display: block;
		height: var(--hx-space-5);
		background: var(--oh-ok);
	}
	.bar .slow {
		background: var(--oh-warn);
	}
</style>
