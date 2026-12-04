<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		rows: [
			{
				label: 'RAM',
				value: '{free} GB free of {total} GB',
				labelWidth: 32,
				valueWidth: 176
			},
			{
				label: 'CPU · 1 minute',
				value: '{load} load / {cores} · {free} estimated free cores',
				labelWidth: 96,
				valueWidth: 312
			},
			{
				label: 'Startup disk',
				value: '{free} GB free',
				labelWidth: 80,
				valueWidth: 88
			}
		]
	};
</script>

<script lang="ts">
	import LabelAndValuePair from './LabelAndValuePair.svelte';

	let {
		rows
	}: {
		rows: { label: string; value: string; labelWidth: number; valueWidth: number }[];
	} = $props();
</script>

<hx-div class="rml-list" data-harness-component="resource-metrics-list">
	<LabelAndValuePair {rows} />
</hx-div>

<style>
	.rml-list {
		display: block;
		margin: 0;
		padding: 0;
	}

	/*
	 * The design draws three 42px rows with 9px between them and a 1px hairline
	 * under the first two rows. The rows and their spans come from
	 * LabelAndValuePair, so this part sets their geometry from outside.
	 */
	.rml-list :global(.lvp-row) {
		box-sizing: border-box;
		height: 42px;
		min-height: 42px;
		margin: 0 0 9px;
		padding: 10px 1px 10px;
		border-bottom: 1px solid var(--hx-color-option-line);
	}

	.rml-list :global(.lvp-row:last-child) {
		margin-bottom: 0;
		padding-bottom: 11px;
		border-bottom: 0;
	}

	.rml-list :global(.lvp-label),
	.rml-list :global(.lvp-value) {
		height: 21px;
		line-height: 21px;
	}
</style>
