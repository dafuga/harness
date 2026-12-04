<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		label: 'Services',
		rows: [{ label: 'Service name', value: 'example.com' }]
	};
</script>

<script lang="ts">
	import DetailGroupFrame from '../shared-primitives/DetailGroupFrame.svelte';
	import DetailLabelAndValueRow from '../shared-primitives/DetailLabelAndValueRow.svelte';
	import DetailSectionHeading from '../shared-primitives/DetailSectionHeading.svelte';

	let { label, rows }: { label: string; rows: { label: string; value: string }[] } = $props();
</script>

<hx-section
	class="vault-import-dialog-services"
	data-harness-component="vault-import-dialog-services"
>
	<hx-div class="services-heading">
		<DetailSectionHeading {label} />
	</hx-div>
	<hx-div class="services-rows">
		<DetailGroupFrame rows={[]} />
		<hx-div class="services-row-layer">
			{#each rows as row}
				<DetailLabelAndValueRow label={row.label} value={row.value} />
			{/each}
		</hx-div>
	</hx-div>
</hx-section>

<style>
	.vault-import-dialog-services {
		box-sizing: border-box;
		display: block;
		max-width: 100%;
	}

	.services-heading {
		margin: 0 0 8px;
	}

	.services-rows {
		position: relative;
		width: 100%;
		max-width: 471px;
		height: 47px;
	}

	/* The frame is the visible surface: it sizes to the row area and draws only
	   the bottom card-line border that the design shows for Services. */
	.services-rows :global(.detail-group-frame) {
		width: 100%;
		max-width: 471px;
		height: 47px;
		border-width: 0 0 1px;
		border-style: solid;
		border-color: var(--hx-color-surface-card-line);
		border-radius: 0;
		overflow: visible;
	}

	/* The row layer sits over the frame; the single visible bottom line is the frame's. */
	.services-row-layer {
		position: absolute;
		inset: 0;
	}

	.services-row-layer :global(.detail-label-and-value-row) {
		width: 100%;
		height: 100%;
		background: transparent;
		border-bottom: 0;
	}

	@media (max-width: 600px) {
		.services-heading {
			margin: 18px 4px 8px;
		}

		.services-rows :global(.detail-value) {
			display: none;
		}
	}
</style>
