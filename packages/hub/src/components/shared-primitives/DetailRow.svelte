<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_vpi45j4lk4 -->
<script module lang="ts">
	export const example = { label: 'Account', value: 'Personal account' };
</script>

<script lang="ts">
	import LabelValuePair from './LabelValuePair.svelte';

	let { label, value }: { label: string; value: string } = $props();
</script>

<hx-div data-harness-component="detail-row" class="detail-row">
	<LabelValuePair {label} {value} />
</hx-div>

<style>
	.detail-row {
		display: block;
		margin: 0;
		padding: 0;
	}

	/* One line per row: the label on the left, the value on the right. */
	.detail-row :global(.lvp) {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--hx-space-3);
		width: 100%;
		height: auto;
	}

	.detail-row :global(.lvp-label),
	.detail-row :global(.lvp-value) {
		height: auto;
		margin: 0;
		white-space: nowrap;
		line-height: normal;
	}

	.detail-row :global(.lvp-label) {
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-regular);
		color: var(--hx-color-text-muted);
	}

	.detail-row :global(.lvp-value) {
		margin-top: 0;
		font-size: var(--hx-type-size-sm);
		font-weight: 550;
		color: var(--hx-color-text-dialog);
	}
</style>
