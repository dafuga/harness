<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_lb2e25oi3p -->
<script module lang="ts">
	/** Example data that reproduces the approved design crop. */
	export const example = {
		rows: [
			{ name: 'Atlas-Mac', status: 'Online, checked 12s ago' },
			{ name: 'dcnuc3', status: 'Online, checked 40s ago' }
		]
	};
</script>

<script lang="ts">
	import BrokerStatusRow from './BrokerStatusRow.svelte';

	let {
		rows
	}: {
		rows: { name: string; status: string }[];
	} = $props();
</script>

<hx-ul class="broker-status-list" data-harness-component="broker-status-list">
	{#each rows as row, index (index)}
		<hx-li class="broker-status-item">
			<BrokerStatusRow name={row.name} status={row.status} />
		</hx-li>
	{/each}
</hx-ul>

<style>
	ul.broker-status-list {
		display: block;
		box-sizing: border-box;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li.broker-status-item {
		display: block;
		margin: 0;
		padding: 0;
	}

	li.broker-status-item :global(.broker-status-row) {
		box-sizing: border-box;
		width: 100%;
		margin: 0;
		padding: 12px 16px;
		border: 0;
		border-bottom: 0;
	}
</style>
