<!-- @harness-tier molecule -->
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
	import CardFrame from './CardFrame.svelte';
	import ResourceMetricsList from './ResourceMetricsList.svelte';

	let {
		rows
	}: {
		rows: { label: string; value: string }[];
	} = $props();

	/* Column widths in px that the design draws for each row: label, then value. */
	const columnWidths = [
		{ label: 32, value: 176 },
		{ label: 96, value: 312 },
		{ label: 80, value: 88 }
	];

	const metricRows = $derived(
		rows.map((row, index) => ({
			label: row.label,
			value: row.value,
			labelWidth: columnWidths[index]?.label ?? 0,
			valueWidth: columnWidths[index]?.value ?? 0
		}))
	);
</script>

<hx-div class="rbc" data-harness-component="resource-breakdown-card">
	<CardFrame>
		<ResourceMetricsList rows={metricRows} />
	</CardFrame>
</hx-div>

<style>
	.rbc {
		display: block;
		box-sizing: border-box;
		width: 100%;
		min-width: 0;
		margin: 0;
		padding: 0;
	}

	/* The design box uses the ask surface and option hairline, not CardFrame's defaults. */
	.rbc :global(.card-frame) {
		background: var(--hx-color-ask);
		border-color: var(--hx-color-option-line);
	}
</style>
