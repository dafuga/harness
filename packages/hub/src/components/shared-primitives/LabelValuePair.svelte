<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_pmhcwx4mni -->
<script module lang="ts">
	export const example = { label: 'Task', value: 'Rotate OpenAI key' };
</script>

<script lang="ts">
	let { label, value }: { label: string; value: string } = $props();
</script>

<hx-div data-harness-component="label-value-pair" class="lvp">
	<hx-span class="lvp-label">{label}</hx-span>
	<hx-span class="lvp-value">{value}</hx-span>
</hx-div>

<style>
	.lvp {
		display: block;
		margin: 0;
		padding: 0;
	}

	.lvp-label,
	.lvp-value {
		display: block;
		margin: 0;
		padding: 0;
		white-space: nowrap;
	}

	/* Line boxes match the design: label 17px, 2px gap, value 21px (40px total). */
	.lvp-label {
		height: 17px;
		line-height: 17px;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-regular);
	}

	.lvp-value {
		height: 21px;
		margin-top: var(--hx-space-2);
		line-height: 21px;
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
	}
</style>
