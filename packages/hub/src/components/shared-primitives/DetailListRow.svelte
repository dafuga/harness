<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_vaakb4ydgu -->
<script module lang="ts">
	export const example = {
		label: 'Account',
		value: 'daniel@github',
		note: "Comes from the vault item 'GitHub'."
	};
</script>

<script lang="ts">
	import LabelValuePair from './LabelValuePair.svelte';

	let { label, value, note }: { label: string; value: string; note: string } = $props();
</script>

<hx-div data-harness-component="detail-list-row" class="row">
	<LabelValuePair {label} {value} />
	{#if note}
		<hx-span class="row-note">{note}</hx-span>
	{/if}
</hx-div>

<style>
	.row {
		display: block;
		box-sizing: border-box;
		width: 304px;
		margin: 0;
		padding: 0;
	}

	/* Design line boxes: label 15px, 2px gap, value 17px, 2px gap, note 15px (51px total). */
	.row :global(.lvp-label) {
		height: 15px;
		line-height: 15px;
	}

	.row :global(.lvp-value) {
		height: 17px;
		line-height: 17px;
	}

	.row-note {
		display: block;
		box-sizing: border-box;
		height: 15px;
		margin: var(--hx-space-2) 0 0;
		padding: 0;
		line-height: 15px;
		white-space: nowrap;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-regular);
	}
</style>
