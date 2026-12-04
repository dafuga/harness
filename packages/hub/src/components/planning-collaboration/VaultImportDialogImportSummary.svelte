<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		heading: 'Import',
		rows: [
			{ label: 'Broker', value: 'Studio Mac' },
			{ label: 'Source', value: 'Grok Bot' },
			{ label: 'Entries', value: '1' },
			{ label: 'Time left', value: '42s' }
		]
	};
</script>

<script lang="ts">
	import DetailSectionHeading from '../shared-primitives/DetailSectionHeading.svelte';
	import DetailGroupFrame from '../shared-primitives/DetailGroupFrame.svelte';
	import DetailLabelAndValueRow from '../shared-primitives/DetailLabelAndValueRow.svelte';

	let { heading, rows }: { heading: string; rows: { label: string; value: string }[] } = $props();
</script>

<hx-div class="import-summary" data-harness-component="vault-import-dialog-import-summary">
	<DetailSectionHeading label={heading} />
	<hx-div class="import-summary-group">
		<DetailGroupFrame rows={[]} />
		<hx-div class="import-summary-rows">
			{#each rows as row}
				<DetailLabelAndValueRow label={row.label} value={row.value} />
			{/each}
		</hx-div>
	</hx-div>
</hx-div>

<style>
	.import-summary {
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		gap: 8px;
		max-width: 100%;
	}

	.import-summary-group {
		position: relative;
		box-sizing: border-box;
		width: 471px;
		max-width: 100%;
		height: 177px;
	}

	.import-summary-group :global(.detail-group-frame) {
		width: 100%;
		height: 100%;
	}

	.import-summary-rows {
		position: absolute;
		top: 1px;
		right: 1px;
		bottom: 1px;
		left: 1px;
		display: flex;
		flex-direction: column;
		border-radius: 9px;
		overflow: hidden;
	}

	.import-summary-rows :global(.detail-label-and-value-row) {
		flex: 1 1 0;
		width: 100%;
		height: auto;
		min-height: 0;
	}

	.import-summary-rows :global(.detail-label-and-value-row:last-child) {
		border-bottom: 0;
	}

	@media (max-width: 600px) {
		.import-summary {
			padding: 18px 16px 0;
		}

		.import-summary-group {
			width: 100%;
			height: 194px;
		}
	}
</style>
