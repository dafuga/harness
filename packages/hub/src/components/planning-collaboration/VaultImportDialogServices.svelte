<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		label: 'Services',
		rows: [{ label: 'Service name', value: 'example.com', phoneValue: 'github.com' }]
	};
</script>

<script lang="ts">
	import DetailGroupFrame from '../shared-primitives/DetailGroupFrame.svelte';
	import DetailLabelAndValueRow from '../shared-primitives/DetailLabelAndValueRow.svelte';
	import DetailSectionHeading from '../shared-primitives/DetailSectionHeading.svelte';

	let {
		label,
		rows
	}: {
		label: string;
		rows: { label: string; value: string; phoneValue?: string }[];
	} = $props();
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
				{#if row.phoneValue !== undefined}
					<hx-span class="services-phone-value">{row.phoneValue}</hx-span>
				{/if}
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

	/* The phone value sits at the right of the row, as the phone artboard places it.
	   It is hidden above 600px, where the desktop value shows instead. */
	.services-phone-value {
		display: none;
		position: absolute;
		top: 50%;
		right: 16px;
		transform: translateY(-50%);
		font-size: 14px;
		font-weight: 600;
		white-space: nowrap;
		color: var(--hx-color-text-dialog);
	}

	@media (max-width: 600px) {
		.services-heading {
			margin: 18px 4px 8px;
		}

		.services-rows :global(.detail-value) {
			display: none;
		}

		.services-phone-value {
			display: block;
		}
	}
</style>
