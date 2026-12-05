<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		rows: [
			{ label: 'RAM', value: '{free} GB free of {total} GB' },
			{ label: 'CPU · 1 minute', value: '{load} load / {cores} · {free} estimated free cores' },
			{ label: 'Startup disk', value: '{free} GB free' }
		]
	};
</script>

<script lang="ts">
	import ResourceBreakdownCard from '../shared-primitives/ResourceBreakdownCard.svelte';

	let {
		rows
	}: {
		rows: { label: string; value: string }[];
	} = $props();
</script>

<hx-section
	class="resource-usage"
	data-harness-component="hub-computer-detail-dialog-resource-usage"
>
	<ResourceBreakdownCard {rows} />
</hx-section>

<style>
	.resource-usage {
		display: block;
		box-sizing: border-box;
		width: 100%;
		min-width: 0;
		margin: 0;
		padding: 0;
	}

	/* Phone: the artboard stacks each label above its value instead of fixed columns. */
	@media (max-width: 600px) {
		.resource-usage :global(.lvp-row) {
			display: flex;
			flex-direction: column;
			align-items: flex-start;
			min-width: 0;
		}

		.resource-usage :global(.lvp-label),
		.resource-usage :global(.lvp-value) {
			width: auto !important;
			max-width: 100%;
			min-width: 0;
			overflow-wrap: anywhere;
		}
	}
</style>
