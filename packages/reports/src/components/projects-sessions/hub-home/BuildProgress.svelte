<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { BuildProgressProps } from './commitBuild.types';
	import { clampPercent } from './commitBuildFormat';
	import './BuildProgress.css';

	let { data, variant = 'card' }: BuildProgressProps = $props();

	const used = $derived(
		variant === 'card' && data.totalCount > 0 ? (data.usedCount ?? null) : null
	);
	const pct = $derived(clampPercent(used == null ? data.percent : (used / data.totalCount) * 100));
	const match = $derived(
		used == null && data.matchPercent != null ? clampPercent(data.matchPercent) : null
	);
	const verb = $derived(used == null ? 'built' : 'used by the app');
	const meterLabel = $derived(data.label?.trim() || `${data.title} ${verb}`);
	const summaryText = $derived.by(() => {
		if (used != null)
			return `${used} of ${data.totalCount} pages, components and factories are used by the real app.`;
		if (data.summary?.trim()) return data.summary.trim();
		if (variant === 'inline') {
			return `${data.builtCount} of ${data.totalCount} parts built and connected`;
		}
		return `${data.builtCount} of ${data.totalCount} pages, components and factories are built and connected in the real app.`;
	});
</script>

<hx-div
	class={variant === 'card' ? 'bp-card' : 'bp-inline'}
	data-part="BuildProgress"
	data-harness-component="build-progress"
	data-variant={variant}
>
	<hx-div class="bp-row">
		{#if variant === 'card'}
			<hx-strong class="bp-title">{data.title}: {pct}% {verb}</hx-strong>
			<hx-span class="bp-spacer"></hx-span>
			{#if match != null}
				<hx-span class="bp-muted">Looks {match}% like the prototype</hx-span>
			{/if}
		{:else}
			<hx-strong class="bp-title">{pct}% built</hx-strong>
			<hx-span class="bp-muted">{summaryText}</hx-span>
		{/if}
	</hx-div>
	<hx-div
		class="bp-bar"
		role="meter"
		aria-label={meterLabel}
		aria-valuemin={0}
		aria-valuemax={100}
		aria-valuenow={pct}
	>
		<hx-i class="bp-fill" style={`width:${pct}%`}></hx-i>
	</hx-div>
	{#if variant === 'card'}
		<hx-span class="bp-summary">{summaryText}</hx-span>
	{/if}
</hx-div>
