<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_jecmggvfrm -->
<script module lang="ts">
	/** Example data that reproduces the approved design crop. */
	export const example = {
		heading: 'Brokers',
		rows: [
			{ name: 'Atlas-Mac', status: 'Online, checked 12s ago' },
			{ name: 'dcnuc3', status: 'Online, checked 40s ago' }
		]
	};
</script>

<script lang="ts">
	import SectionHeading from '../shared-primitives/SectionHeading.svelte';
	import BrokerStatusList from '../shared-primitives/BrokerStatusList.svelte';

	let {
		heading,
		rows
	}: {
		heading: string;
		rows: { name: string; status: string }[];
	} = $props();
</script>

<hx-section class="brokers" data-harness-component="vault-requests-brokers">
	<hx-div class="brokers-head">
		<SectionHeading label={heading} />
	</hx-div>
	<BrokerStatusList {rows} />
</hx-section>

<style>
	.brokers {
		box-sizing: border-box;
		width: 360px;
		max-width: 100%;
		margin: 0;
		padding: 0;
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 10px;
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		overflow: hidden;
	}

	.brokers-head {
		display: block;
		box-sizing: border-box;
		padding: 12px 16px;
		border-bottom: 1px solid var(--hx-color-surface-card-line);
	}

	/* The shared heading is 17px; the design draws this one at 13px bold. */
	.brokers-head :global(h2) {
		height: 19px;
		font-size: 13px;
		font-weight: 700;
		line-height: 19px;
	}

	/* Hairline between rows; the last row has none. */
	.brokers :global(li:not(:last-child) .broker-status-row) {
		border-bottom: 1px solid var(--hx-color-surface-card-line);
	}

	/* Shared rows set a 46px minimum; the desktop design rows are 45px. */
	.brokers :global(.broker-status-row) {
		min-height: 0;
	}

	@media (max-width: 600px) {
		.brokers-head {
			padding: 14px 16px;
		}

		.brokers :global(.broker-status-row) {
			min-height: 48px;
		}
	}
</style>
