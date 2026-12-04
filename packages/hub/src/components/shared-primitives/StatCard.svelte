<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { status: 'Blocked', value: '4', caption: '2 waiting on you' };
</script>

<script lang="ts">
	import CardFrame from './CardFrame.svelte';
	import LabelValuePair from './LabelValuePair.svelte';
	import StatusDotLabel from './StatusDotLabel.svelte';

	let {
		status,
		label,
		value,
		caption
	}: {
		status?: string;
		label?: string;
		value: string | number;
		caption: string;
	} = $props();
</script>

<hx-div class="stat-card" data-harness-component="stat-card">
	<CardFrame>
		<hx-div class="stat-card-body">
			{#if status}
				<StatusDotLabel text={status} />
			{/if}
			{#if label}
				<LabelValuePair {label} {value} />
			{:else}
				<hx-div class="stat-card-value">
					<hx-span>{value}</hx-span>
				</hx-div>
			{/if}
			<hx-div class="stat-card-caption">{caption}</hx-div>
		</hx-div>
	</CardFrame>
</hx-div>

<style>
	/* The design tile is 182 x 110 px; the frame fills it. */
	.stat-card {
		box-sizing: border-box;
		width: 182px;
		height: 110px;
	}

	.stat-card > :global([data-harness-component='card-frame']) {
		width: 100%;
		height: 100%;
	}

	.stat-card-body {
		display: flex;
		flex-direction: column;
		gap: var(--hx-space-4);
		height: 100%;
		box-sizing: border-box;
	}

	.stat-card-value {
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-stat);
		font-weight: var(--hx-style-weight-bold);
		white-space: nowrap;
	}

	.stat-card-caption {
		margin-top: auto;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-2xs);
		font-weight: var(--hx-style-weight-regular);
		white-space: nowrap;
	}
</style>
