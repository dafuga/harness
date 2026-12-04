<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		statusText: 'Blocked',
		label: '',
		value: '4',
		caption: '2 waiting on you'
	};
</script>

<script lang="ts">
	import CardFrame from './CardFrame.svelte';
	import LabelValuePair from './LabelValuePair.svelte';
	import StatusDotLabel from './StatusDotLabel.svelte';

	let {
		statusText,
		label,
		value,
		caption
	}: {
		/** Optional status dot label at the top, such as Blocked or In progress. */
		statusText?: string;
		/** Visible label above the value, such as Quota. Empty when the design shows none. */
		label: string;
		/** Visible value shown as the large figure. */
		value: string;
		/** Visible caption line below the value. */
		caption: string;
	} = $props();
</script>

<hx-div class="stat-card" data-harness-component="stat-card">
	{#if statusText}
		<hx-div class="stat-card-status">
			<StatusDotLabel text={statusText} />
		</hx-div>
	{/if}
	<hx-div class="stat-card-value">
		<LabelValuePair {label} {value} />
	</hx-div>
	<hx-div class="stat-card-caption">
		<CardFrame label="" count="" detail={caption} />
	</hx-div>
</hx-div>

<style>
	.stat-card {
		box-sizing: border-box;
		width: 182px;
		height: 110px;
		padding: 16px;
		border: 1px solid var(--hx-color-border);
		border-radius: 10px;
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
	}

	.stat-card-status {
		color: var(--hx-color-text-supporting);
		font-size: 12px;
		font-weight: 400;
		line-height: 16px;
		white-space: nowrap;
	}

	.stat-card-status :global(.status-dot-label-text) {
		color: var(--hx-color-text-supporting);
		font-size: 12px;
		font-weight: 400;
	}

	.stat-card-value {
		margin-top: 4px;
		white-space: nowrap;
	}

	.stat-card-value :global(.label-value-pair) {
		display: block;
	}

	.stat-card-value :global(.label-value-pair-label) {
		display: block;
		color: var(--hx-color-text-supporting);
		font-size: 12px;
		font-weight: 400;
		line-height: 16px;
	}

	.stat-card-value :global(.label-value-pair-value) {
		display: block;
		color: var(--hx-color-text);
		font-size: 28px;
		font-weight: 700;
		line-height: 34px;
	}

	.stat-card-caption {
		margin-top: 4px;
		white-space: nowrap;
	}

	.stat-card-caption :global(.card-frame) {
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		box-shadow: none;
	}

	.stat-card-caption :global(.card-frame-label),
	.stat-card-caption :global(.card-frame-count) {
		display: none;
	}

	.stat-card-caption :global(.card-frame-detail) {
		color: var(--hx-color-text-muted);
		font-size: 11px;
		font-weight: 400;
		line-height: 14px;
	}
</style>
