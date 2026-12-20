<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import DetailList from '../../shared-primitives/DetailList.svelte';
	import Notice from '../../explorer-ui/explorer-kit/Notice.svelte';
	import Pill from '../../explorer-ui/explorer-kit/Pill.svelte';
	import type { PageSpeedData } from '$reports/lib/projects-sessions/hub-home/pageSpeedProjection.types';
	import {
		buildDeviceVitals,
		buildTrendSeries,
		formatBudgetWarnings,
		formatSizeSummary,
		resolveWarnings,
		slowestSafeCall
	} from '$reports/lib/projects-sessions/hub-home/pageSpeedView';

	let { measurements }: { measurements?: PageSpeedData } = $props();
	const devices = ['Mac', 'Web', 'iPhone'] as const;
	function reading(value?: number) {
		return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
	}
	const size = $derived(reading(measurements?.sizeKB));
	const budget = $derived(reading(measurements?.budgetKB));
	const change = $derived(measurements?.changeSeconds);
	const rows = $derived(
		devices.map((device) => ({ device, seconds: reading(measurements?.loadSeconds?.[device]) }))
	);
	const scale = $derived(Math.max(3, ...rows.map((row) => row.seconds ?? 0)));
	const sizeSummary = $derived(formatSizeSummary(measurements));
	const warnings = $derived(resolveWarnings(measurements));
	const formattedWarnings = $derived(formatBudgetWarnings(warnings));
	const trendSeries = $derived(buildTrendSeries(measurements));
	const hasLegacySizeBudget = $derived(size !== undefined && budget !== undefined);
	const badge = $derived.by(() => {
		if (warnings.length > 0) {
			const legacyOnly = warnings.length === 1 && warnings[0].metric === 'sizeKB';
			return { tone: 'warn', text: legacyOnly ? 'Too big' : 'Over budget' };
		}
		if (hasLegacySizeBudget || (measurements?.budgets && measurements?.current?.length)) {
			return { tone: '', text: 'Good' };
		}
		return null;
	});
</script>

<hx-section data-part="PageSpeed" data-harness-component="page-speed">
	<hx-div class="heading">
		<hx-h3>Size and speed</hx-h3>
		{#if badge}
			<Pill variant="compact" tone={badge.tone}>{badge.text}</Pill>
		{/if}
	</hx-div>
	<hx-p class="muted">{sizeSummary}</hx-p>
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
	{#if formattedWarnings.length > 0}
		<Notice as="div" role="alert" className="warnings" label="Performance budget warnings">
			{#each formattedWarnings as item (item.key)}
				<hx-div>{item.text}</hx-div>
			{/each}
		</Notice>
	{/if}
	{#each trendSeries as series (series.device)}
		<hx-div class="trend" data-device={series.device}>
			<hx-div class="trend-head">
				<hx-span>History by commit · {series.viewport}</hx-span>
				<hx-span>{series.commitCount} commit{series.commitCount === 1 ? '' : 's'}</hx-span>
			</hx-div>
			<hx-div class="bars" role="list" aria-label={`Commit trend by ${series.metricLabel}`}>
				{#each series.bars as bar (bar.commit)}
					<hx-div class="col" role="listitem" title={bar.title}>
						<hx-div class="stick-wrap">
							<hx-div class="stick" class:warn={bar.warn} style:height={`${bar.heightPct}%`}
							></hx-div>
						</hx-div>
						<hx-span>{bar.shortCommit}</hx-span>
					</hx-div>
				{/each}
			</hx-div>
		</hx-div>
	{/each}
	{#if measurements?.current?.length}
		<hx-div class="vitals-list">
			{#each measurements.current as row (row.device)}
				{@const call = slowestSafeCall(row)}
				<hx-div class="metrics" data-device-metrics={row.device}>
					<hx-span class="metric-device">{row.device}</hx-span>
					{#each buildDeviceVitals(row) as item (item)}<hx-span>{item}</hx-span>{/each}
					{#if call}<hx-span>slowest {call.label} {call.duration}</hx-span>{/if}
				</hx-div>
			{/each}
		</hx-div>
	{/if}
	<hx-p class="muted"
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
	section { display: grid; gap: var(--hx-space-inline); margin-block: var(--hx-space-control); }
	h3, p { margin: 0; }
	.muted { font-size: var(--hx-type-size-sm); color: var(--oh-muted, var(--hx-color-text-muted)); }
	.heading, section :global(dd) {
		display: flex; align-items: center; justify-content: space-between;
		gap: var(--hx-space-inline); flex-wrap: wrap;
	}
	section :global(dl) {
		display: grid; grid-template-columns: max-content minmax(0, 1fr);
		gap: var(--hx-space-8) var(--hx-space-inline);
	}
	section :global(.detail-row) { display: grid; grid-template-columns: subgrid; grid-column: 1 / -1; }
	.heading :global(.pill) {
		font-size: var(--hx-type-size-sm); padding: var(--hx-space-4) var(--hx-space-8);
		border-radius: var(--hx-radius-pill); background: var(--oh-line); color: var(--oh-ok);
	}
	.heading :global(.warn) { color: var(--oh-warn); }
	section :global(dd) { font-variant-numeric: tabular-nums; justify-content: flex-end; }
	.bar { flex: 1; background: var(--oh-line); border-radius: var(--hx-radius-pill); overflow: hidden; }
	.bar span { display: block; height: var(--hx-space-5); background: var(--oh-ok); }
	.bar .slow { background: var(--oh-warn); }
	section :global(.warnings) {
		display: grid; gap: var(--hx-space-4); padding: var(--hx-space-8) 10px;
		border: 1px solid color-mix(in srgb, var(--oh-warn) 45%, transparent);
		border-radius: 10px; background: color-mix(in srgb, var(--oh-warn) 10%, transparent);
		color: var(--oh-warn); font-size: var(--hx-type-size-sm);
	}
	.trend { display: grid; gap: var(--hx-space-8); padding-top: var(--hx-space-8); border-top: 1px solid var(--oh-line); }
	.trend-head {
		display: flex; justify-content: space-between; gap: var(--hx-space-8); flex-wrap: wrap;
		font-size: 12px; color: var(--oh-muted, var(--hx-color-text-muted));
	}
	.bars { display: grid; grid-template-columns: repeat(auto-fit, minmax(36px, 1fr)); gap: 6px; }
	.col { display: grid; gap: var(--hx-space-4); justify-items: center; }
	.stick-wrap { width: 100%; height: 44px; display: flex; align-items: flex-end; }
	.stick { width: 100%; border-radius: 3px 3px 0 0; background: var(--oh-ok); }
	.stick.warn { background: var(--oh-warn); }
	.col span { font-size: 11px; line-height: 1.2; color: var(--oh-muted, var(--hx-color-text-muted)); font-variant-numeric: tabular-nums; }
	.vitals-list { display: grid; gap: var(--hx-space-4); }
	.metrics {
		display: flex; flex-wrap: wrap; gap: 6px 12px; font-size: 12px;
		color: var(--oh-muted, var(--hx-color-text-muted)); font-variant-numeric: tabular-nums;
	}
	.metric-device { font-weight: 600; color: inherit; }
</style>