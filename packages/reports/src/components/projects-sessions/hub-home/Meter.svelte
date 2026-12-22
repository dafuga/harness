<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import './Meter.css';
	import type { MeterProps } from './Meter.types';

	let {
		label,
		value = null,
		shape = 'bar',
		display,
		note,
		warn = false,
		onOpen
	}: MeterProps = $props();

	const percent = $derived(
		typeof value === 'number' && Number.isFinite(value)
			? Math.round(Math.max(0, Math.min(100, value)))
			: null
	);
	const shown = $derived(display ?? (percent === null ? 'Not measured' : percent + '%'));
</script>

{#snippet ring()}
	<hx-span class="meter-ring" style={'--meter:' + (percent ?? 0) + '%'} data-warn={warn}></hx-span>
{/snippet}

<hx-div class="meter" data-part="Meter" data-shape={shape} data-warn={warn}>
	{#if shape === 'ring'}
		{#if onOpen}
			<hx-button
				type="button"
				class="meter-open"
				aria-label={label + ', ' + shown}
				title={shown}
				onclick={() => onOpen?.()}>{@render ring()}</hx-button
			>
		{:else}
			<hx-span role="img" aria-label={label + ', ' + shown} title={shown}>{@render ring()}</hx-span>
		{/if}
	{:else}
		<hx-div class="meter-head"><hx-span>{label}</hx-span><hx-strong>{shown}</hx-strong></hx-div>
		{#if percent === null}
			<hx-div class="meter-track meter-unknown" aria-hidden="true"></hx-div>
		{:else}
			<hx-div
				class="meter-track"
				role="meter"
				aria-label={label}
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={percent}
			>
				<hx-div class="meter-fill" style={'width:' + percent + '%'}></hx-div>
			</hx-div>
		{/if}
		{#if note}<hx-span class="meter-note">{note}</hx-span>{/if}
	{/if}
</hx-div>
