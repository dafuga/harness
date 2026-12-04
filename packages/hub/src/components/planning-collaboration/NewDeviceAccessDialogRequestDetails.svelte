<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_yaxbvkoavh -->
<script module lang="ts">
	export const example = {
		rows: [
			{ label: 'Account', value: 'Personal account' },
			{ label: 'Name it gave itself', value: 'harbor-mbp-2' },
			{ label: 'Platform', value: 'macOS 26.1, MacBook Pro' },
			{ label: 'Requested', value: '23:58 from Lisbon, PT' }
		]
	};
</script>

<script lang="ts">
	import DetailsList from '../shared-primitives/DetailsList.svelte';

	let { rows }: { rows: { label: string; value: string }[] } = $props();
</script>

<hx-div data-harness-component="new-device-access-dialog-request-details" class="request-details">
	<DetailsList {rows} />
</hx-div>

<style>
	.request-details {
		display: block;
		width: 100%;
		max-width: 550px;
	}

	/* Phone (Phone.html): each row stacks its label over its value, both at 600 weight. */
	@media (max-width: 600px) {
		.request-details :global(.details-list) {
			width: 100%;
			max-width: 100%;
			padding: 0;
			border-radius: 12px;
		}

		.request-details :global(.details-list .details-row) {
			padding: 11px 14px;
		}

		.request-details :global(.details-list .lvp) {
			display: flex;
			flex-direction: column;
			align-items: flex-start;
			justify-content: flex-start;
			gap: 2px;
		}

		.request-details :global(.details-list .lvp-label) {
			font-size: 12.5px;
			font-weight: 600;
			line-height: 1.4;
			white-space: normal;
		}

		.request-details :global(.details-list .lvp-value) {
			font-size: 15px;
			font-weight: 600;
			line-height: 1.4;
			white-space: normal;
			overflow-wrap: anywhere;
		}
	}
</style>
