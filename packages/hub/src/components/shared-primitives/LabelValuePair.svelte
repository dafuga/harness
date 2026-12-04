<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Needs you', value: '3' };
</script>

<script lang="ts">
	let { label, value }: { label: string; value: string | number } = $props();
</script>

<hx-div class="label-value-pair" data-harness-component="label-value-pair">
	<hx-span class="label-value-pair-label">{label}</hx-span>
	<hx-span class="label-value-pair-value">{value}</hx-span>
</hx-div>

<style>
	.label-value-pair {
		display: flex;
		flex-direction: column;
		gap: var(--hx-space-7);
		padding-top: var(--hx-space-2);
	}

	.label-value-pair-label {
		color: var(--hx-color-text-supporting);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-regular);
		white-space: nowrap;
	}

	.label-value-pair-value {
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-stat);
		font-weight: var(--hx-style-weight-bold);
		white-space: nowrap;
	}
</style>
