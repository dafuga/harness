<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		statusLabel: 'Blocked',
		tone: 'warning',
		label: '',
		value: '4',
		caption: '2 waiting on you'
	};
</script>

<script lang="ts">
	import CardFrame from './CardFrame.svelte';
	import LabelValuePair from './LabelValuePair.svelte';
	import StatusDotLabel from './StatusDotLabel.svelte';

	type StatusDotTone = 'default' | 'error' | 'warning' | 'primary' | 'success' | 'info';

	let {
		statusLabel,
		tone = 'warning',
		label,
		value,
		caption
	}: {
		statusLabel?: string;
		tone?: StatusDotTone;
		label: string;
		value: string | number;
		caption: string;
	} = $props();
</script>

<hx-div class="stat-card" data-harness-component="stat-card">
	<CardFrame>
		<hx-div class="stat-card-body">
			{#if statusLabel}
				<hx-div class="stat-card-status">
					<StatusDotLabel label={statusLabel} {tone} />
				</hx-div>
			{/if}
			<hx-div class="stat-card-value" class:stat-card-value--lifted={Boolean(statusLabel)}>
				<LabelValuePair {label} {value} />
			</hx-div>
			<hx-span class="stat-card-caption">{caption}</hx-span>
		</hx-div>
	</CardFrame>
</hx-div>

<style>
	.stat-card {
		box-sizing: border-box;
		width: 182px;
		height: 110px;
	}

	.stat-card-body {
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		height: 100%;
		min-width: 0;
	}

	.stat-card-status :global(.status-dot-label) {
		gap: 8px;
	}

	.stat-card-value--lifted {
		margin-top: -4px;
	}

	.stat-card-caption {
		display: block;
		margin-bottom: 4px;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-2xs);
		font-weight: var(--hx-style-weight-regular);
		white-space: nowrap;
	}
</style>
